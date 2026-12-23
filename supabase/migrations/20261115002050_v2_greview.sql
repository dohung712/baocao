-- D137 (23/12/2026, chủ quản chốt) Đánh giá Google của siêu thị Topzone: 52 → 1000 đánh giá tới hết 23/03/2027.
--  Theo quy định của Google: mời MỌI khách thật, không quà, không lọc khách hài lòng, không giao chỉ tiêu số đánh giá cho nhân viên.
--  Vì vậy tool chỉ đếm lượt MỜI so với số khách đã phục vụ, không gắn sao thưởng / phạt.
--  greview_days: số tổng trên map, quản lý nhập mỗi sáng · greview_log: từng khách đã phục vụ (mời qua đâu / chưa mời) · greview_custs: khách cũ được phép liên hệ, tool chia dần mỗi ngày
begin;
create table if not exists public.greview_days (
  d date primary key, total int not null check (total between 0 and 100000), rating numeric(2,1) check (rating between 1 and 5),
  low int not null default 0 check (low between 0 and 1000),   -- đánh giá 1–3 sao mới so với lần nhập trước
  updated_by text, updated_at timestamptz not null default now());
create table if not exists public.greview_custs (
  id bigint generated always as identity primary key, name text not null default '', phone text not null unique check (phone ~ '^0[35789][0-9]{8}$'),
  item text not null default '', bought date,
  given_to text references public.staff(id) on update cascade on delete set null, given_on date,
  st text not null default 'new' check (st in ('new', 'sent', 'skip', 'stop')),   -- stop = khách không muốn nhận tin, không bao giờ nhắn lại
  done_at timestamptz, created_at timestamptz not null default now());
create index if not exists greview_custs_open on public.greview_custs (given_to, bought desc) where st = 'new';
create table if not exists public.greview_log (
  id bigint generated always as identity primary key, d date not null default public.vn_today(), staff_id text not null references public.staff(id) on update cascade on delete cascade,
  kind text not null check (kind in ('qr', 'card', 'zalo', 'no', 'old')), at timestamptz not null default now());
create index if not exists greview_log_d on public.greview_log (d, staff_id);
-- Chỉ đọc / ghi qua hàm bên dưới: số điện thoại khách không mở cho cả nhóm
alter table public.greview_days enable row level security;
alter table public.greview_custs enable row level security;
alter table public.greview_log enable row level security;
revoke all on public.greview_days, public.greview_custs, public.greview_log from public, anon, authenticated;
grant all on public.greview_days, public.greview_custs, public.greview_log to service_role;

insert into public.settings(key, value) values ('GREVIEW', '{"on": true, "goal": 1000, "from": "2026-12-23", "to": "2027-03-23", "old": 8, "depts": ["Topzone"], "place": "ChIJ58g7K_4ZQjERQXt-VF4cNzI"}'::jsonb) on conflict (key) do nothing;
insert into public.greview_days(d, total, rating, updated_by) values ('2026-12-23', 52, 4.3, 'Google Maps') on conflict (d) do nothing;

create or replace function public._greview_cfg() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value from public.settings s where s.key = 'GREVIEW'), '{"on": false}'::jsonb) $$;

-- Tiến độ chung: tổng, tăng so với lần nhập trước, nhịp 7 ngày, cần mỗi ngày, dự kiến tới hạn
create or replace function public._greview_stat() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c jsonb := public._greview_cfg(); t date := public.vn_today(); a public.greview_days; p public.greview_days; w public.greview_days;
  v_goal int := coalesce((c ->> 'goal')::int, 1000); v_to date := coalesce((c ->> 'to')::date, t); v_left int; v_pace numeric;
begin
  select * into a from public.greview_days x where x.d <= t order by x.d desc limit 1;
  if a.d is null then return jsonb_build_object('goal', v_goal, 'to', v_to, 'total', null); end if;
  select * into p from public.greview_days x where x.d < a.d order by x.d desc limit 1;
  select * into w from public.greview_days x where x.d < a.d and x.d >= a.d - 7 order by x.d limit 1;
  if w.d is null then w := p; end if;
  v_left := greatest(0, v_to - t + 1);   -- tính cả hôm nay
  if w.d is not null then v_pace := (a.total - w.total)::numeric / (a.d - w.d); end if;
  return jsonb_build_object('goal', v_goal, 'to', v_to, 'left', v_left, 'total', a.total, 'rating', a.rating, 'low', a.low, 'at', a.d, 'today', a.d = t,
    'gain', a.total - p.total, 'prev', p.d, 'pace', round(v_pace, 2), 'need', round(greatest(0, v_goal - a.total)::numeric / greatest(1, v_left), 1),
    'fc', case when v_pace is null then null else greatest(a.total, round(a.total + v_pace * v_left))::int end);
end $$;

