-- D41 🎯 Vòng cam kết T2 – T5 (29/11/2026, chủ quản chốt):
--   • Data = ảnh BI thẻ NV (QL úp T2, T5). Môn "yếu" = môn TRỌNG TÂM (QL chọn cho tháng, setting PUSH_FOCUS) có % đạt < tiến độ chuẩn
--     (ngày số liệu ÷ số ngày trong tháng). Môn không trọng tâm: thi đua tự nhiên, không vào cam kết.
--   • QL chọn NV → mở vòng (commit_round_open) → mỗi NV × môn yếu 1 dòng commitments.
--   • NV cam kết trước 9:00 (commit_save): % sẽ đạt tới kỳ sau, số cam kết, hành động TỰ ĐƯA RA (đi học / tăng ca / video môn có link /
--     chạy RS / khác) có giờ + hạn → tool tạo thẻ việc cho từng hành động + 1 thẻ "báo cáo kết quả cam kết" đúng giờ kỳ sau.
--   • Kỳ sau NV báo kết quả (commit_report); tool chấm Đạt / Chưa đạt theo BI mới (chưa cộng / trừ sao).
--   • 8:30 / 8:50 nhắc NV chưa cam kết; 9:00 chưa cam kết → ghi "không cam kết" + thẻ việc mặc định; 11:30 tổng hợp gửi QL qua Telegram.
create table if not exists public.commit_rounds (
  id bigint generated always as identity primary key,
  round_date date not null,              -- ngày cam kết (T2 / T5)
  next_date date not null,               -- kỳ báo cáo kết quả
  deadline timestamptz not null,         -- hạn cam kết (9:00)
  report_at timestamptz not null,        -- giờ báo cáo kết quả (9:00 kỳ sau)
  items text[] not null default '{}',    -- môn trọng tâm lúc mở vòng
  created_by text not null default '',
  created_at timestamptz not null default now(),
  remind_at timestamptz, auto_at timestamptz, summary_at timestamptz, eval_at timestamptz
);
create table if not exists public.commitments (
  id bigint generated always as identity primary key,
  round_id bigint not null references public.commit_rounds(id) on delete cascade,
  staff_id text not null references public.staff(id) on delete cascade,
  item text not null,
  pct_now numeric, pct_expected numeric, pct_next_expected numeric, data_through date,
  status text not null default 'pending' check (status in ('pending', 'committed', 'none', 'reported')),
  target_pct numeric, qty text not null default '', actions jsonb not null default '[]'::jsonb,
  committed_at timestamptz, late boolean not null default false,
  report_text text not null default '', reported_at timestamptz,
  pct_new numeric, verdict text check (verdict in ('dat', 'chua')),
  job_ids bigint[] not null default '{}',
  unique (round_id, staff_id, item)
);
create index if not exists commitments_staff_idx on public.commitments (staff_id, round_id desc);
alter table public.commit_rounds enable row level security;
alter table public.commitments enable row level security;
drop policy if exists commit_rounds_read on public.commit_rounds;
create policy commit_rounds_read on public.commit_rounds for select to authenticated using (public.is_member());
drop policy if exists commitments_read on public.commitments;
create policy commitments_read on public.commitments for select to authenticated
  using (public.is_member() and (staff_id = (public.app_member()).staff_id or (public.is_manager() and public.can_see_staff(staff_id))));
revoke all on public.commit_rounds, public.commitments from anon;
revoke insert, update, delete on public.commit_rounds, public.commitments from authenticated;
grant select on public.commit_rounds, public.commitments to authenticated;

insert into public.settings(key, value) values ('PUSH_FOCUS', '{}'::jsonb), ('COMMIT_DEADLINE_HM', '"09:00"'::jsonb), ('COMMIT_SUMMARY_HM', '"11:30"'::jsonb)
on conflict (key) do nothing;

-- Kỳ sau: T2 → T5, T5 → T2 (ngày khác: +3 ngày)
create or replace function public._commit_next(d date) returns date language sql immutable set search_path = '' as $$
  select case extract(isodow from d)::int when 1 then d + 3 when 4 then d + 4 else d + 3 end $$;

