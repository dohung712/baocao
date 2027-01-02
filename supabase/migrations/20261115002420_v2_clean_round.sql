-- D186 (02/01/2027, chủ quản): "Lịch vệ sinh cũng bắt mỗi bạn đăng ký 1 ngày tới ngày 11/01. Cứ đăng ký thì dùng được tool khác. Thiết lập luật để không bị trống lịch vệ sinh."
--   (1) CLEAN_ROUND: từ from tới to, mỗi bạn TGDĐ + Topzone + PG có ít nhất 1 ngày trực (ngày đã trực hoặc đã đăng ký từ from đều tính). Chưa có thì màn hình vệ sinh che các chức năng khác.
--       Chỉ chọn ngày trống tới to mà mình không nghỉ; hết ngày thì lấy 3 ngày trống kế tiếp. Bạn đã có ngày không lấy thêm khi số ngày trống chưa dư cho các bạn còn thiếu.
--   (2) CLEAN_FILL_HM (luôn chạy, không riêng đợt này): tới giờ này mà ngày mai chưa ai trực thì tool tự xếp 1 bạn. Cron advisor gọi clean_fill. Tắt: đặt thành "".
insert into public.settings(key, value) values ('CLEAN_ROUND', '{"on":true,"from":"2027-01-01","to":"2027-01-11"}'::jsonb), ('CLEAN_FILL_HM', '"21:00"'::jsonb) on conflict (key) do update set value = excluded.value;

create or replace function public._clean_round() returns table(f date, t date) language sql stable security definer set search_path = '' as $$
  select (value ->> 'from')::date, (value ->> 'to')::date from public.settings
   where key = 'CLEAN_ROUND' and jsonb_typeof(value) = 'object' and coalesce((value ->> 'on')::boolean, false) and public.vn_today() between (value ->> 'from')::date and (value ->> 'to')::date
     and public.setting_text('CLEAN_GATE', 'true') = 'true'
$$;
create or replace function public._clean_pool() returns table(staff_id text, name text) language sql stable security definer set search_path = '' as $$
  select s.id, s.name from public.staff s where not s.hidden and s.dept in ('TGDĐ', 'Topzone', 'PG')
     and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
     and not exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role in ('owner', 'manager'))
$$;
-- Các bạn chưa có ngày trực nào trong đợt
create or replace function public._clean_need() returns setof text language sql stable security definer set search_path = '' as $$
  select p.staff_id from public._clean_round() r, public._clean_pool() p
   where not exists (select 1 from public.cleaning c where c.staff_id = p.staff_id and c.clean_date >= r.f) and not public._locked(p.staff_id, 'jobs')
$$;
-- Biết chắc bạn này nghỉ ngày đó (chưa có lịch ca thì coi như chưa biết)
create or replace function public._clean_off(p_staff text, p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shifts h where h.staff_id = p_staff and h.d = p_d and cardinality(coalesce(h.slots, '{}')) = 0)
      or exists (select 1 from public.busy b where b.staff_id = p_staff and b.busy_date = p_d and b.type = 'OFF')
$$;

-- Ngày chọn được. Ngoài đợt: như D169
create or replace function public._clean_days(p_staff text) returns setof date language sql stable security definer set search_path = '' as $$
  with f as materialized (select d from public._clean_free() d), nd as materialized (select x from public._clean_need() x),
  k as materialized (select (select t from public._clean_round()) t, exists (select 1 from nd where x = p_staff) need, (select count(*) from nd where x <> p_staff) others),
  a as materialized (select f.d, f.d <= k.t as inr from f, k where k.need and not public._clean_off(p_staff, f.d)),
  o as (select f.d from f where not public._wl_day(public.vn_today()) or f.d <= public._clean_open_to()
     or exists (select 1 from public.jobs j where j.staff_id = p_staff and j.src like 'clmake:%' and j.status in ('todo', 'missed') and not coalesce(j.excused, false) and j.due_at > now() - interval '14 days'))
  select a.d from a where a.inr
  union select z.d from (select a.d from a order by a.d limit 3) z where not exists (select 1 from a where a.inr)
  union select o.d from o, k where not k.need and (k.t is null or o.d > k.t or (select count(*) from f where f.d <= k.t) > k.others)
  order by 1
