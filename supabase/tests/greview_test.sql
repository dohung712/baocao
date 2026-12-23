-- D137 Đánh giá Google: quyền, đếm lượt mời, chia khách cũ, tiến độ
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.fails(q text, like_ text) returns void language plpgsql as $$ begin execute q; raise exception 'KHONG_LOI'; exception when others then if sqlerrm not like like_ then raise exception 'FAIL: % → %', q, sqlerrm; end if; end $$;
insert into public.staff(id, name, dept) values ('gr1', 'Gr Một', 'Topzone'), ('gr2', 'Gr Hai', 'Topzone'), ('gr3', 'Gr Ba', 'TGDĐ'), ('gr9', 'Gr Chín', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('gr1@x.vn', 'employee', 'gr1', '{Topzone}', true), ('gr2@x.vn', 'employee', 'gr2', '{Topzone}', true), ('gr3@x.vn', 'employee', 'gr3', '{TGDĐ}', true), ('grq@x.vn', 'owner', 'gr9', '{}', true);
delete from public.greview_days; delete from public.greview_custs; delete from public.greview_log;
update public.settings set value = jsonb_build_object('on', true, 'goal', 1000, 'from', public.vn_today() - 10, 'to', public.vn_today() + 89, 'old', 2, 'depts', '["Topzone"]'::jsonb, 'place', 'x') where key = 'GREVIEW';
insert into public.greview_days(d, total, rating) values (public.vn_today() - 10, 40, 4.3), (public.vn_today() - 7, 50, 4.3), (public.vn_today() - 1, 80, 4.4);
do $$
declare r jsonb; i bigint; t date := public.vn_today();
begin
  -- quản lý nạp khách cũ: trùng trong danh sách, trùng lần sau, số sai
  perform pg_temp.as_user('grq@x.vn');
  r := public.greview_import('[{"name":"A","phone":"0901000001","bought":"2026-12-01"},{"name":"A2","phone":"0901000001"},{"name":"B","phone":"0901000002","bought":"2026-12-10"},{"name":"C","phone":"0901000003","bought":"2026-11-01"},{"name":"D","phone":"123"}]');
  perform pg_temp.ok((r ->> 'added')::int = 3, 'nạp 3 khách ' || r::text);
  r := public.greview_import('[{"name":"A","phone":"0901000001"}]'); perform pg_temp.ok((r ->> 'dup')::int = 1 and (r ->> 'added')::int = 0, 'trùng thì bỏ qua');
  -- tiến độ: (100 − 50) / 7 ngày, còn 90 ngày tính cả hôm nay
  r := public.greview_day_save(100, 4.5, 1);
  perform pg_temp.ok((r ->> 'gain')::int = 20 and (r ->> 'left')::int = 90 and (r ->> 'need')::numeric = 10.0 and (r ->> 'pace')::numeric = 7.14 and (r ->> 'fc')::int = 743 and (r ->> 'today')::boolean, 'tiến độ ' || r::text);
  r := public.greview_day_save(101, 4.5, 0); perform pg_temp.ok((select count(*) from public.greview_days where d = t) = 1 and (r ->> 'total')::int = 101, 'nhập lại thì đè');
  perform pg_temp.fails('select public.greview_day_save(9999, 4.5, 0)', '%Lệch%'); perform pg_temp.fails('select public.greview_day_save(100, 9, 0)', '%Số sao%');
  -- NV Topzone: chia 2 khách mua gần nhất, gọi lại không chia thêm
  perform pg_temp.as_user('gr1@x.vn'); r := public.greview_mine();
  perform pg_temp.ok(jsonb_array_length(r -> 'custs') = 2 and r #>> '{custs,0,name}' = 'B', 'chia khách mới nhất trước ' || r::text);
  i := (r #>> '{custs,0,id}')::bigint; r := public.greview_mine(); perform pg_temp.ok(jsonb_array_length(r -> 'custs') = 2, 'không chia thêm');
  perform public.greview_tap('qr'); perform public.greview_tap('no'); perform public.greview_tap('card'); r := public.greview_tap('undo');
  perform pg_temp.ok((r ->> 'served')::int = 2 and (r ->> 'inv')::int = 1, 'đếm và bớt lượt ' || r::text);
  perform pg_temp.fails('select public.greview_tap(''abc'')', '%Không rõ%');
  perform public.greview_old(i, 'sent'); r := public.greview_mine();
  perform pg_temp.ok((r ->> 'old')::int = 1 and jsonb_array_length(r -> 'custs') = 1, 'nhắn xong thì hôm nay không chia bù ' || r::text);
  perform pg_temp.fails(format('select public.greview_old(%s, ''stop'')', i), '%không còn%');
  -- bạn khác không đụng được khách của mình, nhận phần còn lại; giữ quá 3 ngày thì chia lại
  perform pg_temp.as_user('gr2@x.vn'); select id into i from public.greview_custs where given_to = 'gr1' and st = 'new';
  perform pg_temp.fails(format('select public.greview_old(%s, ''sent'')', i), '%không còn%');
  r := public.greview_mine(); perform pg_temp.ok(jsonb_array_length(r -> 'custs') = 1, 'chỉ còn 1 khách chưa chia');
  update public.greview_custs set given_on = t - 4 where id = i; r := public.greview_mine(); perform pg_temp.ok(jsonb_array_length(r -> 'custs') = 2, 'chia lại khách bị bỏ quên');
  -- ngày nghỉ không chia khách mới
  perform public.greview_old(i, 'skip'); update public.greview_custs set given_to = null, given_on = null where st = 'new';
  insert into public.shifts(staff_id, d, slots) values ('gr2', t, '{}') on conflict (staff_id, d) do update set slots = '{}';
  r := public.greview_mine(); perform pg_temp.ok(jsonb_array_length(r -> 'custs') = 0, 'ngày nghỉ không chia');
  -- TGDĐ không thấy mục này, NV không dùng được phần quản lý
  perform pg_temp.as_user('gr3@x.vn'); perform pg_temp.ok(public.greview_mine() = '{"on": false}'::jsonb, 'TGDĐ không thấy');
  perform pg_temp.fails('select public.greview_board()', '%Chỉ quản lý%'); perform pg_temp.fails('select public.greview_import(''[]'')', '%Chỉ quản lý%'); perform pg_temp.fails('select public.greview_day_save(1, 5, 0)', '%Chỉ quản lý%');
  perform pg_temp.as_user('grq@x.vn'); r := public.greview_board();
  perform pg_temp.ok((select (x ->> 'inv')::int = 1 and (x ->> 'served')::int = 2 and (x ->> 'old')::int = 1 from jsonb_array_elements(r -> 'today') x where x ->> 'id' = 'gr1'), 'bảng QL ' || r::text);
  perform pg_temp.ok((r #>> '{pool,all}')::int = 3 and (r #>> '{pool,sent}')::int = 1, 'đếm khách cũ');
  r := public.greview_cfg_save(5, t + 30, 800); perform pg_temp.ok((r ->> 'old')::int = 5 and r ->> 'place' = 'x', 'lưu cài đặt, giữ phần khác');
  perform pg_temp.ok(public.greview_export() -> 'stat' is not null, 'ảnh sáng');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.greview_mine()', 'execute') and not has_function_privilege('authenticated', 'public.greview_export()', 'execute') and not has_function_privilege('authenticated', 'public._greview_stat()', 'execute'), 'quyền gọi hàm');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.greview_custs', 'select') and not has_table_privilege('anon', 'public.greview_custs', 'select'), 'số điện thoại khách không đọc thẳng được');
end $$;
rollback;
