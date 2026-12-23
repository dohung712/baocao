-- B8 khoá hai hàm xếp hạng (002120): đăng nhập mà không có trong memberships thì không lấy được gì; người của 351 và máy chủ dùng như cũ
\set ON_ERROR_STOP 1
begin;
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into staff(id, name, dept) values ('lk1', 'NV Khoa Mot', 'TestLK1'), ('lk2', 'NV Khoa Hai', 'TestLK2');
insert into shifts(staff_id, d, pos) values ('lk1', public.vn_today(), 'All In One'), ('lk2', public.vn_today(), 'PG');
insert into memberships(email, role, staff_id, stores, active) values ('lk1@x.vn', 'employee', 'lk1', '{TestLK1}', true), ('lk2@x.vn', 'employee', 'lk2', '{TestLK2}', false);
set local role authenticated;
do $$ declare p text[]; v jsonb; e text; begin
  foreach e in array array['nguoi-ngoai@x.vn', 'lk2@x.vn', ''] loop   -- tài khoản tool khác · tài khoản 351 đã khoá · không có phiên
    perform set_config('request.jwt.claims', jsonb_build_object('email', e, 'role', 'authenticated')::text, true);
    begin p := public.rank_pool(); raise exception 'FAIL: "%" gọi được rank_pool', e;
    exception when others then if sqlerrm not like '%chưa được cấp quyền%' then raise; end if; end;
    begin perform public.staff_total('lk1'); raise exception 'FAIL: "%" gọi được staff_total', e;
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claims', '{"email":"lk1@x.vn","role":"authenticated"}', true);
  p := public.rank_pool();
  if p is null or not 'lk1' = any(p) or 'lk2' = any(p) then raise exception 'FAIL: NV 351 nhận sai danh sách: %', p; end if;
  v := public.report_form('lk1', public.vn_today());   -- màn hình của NV vẫn có tổng sao (staff_total gọi bên trong)
  if (v ->> 'total_star')::int is distinct from (select total_star from public.staff_stars where id = 'lk1') then raise exception 'FAIL: tổng sao trong báo cáo sai: %', v ->> 'total_star'; end if;
end $$;
set local role service_role;
do $$ declare p text[]; begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  p := public.rank_pool();
  if p is null or not 'lk1' = any(p) or 'lk2' = any(p) then raise exception 'FAIL: máy chủ nhận sai danh sách: %', p; end if;
end $$;
rollback;
\echo lock_rank_test OK
