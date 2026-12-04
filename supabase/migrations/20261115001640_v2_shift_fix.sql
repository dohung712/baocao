-- D76 (04/12/2026, chủ quản chốt): sửa ca
--   • PG tự sửa lịch tuần sau trực tiếp tới 22:00 Chủ nhật hàng tuần; sau giờ đó (kể cả tuần đang chạy) thay đổi phải QL duyệt.
--   • NV đổi ca / thấy ca trong tool chưa đúng: nhập lại ca đúng → gửi 📥 Duyệt (agent_items kind shift_fix); QL duyệt mới đổi.
--   • Ngày đã sửa mang dấu ↔ (shifts.fixed_at). Đọc lại file lịch ca còn ghi ca cũ thì giữ ca đã duyệt; file đổi sang ca khác thì theo file.
alter table public.shifts add column if not exists fixed_at timestamptz;

create table if not exists public.shift_overrides (
  staff_id text not null references public.staff(id) on update cascade on delete cascade,
  d date not null,
  slots int[] not null default '{}',
  hours numeric not null default 0,
  was_slots int[] not null default '{}',   -- ca file ghi trước khi sửa
  by_email text,
  at timestamptz not null default now(),
  primary key (staff_id, d)
);
alter table public.shift_overrides enable row level security;
revoke all on public.shift_overrides from anon, authenticated;

create or replace function public._shift_keep_fix() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.shift_overrides;
begin
  if new.source in ('sua-ca', 'pg-tuan') then return new; end if;
  select * into o from public.shift_overrides where staff_id = new.staff_id and d = new.d;
  if o.staff_id is null then return new; end if;
  if new.slots = o.was_slots then new.slots := o.slots; new.hours := o.hours; new.fixed_at := o.at;
  else delete from public.shift_overrides where staff_id = new.staff_id and d = new.d;
  end if;
  return new;
end $$;
drop trigger if exists shift_keep_fix on public.shifts;
create trigger shift_keep_fix before insert on public.shifts for each row execute function public._shift_keep_fix();

-- hạn PG tự sửa lịch của 1 ngày: 22:00 Chủ nhật trước tuần chứa ngày đó
create or replace function public._pg_deadline(p_d date) returns timestamptz language sql immutable set search_path = '' as $$
  select ((date_trunc('week', p_d::timestamp)::date - 1)::timestamp + time '22:00') at time zone 'Asia/Ho_Chi_Minh'
$$;

