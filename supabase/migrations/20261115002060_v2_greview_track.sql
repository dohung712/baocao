-- D138 (23/12/2026, chủ quản) Đánh giá Google: bỏ số nhân viên tự bấm, thay bằng số kiểm được.
--  greview_codes: mỗi NV 1 mã riêng (mã QR + link Zalo) · greview_hits: khách mở mã, máy chủ tự đếm, 1 máy khách tính 1 lần / 30 ngày
--  greview_claims: khách đăng xong NV ghi tên hiện trên Google, quản lý mở map đối chiếu rồi duyệt từng cái
--  Vẫn theo luật Google: đây là đối chiếu nguồn, không phải chỉ tiêu; không quà, không thưởng sao theo số đánh giá.
begin;
create table if not exists public.greview_codes (
  code text primary key check (code ~ '^[a-z0-9]{4,8}$'), staff_id text unique references public.staff(id) on update cascade on delete cascade, created_at timestamptz not null default now());
create table if not exists public.greview_hits (
  id bigint generated always as identity primary key, at timestamptz not null default now(), d date not null default public.vn_today(),
  staff_id text references public.staff(id) on update cascade on delete set null, code text not null,
  ch text not null check (ch in ('q', 's', 't', 'z', 'o', 'b')),   -- q màn hình QR · s thẻ sau điện thoại · t thẻ kèm túi · z Zalo khách mới · o Zalo khách cũ · b bảng để bàn
  dev text not null check (dev ~ '^[a-z0-9]{10,40}$'));            -- mã ngẫu nhiên lưu trên máy khách, không phải thông tin cá nhân
create index if not exists greview_hits_dev on public.greview_hits (dev, at desc);
create index if not exists greview_hits_d on public.greview_hits (d, staff_id);
create table if not exists public.greview_claims (
  id bigint generated always as identity primary key, at timestamptz not null default now(), d date not null default public.vn_today(),
  staff_id text not null references public.staff(id) on update cascade on delete cascade, name text not null check (length(name) between 2 and 80),
  st text not null default 'new' check (st in ('new', 'ok', 'no')), checked_by text, checked_at timestamptz);
create index if not exists greview_claims_d on public.greview_claims (d, staff_id);
create index if not exists greview_claims_new on public.greview_claims (at) where st = 'new';
alter table public.greview_codes enable row level security;
alter table public.greview_hits enable row level security;
alter table public.greview_claims enable row level security;
revoke all on public.greview_codes, public.greview_hits, public.greview_claims from public, anon, authenticated;
grant all on public.greview_codes, public.greview_hits, public.greview_claims to service_role;
insert into public.greview_codes(code, staff_id) select 'quay', null where not exists (select 1 from public.greview_codes c where c.code = 'quay');

-- Mã của 1 NV, chưa có thì tạo. Mã ngẫu nhiên, không suy ra được Mã NV.
create or replace function public._greview_code(p_staff text) returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  for i in 1..20 loop
    select c.code into v from public.greview_codes c where c.staff_id = p_staff; if v is not null then return v; end if;
    insert into public.greview_codes(code, staff_id) values (substr(md5(gen_random_uuid()::text), 1, 5), p_staff) on conflict do nothing;
  end loop;
  raise exception 'Chưa tạo được mã, thử lại giúp.';
end $$;

-- Khách mở mã (Edge Function greview gọi). Mã lạ, máy đã tính trong 30 ngày, quá 200 lượt / mã / ngày: bỏ qua, không báo lỗi.
create or replace function public.greview_hit(p_code text, p_ch text, p_dev text) returns boolean language plpgsql security definer set search_path = '' as $$
declare c public.greview_codes;
begin
  if p_dev is null or p_dev !~ '^[a-z0-9]{10,40}$' or p_ch is null or p_ch not in ('q', 's', 't', 'z', 'o', 'b') then return false; end if;
  select * into c from public.greview_codes x where x.code = p_code; if c.code is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('grhit' || p_dev));
  if exists (select 1 from public.greview_hits h where h.dev = p_dev and h.at > now() - interval '30 days') then return false; end if;
  if (select count(*) from public.greview_hits h where h.code = c.code and h.d = public.vn_today()) >= 200 then return false; end if;
  insert into public.greview_hits(staff_id, code, ch, dev) values (c.staff_id, c.code, p_ch, p_dev); return true;
end $$;

