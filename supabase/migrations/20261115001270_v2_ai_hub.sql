-- D40 🤖 Trợ lý AI (29/11/2026, chủ quản chốt):
--   • 📸 Kiểm tra ảnh báo cáo: ảnh trùng / ảnh cũ (so dấu vân tay ảnh dHash + ngày chụp, tính trên máy NV — 0 đồng) và AI xem ảnh có đúng việc
--     (CHỈ ngẫu nhiên việc quan trọng, giới hạn PHOTO_AI_DAILY lượt / ngày → không phát sinh chi phí). Sai → gắn cờ, mục 📥 Duyệt "photo_flag":
--     QL ✅ Ảnh đạt / ↩️ Bắt nộp lại (mở lại việc, hạn mới, NV nhận thông báo).
--   • 🚩 Canh bất thường: ai_findings (ảnh trùng, ảnh cũ, AI chấm không khớp, nộp dồn) → FRAUD_TIME (22:30) gửi Admin (Telegram) + QL (thông báo).
--   • 📊 Tổng kết tuần (CN 21:00) / tháng (ngày cuối tháng 17:00) hoặc khi bấm → advisor_reports kind week / month.
alter table public.advisor_reports drop constraint if exists advisor_reports_kind_check;
alter table public.advisor_reports add constraint advisor_reports_kind_check check (kind in ('biz', 'people', 'day', 'week', 'month'));

alter table public.jobs add column if not exists pchk_at timestamptz;   -- đã so ảnh trùng / ảnh cũ
alter table public.jobs add column if not exists ai_at timestamptz;     -- AI đã xem ảnh (lấy mẫu)
alter table public.jobs add column if not exists ai_note text;