$$;
create or replace function public._clean_wait(p_staff text) returns boolean language sql stable security definer set search_path = '' as $$
  select (exists (select 1 from public._clean_owe(p_staff)) or exists (select 1 from public._clean_need() x where x = p_staff)) and exists (select 1 from public._clean_days(p_staff));
$$;

create or replace function public.clean_gate() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v jsonb; n int; v_to date;
begin
  m := public._require_member();
  if m.role <> 'employee' or m.staff_id is null or not public._clean_wait(m.staff_id) then return jsonb_build_object('wait', false); end if;
  select r.t into v_to from public._clean_round() r where exists (select 1 from public._clean_need() x where x = m.staff_id);
  select greatest(1, count(*) filter (where status = 'todo')) into n from public._clean_owe(m.staff_id);
  select jsonb_agg(jsonb_build_object('d', d, 'on', w) order by d) into v from (
    select f.d, (select cardinality(coalesce(s.slots, '{}')) > 0 from public.shifts s where s.staff_id = m.staff_id and s.d = f.d) w
      from public._clean_days(m.staff_id) f(d) order by (coalesce((select cardinality(coalesce(s.slots, '{}')) = 0 from public.shifts s where s.staff_id = m.staff_id and s.d = f.d), false)), f.d limit case when v_to is null then 5 else 14 end) x;
  return jsonb_build_object('wait', true, 'n', n, 'days', v, 'to', v_to, 'makeup', exists (select 1 from public._clean_owe(m.staff_id) where src like 'clmake:%'));
end $$;