-- hits = khách mở mã (mọi kênh) · opened = trong đó khách cũ mở link Zalo · old = khách cũ NV báo đã nhắn · ok / wait = đánh giá đã duyệt / chờ duyệt (theo ngày khai)
-- fast = lượt mở cách lượt trước dưới 20 giây (dấu hiệu tự quét) · off = hôm đó nghỉ (chỉ tính khi xem 1 ngày). served, inv: số tự bấm của D137, giữ cho máy còn chạy bản cũ
create or replace function public._greview_staff(p_from date, p_to date) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.ok desc, x.hits desc, x.old desc, x.name), '[]'::jsonb) from (
    select s.id, s.name, coalesce(h.hits, 0) hits, coalesce(h.opened, 0) opened, coalesce(h.fast, 0) fast, coalesce(l.old, 0) old, coalesce(l.served, 0) served, coalesce(l.inv, 0) inv,
      coalesce(c.ok, 0) ok, coalesce(c.wait, 0) wait, coalesce(c.no, 0) "no",
      p_from = p_to and exists (select 1 from public.shifts f where f.staff_id = s.id and f.d = p_from and coalesce(array_length(f.slots, 1), 0) = 0
        and coalesce(jsonb_array_length(case when jsonb_typeof(to_jsonb(f.ranges)) = 'array' then to_jsonb(f.ranges) end), 0) = 0) off
    from public.staff s
    left join (select g.staff_id, count(*)::int hits, count(*) filter (where g.ch = 'o')::int opened, count(*) filter (where g.gap < interval '20 seconds')::int fast
      from (select y.staff_id, y.ch, y.at - lag(y.at) over (partition by y.staff_id order by y.at) gap from public.greview_hits y where y.d between p_from and p_to and y.staff_id is not null) g group by g.staff_id) h on h.staff_id = s.id
    left join (select y.staff_id, count(*) filter (where y.kind = 'old')::int old, count(*) filter (where y.kind <> 'old')::int served, count(*) filter (where y.kind in ('qr', 'card', 'zalo'))::int inv
      from public.greview_log y where y.d between p_from and p_to group by y.staff_id) l on l.staff_id = s.id
    left join (select y.staff_id, count(*) filter (where y.st = 'ok')::int ok, count(*) filter (where y.st = 'new')::int wait, count(*) filter (where y.st = 'no')::int "no"
      from public.greview_claims y where y.d between p_from and p_to group by y.staff_id) c on c.staff_id = s.id
    where not s.hidden and public._greview_cfg() -> 'depts' ? s.dept) x $$;

-- Số của 1 NV: hôm nay + đánh giá đã khai 7 ngày gần nhất
create or replace function public._greview_own(p_staff text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hits', (select count(*) from public.greview_hits h where h.staff_id = p_staff and h.d = public.vn_today()),
    'ok', (select count(*) from public.greview_claims c where c.staff_id = p_staff and c.st = 'ok'),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'at', c.at, 'st', c.st) order by c.id desc), '[]'::jsonb) from public.greview_claims c where c.staff_id = p_staff and c.d > public.vn_today() - 7)) $$;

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
  return jsonb_build_object('on', true, 'place', c ->> 'place', 'code', public._greview_code(m.staff_id), 'stat', public._greview_stat(), 'custs', v_cust) || v_cnt || public._greview_own(m.staff_id);
end $$;

-- Khách vừa đăng xong: NV ghi tên hiện trên Google
create or replace function public.greview_claim(p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_me(); v text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); t date := public.vn_today();
begin
  if length(v) not between 2 and 80 then raise exception 'Ghi đúng tên khách đang hiện trên Google.'; end if;
  if not exists (select 1 from public.staff s where s.id = m.staff_id and not s.hidden and public._greview_cfg() -> 'depts' ? s.dept) then raise exception 'Mục này dành cho nhân viên Topzone.'; end if;
  perform pg_advisory_xact_lock(hashtext('greview' || m.staff_id));
  if exists (select 1 from public.greview_claims c where c.staff_id = m.staff_id and lower(c.name) = lower(v) and c.d > t - 7 and c.st <> 'no') then raise exception 'Bạn đã ghi khách % rồi.', v; end if;
  if (select count(*) from public.greview_claims c where c.staff_id = m.staff_id and c.d = t) >= 40 then raise exception 'Hôm nay đã ghi 40 khách, báo quản lý kiểm tra giúp.'; end if;
  insert into public.greview_claims(staff_id, d, name) values (m.staff_id, t, v);
  return public._greview_own(m.staff_id);
