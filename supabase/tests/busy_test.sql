-- D119: đăng ký bận phải chọn ca · mỗi siêu thị (bộ phận) tối đa BUSY_MAX_STORE NV bận + OFF / ngày · QL không bị giới hạn
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
insert into public.staff(id, name, dept) values ('bz1', 'Bz Một', 'BZA'), ('bz2', 'Bz Hai', 'BZA'), ('bz3', 'Bz Ba', 'BZA'), ('bz4', 'Bz Bốn', 'BZB');
insert into public.memberships(email, role, staff_id, stores, active) values
  ('bz1@x.vn', 'employee', 'bz1', '{BZA}', true), ('bz2@x.vn', 'employee', 'bz2', '{BZA}', true), ('bz3@x.vn', 'employee', 'bz3', '{BZA}', true), ('bz4@x.vn', 'employee', 'bz4', '{BZB}', true);
insert into public.settings(key, value) values ('BUSY_LOCK_ENABLED', 'false'::jsonb) on conflict (key) do update set value = excluded.value;
do $$
declare d date := public.vn_today() + 3; r jsonb; ok boolean;
begin
  -- 1. Bận không chọn ca → lỗi
  perform pg_temp.as_user('bz1@x.vn');
  ok := false;
  begin perform public.busy_set('bz1', d, 'BAN', '{}'); exception when others then ok := sqlerrm like 'Chọn ca bận%'; end;
  if not ok then raise exception 'FAIL: bận không chọn ca phải bị chặn'; end if;
  -- 2. Bận có ca → lưu
  r := public.busy_set('bz1', d, 'BAN', '{2,3}');
  if r ->> 'status' <> 'success' then raise exception 'FAIL: bận có ca %', r; end if;
  -- 3. OFF người thứ 2 cùng siêu thị → được
  perform pg_temp.as_user('bz2@x.vn');
  r := public.busy_set('bz2', d, 'OFF', '{}');
  if r ->> 'status' <> 'success' then raise exception 'FAIL: người thứ 2 %', r; end if;
  -- 4. Người thứ 3 cùng siêu thị → đủ (full)
  perform pg_temp.as_user('bz3@x.vn');
  r := public.busy_set('bz3', d, 'BAN', '{1}');
  if r ->> 'status' <> 'full' then raise exception 'FAIL: người thứ 3 phải full %', r; end if;
  -- 5. Siêu thị khác cùng ngày → được
  perform pg_temp.as_user('bz4@x.vn');
  r := public.busy_set('bz4', d, 'OFF', '{}');
  if r ->> 'status' <> 'success' then raise exception 'FAIL: siêu thị khác %', r; end if;
  -- 6. NV đã đăng ký sửa lại (bận → OFF) vẫn được dù đủ người
  perform pg_temp.as_user('bz1@x.vn');
  r := public.busy_set('bz1', d, 'OFF', '{}');
  if r ->> 'status' <> 'success' then raise exception 'FAIL: sửa đăng ký cũ %', r; end if;
  raise notice 'busy_test OK';
end $$;
rollback;