create table if not exists public.ai_findings (
  id bigint generated always as identity primary key,
  key text not null unique,
  d date not null,
  kind text not null,                     -- dup · old · ai · batch
  staff_id text,
  job_id bigint references public.jobs(id) on delete cascade,
  title text not null default '',
  detail text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ai_findings_d_idx on public.ai_findings (d desc);
alter table public.ai_findings enable row level security;
drop policy if exists ai_findings_read on public.ai_findings;
create policy ai_findings_read on public.ai_findings for select to authenticated
  using (public.is_member() and public.is_manager() and (staff_id is null or public.can_see_staff(staff_id)));
revoke all on public.ai_findings from anon;
revoke insert, update, delete on public.ai_findings from authenticated;
grant select on public.ai_findings to authenticated;

insert into public.settings(key, value) values
  ('PHOTO_AI_ON', 'true'::jsonb), ('PHOTO_AI_DAILY', '15'::jsonb), ('PHOTO_AI_RATE', '30'::jsonb),
  ('FRAUD_ON', 'true'::jsonb), ('FRAUD_TIME', '"22:30"'::jsonb),
  ('REVIEW_ON', 'true'::jsonb), ('REVIEW_WEEK_TIME', '"21:00"'::jsonb), ('REVIEW_MONTH_TIME', '"17:00"'::jsonb)
on conflict (key) do nothing;

-- QL quyết: thêm photo_flag (ảnh báo cáo bị gắn cờ) — ↩️ Bắt nộp lại giống shot_check
create or replace function public.agent_decide(p_ids bigint[], p_action text, p_due timestamptz default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it public.agent_items; j public.jobs; n int := 0; v_due timestamptz; v_notify jsonb := '[]'::jsonb; v_msg text; r public.roadshow;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được duyệt.'; end if;
  if p_action not in ('approve', 'close', 'reject') then raise exception 'Thao tác không hợp lệ.'; end if;
  for it in select * from public.agent_items where id = any(p_ids[1:200]) and status = 'open' for update loop
    if it.staff_id is not null and not public.can_see_staff(it.staff_id) then continue; end if;
    j := null;
    if it.job_id is not null then select * into j from public.jobs where id = it.job_id for update; end if;
    v_msg := null;
    if it.kind = 'rs_move' then
      if p_action = 'approve' then
        r := public._rs_do_move((it.data ->> 'rs_id')::bigint, (it.data ->> 'to_date')::date, it.data ->> 'to_time', m.email);
        v_msg := format('Đồng ý dời Roadshow sang %s ngày %s', r.rs_time, to_char(r.rs_date, 'DD/MM'));
      elsif p_action = 'reject' then
        v_msg := format('Yêu cầu dời Roadshow %s %s chưa được duyệt — giữ lịch cũ', it.data ->> 'from_time', to_char((it.data ->> 'from_date')::date, 'DD/MM'))
                 || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
      end if;
    elsif p_action = 'approve' and j.id is not null then
      if it.kind = 'late' then
        if j.status = 'done' and not j.excused then v_msg := null;
        else
          v_due := coalesce(p_due, now() + interval '2 hours');
          if v_due <= now() then raise exception 'Hạn nộp bù phải sau bây giờ.'; end if;
          perform public._agent_clone(j, v_due, 'Nộp bù: ', 'agent:' || m.email);
          update public.jobs set status = 'missed', note = left('Cho nộp bù đến ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Được nộp bù "' || j.title || '" đến ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
        end if;
      elsif it.kind = 'req_delay' then
        v_due := coalesce(p_due, (it.data ->> 'due_new')::timestamptz);
        if j.status = 'todo' and not j.excused and v_due > now() then
          perform public._agent_clone(j, v_due, case when j.title like '↔ %' then '' else '↔ ' end, 'agent:' || m.email);
          update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, late_min = 0,
                 note = left('↔ Dời hạn sang ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Đồng ý dời hạn "' || j.title || '" sang ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
        end if;
      elsif it.kind = 'req_excuse' then
        if j.status = 'todo' then
          update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, late_min = 0,
                 note = left('Được miễn: ' || it.detail, 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Được miễn việc "' || j.title || '"';
        end if;
      end if;
    elsif p_action = 'reject' and it.kind in ('shot_check', 'photo_flag') and j.id is not null then
      v_due := coalesce(p_due, now() + interval '2 hours');
      update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = v_due,
             pushed_at = null, reminded_at = null, remind5_at = null, overdue_at = null, nag_at = null, escalated_at = null,
             note = left('QL yêu cầu nộp lại: ' || case when it.kind = 'photo_flag' then 'ảnh báo cáo chưa đạt' else 'ảnh chưa đúng ảnh chụp màn hình báo cáo' end || case when coalesce(p_note, '') <> '' then ' (' || p_note || ')' else '' end, 1000), updated_at = now()
       where status = 'done' and not excused and (id = j.id or (j.group_key is not null and group_key = j.group_key and done_staff is not distinct from j.done_staff));
      v_msg := 'Ảnh báo cáo "' || j.title || '" ' || case when it.kind = 'photo_flag' then 'chưa đạt (ảnh không đúng việc / ảnh cũ / ảnh trùng)' else 'chưa đúng ảnh chụp màn hình' end || ' — nộp lại trước ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
    elsif p_action = 'reject' and it.kind in ('req_delay', 'req_excuse') and j.id is not null then
      v_msg := 'Yêu cầu ' || case when it.kind = 'req_delay' then 'dời hạn' else 'miễn' end || ' "' || j.title || '" chưa được duyệt' || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
    end if;
    update public.agent_items set status = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'done' end,
           decided_at = now(), decided_by = m.email, note = left(coalesce(p_note, ''), 500), updated_at = now()
     where id = it.id;
    if v_msg is not null and it.staff_id is not null then
      v_notify := v_notify || jsonb_build_object('staff_id', it.staff_id, 'job_id', it.job_id, 'text', v_msg,
                    'group', coalesce((select jsonb_agg(staff_id) from public.jobs where j.group_key is not null and group_key = j.group_key), jsonb_build_array(it.staff_id)));
    end if;
    n := n + 1;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'AGENT_DECIDE', array_to_string(p_ids, ','), jsonb_build_object('action', p_action, 'n', n));
  return jsonb_build_object('status', 'success', 'n', n, 'notify', v_notify,
    'message', case when n = 0 then 'Không còn mục nào chờ duyệt' else format('Đã xử lý %s mục', n) end);
end $$;

revoke execute on function public.agent_decide(bigint[], text, timestamptz, text) from public, anon;
grant execute on function public.agent_decide(bigint[], text, timestamptz, text) to authenticated;