end $$;
create or replace function public.greview_claim_del(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_me(); v bigint;
begin
  delete from public.greview_claims c where c.id = p_id and c.staff_id = m.staff_id and c.st = 'new' returning c.id into v;
  if v is null then raise exception 'Quản lý đã xem khách này nên không xóa được.'; end if;
  return public._greview_own(m.staff_id);
end $$;

-- Quản lý đối chiếu: ok = thấy trên map, no = không thấy, new = xem lại
create or replace function public.greview_check(p_id bigint, p_st text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_ql(); v bigint;
begin
  if p_st is null or p_st not in ('ok', 'no', 'new') then raise exception 'Không rõ kết quả.'; end if;
  update public.greview_claims c set st = p_st, checked_by = case when p_st <> 'new' then m.email end, checked_at = case when p_st <> 'new' then now() end where c.id = p_id returning c.id into v;
  if v is null then raise exception 'Nhân viên đã xóa khách này.'; end if;
  return '{"status": "success"}'::jsonb;
end $$;

-- Tên, số điện thoại in trên thẻ: lưu trong cài đặt, không để trong mã nguồn công khai
create or replace function public.greview_contact_save(p_name text, p_phone text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._greview_ql();
  if length(btrim(coalesce(p_name, ''))) not between 1 and 30 then raise exception 'Nhập tên in trên thẻ, tối đa 30 chữ.'; end if;
  if regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') !~ '^0[0-9]{9}$' then raise exception 'Số điện thoại phải đủ 10 số.'; end if;
  update public.settings s set value = s.value || jsonb_build_object('who', btrim(p_name), 'tel', regexp_replace(p_phone, '\D', '', 'g')) where s.key = 'GREVIEW';
  return public._greview_cfg();
end $$;

-- claims: chờ duyệt (cũ trước) + đã duyệt 3 ngày gần nhất · hit = NV đó có khách mở mã trong 24 giờ trước lúc khai · dup = tên này đã khai / duyệt chỗ khác
-- rec: từ ngày bắt đầu, map tăng bao nhiêu so với số đã duyệt
create or replace function public.greview_board() returns jsonb language plpgsql security definer set search_path = '' as $$
declare t date := public.vn_today(); c jsonb := public._greview_cfg(); v_codes jsonb; v_base public.greview_days; v_last public.greview_days;
begin
  perform public._greview_ql();
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', public._greview_code(s.id)) order by s.sort, s.id), '[]'::jsonb) into v_codes
    from public.staff s where not s.hidden and c -> 'depts' ? s.dept;
  select * into v_base from public.greview_days x where x.d >= coalesce((c ->> 'from')::date, t - 3650) order by x.d limit 1;
  select * into v_last from public.greview_days x where x.d <= t order by x.d desc limit 1;
  return jsonb_build_object('cfg', c, 'stat', public._greview_stat(), 'today', public._greview_staff(t, t), 'yest', public._greview_staff(t - 1, t - 1), 'week', public._greview_staff(t - 6, t), 'codes', v_codes,
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'at', x.at, 'st', x.st, 'staff', s.name,
        'hit', (select max(h.at) from public.greview_hits h where h.staff_id = x.staff_id and h.at between x.at - interval '24 hours' and x.at),
        'dup', (select s2.name from public.greview_claims y join public.staff s2 on s2.id = y.staff_id where y.id <> x.id and lower(y.name) = lower(x.name) and y.st <> 'no' order by y.id limit 1)) order by x.id), '[]'::jsonb)
      from public.greview_claims x join public.staff s on s.id = x.staff_id where x.st = 'new' or x.checked_at > now() - interval '3 days'),
    'rec', jsonb_build_object('from', v_base.d, 'at', v_last.d, 'grew', v_last.total - v_base.total,
      'ok', (select count(*) from public.greview_claims y where y.st = 'ok'), 'wait', (select count(*) from public.greview_claims y where y.st = 'new')),
    'desk', (select count(*) from public.greview_hits h where h.staff_id is null and h.d > t - 7),
    'pool', (select jsonb_build_object('all', count(*), 'left', count(*) filter (where g.st = 'new'), 'sent', count(*) filter (where g.st = 'sent'), 'stop', count(*) filter (where g.st = 'stop')) from public.greview_custs g),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('d', x.d, 'total', x.total, 'rating', x.rating) order by x.d), '[]'::jsonb) from (select * from public.greview_days y order by y.d desc limit 14) x));
end $$;

revoke execute on function public._greview_code(text), public.greview_hit(text, text, text), public._greview_staff(date, date), public._greview_own(text), public.greview_mine(), public.greview_claim(text), public.greview_claim_del(bigint),
  public.greview_check(bigint, text), public.greview_contact_save(text, text), public.greview_board() from public, anon, authenticated;
grant execute on function public.greview_mine(), public.greview_claim(text), public.greview_claim_del(bigint), public.greview_check(bigint, text), public.greview_contact_save(text, text), public.greview_board() to authenticated;
grant execute on function public.greview_hit(text, text, text) to service_role;
commit;
