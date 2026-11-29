-- D33 (29/11/2026, chủ quản chốt):
--  1. Roadshow cả siêu thị không trùng: mọi lượt cách nhau ≥ RS_GAP_MIN (45) phút; khung giờ bước 15 phút. Áp cho NV đăng ký, QL đăng ký 1 người,
--     NV xin dời và lúc QL duyệt dời (trùng → báo rõ ai đang chạy giờ nào để sắp xếp lại). QL xếp nhiều người CÙNG 1 khung (chạy nhóm) vẫn được.
--  2. Việc lặp lại tự chia trong ca: hạn ít nhất RT_MIN_AFTER_START (60) phút sau giờ vào ca của NV (việc cả ca vẫn chung nhóm).
--  3. Roadshow + tờ rơi thành thẻ việc (jobs.src): hiện ở Hôm nay, được nhắc trước / quá hạn, tính vào Thống kê; nộp ở trang cũ là thẻ tự xong.
--     (Vệ sinh theo lịch đăng ký đã là việc lặp lại "Nhân sự đk lịch vệ sinh".)
insert into public.settings(key, value) values ('RS_GAP_MIN', '45'::jsonb), ('RT_MIN_AFTER_START', '60'::jsonb), ('RS_REPORT_AFTER_MIN', '60'::jsonb)
on conflict (key) do nothing;

create or replace function public.rs_valid_time(t text) returns boolean
language sql immutable set search_path = '' as $$
  select t ~ '^\d{2}:(00|15|30|45)$' and ((t >= '06:00' and t <= '10:30') or (t >= '15:00' and t <= '18:00'))
$$;

-- Lượt khác (cả siêu thị) cách giờ p_time dưới RS_GAP_MIN phút → trả "Tên HH:MM"; không có → null. p_same: bỏ qua lượt CÙNG giờ (QL xếp nhóm)
create or replace function public._rs_conflict(p_date date, p_time text, p_except bigint default null, p_same boolean default false) returns text
language sql stable security definer set search_path = '' as $$
  select st.name || ' ' || r.rs_time from public.roadshow r join public.staff st on st.id = r.staff_id
   where r.rs_date = p_date and r.id is distinct from p_except and (not p_same or r.rs_time <> p_time)
     and abs(extract(epoch from (p_time::time - r.rs_time::time)) / 60) < public.setting_num('RS_GAP_MIN', 45)
   order by abs(extract(epoch from (p_time::time - r.rs_time::time))) limit 1
$$;
create or replace function public._rs_gap_err(p_who text) returns text
language sql stable set search_path = '' as $$
  select format('Trùng lịch Roadshow: %s đã đăng ký — các lượt phải cách nhau ít nhất %s phút, chọn giờ khác.', p_who, public.setting_num('RS_GAP_MIN', 45)::int)
$$;

