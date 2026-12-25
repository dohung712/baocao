-- D137 Đánh giá Google: quyền, đếm lượt mời, chia khách cũ, tiến độ
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.fails(q text, like_ text) returns void language plpgsql as $$ begin execute q; raise exception 'KHONG_LOI'; exception when others then if sqlerrm not like like_ then raise exception 'FAIL: % → %', q, sqlerrm; end if; end $$;
insert into public.staff(id, name, dept) values ('gr1', 'Gr Một', 'Topzone'), ('gr2', 'Gr Hai', 'Topzone'), ('gr3', 'Gr Ba', 'TGDĐ'), ('gr9', 'Gr Chín', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('gr1@x.vn', 'employee', 'gr1', '{Topzone}', true), ('gr2@x.vn', 'employee', 'gr2', '{Topzone}', true), ('gr3@x.vn', 'employee', 'gr3', '{TGDĐ}', true), ('grq@x.vn', 'owner', 'gr9', '{}', true);
delete from public.greview_days; delete from public.greview_custs; delete from public.greview_log; delete from public.greview_hits; delete from public.greview_claims;
do $$ begin if (select value -> 'depts' from public.settings where key = 'GREVIEW') is distinct from '["Topzone", "TGDĐ"]'::jsonb then raise exception 'D142: chưa mở cho TGDĐ'; end if; end $$;
update public.settings set value = jsonb_build_object('on', true, 'goal', 1000, 'from', public.vn_today() - 10, 'to', public.vn_today() + 89, 'old', 2, 'depts', '["Topzone"]'::jsonb, 'place', 'x') where key = 'GREVIEW';
insert into public.greview_days(d, total, rating) values (public.vn_today() - 10, 40, 4.3), (public.vn_today() - 7, 50, 4.3), (public.vn_today() - 1, 80, 4.4);
do $$
declare r jsonb; i bigint; j bigint; c1 text; c2 text; t date := public.vn_today();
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
  perform pg_temp.as_user('gr3@x.vn'); perform pg_temp.ok(public.greview_mine() = '{"on": false}'::jsonb, 'nhóm chưa mở thì không thấy');
  perform pg_temp.fails('select public.greview_board()', '%Chỉ quản lý%'); perform pg_temp.fails('select public.greview_import(''[]'')', '%Chỉ quản lý%'); perform pg_temp.fails('select public.greview_day_save(1, 5, 0)', '%Chỉ quản lý%');
  perform pg_temp.as_user('grq@x.vn'); r := public.greview_board();
  perform pg_temp.ok((select (x ->> 'inv')::int = 1 and (x ->> 'served')::int = 2 and (x ->> 'old')::int = 1 from jsonb_array_elements(r -> 'today') x where x ->> 'id' = 'gr1'), 'bảng QL ' || r::text);
  perform pg_temp.ok((r #>> '{pool,all}')::int = 3 and (r #>> '{pool,sent}')::int = 1, 'đếm khách cũ');
  -- D138: mã riêng, máy chủ tự đếm khách mở mã
  perform pg_temp.as_user('gr1@x.vn'); c1 := public.greview_mine() ->> 'code'; perform pg_temp.ok(c1 ~ '^[a-z0-9]{5}$' and c1 = public.greview_mine() ->> 'code', 'mã riêng, gọi lại không đổi');
  perform pg_temp.as_user('gr2@x.vn'); c2 := public.greview_mine() ->> 'code'; perform pg_temp.ok(c1 <> c2, 'mỗi bạn 1 mã');
  perform pg_temp.ok(public.greview_hit(c1, 's', 'may00000001') and not public.greview_hit(c1, 's', 'may00000001') and not public.greview_hit(c2, 'q', 'may00000001'), '1 máy khách tính 1 lần, cho bạn đầu tiên');
  perform pg_temp.ok(not public.greview_hit('zzzzz', 's', 'may00000002') and not public.greview_hit(c1, 'x', 'may00000002') and not public.greview_hit(c1, 's', 'A;--') and not public.greview_hit(null, null, null), 'mã lạ, kênh lạ, máy lạ: bỏ qua');
  perform pg_temp.ok(public.greview_hit(c1, 'o', 'may00000003') and public.greview_hit('quay', 'b', 'may00000004'), 'khách cũ, bảng để bàn');
  update public.greview_hits set at = now() - interval '31 days', d = t - 31 where dev = 'may00000001'; perform pg_temp.ok(public.greview_hit(c2, 'q', 'may00000001'), 'quá 30 ngày tính lại');
  -- khai đánh giá, quản lý duyệt
  perform pg_temp.as_user('gr1@x.vn'); r := public.greview_claim('  Trần   Bình '); i := (r #>> '{claims,0,id}')::bigint;
  perform pg_temp.ok(r #>> '{claims,0,name}' = 'Trần Bình' and r #>> '{claims,0,st}' = 'new' and (r ->> 'ok')::int = 0 and (r ->> 'hits')::int = 1, 'khai xong thì chờ duyệt ' || r::text);
  perform pg_temp.fails('select public.greview_claim(''trần bình'')', '%đã ghi khách%'); perform pg_temp.fails('select public.greview_claim('' '')', '%Ghi đúng tên%');
  perform pg_temp.fails(format('select public.greview_check(%s, ''ok'')', i), '%Chỉ quản lý%');
  perform pg_temp.as_user('gr3@x.vn'); perform pg_temp.fails('select public.greview_claim(''Ai Đó'')', '%chưa mở%');
  update public.settings set value = value || '{"depts": ["Topzone", "TGDĐ"]}'::jsonb where key = 'GREVIEW'; r := public.greview_mine(); perform pg_temp.ok((r ->> 'on')::boolean and r ->> 'code' ~ '^[a-z0-9]{5}$', 'D142: TGDĐ có mã riêng');
  r := public.greview_claim('Khách TGDĐ'); perform public.greview_claim_del((r #>> '{claims,0,id}')::bigint); update public.greview_custs set given_to = null, given_on = null where given_to = 'gr3'; update public.settings set value = value || '{"depts": ["Topzone"]}'::jsonb where key = 'GREVIEW';
  perform pg_temp.as_user('gr2@x.vn'); perform pg_temp.fails(format('select public.greview_claim_del(%s)', i), '%không xóa%'); r := public.greview_claim('Trần Bình'); j := (r #>> '{claims,0,id}')::bigint;
  update public.greview_hits set at = now() - interval '2 days' where staff_id = 'gr2';
  perform pg_temp.as_user('grq@x.vn'); r := public.greview_board();
  perform pg_temp.ok(jsonb_array_length(r -> 'claims') = 2 and (select x ->> 'hit' is not null and x ->> 'dup' = 'Gr Hai' from jsonb_array_elements(r -> 'claims') x where (x ->> 'id')::bigint = i)
    and (select x ->> 'hit' is null and x ->> 'dup' = 'Gr Một' from jsonb_array_elements(r -> 'claims') x where (x ->> 'id')::bigint = j), 'báo trùng tên, không có khách mở mã ' || (r -> 'claims')::text);
  perform public.greview_check(i, 'ok'); perform public.greview_check(j, 'no'); perform pg_temp.fails('select public.greview_check(-1, ''ok'')', '%đã xóa%'); r := public.greview_board();
  perform pg_temp.ok((r #>> '{rec,ok}')::int = 1 and (r #>> '{rec,wait}')::int = 0 and (r #>> '{rec,grew}')::int = 61 and (r ->> 'desk')::int = 1, 'đối chiếu với map ' || (r -> 'rec')::text);
  perform pg_temp.ok((select (x ->> 'ok')::int = 1 and (x ->> 'hits')::int = 1 and (x ->> 'opened')::int = 1 and not (x ->> 'off')::boolean from jsonb_array_elements(r -> 'today') x where x ->> 'id' = 'gr1')
    and (select (x ->> 'ok')::int = 0 and (x ->> 'no')::int = 1 and (x ->> 'off')::boolean from jsonb_array_elements(r -> 'today') x where x ->> 'id' = 'gr2'), 'từng bạn ' || (r -> 'today')::text);
  perform pg_temp.ok(jsonb_array_length(r -> 'codes') >= 2, 'mã để in thẻ');
  perform pg_temp.as_user('gr1@x.vn'); perform pg_temp.fails(format('select public.greview_claim_del(%s)', i), '%không xóa%'); r := public.greview_claim('Lê C'); r := public.greview_claim_del((r #>> '{claims,0,id}')::bigint); perform pg_temp.ok(jsonb_array_length(r -> 'claims') = 1, 'xóa khi chưa duyệt');
  perform pg_temp.fails('select public.greview_contact_save(''A'', ''0901234567'')', '%Chỉ quản lý%'); perform pg_temp.as_user('grq@x.vn');
  perform pg_temp.fails('select public.greview_contact_save(''A'', ''123'')', '%đủ 10 số%'); r := public.greview_contact_save(' An ', '0901 234 567'); perform pg_temp.ok(r ->> 'who' = 'An' and r ->> 'tel' = '0901234567' and r ->> 'place' = 'x', 'tên, số trên thẻ');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.greview_hit(text,text,text)', 'execute') and not has_function_privilege('authenticated', 'public.greview_hit(text,text,text)', 'execute') and has_function_privilege('service_role', 'public.greview_hit(text,text,text)', 'execute')
    and not has_function_privilege('authenticated', 'public._greview_code(text)', 'execute') and not has_function_privilege('anon', 'public.greview_claim(text)', 'execute') and not has_table_privilege('authenticated', 'public.greview_hits', 'select') and not has_table_privilege('authenticated', 'public.greview_claims', 'select'), 'quyền D138');
  r := public.greview_cfg_save(5, t + 30, 800); perform pg_temp.ok((r ->> 'old')::int = 5 and r ->> 'place' = 'x', 'lưu cài đặt, giữ phần khác');
  perform pg_temp.ok(public.greview_export() -> 'stat' is not null, 'ảnh sáng');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.greview_mine()', 'execute') and not has_function_privilege('authenticated', 'public.greview_export()', 'execute') and not has_function_privilege('authenticated', 'public._greview_stat()', 'execute'), 'quyền gọi hàm');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.greview_custs', 'select') and not has_table_privilege('anon', 'public.greview_custs', 'select'), 'số điện thoại khách không đọc thẳng được');
  -- D150: số đọc từ Google và tin Telegram
  delete from public.greview_reviews; delete from public.notify_log where kind = 'greview';
  r := public.greview_put(103, 4.6, jsonb_build_array(jsonb_build_object('author', ' Bưởi  Mẫu ', 'stars', 5, 'body', 'Câu thử...', 'posted', t - 1, 'src', 'mail'), jsonb_build_object('author', 'Lan', 'stars', '9', 'posted', t, 'src', 'web'), jsonb_build_object('author', '', 'posted', t), jsonb_build_object('author', 'X', 'posted', 'hôm qua'), jsonb_build_object('author', 'Y', 'posted', t + 2)));
  perform pg_temp.ok((r ->> 'new')::int = 2 and (r ->> 'bad')::int = 3, 'ghi đánh giá ' || r::text);
  perform pg_temp.ok((select total = 103 and rating = 4.6 and updated_by = 'Google' from public.greview_days where d = t), 'số map hôm nay');
  r := public.greview_put(null, null, jsonb_build_array(jsonb_build_object('author', 'bưởi mẫu', 'stars', 5, 'body', 'Câu thử thứ nhất, đủ cả câu', 'posted', t - 3, 'src', 'web')));
  perform pg_temp.ok((r ->> 'old')::int = 1 and (select count(*) from public.greview_reviews) = 2 and (select body from public.greview_reviews where author = 'Bưởi Mẫu') = 'Câu thử thứ nhất, đủ cả câu' and (select total from public.greview_days where d = t) = 103, 'trùng thì giữ nội dung dài hơn, không đụng số tổng');
  perform pg_temp.fails('select public.greview_put(900, 4.5)', '%Lệch%'); perform pg_temp.fails('select public.greview_put(103, null)', '%không hợp lệ%'); perform pg_temp.fails('select public.greview_put(103, 4.5, ''{}'')', '%không hợp lệ%');
  delete from public.greview_claims; insert into public.greview_claims(staff_id, d, name, at) values ('gr1', t, 'Buoi mau', now()), ('gr1', t - 2, 'Cũ', now() - interval '3 days');
  r := public.greview_tg();
  perform pg_temp.ok((r #>> '{map,total}')::int = 103 and (r #>> '{map,prev}')::int = 80 and jsonb_array_length(r -> 'claims') = 1 and jsonb_array_length(r -> 'revs') = 2 and (r ->> 'wait')::int = 2 and r -> 'recent' @> '["Bưởi Mẫu"]', 'số cho tin ' || r::text);
  insert into public.notify_log(kind, period, ok, detail, sent_at) values ('greview', 'thu', true, '', now() + interval '1 minute');
  r := public.greview_tg(); perform pg_temp.ok(jsonb_array_length(r -> 'claims') = 0 and jsonb_array_length(r -> 'revs') = 0, 'đã gửi rồi thì không báo lại');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.greview_tg()', 'execute') and not has_function_privilege('anon', 'public.greview_put(int,numeric,jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.greview_put(int,numeric,jsonb)', 'execute') and has_function_privilege('service_role', 'public.greview_put(int,numeric,jsonb)', 'execute')
    and not has_table_privilege('authenticated', 'public.greview_reviews', 'select') and not has_table_privilege('anon', 'public.greview_reviews', 'select'), 'quyền D150');
  -- D156: duyệt bằng nút Telegram
  r := public.greview_ask(); perform pg_temp.ok(jsonb_array_length(r -> 'wait') = 2 and r -> 'done' = '[]' and jsonb_array_length(r -> 'revs') = 2, 'danh sách chờ ' || r::text);
  i := (select id from public.greview_claims where name = 'Buoi mau');
  perform pg_temp.fails(format('select public.greview_check_tg(array[%s], ''ok'', ''gr1@x.vn'')', i), '%tài khoản quản lý%'); perform pg_temp.fails(format('select public.greview_check_tg(array[%s], ''ok'', '''')', i), '%tài khoản quản lý%'); perform pg_temp.fails(format('select public.greview_check_tg(array[%s], ''xx'', ''grq@x.vn'')', i), '%Không rõ%');
  r := public.greview_check_tg(array[i, i, -1], 'ok', 'GRQ@x.vn'); perform pg_temp.ok(jsonb_array_length(r) = 1 and (select st = 'ok' and checked_by = 'grq@x.vn' and checked_at is not null from public.greview_claims where id = i), 'duyệt ' || r::text);
  perform pg_temp.ok(public.greview_check_tg(array[i], 'no', 'grq@x.vn') = '[]' and (select st from public.greview_claims where id = i) = 'ok', 'đã xử lý thì nút cũ không đổi được'); perform pg_temp.ok(public.greview_ask() -> 'done' = '["Buoi mau"]', 'đã duyệt');
  r := public.greview_check_tg(array[i], 'new', 'grq@x.vn'); perform pg_temp.ok(jsonb_array_length(r) = 1 and (select st = 'new' and checked_by is null and checked_at is null from public.greview_claims where id = i), 'hoàn tác');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.greview_ask()', 'execute') and not has_function_privilege('anon', 'public.greview_check_tg(bigint[],text,text)', 'execute') and not has_function_privilege('authenticated', 'public.greview_check_tg(bigint[],text,text)', 'execute') and has_function_privilege('service_role', 'public.greview_check_tg(bigint[],text,text)', 'execute'), 'quyền D156');
end $$;
rollback;