-- kiểm tra + chuẩn hoá khung giờ 1 ngày của PG ([] = OFF)
create or replace function public._pg_day_ranges(p_d date, p_off boolean, p_ranges jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from int; v_to int; rg jsonb; a int; b int; v_prev int := -1; v_r jsonb := '[]'::jsonb;
begin
  if coalesce(p_off, false) then return v_r; end if;
  v_from := public._hm_min(coalesce((select value #>> '{}' from public.settings where key = 'PG_WEEK_FROM'), '07:30'));
  v_to := public._hm_min(coalesce((select value #>> '{}' from public.settings where key = 'PG_WEEK_TO'), '22:00'));
  for rg in select x from jsonb_array_elements(coalesce(p_ranges, '[]'::jsonb)) x order by public._hm_min(x ->> 0) loop
    a := public._hm_min(rg ->> 0); b := public._hm_min(rg ->> 1);
    if a is null or b is null or b <= a then raise exception 'Khung giờ % – % ngày % không hợp lệ.', rg ->> 0, rg ->> 1, to_char(p_d, 'DD/MM'); end if;
    if a < v_from or b > v_to then raise exception 'Giờ làm phải trong % – % (ngày %).', to_char(make_time(v_from / 60, v_from % 60, 0), 'HH24:MI'), to_char(make_time(v_to / 60, v_to % 60, 0), 'HH24:MI'), to_char(p_d, 'DD/MM'); end if;
    if a < v_prev then raise exception 'Các khung giờ ngày % bị chồng nhau.', to_char(p_d, 'DD/MM'); end if;
    v_prev := b;
    v_r := v_r || jsonb_build_array(jsonb_build_array(rg ->> 0, rg ->> 1));
  end loop;
  return v_r;
end $$;

-- chữ mô tả ca: ranges (PG) hoặc slots
create or replace function public._shift_txt(p_slots int[], p_ranges jsonb) returns text language sql immutable set search_path = '' as $$
  select case
    when p_ranges is not null then coalesce((select string_agg((x ->> 0) || '–' || (x ->> 1), ', ' order by x ->> 0) from jsonb_array_elements(p_ranges) x), 'OFF')
    when cardinality(coalesce(p_slots, '{}')) = 0 then 'OFF'
    else 'Ca ' || array_to_string(p_slots, ', ') end
$$;

-- ghi ca mới (PG: p_ranges; NV khác: p_slots). p_mark = đánh dấu ↔ đã sửa
create or replace function public._shift_apply(p_staff text, p_d date, p_slots int[], p_ranges jsonb, p_mark boolean, p_actor text)
returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare v_slots int[] := '{}'; v_hours numeric := 0; sl text; i int := 0; s0 int; s1 int; v_off boolean; old public.shifts;
begin
  if public._is_pg(p_staff) then
    v_off := jsonb_array_length(coalesce(p_ranges, '[]'::jsonb)) = 0;
    select coalesce(sum(public._hm_min(x ->> 1) - public._hm_min(x ->> 0)), 0) / 60.0 into v_hours from jsonb_array_elements(coalesce(p_ranges, '[]'::jsonb)) x;
    for sl in select jsonb_array_elements_text(coalesce((select value from public.settings where key = 'SHIFT_SLOTS'), '[]'::jsonb)) loop
      i := i + 1;
      s0 := public._hm_min(split_part(sl, '-', 1)); s1 := public._hm_min(split_part(sl, '-', 2));
      if s0 is not null and s1 is not null and not v_off and (
        select coalesce(sum(greatest(0, least(s1, public._hm_min(x ->> 1)) - greatest(s0, public._hm_min(x ->> 0)))), 0) from jsonb_array_elements(p_ranges) x) >= least(30, s1 - s0) then
        v_slots := v_slots || i;
      end if;
    end loop;
    insert into public.pg_schedule(staff_id, d, off, ranges, late, updated_at, updated_by)
    values (p_staff, p_d, v_off, coalesce(p_ranges, '[]'::jsonb), p_mark, now(), p_actor)
    on conflict (staff_id, d) do update set off = excluded.off, ranges = excluded.ranges, late = public.pg_schedule.late or excluded.late, updated_at = now(), updated_by = excluded.updated_by;
    insert into public.shifts(staff_id, d, slots, hours, source, pos, private, updated_at, fixed_at)
    values (p_staff, p_d, v_slots, round(v_hours, 2), 'pg-tuan', 'PG', false, now(), case when p_mark then now() end)
    on conflict (staff_id, d) do update set slots = excluded.slots, hours = excluded.hours, source = excluded.source, pos = excluded.pos, private = false, updated_at = now(), fixed_at = excluded.fixed_at;
    return;
  end if;
  v_slots := coalesce(p_slots, '{}');
  for sl in select jsonb_array_elements_text(coalesce((select value from public.settings where key = 'SHIFT_SLOTS'), '[]'::jsonb)) loop
    i := i + 1;
    s0 := public._hm_min(split_part(sl, '-', 1)); s1 := public._hm_min(split_part(sl, '-', 2));
    if i = any(v_slots) and s0 is not null and s1 is not null then v_hours := v_hours + (s1 - s0) / 60.0; end if;
  end loop;
  select * into old from public.shifts where staff_id = p_staff and d = p_d;
  if old.staff_id is not null then
    insert into public.shift_overrides(staff_id, d, slots, hours, was_slots, by_email, at)
    values (p_staff, p_d, v_slots, round(v_hours, 2), old.slots, p_actor, now())
    on conflict (staff_id, d) do update set slots = excluded.slots, hours = excluded.hours, by_email = excluded.by_email, at = now();   -- was_slots giữ ca file ban đầu
  else
    select * into old from public.shifts where staff_id = p_staff order by d desc limit 1;   -- lấy bộ phận / riêng tư của lần gần nhất
  end if;
  insert into public.shifts(staff_id, d, slots, hours, source, pos, private, updated_at, fixed_at)
  values (p_staff, p_d, v_slots, round(v_hours, 2), 'sua-ca', coalesce(old.pos, ''), coalesce(old.private, false), now(), now())
  on conflict (staff_id, d) do update set slots = excluded.slots, hours = excluded.hours, source = excluded.source, updated_at = now(), fixed_at = now();
end $$;

-- 1 ngày đổi ca: áp ngay (QL; PG còn trong hạn) hoặc gửi QL duyệt. Trả 'applied' | 'pending' | 'same'
create or replace function public._shift_change(p_m public.memberships, p_staff text, p_d date, p_slots int[], p_ranges jsonb, p_note text, p_mark boolean)
returns text language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare v_pg boolean := public._is_pg(p_staff); v_mgr boolean := p_m.role in ('owner', 'manager'); v_same boolean; v_old text; v_new text;
  s public.shifts; g public.pg_schedule; v_name text; v_dow text; v_key text := 'shiftfix:' || p_staff || ':' || p_d;
begin
  if v_pg then
    select * into g from public.pg_schedule where staff_id = p_staff and d = p_d;
    v_same := g.staff_id is not null and (case when g.off then '[]'::jsonb else g.ranges end) = p_ranges;
    v_old := case when g.staff_id is null then 'chưa điền' else public._shift_txt(null, case when g.off then '[]'::jsonb else g.ranges end) end;
    v_new := public._shift_txt(null, p_ranges);
  else
    select * into s from public.shifts where staff_id = p_staff and d = p_d;
    v_same := s.staff_id is not null and s.slots = p_slots;
    v_old := case when s.staff_id is null then 'chưa có lịch' else public._shift_txt(s.slots, null) end;
    v_new := public._shift_txt(p_slots, null);
  end if;
  if v_mgr or (v_pg and now() <= public._pg_deadline(p_d)) then
    if v_pg or not v_same then perform public._shift_apply(p_staff, p_d, p_slots, p_ranges, p_mark and not v_same, p_m.email); end if;
    update public.agent_items set status = 'done', note = 'Đã cập nhật trực tiếp', decided_at = now(), decided_by = p_m.email, updated_at = now() where key = v_key and status = 'open';
    return case when v_same then 'same' else 'applied' end;
  end if;
  if v_same then   -- gửi lại đúng ca đang có = rút yêu cầu đang chờ
    update public.agent_items set status = 'done', note = 'NV giữ ca cũ', decided_at = now(), decided_by = p_m.email, updated_at = now() where key = v_key and status = 'open';
    return 'same';
  end if;
  select name into v_name from public.staff where id = p_staff;
  v_dow := case extract(isodow from p_d)::int when 7 then 'CN' else 'T' || (extract(isodow from p_d)::int + 1) end;
  insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
  values (v_key, 'shift_fix', p_staff, 'Xin sửa ca ' || v_dow || ' ' || to_char(p_d, 'DD/MM'),
          left(format('%s %s: %s → %s', v_dow, to_char(p_d, 'DD/MM'), v_old, v_new) || case when coalesce(trim(p_note), '') <> '' then ' · ' || trim(p_note) else '' end, 500),
          jsonb_build_object('d', p_d, 'slots', to_jsonb(p_slots), 'ranges', p_ranges, 'name', v_name, 'old', v_old, 'new', v_new, 'note', left(coalesce(p_note, ''), 200)),
          true, p_d <= public.vn_today())
  on conflict (key) do update set title = excluded.title, detail = excluded.detail, data = excluded.data, urgent = excluded.urgent, status = 'open', decided_at = null, decided_by = null,
         note = '', digest_at = null, alerted_at = null, created_at = now(), updated_at = now();
  return 'pending';
end $$;

-- NV / QL sửa ca 1 hoặc nhiều ngày. p_days = [{d, off, slots:[1..6]}] (PG: {d, off, ranges:[[from,to]]})
create or replace function public.shift_fix(p_staff text, p_days jsonb, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; dy jsonb; v_d date; v_off boolean; v_slots int[]; v_r jsonb; res text; n_a int := 0; n_p int := 0; v_pg boolean;
begin
  m := public._member_for_staff(p_staff);
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 21 then raise exception 'Chọn từ 1 đến 21 ngày.'; end if;
  v_pg := public._is_pg(p_staff);
  for dy in select * from jsonb_array_elements(p_days) loop
    v_d := (dy ->> 'd')::date;
    if v_d is null or v_d < public.vn_today() - (case when m.role = 'employee' then 0 else 7 end) or v_d > public.vn_today() + 27 then raise exception 'Chỉ sửa được ca từ hôm nay đến 4 tuần tới.'; end if;
    v_off := coalesce((dy ->> 'off')::boolean, false);
    v_slots := null; v_r := null;
    if v_pg then
      v_r := public._pg_day_ranges(v_d, v_off, dy -> 'ranges');
      if not v_off and jsonb_array_length(v_r) = 0 then raise exception 'Ngày %: thêm khung giờ hoặc chọn OFF.', to_char(v_d, 'DD/MM'); end if;
    else
      v_slots := case when v_off then '{}'::int[] else array(select distinct e::int from jsonb_array_elements_text(coalesce(dy -> 'slots', '[]'::jsonb)) e where e ~ '^[1-6]$' order by 1) end;
      if not v_off and cardinality(v_slots) = 0 then raise exception 'Ngày %: chọn ca hoặc OFF.', to_char(v_d, 'DD/MM'); end if;
    end if;
    res := public._shift_change(m, p_staff, v_d, v_slots, v_r, p_note, true);
    if res = 'applied' then n_a := n_a + 1; elsif res = 'pending' then n_p := n_p + 1; end if;
  end loop;
  if n_a + n_p > 0 then insert into public.audit_log(actor, action, target, details) values (m.email, 'SHIFT_FIX', p_staff, jsonb_build_object('applied', n_a, 'pending', n_p)); end if;
  return jsonb_build_object('status', 'success', 'applied', n_a, 'pending', n_p, 'message',
    case when n_p > 0 then format('Đã gửi quản lý duyệt %s ngày — ca cũ giữ nguyên tới khi được duyệt', n_p) || case when n_a > 0 then format(' · %s ngày đã cập nhật', n_a) else '' end
         when n_a > 0 then format('Đã cập nhật ca %s ngày', n_a) else 'Ca bạn chọn giống ca đang có — không có gì thay đổi' end);
end $$;

-- Lịch PG tuần: hạn tự sửa 22:00 Chủ nhật; quá hạn → những ngày thay đổi gửi QL duyệt
create or replace function public.pg_week_save(p_staff text, p_week date, p_days jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; dy jsonb; v_d date; v_off boolean; v_r jsonb; res text; n int := 0; n_a int := 0; n_p int := 0; v_emp boolean; v_after boolean;
begin
  m := public._require_member();
  v_emp := m.role = 'employee';
  if v_emp and m.staff_id is distinct from p_staff then raise exception 'Chỉ điền được lịch của chính mình.'; end if;
  if not public.can_see_staff(p_staff) then raise exception 'Không tìm thấy nhân viên.'; end if;
  if not public._is_pg(p_staff) then raise exception 'Chỉ dùng cho nhân viên PG.'; end if;
  if extract(isodow from p_week) <> 1 then raise exception 'Tuần phải bắt đầu từ thứ 2.'; end if;
  if p_week < public.vn_today() - 6 or p_week > public.vn_today() + 21 then raise exception 'Chỉ điền lịch tuần này hoặc 3 tuần tới.'; end if;
  if jsonb_typeof(p_days) <> 'array' then raise exception 'Dữ liệu lịch không hợp lệ.'; end if;
  v_after := v_emp and now() > public._pg_deadline(p_week);
  for dy in select * from jsonb_array_elements(p_days) loop
    v_d := (dy ->> 'd')::date;
    if v_d < p_week or v_d > p_week + 6 then raise exception 'Ngày % không thuộc tuần.', v_d; end if;
    if v_after and v_d < public.vn_today() then continue; end if;   -- ngày đã qua giữ nguyên
    v_off := coalesce((dy ->> 'off')::boolean, false);
    v_r := public._pg_day_ranges(v_d, v_off, dy -> 'ranges');
    res := public._shift_change(m, p_staff, v_d, null, v_r, '', false);
    n := n + 1;
    if res = 'applied' then n_a := n_a + 1; elsif res = 'pending' then n_p := n_p + 1; end if;
  end loop;
  return jsonb_build_object('status', 'success', 'n', n, 'pending', n_p, 'late', v_after, 'message',
    case when not v_after then 'Đã lưu lịch tuần ' || to_char(p_week, 'DD/MM') || ' – ' || to_char(p_week + 6, 'DD/MM')
         when n_p > 0 then format('Đã quá hạn 22:00 Chủ nhật: gửi quản lý duyệt %s ngày đổi — ca cũ giữ nguyên tới khi được duyệt', n_p)
         else 'Lịch không có gì thay đổi' end);
end $$;

-- NV xem được yêu cầu của mình (thêm sửa ca)
drop policy if exists agent_items_read on public.agent_items;
create policy agent_items_read on public.agent_items for select to authenticated
  using (public.is_member() and (
    (public.is_manager() and (staff_id is null or public.can_see_staff(staff_id)))
    or (staff_id = (public.app_member()).staff_id and kind in ('req_delay', 'req_excuse', 'rs_move', 'shift_fix'))));

-- QL quyết (thêm shift_fix)
create or replace function public.agent_decide(p_ids bigint[], p_action text, p_due timestamptz default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it public.agent_items; j public.jobs; n int := 0; v_due timestamptz; v_notify jsonb := '[]'::jsonb; v_msg text; r public.roadshow;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được duyệt.'; end if;
  if p_action not in ('approve', 'close', 'reject', 'excuse') then raise exception 'Thao tác không hợp lệ.'; end if;
  for it in select * from public.agent_items where id = any(p_ids[1:200]) and status = 'open' for update loop
    if it.staff_id is not null and not public.can_see_staff(it.staff_id) then continue; end if;
    j := null;
    if it.job_id is not null then select * into j from public.jobs where id = it.job_id for update; end if;
    v_msg := null;
    if it.kind = 'shift_fix' then
      if p_action = 'approve' then
        perform public._shift_apply(it.staff_id, (it.data ->> 'd')::date,
          case when jsonb_typeof(it.data -> 'slots') = 'array' then array(select e::int from jsonb_array_elements_text(it.data -> 'slots') e) end,
          case when jsonb_typeof(it.data -> 'ranges') = 'array' then it.data -> 'ranges' end, true, m.email);
        v_msg := format('Đã duyệt sửa ca ↔ ngày %s: %s', to_char((it.data ->> 'd')::date, 'DD/MM'), it.data ->> 'new');
      elsif p_action = 'reject' then
        v_msg := format('Yêu cầu sửa ca ngày %s chưa được duyệt — giữ ca %s', to_char((it.data ->> 'd')::date, 'DD/MM'), it.data ->> 'old')
                 || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
      end if;
    elsif it.kind = 'rs_move' then
      if p_action = 'approve' then
        r := public._rs_do_move((it.data ->> 'rs_id')::bigint, (it.data ->> 'to_date')::date, it.data ->> 'to_time', m.email);
        v_msg := format('Đồng ý dời Roadshow sang %s ngày %s', r.rs_time, to_char(r.rs_date, 'DD/MM'));
      elsif p_action = 'reject' then
        v_msg := format('Yêu cầu dời Roadshow %s %s chưa được duyệt — giữ lịch cũ', it.data ->> 'from_time', to_char((it.data ->> 'from_date')::date, 'DD/MM'))
                 || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
      end if;
    elsif p_action = 'excuse' and j.id is not null then
      -- D61: QL miễn thẳng việc trễ / bỏ lỡ (không cần NV xin miễn), hoàn sao đã trừ
      if public._job_excuse(j, m.email, coalesce(nullif(trim(p_note), ''), 'QL miễn')) > 0 then v_msg := 'Được miễn việc "' || j.title || '"'; end if;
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
    update public.agent_items set status = case p_action when 'approve' then 'approved' when 'excuse' then 'approved' when 'reject' then 'rejected' else 'done' end,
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

revoke execute on function public._shift_keep_fix(), public._pg_deadline(date), public._pg_day_ranges(date, boolean, jsonb), public._shift_txt(int[], jsonb),
  public._shift_apply(text, date, int[], jsonb, boolean, text), public._shift_change(public.memberships, text, date, int[], jsonb, text, boolean) from public, anon, authenticated;
revoke execute on function public.shift_fix(text, jsonb, text), public.pg_week_save(text, date, jsonb) from public, anon;
grant execute on function public.shift_fix(text, jsonb, text), public.pg_week_save(text, date, jsonb) to authenticated;