-- Lượt mời từng bạn trong 1 khoảng ngày: served = khách đã phục vụ, inv = đã mời, old = khách cũ đã nhắn
create or replace function public._greview_staff(p_from date, p_to date) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.inv + x.old desc, x.name), '[]'::jsonb) from (
    select s.id, s.name, count(l.id) filter (where l.kind <> 'old')::int served, count(l.id) filter (where l.kind in ('qr', 'card', 'zalo'))::int inv, count(l.id) filter (where l.kind = 'old')::int old
    from public.staff s left join public.greview_log l on l.staff_id = s.id and l.d between p_from and p_to
    where not s.hidden and public._greview_cfg() -> 'depts' ? s.dept group by s.id, s.name) x $$;

create or replace function public._greview_me() returns public.memberships language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._require_member();
  if coalesce((public._greview_cfg() ->> 'on')::boolean, false) is not true then raise exception 'Mục Đánh giá Google đang tắt.'; end if;
  if m.staff_id is null then raise exception 'Tài khoản chưa gắn mã nhân viên.'; end if;
  return m;
end $$;

-- Màn hình NV: số của mình hôm nay + khách cũ được chia. Ngày nghỉ không chia khách mới; khách chưa nhắn hôm trước giữ nguyên.
create or replace function public.greview_mine() returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c jsonb := public._greview_cfg(); t date := public.vn_today(); v_n int; v_off boolean; v_cust jsonb; v_cnt jsonb;
begin
  m := public._require_member();
  if coalesce((c ->> 'on')::boolean, false) is not true or m.staff_id is null
    or not exists (select 1 from public.staff s where s.id = m.staff_id and not s.hidden and c -> 'depts' ? s.dept) then return '{"on": false}'::jsonb; end if;
  select coalesce(array_length(h.slots, 1), 0) = 0 and coalesce(jsonb_array_length(case when jsonb_typeof(to_jsonb(h.ranges)) = 'array' then to_jsonb(h.ranges) end), 0) = 0
    into v_off from public.shifts h where h.staff_id = m.staff_id and h.d = t;
  if not coalesce(v_off, false) then
    perform pg_advisory_xact_lock(hashtext('greview' || m.staff_id));
    select count(*) into v_n from public.greview_custs g where g.given_to = m.staff_id and (g.st = 'new' or g.given_on = t);
    if v_n < coalesce((c ->> 'old')::int, 0) then
      update public.greview_custs g set given_to = m.staff_id, given_on = t where g.id in (
        select x.id from public.greview_custs x where x.st = 'new' and (x.given_to is null or (x.given_to <> m.staff_id and x.given_on < t - 3))   -- bạn khác giữ quá 3 ngày chưa nhắn thì chia lại
        order by x.bought desc nulls last, x.id
        limit (c ->> 'old')::int - v_n for update skip locked);
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'phone', g.phone, 'item', g.item, 'bought', g.bought) order by g.bought desc nulls last, g.id), '[]'::jsonb)
    into v_cust from public.greview_custs g where g.given_to = m.staff_id and g.st = 'new';
  select jsonb_build_object('served', count(*) filter (where l.kind <> 'old'), 'inv', count(*) filter (where l.kind in ('qr', 'card', 'zalo')), 'old', count(*) filter (where l.kind = 'old'))
    into v_cnt from public.greview_log l where l.staff_id = m.staff_id and l.d = t;
  return jsonb_build_object('on', true, 'place', c ->> 'place', 'stat', public._greview_stat(), 'custs', v_cust) || v_cnt;
end $$;

-- 1 khách vừa phục vụ: qr / card / zalo = đã mời, no = chưa mời được, undo = bớt lượt bấm nhầm gần nhất hôm nay
create or replace function public.greview_tap(p_kind text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_me(); t date := public.vn_today();
begin
  if p_kind = 'undo' then
    delete from public.greview_log g where g.id = (select l.id from public.greview_log l where l.staff_id = m.staff_id and l.d = t and l.kind <> 'old' order by l.id desc limit 1);
  elsif p_kind in ('qr', 'card', 'zalo', 'no') then
    if (select count(*) from public.greview_log l where l.staff_id = m.staff_id and l.d = t) >= 150 then raise exception 'Hôm nay đã ghi 150 lượt, kiểm tra lại giúp.'; end if;
    insert into public.greview_log(staff_id, d, kind) values (m.staff_id, t, p_kind);
  else raise exception 'Không rõ lượt mời.'; end if;
  return (select jsonb_build_object('served', count(*) filter (where l.kind <> 'old'), 'inv', count(*) filter (where l.kind in ('qr', 'card', 'zalo')), 'old', count(*) filter (where l.kind = 'old'))
    from public.greview_log l where l.staff_id = m.staff_id and l.d = t);
end $$;

-- Khách cũ: sent = đã nhắn, skip = không liên hệ được, stop = khách không muốn nhận tin
create or replace function public.greview_old(p_id bigint, p_st text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_me(); v_id bigint;
begin
  if p_st is null or p_st not in ('sent', 'skip', 'stop') then raise exception 'Không rõ kết quả.'; end if;
  update public.greview_custs g set st = p_st, done_at = now(), given_on = public.vn_today() where g.id = p_id and g.given_to = m.staff_id and g.st = 'new' returning g.id into v_id;
  if v_id is null then raise exception 'Khách này không còn trong danh sách của bạn.'; end if;
  if p_st = 'sent' then insert into public.greview_log(staff_id, d, kind) values (m.staff_id, public.vn_today(), 'old'); end if;
  return '{"status": "success"}'::jsonb;
end $$;

create or replace function public._greview_ql() returns public.memberships language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships;
begin m := public._require_member(); if not public.is_manager() then raise exception 'Chỉ quản lý được dùng mục này.'; end if; return m; end $$;

create or replace function public.greview_board() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t date := public.vn_today();
begin
  perform public._greview_ql();
  return jsonb_build_object('cfg', public._greview_cfg(), 'stat', public._greview_stat(), 'today', public._greview_staff(t, t), 'yest', public._greview_staff(t - 1, t - 1), 'week', public._greview_staff(t - 6, t),
    'pool', (select jsonb_build_object('all', count(*), 'left', count(*) filter (where g.st = 'new'), 'sent', count(*) filter (where g.st = 'sent'), 'stop', count(*) filter (where g.st = 'stop')) from public.greview_custs g),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('d', x.d, 'total', x.total, 'rating', x.rating) order by x.d), '[]'::jsonb) from (select * from public.greview_days y order by y.d desc limit 14) x));
