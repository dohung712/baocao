-- D184: đăng ký chạy roadshow theo tuần (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.err(q text, pat text) returns void language plpgsql as $$ begin execute q; raise exception 'FAIL: phải lỗi: %', pat; exception when others then if sqlerrm not like pat then raise; end if; end $$;
create or replace function pg_temp.pk(variadic a text[]) returns jsonb language sql as $$ select coalesce(jsonb_agg(jsonb_build_object('d', public.vn_today() + split_part(v, ' ', 1)::int, 't', split_part(v, ' ', 2))), '[]') from unnest(a) v $$;
create or replace function pg_temp.sv(s text, variadic a text[]) returns text language sql as $$ select format('select public.rs_week_save(%L, %L)', s, pg_temp.pk(variadic a)) $$;
select set_config('app.claim_admin', '1', true) \g /dev/null
update public.staff set hidden = true; delete from public.roadshow;
update public.settings set value = value || '{"on":false}' where key = 'CLEAN_ROUND';   -- đợt vệ sinh D186 có bài thử riêng
insert into public.staff(id, name, dept) select 'rw' || g, 'Rw ' || g, case when g < 5 then 'TGDĐ' else 'Topzone' end from generate_series(1, 9) g;
insert into public.staff(id, name, dept) values ('rwp', 'Rw PG', 'PG');
insert into public.memberships(email, role, staff_id, stores, active) select 'rw' || g || '@x.vn', 'employee', 'rw' || g, case when g < 5 then '{TGDĐ}'::text[] else '{Topzone}'::text[] end, true from generate_series(1, 9) g;
insert into public.memberships(email, role, staff_id, stores, active) values ('rwp@x.vn', 'employee', 'rwp', '{TGDĐ}', true), ('rwq@x.vn', 'owner', null, '{}', true);
do $$ declare t date := public.vn_today(); a date; r jsonb; i int; v text; picks jsonb; b bigint; begin
  -- tuần thử: ngày mai + 1 tới + 7
  update public.media_cfg set cfg = cfg || jsonb_build_object('from', t - 1, 'rs_hm', '18:00', 'rs_run_hm', '17:00', 'rs_people', 4);
  -- D185: tự mở mỗi thứ 7 cho tuần sau, tới hết 28/02
  perform pg_temp.ok(public._rs_wk_at('2027-01-01', '12:00') is null and public._rs_wk_at('2027-03-01', '12:00') is null, 'ngoài đợt');
  perform pg_temp.ok(public._rs_wk_at('2027-01-09', '12:00') ->> 'from' = '2027-01-04' and public._rs_wk_hold('2027-01-09', '12:00') = '2027-01-11' and public._rs_wk_hold('2027-01-09', '07:00') is null, 'chưa có lịch ca thì chờ');
  perform pg_temp.ok(public._rs_wk_at('2027-01-09', '20:00') ->> 'from' = '2027-01-11' and public._rs_wk_hold('2027-01-09', '20:00') is null and public._rs_wk_at('2027-01-10', '00:05') ->> 'from' = '2027-01-11', '20h hoặc chủ nhật thì mở luôn');
  insert into public.shifts(staff_id, d, slots) select s.id, '2027-01-11', '{1,2,3}' from public.staff s where s.dept = 'TGDĐ' and s.id like 'rw%' on conflict (staff_id, d) do nothing;
  perform pg_temp.ok(not public._rs_wk_ready('2027-01-11'), 'mới có lịch ca 1 bộ phận thì chưa mở');
  perform pg_temp.ok(exists (select 1 from public.notify_log where kind = 'line-rsweek' and period = '2027-01-02' and ok), 'tối 02/01 không gửi lại link');
  insert into public.shifts(staff_id, d, slots) select 'rw' || g, date '2027-01-04' + 7 * k1, '{1,2,3}' from generate_series(1, 7) g, generate_series(0, 8) k1 on conflict (staff_id, d) do nothing;
  for i in 0 .. 7 loop
    a := date '2027-01-02' + 7 * i; r := public._rs_wk_at(a, '08:00');
    perform pg_temp.ok((r ->> 'from')::date = a + 2 and (r ->> 'to')::date = a + 8 and (r ->> 'due')::timestamptz = (a || 'T22:00:00+07:00')::timestamptz and r ->> 'per_day' = '3', 'thứ 7 mở tuần sau ' || a);
    perform pg_temp.ok((public._rs_wk_at(a, '07:59') ->> 'from') is not distinct from (case when i > 0 then (a - 5)::text end), 'trước 8h vẫn là tuần cũ ' || a);
    perform pg_temp.ok(not exists (select 1 from generate_series(1, 6) g where (public._rs_wk_at(a + g, '23:00') ->> 'from')::date is distinct from a + 2), 'cả tuần giữ nguyên ' || a);
  end loop;
  perform pg_temp.ok(public._rs_wk_at('2027-02-27', '21:00') ->> 'from' = '2027-02-22' and public._rs_wk_at('2027-02-28', '21:00') ->> 'from' = '2027-02-22' and public._rs_wk_hold('2027-02-27', '12:00') is null, 'hết tháng 2 không mở nữa');
  perform pg_temp.ok(public._rs_need('2027-01-03') = 4 and public._rs_need('2027-01-04') = 3 and public._rs_need('2027-02-28') = 3 and public._rs_need('2027-03-01') = 4, 'sau tháng 2 về luật cũ');
  delete from public.shifts where staff_id like 'rw%';
  -- từ đây: 1 kỳ riêng quanh hôm nay
  update public.settings set value = value - 'until' || jsonb_build_object('from', t + 2, 'to', t + 8, 'due', now() + interval '1 hour') where key = 'RS_WEEK';
  insert into public.shifts(staff_id, d, slots) select 'rw' || g, t + o, case when g % 2 = 1 then '{1,2,3}'::int[] else '{4,5,6}'::int[] end from generate_series(1, 9) g, generate_series(2, 8) o;
  update public.shifts set slots = '{2,3,4}' where staff_id = 'rw1' and d = t + 3;   -- 9 tiếng
  perform pg_temp.as_user('rwp@x.vn'); r := public.rs_week();
  perform pg_temp.ok((r ->> 'on')::boolean and not (r ->> 'need')::boolean and r -> 'days' is null, 'PG không phải đăng ký');
  perform pg_temp.as_user('rwq@x.vn'); r := public.rs_week();
  perform pg_temp.ok(not (r ->> 'need')::boolean and jsonb_array_length(r -> 'who') = 9 and jsonb_array_length(r -> 'plan') = 7, 'quản lý thấy cả nhóm, không bị khoá');
  perform pg_temp.as_user('rw1@x.vn'); r := public.rs_week();
  perform pg_temp.ok((r ->> 'need')::boolean and r ->> 'req' = '2' and r ->> 'cap' = '3' and jsonb_array_length(r -> 'days') = 7, 'chưa đăng ký thì phải đăng ký');
  perform pg_temp.ok(r #> '{days,0,times}' = '["06:00","06:30","15:00","15:30","16:00","16:30","17:00"]', 'làm 7,5 tiếng chỉ ngoài ca, trước 17h');
  perform pg_temp.ok((r #>> '{days,1,inside}')::boolean and r #> '{days,1,times}' ? '09:00', 'từ 8 tiếng thì trong ca cũng được');
  -- luật khi lưu
  perform pg_temp.err(pg_temp.sv('rw1', '2 15:00'), 'Chọn ít nhất 2 ngày%');
  perform pg_temp.err(pg_temp.sv('rw1', '2 15:00', '2 16:00'), 'Mỗi ngày chỉ%');
  perform pg_temp.err(pg_temp.sv('rw1', '2 15:00', '3 15:00', '4 15:00', '5 15:00'), 'Mỗi bạn đăng ký tối đa 3%');
  perform pg_temp.err(pg_temp.sv('rw1', '2 09:00', '3 15:00'), 'Giờ 09:00 ngày%không chọn được%');
  perform pg_temp.err(pg_temp.sv('rw1', '1 15:00', '3 15:00'), 'Ngày chạy không hợp lệ%');
  perform pg_temp.err(pg_temp.sv('rw2', '2 08:00', '3 08:00'), 'Bạn không thao tác%');
  perform public.rs_week_save('rw1', pg_temp.pk('2 15:00', '3 15:00')); r := public.rs_week();
  perform pg_temp.ok(not (r ->> 'need')::boolean and r ->> 'n' = '2' and r #>> '{days,0,mine}' = '15:00', 'đăng ký xong thì mở');
  perform pg_temp.ok((select count(*) = 2 and bool_and(status = 'todo' and title = 'Roadshow 15:00') from public.jobs where staff_id = 'rw1' and src like 'rs:%'), 'có thẻ việc');
  -- trùng giờ người khác (cách dưới 45 phút)
  perform pg_temp.as_user('rw3@x.vn'); r := public.rs_week();
  perform pg_temp.ok(r #> '{days,0,times}' = '["06:00","06:30","16:00","16:30","17:00"]' and r #>> '{days,0,left}' = '2' and r #>> '{days,0,taken,0,t}' = '15:00', 'không trùng giờ');
  perform pg_temp.err(pg_temp.sv('rw3', '2 15:30', '4 15:00'), 'Giờ 15:30 ngày%trùng%');
  perform pg_temp.ok((select count(*) = 0 from public.roadshow where staff_id = 'rw3'), 'lỗi thì không lưu dở');
  -- đổi lịch trước hạn
  perform public.rs_week_save('rw3', pg_temp.pk('2 16:00', '4 15:00')); perform public.rs_week_save('rw3', pg_temp.pk('4 15:00', '5 15:00', '6 15:00'));
  perform pg_temp.ok((select count(*) = 3 and min(rs_date) = t + 4 from public.roadshow where staff_id = 'rw3' and source = 'DK') and (select count(*) = 3 from public.jobs where staff_id = 'rw3' and src like 'rs:%'), 'đổi lịch thay lượt cũ và thẻ cũ');
  delete from public.roadshow;
  -- cả 9 bạn lần lượt lấy tối đa: ai cũng phải còn đủ 2 ngày, mỗi ngày không quá 3 lượt, không trùng giờ
  for i in 1 .. 9 loop
    perform pg_temp.as_user('rw' || i || '@x.vn'); r := public.rs_week(); picks := '[]';
    select coalesce(jsonb_agg(jsonb_build_object('d', z.d, 't', z.t)), '[]') into picks from (select x ->> 'd' d, x #>> '{times,0}' t from jsonb_array_elements(r -> 'days') x where jsonb_array_length(x -> 'times') > 0 order by 1 limit (r ->> 'cap')::int) z;
    perform public.rs_week_save('rw' || i, picks);
  end loop;
  perform pg_temp.ok((select min(w.n) = 2 and max(w.n) = 3 and sum(w.n) between 18 and 21 from public._rs_wk_who() w), 'ai cũng đủ 2 ngày');
  perform pg_temp.ok((select max(c) <= 3 from (select count(*) c from public.roadshow group by rs_date) q), 'mỗi ngày tối đa 3 lượt');
  perform pg_temp.ok(not exists (select 1 from public.roadshow a join public.roadshow c on c.rs_date = a.rs_date and c.id > a.id and abs(public._hm_min(a.rs_time) - public._hm_min(c.rs_time)) < 45), 'không trùng giờ cả nhóm');
  select staff_id into v from public._rs_wk_who() where n = 2 order by staff_id desc limit 1;
  perform pg_temp.as_user(v || '@x.vn'); r := public.rs_week(); perform pg_temp.ok((r ->> 'cap')::int in (2, 3), 'giới hạn');
  -- hết hạn: đã đủ thì không tự đổi, chưa đủ vẫn đăng ký được, quản lý đổi hộ được
  update public.settings set value = value || jsonb_build_object('due', now() - interval '1 minute') where key = 'RS_WEEK';
  perform pg_temp.err(format('select public.rs_week_save(%L, ''[]'')', v), 'Đã hết giờ đổi lịch%');
  perform pg_temp.as_user('rwq@x.vn'); perform public.rs_week_save(v, '[]'); perform pg_temp.ok((select n = 0 from public._rs_wk_who() where staff_id = v), 'quản lý bỏ lịch hộ');
  perform pg_temp.as_user(v || '@x.vn'); r := public.rs_week(); perform pg_temp.ok((r ->> 'need')::boolean and (r ->> 'edit')::boolean, 'quá hạn vẫn đăng ký được');
  -- bị quản lý khoá phần Công việc thì không giữ lại ở màn đăng ký
  insert into public.staff_locks(staff_id, kind, areas, by_email) values (v, 'part', '{jobs}', 'rwq@x.vn'); perform pg_temp.ok(not (public.rs_week() ->> 'need')::boolean, 'khoá jobs'); delete from public.staff_locks where staff_id = v;
  -- có lượt chạy bù hôm đó thì không đăng ký thêm hôm đó, và người khác không chọn trùng giờ bù
  delete from public.roadshow; insert into public.roadshow(rs_date, staff_id, rs_time, source, makeup_for) values (t + 2, 'rw1', '15:00', 'TT', t - 1);
  perform pg_temp.ok(public._rs_wk_day('rw1', t + 2) -> 'times' = '[]' and not public._rs_wk_day('rw3', t + 2) -> 'times' ? '15:00' and (public._rs_wk_day('rw3', t + 2) ->> 'left')::int = 3, 'lượt chạy bù');
  delete from public.roadshow;
  -- trong tuần: chỉ bạn đăng ký mà không chạy mới nợ; ngoài tuần: luật cũ
  update public.settings set value = value || jsonb_build_object('from', t - 1, 'to', t + 6) where key = 'RS_WEEK';
  insert into public.shifts(staff_id, d, slots) select 'rw' || g, t - 1, '{1,2,3}' from generate_series(1, 9) g;
  insert into public.media_days(d, kind, channel, staff_id, done_at) select t - g, k1, c1, 'rw1', now() from generate_series(0, 1) g, unnest('{mxh,live}'::text[]) k1, unnest('{tz,tgdd}'::text[]) c1 on conflict (d, kind, channel) do update set done_at = now();
  insert into public.roadshow(rs_date, staff_id, rs_time, source) values (t - 1, 'rw1', '15:00', 'DK') returning id into b;
  perform pg_temp.ok((select array_agg(staff_id) = '{rw1}' from public._rs_owe(t - 1)), 'chỉ bạn đăng ký phải chạy');
  perform pg_temp.ok(public._rs_need(t - 1) = 3 and public._rs_need(t - 2) = 4 and public.media_facts(t - 1) #>> '{cfg,rs_people}' = '3', 'số bạn cần chạy');
  perform pg_temp.as_user('rw1@x.vn'); r := public._rs_days('rw1') -> 0;
  perform public.rs_shift('rw1', t - 1, (r ->> 'd')::date, r #>> '{times,0}');
  perform pg_temp.ok((select source = 'TT' and makeup_for = t - 1 and moved_n = 1 from public.roadshow where id = b) and (select count(*) = 1 from public.roadshow where staff_id = 'rw1') and not exists (select 1 from public._rs_owe(t - 1)), 'dời: chính lượt đó thành chạy bù');
  perform pg_temp.ok((select count(*) = 1 and bool_and(title like 'Roadshow chạy bù%') from public.jobs where src = 'rs:' || b), 'thẻ việc đi theo');
  update public.settings set value = value || '{"on":false}' where key = 'RS_WEEK';
  perform pg_temp.ok((select count(*) = 8 from public._rs_owe(t - 1)) and public.rs_week() = '{"on":false}', 'tắt: về luật cũ');
  update public.settings set value = value || '{"on":true}' where key = 'RS_WEEK';
  update public.media_cfg set cfg = cfg || '{"rs_hm":"23:59"}';   -- để bài thử chạy được mọi giờ trong ngày
  -- chạy: dùng lại lượt đăng ký, báo cáo xong thẻ việc xong; chạy thêm vẫn được; quản lý bỏ lượt chưa chạy
  insert into public.roadshow(rs_date, staff_id, rs_time, source) values (t, 'rw2', '15:00', 'DK') returning id into b;
  perform pg_temp.as_user('rw2@x.vn');
  perform pg_temp.ok((public.rs_go('rw2', 'tgdd', jsonb_build_object('p', 'v2:tt/x/1.jpg', 'h', repeat('a', 64), 'lat', 16.03, 'lng', 108.21, 'acc', 9)) ->> 'id')::bigint = b, 'dùng lại lượt đăng ký');
  perform public.rs_drop(b); perform pg_temp.ok((select start_at is null and source = 'DK' from public.roadshow where id = b), 'bỏ lượt đang chạy vẫn giữ lịch');
  perform public.rs_go('rw2', 'tgdd', jsonb_build_object('p', 'v2:tt/x/2.jpg', 'h', repeat('b', 64), 'lat', 16.03, 'lng', 108.21, 'acc', 9));
  update public.roadshow set start_at = now() - interval '40 minutes' where id = b;
  perform public.rs_done(b, 7, 38, jsonb_build_object('p', 'v2:tt/x/3.jpg', 'h', repeat('c', 64), 'lat', 16.03, 'lng', 108.21, 'acc', 9));
  perform pg_temp.ok((select status = 'done' from public.jobs where src = 'rs:' || b), 'thẻ việc xong');
  perform pg_temp.as_user('rw4@x.vn'); perform pg_temp.ok((public.rs_go('rw4', 'tgdd', jsonb_build_object('p', 'v2:tt/x/4.jpg', 'h', repeat('d', 64), 'lat', 16.03, 'lng', 108.21, 'acc', 9)) ->> 'id') is not null, 'không đăng ký vẫn chạy thêm được');
  insert into public.roadshow(rs_date, staff_id, rs_time, source) values (t + 1, 'rw2', '15:00', 'DK') returning id into b;
  perform pg_temp.as_user('rwq@x.vn'); perform public.rs_drop(b); perform pg_temp.ok(not exists (select 1 from public.roadshow where id = b), 'quản lý bỏ lượt chưa chạy');
end $$;
select pg_temp.ok(not has_function_privilege('anon', 'public.rs_week_save(text,jsonb)', 'execute') and not has_function_privilege('authenticated', 'public._rs_wk_day(text,date)', 'execute') and has_function_privilege('authenticated', 'public.rs_week(text)', 'execute'), 'quyền') \g /dev/null
rollback;
