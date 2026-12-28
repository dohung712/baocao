-- D166 tờ rơi theo khu, khách hàng, mã tem, kế hoạch: luật chia + quyền xem khách (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text, va text default '') returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true), set_config('request.headers', json_build_object('x-view-as', va)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.no(q text, t text, m text default '') returns void language plpgsql as $$ declare hit boolean := false; e text := ''; begin begin execute q; exception when others then hit := true; e := sqlerrm; end; perform pg_temp.ok(hit and e like '%' || m || '%', t || ' [' || e || ']'); end $$;
insert into public.staff(id, name, dept) values ('fa1', 'Fa Một', 'TGDĐ'), ('fa2', 'Fa Hai', 'Topzone'), ('fa3', 'Fa Ba', 'TGDĐ');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('fa1@x.vn', 'employee', 'fa1', '{TGDĐ}', true), ('fa2@x.vn', 'employee', 'fa2', '{Topzone}', true), ('fam@x.vn', 'manager', null, '{TGDĐ}', true), ('fao@x.vn', 'owner', null, '{}', true), ('fax@x.vn', 'employee', 'fa3', '{TGDĐ}', false);
insert into public.mtk_survey(area, data, seq) select 'Khu Thử', jsonb_build_array('Đường ' || g, '', '', '', 'Ngày 5-10'), g from generate_series(1, 5) g;
insert into public.mtk_survey(area, data, seq) values ('Khu Khác', '["Đường X"]', 1);
do $$
declare r jsonb; h jsonb; i bigint[]; x bigint; rt bigint; ck bigint; cid bigint; c1 bigint; c2 bigint; c3 bigint; t date := public.vn_today(); code text; u text; v_t bigint;
  mk text := '{"name":"Đợt thử","mode":"area","start":"%s","days":2,"hm":"19:00","total":%s,"tasks":%s}';
begin
  select array_agg(id order by seq) into i from public.mtk_survey where area = 'Khu Thử'; select id into x from public.mtk_survey where area = 'Khu Khác';
  select id into rt from public.flyer_routes where name not like 'Chợ%' order by id limit 1; select id into ck from public.flyer_routes where name like 'Chợ%' order by id limit 1;
  perform pg_temp.as_user('fam@x.vn'); h := public.flyer_hub();
  perform pg_temp.ok((select count(*) from jsonb_array_elements(h -> 'places') p where p ->> 'k' in ('a:Khu Thử', 'a:Khu Khác') and p ->> 'code' ~ '^K\d+$') = 2, 'khu mới tự có mã');
  select c.code into code from public.flyer_codes c where place = 'a:Khu Thử'; perform public.flyer_hub(); perform pg_temp.ok(code = (select c.code from public.flyer_codes c where place = 'a:Khu Thử'), 'mã không đổi');
  -- chia theo khu + chợ
  r := public.flyer_campaign_save(format(mk, t, 101, format('[{"place":"a:Khu Thử","roads":[%s,%s],"assigns":[{"s":"fa1","q":34}]},{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa2","q":34}]},{"place":"r:%s","roads":[],"assigns":[{"s":"fa3","q":33}]}]', i[1], i[2], i[3], ck))::jsonb);
  cid := (r ->> 'campaign_id')::bigint;
  perform pg_temp.ok((select count(*) = 3 and sum(qty) = 101 and min(due_date) = t + 1 and max(due_date) = t + 1 from public.flyer_tasks where campaign_id = cid), 'lưu đợt, hạn chung ngày cuối');
  perform pg_temp.ok(exists (select 1 from public.flyer_tasks where campaign_id = cid and route_name = 'Khu Thử · phần 1/2 · 2 đường' and roads -> 1 ->> 'n' = 'Đường 2' and area = 'Khu Thử'), 'tên + đường lấy từ CSDL');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t, 20, format('[{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa1","q":10}]},{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa2","q":10}]}]', i[1], i[1]))), '2 người 1 đường', 'giao cho 2 người');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t, 20, format('[{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa1","q":10},{"s":"fa2","q":10}]}]', i[1]))), 'phần của khu 2 người', 'đúng 1 người');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t, 20, format('[{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa1","q":20}]}]', x))), 'đường khu khác', 'không thuộc khu');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t, 20, format('[{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa1","q":15}]},{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa2","q":5}]}]', i[1], i[2]))), 'chia lệch', 'chưa bằng nhau');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t, 30, format('[{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa1","q":20}]}]', i[1]))), 'tổng sai', 'khác 30');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t, 20, format('[{"place":"r:%s","roads":[],"assigns":[{"s":"fa1","q":10},{"s":"fa2","q":10}]}]', rt))), 'tuyến đường 2 người', 'chỉ 1 người');
  perform pg_temp.no(format('select public.flyer_campaign_save(%L)', format(mk, t - 1, 20, format('[{"place":"a:Khu Thử","roads":[%s],"assigns":[{"s":"fa1","q":20}]}]', i[1]))), 'ngày cũ', 'quá khứ');
  perform pg_temp.ok((select count(*) from public.flyer_campaigns where name = 'Đợt thử') = 1, 'lỗi thì không để lại đợt dở');
  select id into v_t from public.flyer_tasks where campaign_id = cid and area <> '' order by id limit 1;
  perform pg_temp.no(format('select public.flyer_task_assign(%s, array[''fa1'',''fa2''])', v_t), 'sửa phần khu thành 2 người', 'chỉ 1 người');
  perform public.flyer_plan_save('2027-01', 100, '[{"id":"a","from":"2027-01-04","to":"2027-01-05","places":["a:Khu Thử"],"qty":100,"on":true}]');
  perform pg_temp.no($q$select public.flyer_plan_save('2027-01', 1, '[{"from":"2027-01-05","to":"2027-01-04","places":[],"qty":1}]')$q$, 'ngày ngược');
  perform public.flyer_cost_save(cid, 200000, null);
  -- NV ghi khách
  perform pg_temp.as_user('fa1@x.vn'); h := public.flyer_hub();
  perform pg_temp.ok(not (h ? 'plans') and not (h ? 'owners') and not (h ? 'hits') and jsonb_array_length(h -> 'roads') = 2, 'NV chỉ thấy đường của mình, không thấy kế hoạch: ' || (h - 'places')::text);
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.flyer_board() -> 'campaigns') c where c ? 'cost_print'), 'NV không thấy chi phí');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.flyer_board() -> 'campaigns') c, jsonb_array_elements(c -> 'tasks') k, jsonb_array_elements(k -> 'assigns') a where a ->> 'staff_id' <> 'fa1' and a ? 'result'), 'NV không thấy kết quả người khác');
  r := public.flyer_cust_save(jsonb_build_object('via', 'street', 'is_new', true, 'stage', 'appt', 'place', 'a:Khu Thử', 'name', 'Khách A', 'phone', '+84 905 000 001', 'phone_ok', true, 'back_on', t, 'staff_id', 'fa2')); c1 := (r ->> 'id')::bigint;
  perform pg_temp.ok((select staff_id = 'fa1' and phone = '0905000001' and campaign_id = cid from public.flyer_custs where id = c1), 'NV không ghi hộ người khác được, số về dạng 0…, vào đúng đợt');
  perform pg_temp.no($q$select public.flyer_cust_save('{"via":"street","is_new":true,"stage":"ask","phone":"0905000009"}')$q$, 'chưa đồng ý thì không lưu số', 'đồng ý');
  perform pg_temp.no($q$select public.flyer_cust_save('{"via":"street","is_new":true,"stage":"ask","phone":"12345","phone_ok":true}')$q$, 'số sai', 'chưa đúng');
  perform pg_temp.no($q$select public.flyer_cust_save('{"via":"street","is_new":true,"stage":"ask","place":"a:Không Có"}')$q$, 'khu lạ', 'không đúng');
  perform pg_temp.ok((select x2 ->> 'd' = '1 khách' from jsonb_array_elements(public.flyer_todo('fa1', t)) x2 where x2 ->> 'k' = 'fl_call'), 'nhắc gọi lại chỉ có số lượng');
  perform pg_temp.ok(public.flyer_todo('fa1', t)::text !~ 'Khách A|0905', 'nhắc không lộ tên, số');
  for u in select unnest(array['public.flyer_plan_save(''2027-01'', 1, ''[]'')', 'public.flyer_cost_save(1, 1, 1)', 'public.flyer_campaign_save(''{}'')', 'public.flyer_cust_purge(''2026-01-01'')']) loop perform pg_temp.no('select ' || u, 'NV không được: ' || u, 'Chỉ quản lý'); end loop;
  -- NV khác: không thấy, không sửa, không xoá, trùng số không lộ ai
  perform pg_temp.as_user('fa2@x.vn');
  perform pg_temp.ok(public.flyer_cust_list() = '[]'::jsonb, 'NV khác không thấy khách');
  perform pg_temp.no(format('select public.flyer_cust_save(%L)', jsonb_build_object('id', c1, 'via', 'street', 'is_new', true, 'stage', 'lost')), 'NV khác không sửa', 'danh sách của bạn');
  perform pg_temp.no(format('select public.flyer_cust_delete(%s)', c1), 'NV khác không xoá', 'danh sách của bạn');
  r := public.flyer_cust_save('{"via":"flyer","is_new":false,"stage":"bought","amount":5000000,"phone":"0905000001","phone_ok":true}');
  perform pg_temp.ok(r ->> 'status' = 'dup' and not (r ? 'id') and not (r ? 'name') and not (r ? 'staff') and (select count(*) from public.flyer_custs) = 1, 'trùng số: báo, chưa ghi, không lộ: ' || r::text);
  r := public.flyer_cust_save('{"via":"flyer","is_new":false,"stage":"bought","amount":5000000,"phone":"0905000001","phone_ok":true,"force":true}'); c2 := (r ->> 'id')::bigint;
  perform pg_temp.ok((select dup_of = c1 and came_on = t and bought_on = t from public.flyer_custs where id = c2), 'vẫn lưu thì nối vào khách cũ');
  perform pg_temp.no(format('select public.flyer_cust_save(%L)', jsonb_build_object('id', c2, 'via', 'flyer', 'is_new', false, 'stage', 'bought', 'amount', -5)), 'tiền âm', 'chưa đúng');
  -- khoá công việc, tài khoản khoá, người lạ, xem như NV
  foreach u in array array['fax@x.vn', 'la@x.vn', ''] loop perform pg_temp.as_user(u); perform pg_temp.no('select public.flyer_cust_list()', 'không đọc khách: ' || u); perform pg_temp.no('select public.flyer_hub()', 'không đọc hub: ' || u); end loop;
  perform pg_temp.as_user('fao@x.vn', 'emp:' || encode(convert_to('fa1', 'utf8'), 'base64')); perform pg_temp.ok(jsonb_array_length(public.flyer_cust_list()) = 1, 'chủ quản xem như fa1 thì chỉ thấy khách fa1');
  -- quản lý
  perform pg_temp.as_user('fam@x.vn'); perform pg_temp.ok(jsonb_array_length(public.flyer_cust_list()) = 2, 'quản lý thấy hết');
  r := public.flyer_cust_save('{"via":"call","is_new":true,"stage":"ask","phone":"0905000001","phone_ok":true}'); perform pg_temp.ok(r ->> 'staff' = 'Fa Một' and (r ->> 'id')::bigint = c1, 'quản lý biết ai giữ khách trùng');
  update public.flyer_custs set created_at = now() - interval '2 days', updated_at = now() - interval '200 days' where id = c1;
  perform pg_temp.as_user('fa1@x.vn'); perform pg_temp.no(format('select public.flyer_cust_delete(%s)', c1), 'NV không xoá khách cũ', 'trong hôm nay');
  perform pg_temp.as_user('fam@x.vn'); perform pg_temp.no(format('select public.flyer_cust_purge(%L)', t), 'xoá gần quá', '30 ngày');
  r := public.flyer_cust_purge(t - 180); perform pg_temp.ok((r ->> 'n')::int = 1 and (select name = '' and phone = '' and not phone_ok and is_new from public.flyer_custs where id = c1), 'xoá thông tin khách cũ, giữ số đếm');
  perform public.flyer_cust_delete(c1); perform pg_temp.ok((select dup_of is null from public.flyer_custs where id = c2), 'xoá gốc thì dòng trùng lên thay');
  perform pg_temp.ok(not exists (select 1 from public.audit_log where action like 'FLYER%' and details::text ~ '0905|Khách A'), 'nhật ký không có thông tin khách');
  -- quét tem
  perform pg_temp.ok(public.flyer_hit(code, 'abcdefghij1234') and not public.flyer_hit(code, 'abcdefghij1234') and not public.flyer_hit('K999', 'abcdefghij1234') and not public.flyer_hit(code, 'x') and public.flyer_hit(code, 'abcdefghij9999'), 'quét: 1 máy 1 lần, mã lạ bỏ qua');
  perform pg_temp.ok((select sum((z ->> 'n')::int) from jsonb_array_elements(public.flyer_hub() -> 'hits') z where z ->> 'code' = code) = 2, 'quản lý thấy lượt quét');
  -- bảng khoá hẳn
  foreach u in array array['flyer_custs', 'flyer_plan', 'flyer_codes', 'flyer_hits'] loop
    perform pg_temp.ok((select relrowsecurity from pg_class where oid = ('public.' || u)::regclass) and not has_table_privilege('authenticated', 'public.' || u, 'select, insert, update, delete') and not has_table_privilege('anon', 'public.' || u, 'select, insert, update, delete'), 'bảng khoá: ' || u); end loop;
  foreach u in array array['flyer_hub()', 'flyer_cust_list()', 'flyer_cust_save(jsonb)', 'flyer_cust_delete(bigint)', 'flyer_cust_purge(date)', 'flyer_campaign_save(jsonb)', 'flyer_plan_save(text, int, jsonb)', 'flyer_hit(text, text)'] loop perform pg_temp.ok(not has_function_privilege('anon', 'public.' || u, 'execute'), 'khách lạ không gọi được: ' || u); end loop;
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.flyer_hit(text, text)', 'execute'), 'chỉ máy chủ ghi lượt quét');
  perform pg_temp.ok(public._lock_area('flyer_cust_save') = 'jobs' and public._lock_area('day_note_save') = 'input' and public._lock_area('greview_claim') = 'jobs', 'khoá Công việc gồm phần ghi khách');
end $$;
select pg_temp.as_user('fa1@x.vn') \g /dev/null
set local role authenticated;
do $$ declare hit boolean := false; begin begin perform 1 from public.flyer_custs; exception when insufficient_privilege then hit := true; end; if not hit then raise exception 'FAIL: NV đọc thẳng được bảng khách'; end if; end $$;
rollback;
\echo flyer_area_test OK
