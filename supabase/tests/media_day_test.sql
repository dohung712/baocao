-- D167: tab Truyền thông (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.err(q text, pat text) returns void language plpgsql as $$ begin execute q; raise exception 'FAIL: phải lỗi: %', pat; exception when others then if sqlerrm not like pat then raise; end if; end $$;
create or replace function pg_temp.sh(n int, geo boolean default false) returns jsonb language sql as $$ select jsonb_build_object('p', 'v2:tt/x/' || n || '.jpg', 'h', lpad(to_hex(n), 64, '0')) || case when geo then '{"lat":16.03,"lng":108.21,"acc":12}'::jsonb else '{}'::jsonb end $$;
update public.settings set value = value || '{"on":false}' where key = 'CLEAN_ROUND';   -- đợt vệ sinh D186 có bài thử riêng
insert into public.staff(id, name, dept) values ('md1', 'Md Một', 'Topzone'), ('md2', 'Md Hai', 'TGDĐ'), ('md3', 'Md Ba', 'TGDĐ');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('md1@x.vn', 'employee', 'md1', '{Topzone}', true), ('md2@x.vn', 'employee', 'md2', '{TGDĐ}', true), ('md3@x.vn', 'employee', 'md3', '{TGDĐ}', true), ('md9@x.vn', 'owner', null, '{}', true);
do $$ declare t date := public.vn_today(); c jsonb; r jsonb; i bigint; begin
  perform pg_temp.as_user('md9@x.vn');
  c := public._media_cfg() || '{"mxh_hm":"23:59","rs_hm":"23:59","who":{"mxh":{"tz":"md1","tgdd":"md2"},"live":{"tz":"md1","tgdd":"md2"}}}';
  perform public.media_cfg_save(c);
  perform pg_temp.as_user('md1@x.vn');
  perform pg_temp.err(format('select public.media_cfg_save(%L)', c), 'Chỉ quản lý%');
  perform pg_temp.ok(public.media_day(null) -> 'cfg' = 'null'::jsonb and public.media_day(null) -> 'region' = 'null'::jsonb, 'NV không thấy cài đặt Vùng');
  -- MXH: đủ 3 ảnh mới xong, trùng ảnh bị chặn, không nộp thay người khác
  r := public.media_add(t, 'mxh', 'tz', jsonb_build_array(pg_temp.sh(1), pg_temp.sh(2)));
  perform pg_temp.ok(r ->> 'message' like '%2/3%thiếu 1', '2/3');
  perform pg_temp.err(format('select public.media_add(%L, ''mxh'', ''tz'', %L)', t, jsonb_build_array(pg_temp.sh(2))), 'Ảnh này đã nộp%');
  perform pg_temp.err(format('select public.media_add(%L, ''mxh'', ''tz'', %L)', t, jsonb_build_array(pg_temp.sh(7), pg_temp.sh(7))), 'Có 2 ảnh giống%');
  perform pg_temp.err(format('select public.media_add(%L, ''mxh'', ''tgdd'', %L)', t, jsonb_build_array(pg_temp.sh(3))), 'Mục này do Md Hai%');
  perform pg_temp.err(format('select public.media_add(%L, ''mxh'', ''tz'', %L)', t - 1, jsonb_build_array(pg_temp.sh(3))), 'Chỉ báo cáo được cho hôm nay%');
  perform public.media_add(t, 'mxh', 'tz', jsonb_build_array(pg_temp.sh(3)));
  perform pg_temp.ok((select done_at is not null and not late from public.media_days where d = t and kind = 'mxh' and channel = 'tz'), 'đủ đúng hạn');
  perform public.media_drop(t, 'mxh', 'tz', 'v2:tt/x/3.jpg');
  perform pg_temp.ok((select done_at is null from public.media_days where d = t and kind = 'mxh' and channel = 'tz'), 'bỏ ảnh thì chưa đủ');
  -- Quá hạn: chưa đặt ngày bắt đầu thì chưa ai nợ; đặt rồi thì chỉ người phụ trách nợ, vẫn nộp được và ghi trễ
  update public.media_cfg set cfg = cfg || '{"mxh_hm":"00:00","live_hm":"00:00"}';
  perform pg_temp.ok(public.media_debt() ->> 'n' = '0', 'chưa có ngày bắt đầu');
  update public.media_cfg set cfg = cfg || jsonb_build_object('from', t);
  perform pg_temp.ok(public.media_debt() ->> 'n' = '2' and jsonb_array_length(public.media_day(null) -> 'debt') = 2, 'md1 nợ mxh + live');
  perform set_config('request.path', '/rest/v1/rpc/job_submit', true); perform pg_temp.err('select public._lock_req()', '%báo cáo truyền thông quá giờ%');
  perform set_config('request.path', '/rest/v1/rpc/media_add', true); perform public._lock_req();
  perform set_config('request.path', '/rest/v1/rpc/media_day', true); perform public._lock_req();
  perform pg_temp.as_user('md3@x.vn'); perform pg_temp.ok(public.media_debt() ->> 'n' = '0', 'người không phụ trách');
  perform set_config('request.path', '/rest/v1/rpc/job_submit', true); perform public._lock_req();
  perform pg_temp.as_user('md9@x.vn'); perform pg_temp.ok(public.media_debt() ->> 'n' = '0', 'quản lý'); perform public._lock_req();
  -- nghỉ ca / OFF thì miễn, đi ca thì nợ
  insert into public.shifts(staff_id, d, slots) values ('md1', t, '{}');
  perform pg_temp.ok(public._media_debt('md1') = '[]'::jsonb, 'nghỉ ca');
  update public.shifts set slots = '{1,2}' where staff_id = 'md1' and d = t; perform pg_temp.ok(jsonb_array_length(public._media_debt('md1')) = 2, 'đi ca');
  -- đổi người: nợ sang người mới, người cũ mở lại
  perform public.media_swap(t, 'live', 'tz', 'md3'); perform pg_temp.ok(jsonb_array_length(public._media_debt('md1')) = 1 and jsonb_array_length(public._media_debt('md3')) = 1, 'đổi người');
  perform public.media_swap(t, 'live', 'tz', '');
  -- qua ngày vẫn nợ; NV nộp được ngày còn nợ, không nộp được ngày không nợ
  update public.media_cfg set cfg = cfg || jsonb_build_object('from', t - 1);
  perform pg_temp.ok(jsonb_array_length(public._media_debt('md1')) = 4, 'nợ qua ngày');
  insert into public.locked_dates(d) values (t - 1) on conflict do nothing;
  perform public.media_swap(t - 1, 'live', 'tz', 'md3');
  perform pg_temp.as_user('md1@x.vn');
  perform pg_temp.err(format('select public.media_add(%L, ''live'', ''tz'', %L)', t - 1, jsonb_build_array(pg_temp.sh(50))), 'Chỉ báo cáo được cho hôm nay%');
  perform public.media_add(t - 1, 'mxh', 'tz', jsonb_build_array(pg_temp.sh(51), pg_temp.sh(52), pg_temp.sh(53)));
  perform pg_temp.ok((select late from public.media_days where d = t - 1 and kind = 'mxh' and channel = 'tz') and jsonb_array_length(public._media_debt('md1')) = 2, 'trả nợ hôm qua');
  -- đổi người mặc định: nợ cũ ở lại người cũ, hôm nay sang người mới
  perform pg_temp.as_user('md9@x.vn'); perform pg_temp.ok(jsonb_array_length(public._media_debt('md2')) = 4, 'md2 nợ 4');
  perform public.media_cfg_save(public._media_cfg() || '{"who":{"mxh":{"tz":"md1","tgdd":"md3"},"live":{"tz":"md1","tgdd":"md2"}}}');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(public._media_debt('md2'))) = 3 and (select count(*) from jsonb_array_elements(public._media_debt('md3')) x where x ->> 'kind' = 'mxh') = 1, 'chốt người cũ');
  perform public.media_cfg_save(public._media_cfg() || '{"who":{"mxh":{"tz":"md1","tgdd":"md2"},"live":{"tz":"md1","tgdd":"md2"}}}');
  -- bỏ ảnh sai khi mục chưa đủ; đủ rồi thì không bỏ
  perform pg_temp.as_user('md1@x.vn'); perform public.media_drop(t, 'mxh', 'tz', 'v2:tt/x/2.jpg'); perform public.media_add(t, 'mxh', 'tz', jsonb_build_array(pg_temp.sh(4), pg_temp.sh(6)));
  perform pg_temp.ok((select done_at is not null and late from public.media_days where d = t and kind = 'mxh' and channel = 'tz'), 'nộp trễ');
  perform pg_temp.err(format('select public.media_drop(%L, ''mxh'', ''tz'', ''v2:tt/x/1.jpg'')', t), 'Đã qua giờ hạn%');
  perform public.media_add(t, 'live', 'tz', jsonb_build_array(pg_temp.sh(20), pg_temp.sh(21), pg_temp.sh(23)));   -- D169: 3 ảnh
  perform pg_temp.ok((select late from public.media_days where d = t and kind = 'live' and channel = 'tz'), 'live trễ vẫn nhận');
  perform pg_temp.ok(public.media_debt() ->> 'n' = '0', 'nộp đủ thì hết nợ'); perform set_config('request.path', '/rest/v1/rpc/job_submit', true); perform public._lock_req();
  perform pg_temp.as_user('md9@x.vn'); perform public.media_add(t, 'mxh', 'tgdd', jsonb_build_array(pg_temp.sh(5)));
  perform public.media_swap(t, 'mxh', 'tgdd', 'md1');
  perform pg_temp.ok(public._media_who(t, 'mxh', 'tgdd') = 'md1' and public._media_who(t + 1, 'mxh', 'tgdd') = 'md2', 'đổi người 1 ngày');
  -- Roadshow
  perform pg_temp.as_user('md2@x.vn');
  perform pg_temp.err(format('select public.rs_go(''md2'', ''tgdd'', %L)', pg_temp.sh(30)), 'Chưa lấy được vị trí%');
  perform pg_temp.err(format('select public.rs_go(''md1'', ''tz'', %L)', pg_temp.sh(30, true)), 'Bạn không thao tác%');
  i := (public.rs_go('md2', 'tgdd', pg_temp.sh(30, true)) ->> 'id')::bigint;
  perform pg_temp.err(format('select public.rs_go(''md2'', ''tgdd'', %L)', pg_temp.sh(31, true)), 'Bạn đang có 1 lượt%');
  perform pg_temp.ok(not exists (select 1 from public.jobs where src = 'rs:' || i), 'không sinh thẻ việc');
  perform pg_temp.err(format('select public.rs_done(%s, 6, 35, %L)', i, pg_temp.sh(32, true)), 'Bạn mới bắt đầu 0 phút%');
  update public.media_cfg set cfg = cfg || '{"rs_hm":"23:59"}'; perform pg_temp.ok(not public._media_debt('md2') @> '[{"t":"rs"}]', 'roadshow chưa tới hạn');
  update public.media_cfg set cfg = cfg || '{"rs_hm":"00:00"}'; perform pg_temp.ok(public._media_debt('md2') @> '[{"t":"rs"}]' and not public._media_debt('md3') @> '[{"t":"rs"}]', 'chạy rồi chưa báo cáo thì nợ, chưa chạy thì không');
  perform pg_temp.err(format('select public.rs_drop(%s)', i), 'Đã qua giờ báo cáo%');
  update public.roadshow set start_at = now() - interval '40 minutes' where id = i;
  perform pg_temp.err(format('select public.rs_done(%s, 4.9, 35, %L)', i, pg_temp.sh(32, true)), 'Quãng đường tối thiểu 5%');
  perform pg_temp.err(format('select public.rs_done(%s, 6, 29, %L)', i, pg_temp.sh(32, true)), 'Thời gian chạy tối thiểu 30%');
  perform pg_temp.err(format('select public.rs_done(%s, 10, 30, %L)', i, pg_temp.sh(32, true)), 'Tốc độ 20.0 km/h%');
  perform pg_temp.err(format('select public.rs_done(%s, 6, 35, %L)', i, pg_temp.sh(30, true)), 'Ảnh này đã nộp%');
  perform pg_temp.err(format('select public.rs_done(%s, 6, 35, %L)', i, pg_temp.sh(32)), 'Chưa lấy được vị trí%');
  perform public.rs_done(i, 6, 35, pg_temp.sh(32, true));
  perform pg_temp.ok((select cardinality(photos) = 2 and report_date = t and source = 'TT' from public.roadshow where id = i), 'xong roadshow');
  perform pg_temp.err(format('select public.rs_drop(%s)', i), 'Đã báo cáo xong%');
  -- NV khác thấy trạng thái, không thấy ảnh / vị trí
  perform pg_temp.as_user('md1@x.vn'); r := public.media_day(null);
  perform pg_temp.ok((select x -> 'shots' = '[]'::jsonb and x -> 'photos' = '[]'::jsonb from jsonb_array_elements(r -> 'rs') x where (x ->> 'id')::bigint = i), 'ẩn ảnh người khác');
  r := public.media_facts(t);
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r -> 'rs') x where x ->> 'channel' = 'tgdd') = 1 and r #>> '{days,1,n}' = '1', 'số cho Vùng');
  perform pg_temp.ok(public.media_region_lock(t) and not public.media_region_lock(t), 'khoá chép');
  -- lượt đăng ký kiểu cũ: dùng lại lượt đó, đủ 2 ảnh thì thẻ việc xong
  insert into public.roadshow(rs_date, staff_id, rs_time, source) values (t, 'md1', '15:00', 'QL') returning id into i;
  perform pg_temp.ok((public.rs_go('md1', 'tz', pg_temp.sh(40, true)) ->> 'id')::bigint = i, 'dùng lại lượt đăng ký');
  update public.roadshow set start_at = now() - interval '40 minutes' where id = i; perform public.rs_done(i, 7, 38, pg_temp.sh(41, true));
  perform pg_temp.ok((select status = 'done' from public.jobs where src = 'rs:' || i), 'thẻ việc xong');
  -- Dời lịch roadshow: đi ca, chưa chạy, hôm đó dưới 4 bạn → phải chọn giờ chạy bù
  delete from public.roadshow; delete from public.shifts where staff_id like 'md%'; delete from public.shifts where d >= t - 1;
  insert into public.media_days(d, kind, channel, staff_id, done_at) select t - g, k1, c1, 'md1', now() from generate_series(0, 1) g, unnest('{mxh,live}'::text[]) k1, unnest('{tz,tgdd}'::text[]) c1 on conflict (d, kind, channel) do update set done_at = now();
  update public.media_cfg set cfg = cfg || jsonb_build_object('rs_hm', '23:59', 'from', t - 1);
  insert into public.shifts(staff_id, d, slots) values ('md1', t - 1, '{1,2,3}'), ('md3', t - 1, '{}');
  perform pg_temp.ok(public._media_debt('md1') @> jsonb_build_array(jsonb_build_object('t', 'move', 'd', t - 1)) and public._media_debt('md3') = '[]' and public._media_debt('md2') = '[]', 'đi ca thì nợ, nghỉ ca hoặc không có lịch thì không');
  update public.media_cfg set cfg = cfg || '{"rs_people":1}'; insert into public.roadshow(rs_date, staff_id, rs_time, source, start_at, report_date) values (t - 1, 'md2', '15:15', 'TT', now(), t - 1);
  perform pg_temp.ok(public._media_debt('md1') = '[]', 'đủ người thì không ai phải dời');
  update public.media_cfg set cfg = cfg || '{"rs_people":2}'; perform pg_temp.ok(jsonb_array_length(public._media_debt('md1')) = 1 and public._media_debt('md2') = '[]', 'bạn đã chạy không bị');
  -- làm 7,5 tiếng: chỉ ngoài ca; 9 tiếng: cả trong ca; ngày chưa có lịch không hiện
  insert into public.shifts(staff_id, d, slots) values ('md1', t + 1, '{1,2,3}'), ('md1', t + 2, '{2,3,4}'), ('md1', t + 4, '{}');
  insert into public.pg_schedule(staff_id, d, ranges) values ('md1', t + 3, '[["13:30","21:00"]]'); insert into public.shifts(staff_id, d, slots) values ('md1', t + 3, '{3,4,5}') on conflict (staff_id, d) do update set slots = excluded.slots;
  perform pg_temp.ok((public._rs_day('md1', t + 1) ->> 'hours')::numeric = 7.5 and public._rs_day('md1', t + 1) ->> 'inside' = 'false', '7,5 tiếng');
  perform pg_temp.ok(public._rs_day('md1', t + 1) -> 'times' = '["06:00","06:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00"]', '7,5 tiếng chỉ ngoài ca, trừ cả lúc chạy');
  perform pg_temp.ok(public._rs_day('md1', t + 2) ->> 'inside' = 'true' and jsonb_array_length(public._rs_day('md1', t + 2) -> 'times') = 17, '9 tiếng chọn được trong ca');
  perform pg_temp.ok(jsonb_array_length(public._rs_day('md1', t + 3) -> 'times') = 10, 'theo giờ riêng: chỉ buổi sáng');
  perform pg_temp.ok((select count(*) = 4 and bool_and((x ->> 'known')::boolean) from jsonb_array_elements(public._rs_days('md1')) x), 'chỉ ngày đã có lịch ca');
  perform pg_temp.ok(jsonb_array_length(public._rs_days('md2')) >= 6, 'chưa có lịch ca nào thì vẫn chọn được, không kẹt');
  perform pg_temp.as_user('md1@x.vn');
  perform pg_temp.err(format('select public.rs_shift(''md1'', %L, %L, ''09:00'')', t - 1, t + 1), 'Giờ này không chọn được%7,6%');
  perform pg_temp.err(format('select public.rs_shift(''md1'', %L, %L, ''15:00'')', t - 1, t + 5), 'Giờ này không chọn được%');
  perform pg_temp.err(format('select public.rs_shift(''md2'', %L, %L, ''15:00'')', t - 1, t + 1), 'Bạn không thao tác%');
  perform pg_temp.err(format('select public.rs_shift(''md1'', %L, %L, ''15:00'')', t - 9, t + 1), 'Ngày này bạn không%');
  perform public.rs_shift('md1', t - 1, t + 1, '15:30');
  perform pg_temp.ok(public.media_debt() ->> 'n' = '0' and jsonb_array_length(public.media_day(null) -> 'plan') = 1, 'dời xong thì dùng lại được');
  perform pg_temp.err(format('select public.rs_shift(''md1'', %L, %L, ''16:00'')', t - 1, t + 1), 'Bạn đã hẹn%');
  select id into i from public.roadshow where makeup_for = t - 1; perform pg_temp.err(format('select public.rs_drop(%s)', i), 'Lượt này chưa chạy%');
  r := public.media_moves(); perform pg_temp.ok(jsonb_array_length(r) = 1 and r #>> '{0,name}' = 'Md Một' and r #>> '{0,time}' = '15:30' and public.media_moves() = '[]', 'báo LINE 1 lần');
  -- tới giờ mà không chạy: phải chọn lại, báo LINE lại
  update public.roadshow set rs_date = t - 1, rs_time = '16:00' where id = i;
  perform pg_temp.ok(public._media_debt('md1') @> jsonb_build_array(jsonb_build_object('t', 'move', 'id', i, 'n', 1)), 'dời rồi không chạy');
  perform public.rs_shift('md1', t - 1, t + 2, '09:00'); perform pg_temp.ok((select moved_n = 2 and rs_date = t + 2 from public.roadshow where id = i) and public.media_moves() #>> '{0,n}' = '2', 'dời lần 2');
  -- tới hôm chạy bù: dùng đúng lượt đã hẹn, bỏ giữa chừng thì lịch hẹn vẫn còn
  update public.roadshow set rs_date = t, rs_time = '06:00' where id = i;
  perform pg_temp.ok((public.rs_go('md1', 'tz', pg_temp.sh(60, true)) ->> 'id')::bigint = i, 'chạy bù dùng lượt đã hẹn');
  perform public.rs_drop(i); perform pg_temp.ok((select start_at is null and makeup_for = t - 1 from public.roadshow where id = i), 'giữ lịch hẹn');
  perform public.rs_go('md1', 'tz', pg_temp.sh(61, true)); update public.roadshow set start_at = now() - interval '40 minutes' where id = i; perform public.rs_done(i, 6, 35, pg_temp.sh(62, true));
  perform pg_temp.ok(public._media_debt('md1') = '[]', 'chạy bù xong');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.media_moves()', 'execute') and not has_function_privilege('authenticated', 'public._rs_days(text)', 'execute'), 'quyền dời lịch');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.media_facts(date)', 'execute') and not has_table_privilege('authenticated', 'public.media_cfg', 'select') and not has_table_privilege('authenticated', 'public.media_region', 'select'), 'quyền');
  -- D168: 7 ngày gần nhất, việc lặp lại nhóm Truyền thông, NV chỉ thấy của mình
  r := public.media_watch(null);
  perform pg_temp.ok(r ->> 'd' = t::text and jsonb_array_length(r -> 'days') between 1 and 7 and jsonb_array_length(r #> '{days,0,items}') = 4 and r #>> '{days,0,d}' = t::text and r #> '{days,0,rs,done}' ? 'Md Một', 'media_watch');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.media_watch(date)', 'execute') and not has_function_privilege('anon', 'public.media_watch(date)', 'execute'), 'quyền media_watch');
end $$;
rollback;
select 'media_day_test OK';
