-- D151 streak_board: ai đăng nhập cũng xem được cả siêu thị, chỉ lấy thẻ dùng được trước hôm nay, OFF, cam kết đã nhận
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
insert into public.staff(id, name, dept, hidden) values ('sk1', 'Sk Một', 'TGDĐ', false), ('sk2', 'Sk Hai', 'Topzone', false), ('sk3', 'Sk Nghỉ', 'TGDĐ', true), ('sk4', 'Sk Quản', 'Quản Lý', false);
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('sk1@x.vn', 'employee', 'sk1', '{TGDĐ}', true);
insert into public.bi_files(file_id, kind, channel, staff_id, month, data_through, status, processed_at, data) select f, 'staff_card', 'TGD', s, to_char(public.vn_today() + n, 'YYYY-MM'), public.vn_today() + n, st, now() + q * interval '1 minute', x::jsonb from (values
  ('skA', 'sk1', -1, 'ok', 0, '{"staff":{"revenue_qd":10,"revenue_target":600,"contest_total":2},"programs":[{"name":"Loa","pct":5}],"nodata_programs":["OPPO"]}'),
  ('skB', 'sk1', -1, 'ok', 1, '{"staff":{"revenue_qd":12,"revenue_target":600,"contest_total":2},"programs":[{"name":"Loa","pct":6}],"nodata_programs":null}'),
  ('skC', 'sk1', -2, 'ok', 0, '{"_check":{"hold":true},"staff":{"revenue_qd":99}}'), ('skD', 'sk1', 0, 'ok', 0, '{"staff":{"revenue_qd":77}}'), ('skE', 'sk1', -3, 'error', 0, '{}'), ('skF', 'sk1', -40, 'ok', 0, '{"staff":{"revenue_qd":5}}'),
  ('skG', 'sk2', -1, 'ok', 0, '{"staff":{"revenue_qd":20}}'), ('skH', 'sk3', -1, 'ok', 0, '{"staff":{"revenue_qd":30}}')) v(f, s, n, st, q, x);
insert into public.shifts(staff_id, d, slots, ranges) values ('sk1', public.vn_today() - 2, '{}', null), ('sk1', public.vn_today() - 3, '{}', '[]'), ('sk1', public.vn_today() - 4, '{1,2}', null), ('sk1', public.vn_today(), '{}', null);
insert into public.day_commits(staff_id, d, rev_need, items, pick, got_items, accepted_at) values ('sk1', public.vn_today(), 5, '[]', '[{"n":"Loa","q":1},{"n":"Loa","q":1}]', '[{"n":"Loa","ok":true}]', now()), ('sk2', public.vn_today(), 5, '[]', '[{"n":"Loa","q":1}]', null, null);
do $$
declare r jsonb; m jsonb;
begin
  perform pg_temp.as_user('sk1@x.vn'); r := public.streak_board();
  select jsonb_agg(c order by c ->> 's') into m from jsonb_array_elements(r -> 'cards') c where c ->> 's' like 'sk%';
  perform pg_temp.ok(jsonb_array_length(m) = 2 and m -> 0 ->> 'r' = '12' and m -> 0 -> 'p' = '[["Loa", 6]]'::jsonb and m -> 0 -> 'z' = '[]'::jsonb and m -> 1 ->> 's' = 'sk2', 'thẻ mới nhất mỗi ngày, bỏ thẻ giữ lại / lỗi / hôm nay / quá cũ / bạn đã nghỉ: ' || m::text);
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r -> 'staff') s where s ->> 'id' in ('sk1', 'sk2')) = 2 and not exists (select 1 from jsonb_array_elements(r -> 'staff') s where s ->> 'id' in ('sk3', 'sk4')), 'danh sách bạn');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r -> 'off') s where s ->> 's' = 'sk1') = 2, 'ngày OFF: ' || (r -> 'off')::text);
  select jsonb_agg(c) into m from jsonb_array_elements(r -> 'commits') c where c ->> 's' like 'sk%';
  perform pg_temp.ok(jsonb_array_length(m) = 1 and m -> 0 -> 'i' = '["Loa"]'::jsonb and m -> 0 -> 'ok' = '["Loa"]'::jsonb, 'cam kết đã nhận, môn trùng tính 1: ' || m::text);
  perform pg_temp.as_user('la@x.vn');
  begin perform public.streak_board(); raise exception 'KHONG_LOI'; exception when others then if sqlerrm = 'KHONG_LOI' then raise exception 'FAIL: người lạ đọc được'; end if; end;
  perform pg_temp.ok(not has_function_privilege('anon', 'public.streak_board()', 'execute') and not has_function_privilege('authenticated', 'public._streak_data()', 'execute') and has_function_privilege('service_role', 'public._streak_data()', 'execute'), 'quyền gọi');
end $$;
rollback;