end $$;

create or replace function public.greview_day_save(p_total int, p_rating numeric, p_low int default 0) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_ql(); v int;
begin
  if p_total is null or p_total < 0 then raise exception 'Nhập tổng số đánh giá đang hiện trên map.'; end if;
  if p_rating is not null and (p_rating < 1 or p_rating > 5) then raise exception 'Số sao từ 1 tới 5, ví dụ 4,3.'; end if;
  select x.total into v from public.greview_days x where x.d < public.vn_today() order by x.d desc limit 1;
  if v is not null and abs(p_total - v) > 300 then raise exception 'Lệch % so với lần nhập trước (%), kiểm tra lại số.', abs(p_total - v), v; end if;
  insert into public.greview_days as g (d, total, rating, low, updated_by, updated_at) values (public.vn_today(), p_total, p_rating, greatest(0, coalesce(p_low, 0)), m.email, now())
    on conflict (d) do update set total = excluded.total, rating = excluded.rating, low = excluded.low, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return public._greview_stat();
end $$;

-- p_rows: [{name, phone, item, bought}] tối đa 1000 dòng / lần; số đã có thì bỏ qua (không mời lại người đã nhắn hay đã từ chối)
create or replace function public.greview_import(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_all int; v_ok int; v_new int;
begin
  perform public._greview_ql();
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'Danh sách không hợp lệ hoặc quá 1000 dòng.'; end if;
  v_all := jsonb_array_length(p_rows);
  with r as (select distinct on (e ->> 'phone') left(btrim(coalesce(e ->> 'name', '')), 80) as name, e ->> 'phone' as phone, left(btrim(coalesce(e ->> 'item', '')), 80) as item,
      case when e ->> 'bought' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then (e ->> 'bought')::date end as bought
    from jsonb_array_elements(p_rows) e where e ->> 'phone' ~ '^0[35789][0-9]{8}$'),
  i as (insert into public.greview_custs(name, phone, item, bought) select r.name, r.phone, r.item, r.bought from r on conflict (phone) do nothing returning 1)
  select (select count(*) from r), (select count(*) from i) into v_ok, v_new;
  return jsonb_build_object('added', v_new, 'dup', v_ok - v_new, 'bad', v_all - v_ok);
end $$;

create or replace function public.greview_cfg_save(p_old int, p_to date, p_goal int) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._greview_ql();
  if p_old is null or p_old not between 0 and 40 then raise exception 'Khách cũ mỗi bạn mỗi ngày: từ 0 tới 40.'; end if;
  if p_goal is null or p_goal not between 10 and 20000 then raise exception 'Mục tiêu chưa hợp lệ.'; end if;
  if p_to is null or p_to < public.vn_today() then raise exception 'Hạn phải từ hôm nay trở đi.'; end if;
  update public.settings s set value = s.value || jsonb_build_object('old', p_old, 'to', p_to, 'goal', p_goal) where s.key = 'GREVIEW';
  return public._greview_cfg();
end $$;

-- Ảnh sáng (máy chủ): số của hôm qua
create or replace function public.greview_export() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stat', public._greview_stat(), 'yest', public._greview_staff(public.vn_today() - 1, public.vn_today() - 1), 'week', public._greview_staff(public.vn_today() - 7, public.vn_today() - 1)) $$;

revoke execute on function public._greview_cfg(), public._greview_stat(), public._greview_staff(date, date), public._greview_me(), public._greview_ql(), public.greview_export(),
  public.greview_mine(), public.greview_tap(text), public.greview_old(bigint, text), public.greview_board(), public.greview_day_save(int, numeric, int), public.greview_import(jsonb), public.greview_cfg_save(int, date, int) from public, anon, authenticated;
grant execute on function public.greview_mine(), public.greview_tap(text), public.greview_old(bigint, text), public.greview_board(), public.greview_day_save(int, numeric, int), public.greview_import(jsonb), public.greview_cfg_save(int, date, int) to authenticated;
grant execute on function public.greview_export() to service_role;
commit;
