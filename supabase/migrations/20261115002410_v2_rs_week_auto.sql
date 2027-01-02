-- D185 (02/01/2027, chủ quản): đăng ký roadshow D184 tự mở mỗi thứ 7 cho tuần kế tiếp, tới hết tuần 22/02 đến 28/02/2027.
--   Thứ 7 từ open_hm: mở khi đã có lịch ca tuần sau của cả TGDĐ và Topzone, mỗi bên ít nhất nửa số bạn (luật "dưới 8 tiếng chỉ giờ ngoài ca" cần lịch ca); tới force_hm vẫn chưa có thì mở luôn. Hạn due_hm cùng ngày.
--   Thứ 2 tới trước giờ mở thứ 7: tuần đang xem là tuần này. Ngày nào nằm trong from..until thì theo luật D184 (3 lượt, chỉ bạn đã đăng ký phải chạy), sau until về luật D167.
--   Muốn mở riêng 1 kỳ thì ghi RS_WEEK có from, to, due như D184.
insert into public.settings(key, value) values ('RS_WEEK', '{"on":true,"from":"2027-01-04","until":"2027-02-28","open_hm":"08:00","force_hm":"20:00","due_hm":"22:00","per_day":3,"min":2,"max":3,"hours":8}'::jsonb)
on conflict (key) do update set value = excluded.value;

-- Kỳ 04/01 đã gửi link vào nhóm tối 02/01 rồi, không gửi lại lần nữa
insert into public.notify_log(kind, period, ok, detail) values ('line-rsweek', '2027-01-02', true, 'đã gửi cùng D184') on conflict do nothing;

-- Tuần bắt đầu p_from đã có lịch ca chưa: mỗi bộ phận ít nhất nửa số bạn (2 siêu thị nạp 2 file riêng)
create or replace function public._rs_wk_ready(p_from date) returns boolean language sql stable security definer set search_path = '' as $$
  with e as (select s.id, s.dept from public.staff s where s.dept in ('TGDĐ', 'Topzone') and not s.hidden and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee'))
  select coalesce(bool_and(x.ok), false) from (select count(*) filter (where exists (select 1 from public.shifts h where h.staff_id = e.id and h.d between p_from and p_from + 6)) * 2 >= count(*) ok from e group by e.dept) x
$$;
-- Tuần đăng ký tại 1 thời điểm (null: ngoài đợt)
create or replace function public._rs_wk_at(p_d date, p_hm text) returns jsonb language sql stable security definer set search_path = '' as $$
  with s as (select value v from public.settings where key = 'RS_WEEK' and jsonb_typeof(value) = 'object' and coalesce((value ->> 'on')::boolean, false)),
  k as (select v, date_trunc('week', p_d::timestamp)::date + 7 nx, extract(isodow from p_d)::int dw from s where not v ? 'to'),
  o as (select v, case when nx <= (v ->> 'until')::date and (dw = 7 or (dw = 6 and p_hm >= (v ->> 'open_hm') and (p_hm >= (v ->> 'force_hm') or public._rs_wk_ready(nx)))) then nx else nx - 7 end f from k)
  select v from s where v ? 'to'
  union all
  select v - 'until' || jsonb_build_object('from', f, 'to', f + 6, 'due', public._vn_ts(f - 2, v ->> 'due_hm')) from o where f between (v ->> 'from')::date and (v ->> 'until')::date
$$;
create or replace function public._rs_wk() returns jsonb language sql stable security definer set search_path = '' as $$ select public._rs_wk_at(public.vn_today(), public.vn_hm()) $$;
-- Ngày p_d có theo luật đăng ký không (cả đợt, không riêng tuần đang mở)
create or replace function public._rs_wk_on(p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p_d between (value ->> 'from')::date and coalesce(value ->> 'to', value ->> 'until')::date from public.settings where key = 'RS_WEEK' and jsonb_typeof(value) = 'object' and coalesce((value ->> 'on')::boolean, false)), false)
$$;
-- Thứ 7 đã tới giờ mà chưa mở vì thiếu lịch ca: trả về ngày đầu tuần đang chờ, để báo quản lý
create or replace function public._rs_wk_hold(p_d date, p_hm text) returns date language sql stable security definer set search_path = '' as $$
  select p_d + 2 from public.settings where key = 'RS_WEEK' and not value ? 'to' and coalesce((value ->> 'on')::boolean, false) and extract(isodow from p_d) = 6 and p_hm >= (value ->> 'open_hm')
     and p_d + 2 between (value ->> 'from')::date and (value ->> 'until')::date and (public._rs_wk_at(p_d, p_hm) ->> 'from') is distinct from (p_d + 2)::text
$$;

-- Như D184, tính tuần đang mở 1 lần thay vì mỗi dòng 1 lần
create or replace function public._rs_wk_who() returns table(staff_id text, name text, n int) language sql stable security definer set search_path = '' as $$
  with w as materialized (select (k ->> 'from')::date f, (k ->> 'to')::date t from public._rs_wk() k)
  select s.id, s.name, (select count(distinct coalesce(r.makeup_for, r.rs_date))::int from public.roadshow r, w
      where r.staff_id = s.id and (r.source = 'DK' or r.makeup_for is not null) and coalesce(r.makeup_for, r.rs_date) between w.f and w.t)
    from public.staff s where s.dept in ('TGDĐ', 'Topzone') and not s.hidden
     and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