-- QL mở vòng: p_rows = [{staff_id, item, pct_now, pct_expected, pct_next_expected, data_through}] (tool tính từ ảnh BI)
create or replace function public.commit_round_open(p_date date, p_rows jsonb, p_items text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_id bigint; v_next date := public._commit_next(p_date); r jsonb; n int := 0; v_hm text := public.setting_text('COMMIT_DEADLINE_HM', '09:00');
begin
  m := public._job_mgr();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Chưa chọn NV / môn nào.'; end if;
  select id into v_id from public.commit_rounds where round_date = p_date;
  if v_id is null then
    insert into public.commit_rounds(round_date, next_date, deadline, report_at, items, created_by)
    values (p_date, v_next, public._vn_ts(p_date, v_hm), public._vn_ts(v_next, v_hm), coalesce(p_items, '{}'), m.email) returning id into v_id;
  else
    update public.commit_rounds set items = (select array(select distinct x from unnest(items || coalesce(p_items, '{}')) x)) where id = v_id;
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not public.can_see_staff(r ->> 'staff_id') then continue; end if;
    insert into public.commitments(round_id, staff_id, item, pct_now, pct_expected, pct_next_expected, data_through, target_pct)
    values (v_id, r ->> 'staff_id', left(r ->> 'item', 120), nullif(r ->> 'pct_now', '')::numeric, nullif(r ->> 'pct_expected', '')::numeric,
            nullif(r ->> 'pct_next_expected', '')::numeric, nullif(r ->> 'data_through', '')::date, nullif(r ->> 'pct_next_expected', '')::numeric)
    on conflict (round_id, staff_id, item) do update set pct_now = excluded.pct_now, pct_expected = excluded.pct_expected,
      pct_next_expected = excluded.pct_next_expected, data_through = excluded.data_through;
    n := n + 1;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_OPEN', v_id::text, jsonb_build_object('date', p_date, 'rows', n));
  return jsonb_build_object('status', 'success', 'id', v_id, 'n', n, 'message', format('Đã mở vòng cam kết %s: %s môn cần cam kết', to_char(p_date, 'DD/MM'), n));
end $$;

-- Thẻ việc cho 1 hành động
create or replace function public._commit_job(p_staff text, p_title text, p_detail text, p_due timestamptz, p_start timestamptz, p_kind text, p_src text, p_by text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.jobs(title, detail, staff_id, due_at, start_at, proof, photo_min, photo_max, links_min, created_by, src)
  values (left(p_title, 200), left(coalesce(p_detail, ''), 2000), p_staff, p_due, p_start,
          case when p_kind in ('hoc', 'khac') then 'photo' else 'none' end, case when p_kind in ('hoc', 'khac') then 1 else 0 end, 6,
          case when p_kind = 'video' then 1 else 0 end, p_by, p_src)
  returning id into v_id;
  return v_id;
end $$;

-- NV cam kết 1 môn (hoặc QL ghi hộ): % sẽ đạt tới kỳ sau, số cam kết, hành động [{type, text, at, due}]
create or replace function public.commit_save(p_id bigint, p_target numeric, p_qty text, p_actions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; c public.commitments; rd public.commit_rounds; a jsonb; v_due timestamptz; v_at timestamptz; v_ids bigint[] := '{}';
  v_lbl jsonb := '{"hoc":"📚 Đi học","tangca":"⏰ Tăng ca","video":"🎬 Quay video","rs":"🏃 Chạy RS","khac":"✍️ Hành động"}'::jsonb; v_t text; v_n int := 0; v_rep bigint;
begin
  m := public._require_member();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if m.role = 'employee' and m.staff_id is distinct from c.staff_id then raise exception 'Đây không phải cam kết của bạn.'; end if;
  select * into rd from public.commit_rounds where id = c.round_id;
  if c.status = 'reported' then raise exception 'Đã báo cáo kết quả, không sửa cam kết được.'; end if;
  if now() > rd.report_at then raise exception 'Đã tới kỳ báo cáo — không sửa cam kết nữa.'; end if;
  if jsonb_typeof(coalesce(p_actions, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_actions, '[]'::jsonb)) = 0 then raise exception 'Thêm ít nhất 1 hành động.'; end if;
  if jsonb_array_length(p_actions) > 8 then raise exception 'Tối đa 8 hành động / môn.'; end if;
  -- gỡ thẻ việc hành động cũ chưa làm (sửa cam kết)
  delete from public.jobs where id = any(c.job_ids) and status = 'todo' and src is null;
  for a in select * from jsonb_array_elements(p_actions) loop
    v_t := coalesce(a ->> 'type', 'khac'); if not (v_lbl ? v_t) then v_t := 'khac'; end if;
    v_due := nullif(a ->> 'due', '')::timestamptz; v_at := nullif(a ->> 'at', '')::timestamptz;
    if v_due is null then raise exception 'Hành động "%" chưa có hạn.', coalesce(a ->> 'text', v_lbl ->> v_t); end if;
    if v_due < now() - interval '5 minutes' then raise exception 'Hạn của hành động "%" đã qua.', coalesce(a ->> 'text', v_lbl ->> v_t); end if;
    if v_due > rd.report_at + interval '1 day' then raise exception 'Hạn hành động phải trước kỳ báo cáo %.', to_char(rd.report_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'); end if;
    v_ids := v_ids || public._commit_job(c.staff_id, (v_lbl ->> v_t) || ' · ' || c.item || coalesce(': ' || nullif(btrim(a ->> 'text'), ''), ''),
      '🎯 Cam kết môn ' || c.item || ' (đang ' || coalesce(round(c.pct_now)::text, '?') || '%, cam kết ' || coalesce(round(p_target)::text, '?') || '% tới ' || to_char(rd.next_date, 'DD/MM') || ')'
        || case v_t when 'hoc' then E'\n📷 Nộp ảnh màn hình đã học xong.' when 'video' then E'\n🔗 Dán link video (TikTok / Drive).' when 'tangca' then E'\n✅ Tăng ca xong bấm hoàn thành, ghi số bán được vào ghi chú.'
             when 'rs' then E'\n🏃 Đăng ký khung giờ ở CV → Roadshow (không trùng, cách 45 phút) rồi bấm hoàn thành.' else E'\n📷 Nộp ảnh kết quả.' end,
      v_due, case when v_at is not null and v_at < v_due then v_at end, v_t, null, m.email);
    v_n := v_n + 1;
  end loop;
  -- 1 thẻ "báo cáo kết quả cam kết" / NV / vòng (dùng chung các môn), mở nộp từ 7:00 kỳ sau
  select id into v_rep from public.jobs where src = 'commit:r' || rd.id || ':' || c.staff_id limit 1;
  if v_rep is null then
    v_rep := public._commit_job(c.staff_id, '🎯 Báo cáo kết quả cam kết ' || to_char(rd.round_date, 'DD/MM'), 'Báo cáo kết quả từng môn đã cam kết ở trang 🎯 Cam kết.',
      rd.report_at, rd.report_at - interval '3 hours', 'bao', 'commit:r' || rd.id || ':' || c.staff_id, m.email);
  end if;
  update public.commitments set status = 'committed', target_pct = p_target, qty = left(coalesce(p_qty, ''), 200), actions = p_actions,
         committed_at = coalesce(committed_at, now()), late = late or (committed_at is null and now() > rd.deadline), job_ids = v_ids || v_rep
   where id = c.id;
  return jsonb_build_object('status', 'success', 'jobs', v_n, 'message', format('✅ Đã cam kết môn %s — tạo %s thẻ việc', c.item, v_n));
end $$;

-- NV báo cáo kết quả 1 môn; báo xong hết các môn của vòng → thẻ "báo cáo kết quả" tự xong
create or replace function public.commit_report(p_id bigint, p_text text, p_pct numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments; rd public.commit_rounds; v_left int;
begin
  m := public._require_member();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if m.role = 'employee' and m.staff_id is distinct from c.staff_id then raise exception 'Đây không phải cam kết của bạn.'; end if;
  if length(btrim(coalesce(p_text, ''))) < 3 then raise exception 'Ghi kết quả đã làm được (số bán, hành động đã làm).'; end if;
  select * into rd from public.commit_rounds where id = c.round_id;
  update public.commitments set status = 'reported', report_text = left(p_text, 1000), reported_at = now(),
         pct_new = coalesce(pct_new, p_pct), verdict = coalesce(verdict, case when p_pct is not null and c.target_pct is not null then case when p_pct >= c.target_pct then 'dat' else 'chua' end end)
   where id = c.id;
  select count(*) into v_left from public.commitments where round_id = c.round_id and staff_id = c.staff_id and status in ('pending', 'committed', 'none');
  if v_left = 0 then
    update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = c.staff_id,
           late_min = greatest(0, floor(extract(epoch from (now() - due_at)) / 60))::int, updated_at = now()
     where src = 'commit:r' || rd.id || ':' || c.staff_id and status = 'todo';
  end if;
  return jsonb_build_object('status', 'success', 'message', 'Đã báo cáo kết quả môn ' || c.item);
end $$;

revoke execute on function public._commit_next(date), public._commit_job(text, text, text, timestamptz, timestamptz, text, text, text) from public, anon, authenticated;
revoke execute on function public.commit_round_open(date, jsonb, text[]), public.commit_save(bigint, numeric, text, jsonb), public.commit_report(bigint, text, numeric) from public, anon;
grant execute on function public.commit_round_open(date, jsonb, text[]), public.commit_save(bigint, numeric, text, jsonb), public.commit_report(bigint, text, numeric) to authenticated;
