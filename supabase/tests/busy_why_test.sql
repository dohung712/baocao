-- D160 Lý do riêng khi không đăng ký bận được: đúng ngày trễ cam kết, ngày quên bài, chỉ xem của mình
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
insert into public.staff(id, name, dept) values ('bw1', 'Bw Một', 'Topzone'), ('bw2', 'Bw Hai', 'TGDĐ');
insert into public.memberships(email, role, staff_id, stores, active) values ('bw1@x.vn', 'employee', 'bw1', '{Topzone}', true), ('bw2@x.vn', 'employee', 'bw2', '{TGDĐ}', true);
do $$
declare w date := date_trunc('week', public.vn_today())::date; m date := date_trunc('month', public.vn_today())::date; r jsonb; hit boolean := false;
begin
  insert into public.day_commits(d, staff_id, late_at, late_n, lock_week) values (m, 'bw1', now(), 1, null), (m + 1, 'bw1', now(), 2, null), (m + 2, 'bw1', now(), 3, w + 7), (m - 1, 'bw1', now(), 1, null), (m + 3, 'bw1', null, null, null);
  insert into public.en_days(staff_id, d, n, miss_n, lock_from, lock_to) values ('bw1', w, 11, 1, null, null), ('bw1', w + 1, 12, 2, w + 7, w + 13);
  perform pg_temp.as_user('bw1@x.vn'); r := public.busy_why('bw1');
  perform pg_temp.ok(r -> 'commit' = jsonb_build_array(jsonb_build_object('wk', w + 7, 'days', jsonb_build_array(m, m + 1, m + 2))), 'cam kết ' || r::text);
  perform pg_temp.ok(r -> 'en' = case when public._en_free('bw1') then '[]'::jsonb else jsonb_build_array(jsonb_build_object('from', w + 7, 'to', w + 13, 'days', jsonb_build_array(w, w + 1))) end, 'Tiếng Anh ' || r::text);
  perform pg_temp.as_user('bw2@x.vn'); perform pg_temp.ok(public.busy_why('bw2') = '{"en": [], "commit": [], "taken": {}}', 'không bị khoá');
  insert into public.staff(id, name, dept) values ('bw3', 'Bw Ba', 'TGDĐ'), ('bw4', 'Bw Bốn', 'TGDĐ');
  insert into public.busy(busy_date, staff_id, type, need_ok, off_ok) values (w + 8, 'bw1', 'OFF', false, null), (w + 8, 'bw2', 'OFF', false, null), (w + 8, 'bw3', 'OFF', false, null), (w + 8, 'bw4', 'OFF', true, false);
  perform pg_temp.ok(public.busy_why('bw2') -> 'taken' = jsonb_build_object(w + 8, 1), 'đếm cùng siêu thị, bỏ mình và người không được duyệt ' || public.busy_why('bw2')::text);
  begin perform public.busy_why('bw1'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'không xem của người khác');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.busy_why(text)', 'execute'), 'quyền');
end $$;
rollback;
