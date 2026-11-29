-- D32 (29/11/2026, chủ quản chốt): dời lịch phải Quản lý duyệt + lịch sử có dấu ↔ đã dời.
--   • Roadshow: NV bấm ↔ Dời lịch → gửi yêu cầu (agent_items kind rs_move) vào 📥 Duyệt; QL đồng ý mới dời. QL tự dời thì dời ngay.
--     Lượt đã dời ghi moved_from (giờ + ngày cũ), moved_at, moved_by → lịch hiện "↔ dời từ …".
--   • Xin dời hạn việc (đã qua duyệt): việc mới mang dấu "↔ " ở tên, việc cũ ghi chú "↔ Dời hạn sang …".
alter table public.roadshow add column if not exists moved_from text;
alter table public.roadshow add column if not exists moved_at timestamptz;
alter table public.roadshow add column if not exists moved_by text;

create or replace function public._rs_do_move(p_id bigint, p_new_date date, p_new_time text, p_actor text) returns public.roadshow
language plpgsql security definer set search_path = '' as $$
declare r public.roadshow;
begin
  select * into r from public.roadshow where id = p_id for update;
  if r.id is null then raise exception 'Không tìm thấy lượt Roadshow.'; end if;
  if cardinality(r.photos) >= 3 then raise exception 'Lượt đã nộp báo cáo, không dời được.'; end if;
  if not public.rs_valid_time(p_new_time) then raise exception 'Giờ không hợp lệ (sáng 6h–10h30, chiều 15h–18h, cách 30 phút).'; end if;
  if p_new_date < public.vn_today() or (p_new_date = public.vn_today() and p_new_time < public.vn_hm()) then raise exception 'Khung giờ mới đã qua.'; end if;
  if exists (select 1 from public.roadshow where rs_date = p_new_date and staff_id = r.staff_id and rs_time = p_new_time) then raise exception 'Đã có lượt ở khung giờ mới.'; end if;
  update public.roadshow set rs_date = p_new_date, rs_time = p_new_time,
         moved_from = coalesce(moved_from, r.rs_time || ' ' || to_char(r.rs_date, 'DD/MM')), moved_at = now(), moved_by = p_actor
   where id = r.id returning * into r;
  insert into public.audit_log(actor, action, target, details) values (p_actor, 'RS_MOVE', r.staff_id, jsonb_build_object('to', p_new_date || ' ' || p_new_time, 'from', r.moved_from));
  return r;
end $$;

create or replace function public.rs_move(p_staff text, p_date date, p_time text, p_new_date date, p_new_time text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; v_name text;
begin
  m := public._member_for_staff(p_staff);
  select * into r from public.roadshow where rs_date = p_date and staff_id = p_staff and rs_time = p_time;
  if r.id is null then raise exception 'Không tìm thấy lượt Roadshow.'; end if;
  if cardinality(r.photos) >= 3 then raise exception 'Lượt đã nộp báo cáo, không dời được.'; end if;
  if not public.rs_valid_time(p_new_time) then raise exception 'Giờ không hợp lệ (sáng 6h–10h30, chiều 15h–18h, cách 30 phút).'; end if;
  if p_new_date < public.vn_today() or (p_new_date = public.vn_today() and p_new_time < public.vn_hm()) then raise exception 'Khung giờ mới đã qua.'; end if;
  if exists (select 1 from public.roadshow where rs_date = p_new_date and staff_id = p_staff and rs_time = p_new_time) then raise exception 'Đã có lượt ở khung giờ mới.'; end if;
  if m.role in ('owner', 'manager') then
    perform public._rs_do_move(r.id, p_new_date, p_new_time, m.email);
    return jsonb_build_object('status', 'success', 'message', format('Đã dời Roadshow sang %s ngày %s', p_new_time, to_char(p_new_date, 'DD/MM')));
  end if;
  -- NV: gửi yêu cầu cho QL duyệt (1 lượt chỉ 1 yêu cầu đang chờ; gửi lại = thay yêu cầu cũ)
  select name into v_name from public.staff where id = p_staff;
  insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision)
  values ('rsmove:' || r.id, 'rs_move', p_staff, 'Xin dời Roadshow',
          format('Từ %s %s sang %s %s', p_time, to_char(p_date, 'DD/MM'), p_new_time, to_char(p_new_date, 'DD/MM')),
          jsonb_build_object('rs_id', r.id, 'name', v_name, 'from_date', p_date, 'from_time', p_time, 'to_date', p_new_date, 'to_time', p_new_time), true)
  on conflict (key) do update set detail = excluded.detail, data = excluded.data, status = 'open', decided_at = null, decided_by = null,
         note = '', digest_at = null, alerted_at = null, created_at = now(), updated_at = now();
  return jsonb_build_object('status', 'success', 'pending', true,
    'message', format('Đã gửi quản lý duyệt dời Roadshow sang %s ngày %s — chờ duyệt, lịch cũ giữ nguyên', p_new_time, to_char(p_new_date, 'DD/MM')));
end $$;

-- QL quyết (thêm rs_move; dời hạn việc có dấu ↔)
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
    elsif p_action = 'reject' and it.kind = 'shot_check' and j.id is not null then
      v_due := coalesce(p_due, now() + interval '2 hours');
      update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = v_due,
             pushed_at = null, reminded_at = null, remind5_at = null, overdue_at = null, nag_at = null, escalated_at = null,
             note = left('QL yêu cầu nộp lại: ảnh chưa đúng ảnh chụp màn hình báo cáo' || case when coalesce(p_note, '') <> '' then ' (' || p_note || ')' else '' end, 1000), updated_at = now()
       where status = 'done' and not excused and (id = j.id or (j.group_key is not null and group_key = j.group_key and done_staff is not distinct from j.done_staff));
      v_msg := 'Ảnh báo cáo "' || j.title || '" chưa đúng ảnh chụp màn hình — nộp lại trước ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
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

-- NV xem được yêu cầu của mình (dời hạn, miễn, dời Roadshow) để biết đang chờ / đã duyệt
drop policy if exists agent_items_read on public.agent_items;
create policy agent_items_read on public.agent_items for select to authenticated
  using (public.is_member() and (
    (public.is_manager() and (staff_id is null or public.can_see_staff(staff_id)))
    or (staff_id = (public.app_member()).staff_id and kind in ('req_delay', 'req_excuse', 'rs_move'))));

revoke execute on function public._rs_do_move(bigint, date, text, text) from public, anon, authenticated;
revoke execute on function public.rs_move(text, date, text, date, text), public.agent_decide(bigint[], text, timestamptz, text) from public, anon;
grant execute on function public.rs_move(text, date, text, date, text), public.agent_decide(bigint[], text, timestamptz, text) to authenticated;
