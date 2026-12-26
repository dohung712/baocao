-- D165 doanh thu theo tháng: chỉ quản lý xem / nhập / xoá, bảng khoá hẳn. Số trong bài thử là số giả.
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text, va text default '') returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true), set_config('request.headers', json_build_object('x-view-as', va)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.no(q text, t text) returns void language plpgsql as $$ declare hit boolean := false; begin begin execute q; exception when others then hit := true; end; perform pg_temp.ok(hit, t); end $$;
insert into public.staff(id, name, dept) values ('mr1', 'Mr Một', 'TGDĐ');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('mr1@x.vn', 'employee', 'mr1', '{TGDĐ}', true), ('mrm@x.vn', 'manager', null, '{TGDĐ}', true), ('mro@x.vn', 'owner', null, '{}', true), ('mrx@x.vn', 'manager', null, '{TGDĐ}', false);
do $$
declare r jsonb; cur text := to_char(public.vn_today(), 'YYYY-MM'); nxt text := to_char(public.vn_today() + interval '1 month', 'YYYY-MM'); two text := '{"TGD":{"t":100,"a":120},"AAR":{"t":200,"a":190.5}}'; u text;
begin
  delete from public.month_revenue;
  perform pg_temp.as_user('mrm@x.vn');
  perform public.month_rev_save('2025-01', null, two::jsonb); perform public.month_rev_save('2025-01', '2025-01-31', jsonb_set(two::jsonb, '{TGD,a}', '130'));
  r := public.month_rev_list();
  perform pg_temp.ok(jsonb_array_length(r) = 2 and (r -> 1 ->> 'a')::numeric = 130 and r -> 1 ->> 'to' is null, 'nhập rồi sửa: ' || r::text);
  perform pg_temp.as_user('mro@x.vn');
  perform public.month_rev_save(nxt, null, '{"TGD":{"t":100,"a":null},"AAR":{"t":200}}');
  perform pg_temp.ok((select count(*) from public.month_revenue where month = nxt and actual is null) = 2, 'tháng sau chỉ có target');
  perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', nxt, two), 'tháng sau không nhập doanh thu');
  if to_char(public.vn_today() + 1, 'YYYY-MM') = cur then perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', cur, two), 'tháng chưa hết phải có ngày'); end if;
  perform pg_temp.no(format('select public.month_rev_save(%L, %L, %L)', '2025-02', '2025-03-01', two), 'ngày ngoài tháng');
  perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', '2025-02', '{"TGD":{"t":100,"a":1}}'), 'thiếu 1 siêu thị thì không lưu gì');
  perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', '2025-02', '{"TGD":{"t":0,"a":1},"AAR":{"t":1,"a":1}}'), 'target 0');
  perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', '2025-13', two), 'tháng sai');
  perform pg_temp.ok(not exists (select 1 from public.month_revenue where month = '2025-02'), 'lỗi thì không để lại nửa tháng');
  -- tháng cũ được trống target, tháng này và tháng tới thì không
  perform public.month_rev_save('2023-04', null, '{"TGD":{"t":null,"a":70},"AAR":{"a":80}}');
  select x into r from jsonb_array_elements(public.month_rev_list()) x where x ->> 'm' = '2023-04' and x ->> 's' = 'AAR';
  perform pg_temp.ok(r -> 't' = 'null'::jsonb and (r ->> 'a')::numeric = 80, 'tháng cũ trống target: ' || coalesce(r::text, 'null'));
  perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', '2023-05', '{"TGD":{"t":null,"a":70},"AAR":{}}'), 'trống cả hai');
  perform pg_temp.no(format('select public.month_rev_save(%L, %L, %L)', cur, public.vn_today(), '{"TGD":{"a":70},"AAR":{"a":80}}'), 'tháng này phải có target');
  perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', nxt, '{"TGD":{},"AAR":{"t":5}}'), 'tháng tới phải có target');
  perform pg_temp.ok(not exists (select 1 from public.month_revenue where month = '2023-05'), 'lỗi thì không để lại nửa tháng (2)');
  -- không phải quản lý: nhân viên, quản lý đã khoá, người lạ, chủ quản đang xem như nhân viên
  foreach u in array array['mr1@x.vn', 'mrx@x.vn', 'la@x.vn', ''] loop
    perform pg_temp.as_user(u);
    perform pg_temp.no('select public.month_rev_list()', 'không xem: ' || u);
    perform pg_temp.no(format('select public.month_rev_save(%L, null, %L)', '2025-01', two), 'không nhập: ' || u);
    perform pg_temp.no('select public.month_rev_del(''2025-01'')', 'không xoá: ' || u);
  end loop;
  perform pg_temp.as_user('mro@x.vn', 'emp:' || encode(convert_to('mr1', 'utf8'), 'base64'));
  perform pg_temp.no('select public.month_rev_list()', 'xem như nhân viên thì cũng không thấy');
  perform pg_temp.as_user('mrm@x.vn'); perform public.month_rev_del('2025-01');
  perform pg_temp.ok(not exists (select 1 from public.month_revenue where month = '2025-01'), 'xoá');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.month_revenue'::regclass), 'RLS bật');
  foreach u in array array['select', 'insert', 'update', 'delete'] loop perform pg_temp.ok(not has_table_privilege('authenticated', 'public.month_revenue', u) and not has_table_privilege('anon', 'public.month_revenue', u), 'bảng khoá: ' || u); end loop;
  perform pg_temp.ok(not has_function_privilege('anon', 'public.month_rev_list()', 'execute') and not has_function_privilege('anon', 'public.month_rev_save(text, date, jsonb)', 'execute') and not has_function_privilege('anon', 'public.month_rev_del(text)', 'execute'), 'chưa đăng nhập không gọi được');
end $$;
-- gọi thẳng bằng vai trò thật của trình duyệt
select pg_temp.as_user('mr1@x.vn') \g /dev/null
set local role authenticated;
do $$ declare hit boolean := false; begin begin perform 1 from public.month_revenue; exception when insufficient_privilege then hit := true; end; if not hit then raise exception 'FAIL: nhân viên đọc thẳng được bảng'; end if; end $$;
rollback;