$$;
create or replace function public._rs_wk_fix(p_staff text) returns int language sql stable security definer set search_path = '' as $$
  with w as materialized (select (k ->> 'from')::date f, (k ->> 'to')::date t from public._rs_wk() k)
  select count(distinct coalesce(r.makeup_for, r.rs_date))::int from public.roadshow r, w where r.staff_id = p_staff and coalesce(r.makeup_for, r.rs_date) between w.f and w.t
     and (r.makeup_for is not null or (r.source = 'DK' and (r.start_at is not null or r.report_date is not null or now() >= public._rs_due(r.rs_date, r.rs_time, null))))
$$;

-- Số bạn cần chạy, ai phải chạy bù: theo cả đợt
create or replace function public._rs_need(p_d date) returns int language sql stable security definer set search_path = '' as $$
  select case when public._rs_wk_on(p_d) then (select (value ->> 'per_day')::int from public.settings where key = 'RS_WEEK') else (public._media_cfg() ->> 'rs_people')::int end
$$;
create or replace function public._rs_owe(p_d date, p_staff text default null) returns table(staff_id text) language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s
   where s.dept in ('TGDĐ', 'Topzone') and (p_staff is null or s.id = p_staff) and now() >= public._media_due(p_d, 'rs_hm')
     and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
     and not exists (select 1 from public.roadshow r where r.staff_id = s.id and ((r.rs_date = p_d and (r.start_at is not null or r.report_date is not null)) or r.makeup_for = p_d))
     and case when public._rs_wk_on(p_d) then exists (select 1 from public.roadshow r where r.staff_id = s.id and r.rs_date = p_d and r.source = 'DK')
         else exists (select 1 from public.shifts h where h.staff_id = s.id and h.d = p_d and cardinality(h.slots) > 0)
          and not exists (select 1 from public.busy b where b.staff_id = s.id and b.busy_date = p_d and b.type = 'OFF')
          and (select count(distinct r.staff_id) from public.roadshow r where r.rs_date = p_d and r.report_date is not null) < (public._media_cfg() ->> 'rs_people')::int end
$$;

-- Màn đăng ký: thêm các ngày còn lại của tuần này (thứ 7, chủ nhật) và tuần đang chờ lịch ca
create or replace function public.rs_week(p_staff text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; w jsonb := public._rs_wk(); mgr boolean; v_s text; v_n int; v_req int; v_days jsonb; v_out jsonb; v_from date; v_to date;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  if w is null or public.vn_today() > (w ->> 'to')::date then return '{"on":false}'::jsonb; end if;
  if p_staff is not null then perform public._member_for_staff(p_staff); end if;
  v_s := coalesce(p_staff, case when not mgr then m.staff_id end); v_from := (w ->> 'from')::date; v_to := (w ->> 'to')::date;
  v_out := w || jsonb_build_object('now', now(), 'mgr', mgr, 'staff', v_s, 'need', false,
    'plan', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'l', coalesce((select jsonb_agg(jsonb_build_object('t', r.rs_time, 'name', s.name, 'staff', r.staff_id, 'done', r.report_date is not null) order by r.rs_time)
        from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = g.d::date and r.source = 'DK'), '[]'::jsonb)) order by g.d) from generate_series(case when public._rs_wk_on(public.vn_today()) then least(v_from, public.vn_today()) else v_from end::timestamp, v_to::timestamp, interval '1 day') g(d)),
    'hold', case when mgr then public._rs_wk_hold(public.vn_today(), public.vn_hm()) end,
    'who', (select coalesce(jsonb_agg(jsonb_build_object('id', x.staff_id, 'name', x.name, 'n', x.n) order by x.n, x.name), '[]'::jsonb) from public._rs_wk_who() x));
  select x.n into v_n from public._rs_wk_who() x where x.staff_id = v_s;
  if v_n is null then return v_out; end if;   -- quản lý, PG: không phải đăng ký
  select jsonb_agg(public._rs_wk_day(v_s, g.d::date) order by g.d) into v_days from generate_series(greatest(v_from, public.vn_today())::timestamp, v_to::timestamp, interval '1 day') g(d);
  v_req := least((w ->> 'min')::int, v_n + (select count(*) from jsonb_array_elements(v_days) x where x -> 'mine' = 'null'::jsonb and jsonb_array_length(x -> 'times') > 0)::int);
  return v_out || jsonb_build_object('n', v_n, 'req', v_req, 'fix', public._rs_wk_fix(v_s), 'cap', public._rs_wk_cap(v_s), 'days', v_days,
    'edit', mgr or v_n < v_req or now() < (w ->> 'due')::timestamptz, 'need', not mgr and v_n < v_req and not public._locked(v_s, 'jobs'));
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_rs_wk', '_rs_wk_at', '_rs_wk_on', '_rs_wk_ready', '_rs_wk_hold', '_rs_wk_who', '_rs_wk_fix', '_rs_need', '_rs_owe') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop;
end $$;