create or replace function public.rs_register(p_staff text, p_date date, p_time text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_c text;
begin
  m := public._member_for_staff(p_staff);
  if not public.rs_valid_time(p_time) then raise exception 'Giờ không hợp lệ (sáng 6h–10h30, chiều 15h–18h, bước 15 phút).'; end if;
  if p_date < public.vn_today() then raise exception 'Không thể đăng ký ngày đã qua.'; end if;
  if p_date = public.vn_today() and p_time < public.vn_hm() then raise exception 'Khung giờ % hôm nay đã qua.', p_time; end if;
  if exists (select 1 from public.roadshow where rs_date = p_date and staff_id = p_staff and rs_time = p_time) then raise exception 'Đã đăng ký khung giờ này rồi.'; end if;
  v_c := public._rs_conflict(p_date, p_time);
  if v_c is not null then raise exception '%', public._rs_gap_err(v_c); end if;
  insert into public.roadshow(rs_date, staff_id, rs_time, reg_time, source, created_by) values (p_date, p_staff, p_time, public.vn_hm(), 'NV', m.email);
  return jsonb_build_object('status', 'success', 'message', format('Đã đăng ký Roadshow %s ngày %s', p_time, to_char(p_date, 'DD/MM')));
end $$;

create or replace function public.rs_assign(p_date date, p_time text, p_staffs text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; s text; n int := 0; skipped int := 0; v_c text;
begin
  m := public._manager_scope(null, null);
  if not public.rs_valid_time(p_time) then raise exception 'Giờ không hợp lệ.'; end if;
  v_c := public._rs_conflict(p_date, p_time, null, true);   -- nhóm cùng giờ được, khác giờ phải cách ≥ 45 phút
  if v_c is not null then raise exception '%', public._rs_gap_err(v_c); end if;
  foreach s in array coalesce(p_staffs, '{}') loop
    if not public.can_see_staff(s) then continue; end if;
    if exists (select 1 from public.roadshow where rs_date = p_date and staff_id = s and rs_time = p_time) then skipped := skipped + 1; continue; end if;
    insert into public.roadshow(rs_date, staff_id, rs_time, reg_time, source, created_by) values (p_date, s, p_time, public.vn_hm(), 'QL', m.email);
    n := n + 1;
  end loop;
  return jsonb_build_object('status', 'success', 'message', format('Đã xếp lịch %s người%s', n, case when skipped > 0 then format(' (%s người đã có sẵn)', skipped) else '' end));
end $$;

create or replace function public._rs_do_move(p_id bigint, p_new_date date, p_new_time text, p_actor text) returns public.roadshow
language plpgsql security definer set search_path = '' as $$
declare r public.roadshow; v_c text;
begin
  select * into r from public.roadshow where id = p_id for update;
  if r.id is null then raise exception 'Không tìm thấy lượt Roadshow.'; end if;
  if cardinality(r.photos) >= 3 then raise exception 'Lượt đã nộp báo cáo, không dời được.'; end if;
  if not public.rs_valid_time(p_new_time) then raise exception 'Giờ không hợp lệ (sáng 6h–10h30, chiều 15h–18h, bước 15 phút).'; end if;
  if p_new_date < public.vn_today() or (p_new_date = public.vn_today() and p_new_time < public.vn_hm()) then raise exception 'Khung giờ mới đã qua.'; end if;
  if exists (select 1 from public.roadshow where rs_date = p_new_date and staff_id = r.staff_id and rs_time = p_new_time) then raise exception 'Đã có lượt ở khung giờ mới.'; end if;
  v_c := public._rs_conflict(p_new_date, p_new_time, r.id);
  if v_c is not null then raise exception '%', public._rs_gap_err(v_c); end if;
  update public.roadshow set rs_date = p_new_date, rs_time = p_new_time,
         moved_from = coalesce(moved_from, r.rs_time || ' ' || to_char(r.rs_date, 'DD/MM')), moved_at = now(), moved_by = p_actor
   where id = r.id returning * into r;
  insert into public.audit_log(actor, action, target, details) values (p_actor, 'RS_MOVE', r.staff_id, jsonb_build_object('to', p_new_date || ' ' || p_new_time, 'from', r.moved_from));
  return r;
end $$;

create or replace function public.rs_move(p_staff text, p_date date, p_time text, p_new_date date, p_new_time text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; v_name text; v_c text;
begin
  m := public._member_for_staff(p_staff);
  select * into r from public.roadshow where rs_date = p_date and staff_id = p_staff and rs_time = p_time;
  if r.id is null then raise exception 'Không tìm thấy lượt Roadshow.'; end if;
  if cardinality(r.photos) >= 3 then raise exception 'Lượt đã nộp báo cáo, không dời được.'; end if;
  if not public.rs_valid_time(p_new_time) then raise exception 'Giờ không hợp lệ (sáng 6h–10h30, chiều 15h–18h, bước 15 phút).'; end if;
  if p_new_date < public.vn_today() or (p_new_date = public.vn_today() and p_new_time < public.vn_hm()) then raise exception 'Khung giờ mới đã qua.'; end if;
  if exists (select 1 from public.roadshow where rs_date = p_new_date and staff_id = p_staff and rs_time = p_new_time) then raise exception 'Đã có lượt ở khung giờ mới.'; end if;
  v_c := public._rs_conflict(p_new_date, p_new_time, r.id);
  if v_c is not null then raise exception '%', public._rs_gap_err(v_c); end if;
  if m.role in ('owner', 'manager') then
    perform public._rs_do_move(r.id, p_new_date, p_new_time, m.email);
    return jsonb_build_object('status', 'success', 'message', format('Đã dời Roadshow sang %s ngày %s', p_new_time, to_char(p_new_date, 'DD/MM')));
  end if;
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

-- ---------- 2. đầu khối ca liền chứa ca p_slot ----------
create or replace function public._rt_block_start(p_slots int[], p_slot int) returns text
language plpgsql stable security definer set search_path = '' as $$
declare b int := p_slot;
begin
  if p_slot is null or not (p_slot = any(coalesce(p_slots, '{}'))) then return null; end if;
  while (b - 1) = any(p_slots) loop b := b - 1; end loop;
  return nullif(public._rt_slot_hm(b, false), '');
end $$;

-- ---------- 3. Roadshow / tờ rơi → thẻ việc ----------
alter table public.jobs add column if not exists src text;
create unique index if not exists jobs_src_uniq on public.jobs(src) where src is not null;
insert into public.job_types(name, icon, sort, tg) values ('Roadshow', '🏃', 30, true), ('Tờ rơi', '📄', 31, true) on conflict (name) do nothing;

create or replace function public._rs_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.roadshow; v_due timestamptz; v_type bigint; v_done boolean;
begin
  if tg_op = 'DELETE' then delete from public.jobs where src = 'rs:' || old.id and status = 'todo'; return old; end if;
  r := new;
  select id into v_type from public.job_types where name = 'Roadshow';
  v_due := public._vn_ts(r.rs_date, r.rs_time) + (public.setting_num('RS_REPORT_AFTER_MIN', 60)::int * interval '1 minute');
  v_done := cardinality(r.photos) >= 3;
  insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by, pushed_at, status, done_at, done_by, done_staff, late_min)
  values (v_type, 'Roadshow ' || r.rs_time, '📷 Báo cáo: chạy Roadshow ≥ ' || public.setting_num('RS_MIN_KM', 5) || ' km, ≥ ' || public.setting_num('RS_MIN_MIN', 30)
          || ' phút, 3–6 ảnh — nộp ở ☰ Thêm → 🗂️ CV → 🏃 Roadshow' || case when r.moved_from is not null then E'\n📝 ↔ Đã dời từ ' || r.moved_from else '' end,
          r.staff_id, v_due, 'none', 0, 6, 'rs:' || r.id, 'roadshow', case when r.source = 'NV' then now() end,
          case when v_done then 'done' else 'todo' end, case when v_done then now() end, case when v_done then 'roadshow' end, case when v_done then r.staff_id end,
          case when v_done then greatest(0, floor(extract(epoch from (now() - v_due)) / 60))::int else 0 end)
  on conflict (src) where src is not null do update set
    title = excluded.title, detail = excluded.detail, staff_id = excluded.staff_id,
    due_at = case when public.jobs.status = 'todo' then excluded.due_at else public.jobs.due_at end,
    status = case when v_done then 'done' when public.jobs.status = 'done' and public.jobs.done_by = 'roadshow' then 'todo' else public.jobs.status end,
    done_at = case when v_done then coalesce(public.jobs.done_at, now()) when public.jobs.done_by = 'roadshow' then null else public.jobs.done_at end,
    done_by = case when v_done then coalesce(public.jobs.done_by, 'roadshow') when public.jobs.done_by = 'roadshow' then null else public.jobs.done_by end,
    done_staff = case when v_done then r.staff_id else public.jobs.done_staff end,
    late_min = case when v_done and public.jobs.status <> 'done' then greatest(0, floor(extract(epoch from (now() - public.jobs.due_at)) / 60))::int else public.jobs.late_min end,
    updated_at = now();
  return new;
end $$;
drop trigger if exists roadshow_job_sync on public.roadshow;
create trigger roadshow_job_sync after insert or update or delete on public.roadshow for each row execute function public._rs_job_sync();

create or replace function public._fl_job_sync_one(p_assign bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.flyer_assign; t public.flyer_tasks; v_due timestamptz; v_type bigint; v_done boolean;
begin
  select * into a from public.flyer_assign where id = p_assign;
  if a.id is null then return; end if;
  select * into t from public.flyer_tasks where id = a.task_id;
  if t.id is null then return; end if;
  select id into v_type from public.job_types where name = 'Tờ rơi';
  v_due := public._vn_ts(t.due_date, coalesce(nullif(t.due_hm, ''), '20:00'));
  v_done := a.done_at is not null and cardinality(a.photos) >= 1;
  insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by, status, done_at, done_by, done_staff, late_min)
  values (v_type, 'Phát tờ rơi: ' || t.route_name, '📷 Báo cáo: phát ' || coalesce(nullif(a.qty, 0), t.qty) || ' tờ tuyến ' || t.route_name
          || case when t.map_url <> '' then E'\n📝 Bản đồ: ' || t.map_url else '' end || E'\n📝 Nộp ảnh chụp màn hình album ở ☰ Thêm → 🗂️ CV → 📄 Tờ rơi',
          a.staff_id, v_due, 'none', 0, 6, 'fl:' || a.id, 'flyer',
          case when v_done then 'done' else 'todo' end, case when v_done then a.done_at end, case when v_done then 'flyer' end, case when v_done then a.staff_id end,
          case when v_done then greatest(0, floor(extract(epoch from (a.done_at - v_due)) / 60))::int else 0 end)
  on conflict (src) where src is not null do update set
    title = excluded.title, detail = excluded.detail, staff_id = excluded.staff_id,
    due_at = case when public.jobs.status = 'todo' then excluded.due_at else public.jobs.due_at end,
    status = case when v_done then 'done' when public.jobs.status = 'done' and public.jobs.done_by = 'flyer' then 'todo' else public.jobs.status end,
    done_at = case when v_done then a.done_at when public.jobs.done_by = 'flyer' then null else public.jobs.done_at end,
    done_by = case when v_done then 'flyer' when public.jobs.done_by = 'flyer' then null else public.jobs.done_by end,
    done_staff = case when v_done then a.staff_id else public.jobs.done_staff end,
    late_min = case when v_done then greatest(0, floor(extract(epoch from (a.done_at - public.jobs.due_at)) / 60))::int else public.jobs.late_min end,
    updated_at = now();
end $$;
create or replace function public._fl_assign_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then delete from public.jobs where src = 'fl:' || old.id and status = 'todo'; return old; end if;
  perform public._fl_job_sync_one(new.id); return new;
end $$;
create or replace function public._fl_task_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a bigint;
begin
  for a in select id from public.flyer_assign where task_id = new.id loop perform public._fl_job_sync_one(a); end loop;
  return new;
end $$;
drop trigger if exists flyer_assign_job_sync on public.flyer_assign;
create trigger flyer_assign_job_sync after insert or update or delete on public.flyer_assign for each row execute function public._fl_assign_sync();
drop trigger if exists flyer_task_job_sync on public.flyer_tasks;
create trigger flyer_task_job_sync after update of due_date, due_hm, route_name, qty, map_url on public.flyer_tasks for each row execute function public._fl_task_sync();

-- Tạo thẻ cho lịch đang có (Roadshow từ hôm nay, tờ rơi chưa quá hạn)
update public.roadshow set rs_time = rs_time where rs_date >= public.vn_today();
do $$ declare a bigint; begin
  for a in select fa.id from public.flyer_assign fa join public.flyer_tasks t on t.id = fa.task_id where t.due_date >= public.vn_today() loop perform public._fl_job_sync_one(a); end loop;
end $$;

-- ---------- 2. rt_generate: hạn ≥ 60 phút sau giờ vào ca ----------
create or replace function public.rt_generate(p_date date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d0 date := coalesce(p_date, public.vn_today()); t public.job_templates; r jsonb; dd date; tm jsonb; v_ti int; st record;
  v_due timestamptz; v_start timestamptz; v_lock timestamptz; v_ev timestamptz; v_eom date; v_hm text; v_slot int; v_ok boolean; v_gk text;
  v_keys text[] := '{}'; v_groups text[] := '{}'; n_new int := 0; n_del int := 0; v_detail text; v_stores text[]; v_who text; v_kind text;
  v_id bigint; v_isnew boolean; v_proof text; v_list text[]; v_pmin int; v_pen int; v_info boolean; v_ids text[];
  v_min_after int := coalesce(public.setting_num('RT_MIN_AFTER_START', 60), 0)::int; v_bs text; v_due0 timestamptz;
begin
  for t in select * from public.job_templates where active order by row_no loop
    r := t.rule; v_who := coalesce(r ->> 'who', 'at'); v_kind := coalesce(r ->> 'kind', 'group');
    v_stores := array(select jsonb_array_elements_text(coalesce(r -> 'stores', '[]'::jsonb)));
    v_ids := array(select jsonb_array_elements_text(coalesce(r -> 'staff_ids', '[]'::jsonb)));
    v_detail := coalesce(r ->> 'detail', '');
    v_proof := coalesce(nullif(r ->> 'proof', ''), case when coalesce((r ->> 'links_min')::int, 0) > 0 and coalesce((r ->> 'photo_min')::int, 0) = 0 then 'none' else 'photo' end);
    v_list := array(select jsonb_array_elements_text(coalesce(r -> 'checklist', '[]'::jsonb)));
    if v_proof = 'check' and cardinality(v_list) = 0 then v_proof := 'photo'; end if;
    v_pmin := case when v_proof = 'none' then 0 else least(10, greatest(0, coalesce((r ->> 'photo_min')::int, 1))) end;
    v_pen := greatest(0, coalesce((r ->> 'pen_late')::int, 0));
    v_info := coalesce((r ->> 'info')::boolean, false);
    for dd in select generate_series(d0, d0 + coalesce((r ->> 'early_days')::int, 0), interval '1 day')::date loop
      v_eom := (date_trunc('month', dd) + interval '1 month - 1 day')::date;
      if jsonb_typeof(r -> 'days') = 'array' and not ((r -> 'days') @> to_jsonb(extract(dow from dd)::int)) then continue; end if;
      if jsonb_typeof(r -> 'dom') = 'array' and not ((r -> 'dom') @> to_jsonb(extract(day from dd)::int) or ((r -> 'dom') @> '-1'::jsonb and dd = v_eom)) then continue; end if;
      if coalesce(r ->> 'once', '') <> '' and dd <> (r ->> 'once')::date then continue; end if;
      if jsonb_typeof(r -> 'skip') = 'array' and ((r -> 'skip') ? to_char(dd, 'MM-DD') or (r -> 'skip') ? to_char(dd, 'YYYY-MM-DD')) then continue; end if;
      for tm, v_ti in select x.e, x.o::int from jsonb_array_elements(coalesce(r -> 'times', '[]'::jsonb)) with ordinality x(e, o) loop
        v_hm := tm ->> 'hm';
        v_slot := case when v_who = 'slots' then (tm ->> 'slot')::int when v_who in ('at', 'rotate') and v_hm is not null then public._rt_slot_at(v_hm) end;
        for st in
          select s.id, s.dept, public._rt_store(s.dept) store, sh.slots, sh.staff_id is not null has_row,
                 exists (select 1 from public.shifts x where x.staff_id = s.id and x.d between dd - 6 and dd + 6) has_any
            from public.staff s left join public.shifts sh on sh.staff_id = s.id and sh.d = dd
           where not s.hidden and public._rt_store(s.dept) = any(v_stores)
        loop
          v_ok := case
            when v_who in ('slots', 'at') then v_slot is not null and coalesce(st.slots, '{}') @> array[v_slot]
            -- chia lượt: người trong ca lúc đó (cùng siêu thị) xếp theo mã NV, mỗi mốc giờ lần lượt 1 người (đổi vòng theo ngày)
            when v_who = 'rotate' then v_slot is not null and coalesce(st.slots, '{}') @> array[v_slot] and st.id = (
              select c.id from (select s2.id, (row_number() over (order by s2.id))::int - 1 rn, (count(*) over ())::int cnt
                                  from public.staff s2 join public.shifts h2 on h2.staff_id = s2.id and h2.d = dd
                                 where not s2.hidden and public._rt_store(s2.dept) = st.store and coalesce(h2.slots, '{}') @> array[v_slot]) c
               where c.rn = (extract(doy from dd)::int + v_ti - 1) % c.cnt)
            when v_who = 'staff' then st.id = any(v_ids)
            when v_who = 'cleaning' then exists (select 1 from public.cleaning c where c.staff_id = st.id and c.clean_date = dd)
            when v_who = 'all' then not coalesce((r ->> 'need_shift')::boolean, false) or cardinality(coalesce(st.slots, '{}')) > 0 or (not st.has_row and not st.has_any)
            else false end;
          continue when not v_ok;
          if r -> 'shift_end' is not null and jsonb_typeof(r -> 'shift_end') = 'object' then
            v_due := case when cardinality(coalesce(st.slots, '{}')) > 0
                          then public._vn_ts(dd, public._rt_slot_hm((select max(x) from unnest(st.slots) x), true)) - ((r -> 'shift_end' ->> 'minus')::int * interval '1 minute')
                          else public._vn_ts(dd, coalesce(r -> 'shift_end' ->> 'fallback', '17:00')) end;
          else
            continue when v_hm is null;
            v_due := public._vn_ts(dd, v_hm);
          end if;
          v_due0 := v_due;
          -- D33: hạn ít nhất RT_MIN_AFTER_START phút (mặc định 60) sau giờ vào ca của NV (đầu khối ca liền chứa giờ hạn)
          if v_min_after > 0 and v_hm is not null and cardinality(coalesce(st.slots, '{}')) > 0 then
            v_bs := public._rt_block_start(st.slots, public._rt_slot_at(v_hm));
            if v_bs is not null and v_due < public._vn_ts(dd, v_bs) + v_min_after * interval '1 minute' then
              v_due := public._vn_ts(dd, v_bs) + v_min_after * interval '1 minute';
            end if;
          end if;
          -- mở nộp
          v_start := case when r -> 'open' ->> 'before' is not null then v_due - ((r -> 'open' ->> 'before')::int * interval '1 minute')
                          when r -> 'open' ->> 'fixed' is not null then public._vn_ts(dd, r -> 'open' ->> 'fixed')
                          when r -> 'open' ->> 'days' is not null then public._vn_ts(dd - (r -> 'open' ->> 'days')::int, '00:00')
                          when tm ->> 'start' is not null then public._vn_ts(dd, tm ->> 'start') end;
          if v_start >= v_due then v_start := null; end if;
          -- khoá nộp
          v_lock := case when r -> 'late' ->> 'after' is not null then v_due + ((r -> 'late' ->> 'after')::int * interval '1 minute')
                         when coalesce((r -> 'late' ->> 'eod')::boolean, false) then greatest(v_due, public._vn_ts(dd, '23:59')) end;
          -- giờ diễn ra
          v_ev := case when r -> 'event' ->> 'hm' is not null then public._vn_ts(
                    case coalesce(r -> 'event' ->> 'day', 'same') when 'same' then dd when 'last' then v_eom
                         else least(v_eom, date_trunc('month', dd)::date + (greatest(1, (r -> 'event' ->> 'day')::int) - 1)) end,
                    r -> 'event' ->> 'hm') end;
          if v_due <= now() then v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_due); continue; end if;
          v_id := null; v_isnew := false;
          v_gk := case when v_kind = 'group' then format('%s|%s|%s|%s', t.id, dd, to_char(v_due0 at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'), st.store) end;
          insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss, template_id, group_key,
                                  links_min, start_at, lock_at, info, event_at, pushed_at, created_by)
          values (t.type_id, t.title, v_detail, st.id, v_due, v_proof, v_pmin, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6))),
                  case when v_proof = 'check' then v_list else '{}' end, v_pen, case when v_lock is not null then v_pen else 0 end, t.id, v_gk,
                  greatest(0, coalesce((r ->> 'links_min')::int, 0)), v_start, v_lock, v_info, v_ev, now(), 'lap-lai')
          on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                  links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                  photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = excluded.pen_late, pen_miss = excluded.pen_miss,
                  lock_at = excluded.lock_at, info = excluded.info, event_at = excluded.event_at
            where public.jobs.status = 'todo'
          returning id, (xmax = 0) into v_id, v_isnew;
          if v_id is not null and v_isnew then n_new := n_new + 1; end if;
          v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_due);
          if v_gk is not null then v_groups := v_groups || v_gk; end if;
        end loop;
      end loop;
    end loop;
  end loop;
  delete from public.jobs j
   where j.template_id is not null and j.created_by = 'lap-lai' and j.status = 'todo' and jsonb_array_length(j.photos) = 0
     and (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date between d0 and d0 + 7
     and not (format('%s|%s|%s', j.template_id, j.staff_id, j.due_at) = any(v_keys));
  get diagnostics n_del = row_count;
  update public.jobs j set group_staff = g.ids
    from (select group_key, array_agg(staff_id order by staff_id) ids from public.jobs where group_key = any(v_groups) group by group_key) g
   where j.group_key = g.group_key and j.group_staff is distinct from g.ids;
  return jsonb_build_object('status', 'success', 'new', n_new, 'removed', n_del, 'date', d0);
end $$;


-- ---------- 3. job_submit: thẻ Roadshow / tờ rơi nộp ở trang cũ ----------
create or replace function public.job_submit(p_id bigint, p_photos jsonb, p_checks integer[], p_note text, p_links text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; j public.jobs; v_late int; v_pen int := 0; v_n int; v_photos jsonb := coalesce(p_photos, '[]'::jsonb);
  v_links text[] := array(select btrim(x) from unnest(coalesce(p_links, '{}')) x where btrim(x) ~* '^https?://\S+$'); v_name text; v_sib int := 0;
begin
  m := public._require_member();
  select * into j from public.jobs where id = p_id for update;
  if j.id is null or not public.can_see_staff(j.staff_id) then raise exception 'Không tìm thấy việc.'; end if;
  if m.role = 'employee' and m.staff_id is distinct from j.staff_id then raise exception 'Đây không phải việc của bạn.'; end if;
  if j.src is not null and j.status <> 'done' then
    raise exception 'Việc này nộp ở trang %: ☰ Thêm → 🗂️ CV → %.', case when j.src like 'rs:%' then 'Roadshow' else 'Tờ rơi' end, case when j.src like 'rs:%' then '🏃 Roadshow' else '📄 Tờ rơi' end;
  end if;
  if j.status = 'missed' then raise exception 'Việc đã bỏ lỡ (quá hạn quá lâu). Nhờ quản lý mở lại nếu cần nộp.'; end if;
  if j.status = 'todo' and j.start_at is not null and now() < j.start_at then
    raise exception 'Chưa tới giờ nộp: mở nộp lúc %.', to_char(j.start_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
  end if;
  if j.status = 'todo' and j.lock_at is not null and now() > j.lock_at then
    raise exception 'Đã khoá nộp lúc % (quá hạn). Nhờ quản lý mở lại nếu cần nộp.', to_char(j.lock_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
  end if;
  if jsonb_typeof(v_photos) <> 'array' then raise exception 'Ảnh không hợp lệ.'; end if;
  v_n := jsonb_array_length(v_photos);
  if v_n > 10 then raise exception 'Tối đa 10 ảnh.'; end if;
  if j.proof in ('photo', 'check') and v_n < j.photo_min then raise exception 'Cần ít nhất % ảnh.', j.photo_min; end if;
  if j.links_min > 0 and cardinality(v_links) < j.links_min then raise exception 'Cần ít nhất % link (bắt đầu bằng http).', j.links_min; end if;
  if j.proof = 'check' and (select count(distinct x) from unnest(coalesce(p_checks, '{}'::int[])) x where x between 0 and cardinality(j.checklist) - 1) < cardinality(j.checklist) then
    raise exception 'Tick đủ các mục trong checklist.';
  end if;
  if j.status = 'done' then
    update public.jobs set photos = v_photos, links = v_links, checks = coalesce(p_checks, '{}'), note = left(coalesce(p_note, ''), 1000),
           done_staff = coalesce(done_staff, j.staff_id), updated_at = now() where id = p_id;
    return jsonb_build_object('status', 'success', 'message', 'Đã cập nhật');
  end if;
  v_late := greatest(0, floor(extract(epoch from (now() - j.due_at)) / 60))::int;
  if v_late > 0 and j.pen_late > 0 then
    v_pen := j.pen_late;
    perform public._job_star(j.staff_id, -v_pen, format('Việc nộp trễ %s: %s', public._mins_txt(v_late), j.title), j.id, 'he-thong');
  end if;
  update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, photos = v_photos, links = v_links, checks = coalesce(p_checks, '{}'),
         note = left(coalesce(p_note, ''), 1000), late_min = v_late, penalty = v_pen, updated_at = now()
   where id = p_id;
  if j.group_key is not null then
    select name into v_name from public.staff where id = j.staff_id;
    update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, late_min = v_late,
           note = left('Đã có ' || coalesce(v_name, j.staff_id) || ' nộp cho cả ca', 1000), updated_at = now()
     where group_key = j.group_key and id <> j.id and status = 'todo';
    get diagnostics v_sib = row_count;
  end if;
  return jsonb_build_object('status', 'success', 'late_min', v_late, 'penalty', v_pen, 'group_done', v_sib,
    'message', case when v_late > 0 then format('Đã nộp · trễ %s%s', public._mins_txt(v_late), case when v_pen > 0 then format(' · −%s⭐', v_pen) else '' end) else 'Đã nộp, cảm ơn bạn!' end
      || case when v_sib > 0 then format(' · xong cho cả ca (%s người)', v_sib + 1) else '' end);
end $$;


revoke execute on function public._rs_conflict(date, text, bigint, boolean), public._rs_gap_err(text), public._rs_do_move(bigint, date, text, text), public._rt_block_start(int[], int),
  public._rs_job_sync(), public._fl_job_sync_one(bigint), public._fl_assign_sync(), public._fl_task_sync(), public.rt_generate(date) from public, anon, authenticated;
grant execute on function public.rt_generate(date) to service_role;
revoke execute on function public.rs_register(text, date, text), public.rs_assign(date, text, text[]), public.rs_move(text, date, text, date, text),
  public.job_submit(bigint, jsonb, integer[], text, text[]) from public, anon;
grant execute on function public.rs_register(text, date, text), public.rs_assign(date, text, text[]), public.rs_move(text, date, text, date, text),
  public.job_submit(bigint, jsonb, integer[], text, text[]) to authenticated;