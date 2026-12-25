-- D158 nhắc theo môn: chỉ quản lý ghi và xem, đúng siêu thị, nhắc lại trong ngày giữ 1 dòng
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
insert into public.staff(id, name, dept) values ('nd1', 'Nd Một', 'TGDĐ'), ('nd2', 'Nd Hai', 'Topzone');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('nd1@x.vn', 'employee', 'nd1', '{TGDĐ}', true), ('ndm@x.vn', 'manager', null, '{TGDĐ}', true), ('ndo@x.vn', 'owner', null, '{}', true);
do $$
declare r jsonb; hit boolean;
begin
  perform pg_temp.as_user('ndm@x.vn');
  perform pg_temp.ok(public.nudge_save('nd1', array['Loa', ' Loa ', 'Tai nghe']) = 2, 'môn trùng tính 1');
  perform public.nudge_save('nd1', array['Loa']);
  hit := false; begin perform public.nudge_save('nd2', array['Loa']); exception when others then hit := true; end; perform pg_temp.ok(hit, 'quản lý không nhắc siêu thị khác');
  hit := false; begin perform public.nudge_save('nd1', array[]::text[]); exception when others then hit := true; end; perform pg_temp.ok(hit, 'chưa chọn môn');
  perform pg_temp.as_user('ndo@x.vn'); perform public.nudge_save('nd2', array['Loa']);
  insert into public.item_nudges(staff_id, item, d) values ('nd2', 'Cũ', public.vn_today() - 40);
  r := public.nudge_list(); perform pg_temp.ok((select count(*) from jsonb_array_elements(r) x where x ->> 's' in ('nd1', 'nd2')) = 3, 'đủ 3 dòng, bỏ dòng cũ: ' || r::text);
  perform pg_temp.as_user('nd1@x.vn');
  hit := false; begin perform public.nudge_list(); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không xem');
  hit := false; begin perform public.nudge_save('nd1', array['Loa']); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không ghi');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.nudge_list()', 'execute') and not has_table_privilege('authenticated', 'public.item_nudges', 'select'), 'quyền');
end $$;
rollback;