-- Như D169, thêm: đang trong đợt thì bạn chưa có ngày đăng ký được mọi hôm; xếp hàng khi nhiều bạn cùng bấm 1 ngày
create or replace function public.clean_register(p_staff text, p_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_name text; v_need boolean; v_to date;
begin
  m := public._member_for_staff(p_staff);
  if p_date < public.vn_today() then raise exception 'Không thể đăng ký ngày đã qua.'; end if;
  perform pg_advisory_xact_lock(hashtext('clean_move'));
  select s.name into v_name from public.cleaning c join public.staff s on s.id = c.staff_id where c.clean_date = p_date and not s.hidden limit 1;
  if v_name is not null then raise exception 'Ngày % đã có % đăng ký (mỗi ngày 1 người).', to_char(p_date, 'DD/MM'), v_name; end if;
  if m.role = 'employee' and public._wl_day(public.vn_today()) then
    v_need := exists (select 1 from public._clean_need() x where x = p_staff); select r.t into v_to from public._clean_round() r;
    if not v_need and extract(isodow from public.vn_today()) <> 6 and not exists (select 1 from public.jobs j where j.staff_id = p_staff and (j.src like 'clreg:%' or j.src like 'clmake:%') and j.status in ('todo', 'missed') and j.due_at > now() - interval '14 days' and not coalesce(j.excused, false)) then
      raise exception 'Đăng ký trực vệ sinh mở vào thứ 7 hàng tuần, cho tuần sau.'; end if;
    if p_date <> public.vn_today() and not exists (select 1 from public._clean_days(p_staff) d where d = p_date) and exists (select 1 from public._clean_free() d where d = p_date) then
      if v_need and public._clean_off(p_staff, p_date) then raise exception 'Ngày % bạn nghỉ, chọn ngày khác.', to_char(p_date, 'DD/MM'); end if;
      if v_need then raise exception 'Còn ngày trống gần hơn, chọn trong các ngày tool gợi ý.'; end if;
      if p_date <= v_to then raise exception 'Các ngày trống tới % đang chừa cho bạn chưa đăng ký.', to_char(v_to, 'DD/MM'); end if;
      raise exception 'Ngày % chưa mở đăng ký, chỉ chọn được tới %.', to_char(p_date, 'DD/MM'), to_char(public._clean_open_to(), 'DD/MM'); end if;
  end if;
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (p_date, p_staff, public.vn_hm(), m.email);
  return jsonb_build_object('status', 'success', 'message', 'Đã đăng ký vệ sinh ngày ' || to_char(p_date, 'DD/MM'));
end $$;

-- Cho tab Vệ sinh và cron: đợt đang chạy, còn ngày nào trống, bạn nào chưa có ngày
create or replace function public.clean_round() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then perform public._require_member(); end if;
  return (select jsonb_build_object('from', r.f, 'to', r.t, 'free', coalesce((select jsonb_agg(d order by d) from public._clean_free() d where d <= r.t), '[]'::jsonb),
    'need', coalesce((select jsonb_agg(jsonb_build_object('id', p.staff_id, 'name', p.name) order by p.name) from public._clean_pool() p where p.staff_id in (select public._clean_need())), '[]'::jsonb)) from public._clean_round() r);
end $$;

-- Ngày p_d chưa ai trực thì xếp 1 bạn: được giao ngày đó mà chưa đăng ký → chưa có ngày trong đợt → còn nợ đăng ký → chắc chắn có ca → không trực sát ngày → ít lần nhất tháng → lâu chưa trực nhất
create or replace function public.clean_fill(p_d date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v record; m0 date := date_trunc('month', p_d)::date;
begin
  if p_d is null or p_d < public.vn_today() or p_d > public.vn_today() + 1 then return null; end if;
  perform pg_advisory_xact_lock(hashtext('clean_move'));
  if exists (select 1 from public.cleaning c join public.staff s on s.id = c.staff_id where c.clean_date = p_d and not s.hidden) then return null; end if;
  with own as materialized (select j.staff_id, j.src from public.jobs j where (j.src like 'clreg:%' or j.src like 'clmake:%') and not coalesce(j.excused, false) and j.status in ('todo', 'missed') and j.due_at > now() - interval '14 days'
      and (j.status = 'todo' or not exists (select 1 from public.cleaning c where c.staff_id = j.staff_id and c.id > coalesce(nullif(split_part(j.src, ':', 4), ''), '0')::bigint)))
  select p.staff_id, p.name into v from public._clean_pool() p
   where not public._clean_off(p.staff_id, p_d) and not public._locked(p.staff_id, 'jobs')
   order by exists (select 1 from own where own.staff_id = p.staff_id and own.src like 'clreg:' || p_d || ':%') desc,
     (p.staff_id in (select public._clean_need())) desc, exists (select 1 from own where own.staff_id = p.staff_id) desc,
     exists (select 1 from public.shifts h where h.staff_id = p.staff_id and h.d = p_d and cardinality(h.slots) > 0) desc,
     exists (select 1 from public.cleaning c where c.staff_id = p.staff_id and c.clean_date between p_d - 1 and p_d + 1),
     (select count(*) from public.cleaning c where c.staff_id = p.staff_id and c.clean_date >= m0 and c.clean_date < (m0 + interval '1 month')::date),
     (select max(c.clean_date) from public.cleaning c where c.staff_id = p.staff_id) nulls first, p.staff_id limit 1;
  if v.staff_id is null then return null; end if;
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (p_d, v.staff_id, public.vn_hm(), 'tu-dong');
  insert into public.audit_log(actor, action, target, details) values ('tu-dong', 'CLEAN_FILL', v.staff_id, jsonb_build_object('date', p_d));
  return jsonb_build_object('staff', v.staff_id, 'name', v.name, 'd', p_d);
end $$;

revoke all on function public._clean_round(), public._clean_pool(), public._clean_need(), public._clean_off(text, date), public._clean_days(text), public._clean_wait(text), public.clean_gate(), public.clean_register(text, date), public.clean_round(), public.clean_fill(date) from public, anon, authenticated;
grant execute on function public.clean_gate(), public.clean_register(text, date), public.clean_round() to authenticated;
grant execute on function public.clean_round(), public.clean_fill(date) to service_role;
