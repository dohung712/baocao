-- D169: khoá khi quá hạn báo cáo 60 phút, dời TikTok / trực vệ sinh, thẻ việc riêng (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e, 'role', 'authenticated')::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.err(q text, pat text) returns void language plpgsql as $$ begin execute q; raise exception 'FAIL: phải lỗi: %', pat; exception when others then if sqlerrm not like pat then raise; end if; end $$;
create or replace function pg_temp.kinds(s text) returns text language sql as $$ select coalesce(string_agg(x ->> 't' || case when (x ->> 'lock')::boolean then '!' else '' end || case when (x ->> 'move')::boolean then '>' else '' end, ' '), '') from jsonb_array_elements(public._work_debt(s)) x $$;
update public.settings set value = value || '{"on":false}' where key = 'CLEAN_ROUND';   -- đợt D186 có bài thử riêng
delete from public.cleaning where clean_date >= public.vn_today() - 10; delete from public.shifts where d >= public.vn_today() - 10; delete from public.job_templates; delete from public.jobs;
insert into public.staff(id, name, dept, base_star) values ('wl1', 'Wl Một', 'TGDĐ', 1000), ('wl2', 'Wl Hai', 'Topzone', 120), ('wl9', 'Wl Quản', 'Quản Lý', 0);
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('wl1@x.vn', 'employee', 'wl1', '{TGDĐ}', true), ('wl2@x.vn', 'employee', 'wl2', '{Topzone}', true), ('wl9@x.vn', 'owner', 'wl9', '{}', true);
insert into public.settings(key, value) values ('COMMIT_RULE', '{"on": false}'), ('CLEAN_GATE', 'true') on conflict (key) do update set value = excluded.value;
create or replace function pg_temp.cfg(f int, l int) returns void language sql as $$ update public.settings set value = jsonb_build_object('on', true, 'warn_from', public.vn_today() + f, 'from', public.vn_today() + l, 'grace', 60, 'star', 200) where key = 'WORK_LOCK' $$;
do $$
#variable_conflict use_variable
declare t date := public.vn_today(); tt bigint; cl bigint; a bigint; b bigint; c bigint; r jsonb; o jsonb; j public.jobs; f date[]; s int; due timestamptz;
  ph jsonb := '[{"id":"drive_anh_vesinh_00001"},{"id":"drive_anh_vesinh_00002"},{"id":"drive_anh_vesinh_00003"},{"id":"drive_anh_vesinh_00004"}]';
begin
  perform pg_temp.ok((select value ->> 'warn_from' = '2027-01-01' and value ->> 'from' = '2027-01-02' and value ->> 'grace' = '60' from public.settings where key = 'WORK_LOCK') and public._media_cfg() ->> 'live_min' = '3', 'cài đặt gốc');
  insert into public.job_templates(key, title, rule, raw, active) values ('wl-tt', 'Báo cáo TikTok', '{"v":2,"who":"all","kind":"each","days":"daily","times":[{"hm":"22:00"}],"links_min":2,"proof":"none"}', '{}', false) returning id into tt;
  insert into public.job_templates(key, title, rule, raw, active) values ('wl-cl', 'Trực vệ sinh', '{"v":2,"who":"cleaning","stores":["TGDD","TOPZONE"],"kind":"each","days":"daily","times":[{"hm":"22:00"}],"proof":"photo","photo_min":4,"combo":[{"k":"cuoi"}]}', '{}', false) returning id into cl;
  -- 1. Chưa tới ngày áp dụng: không nợ gì
  perform pg_temp.cfg(1, 2);
  insert into public.jobs(title, staff_id, due_at, proof, links_min, template_id, created_by, pen_late) values ('Báo cáo TikTok', 'wl1', now() - interval '30 minutes', 'none', 2, tt, 'lap-lai', 50) returning id into a;
  perform pg_temp.ok(pg_temp.kinds('wl1') = '', 'chưa áp dụng');
  -- 2. Ngày chạy thử: cảnh báo, không khoá dù quá 60 phút
  perform pg_temp.cfg(-3, 1); update public.jobs set due_at = now() - interval '61 minutes' where id = a;
  perform pg_temp.ok(pg_temp.kinds('wl1') = 'tiktok>', 'chạy thử không khoá: ' || pg_temp.kinds('wl1'));
  -- 3. Khoá thật: 59 phút chưa khoá, 61 phút khoá, chức năng khác bị chặn ở máy chủ, nộp việc vẫn được
  perform pg_temp.cfg(-3, 0); update public.jobs set due_at = now() - interval '59 minutes' where id = a; perform pg_temp.ok(pg_temp.kinds('wl1') = 'tiktok>', '59 phút');
  update public.jobs set due_at = now() - interval '61 minutes' where id = a; perform pg_temp.ok(pg_temp.kinds('wl1') = 'tiktok!>' and public._work_locked('wl1') and not public._work_locked('wl2'), '61 phút');
  perform pg_temp.as_user('wl1@x.vn'); r := public.work_gate(); perform pg_temp.ok((r ->> 'on')::boolean and jsonb_array_length(r -> 'items') = 1, 'work_gate');
  perform set_config('request.path', '/rpc/busy_set', true); perform pg_temp.err('select public._lock_req()', 'Bạn còn việc quá hạn%');
  perform set_config('request.path', '/rpc/job_submit', true); perform public._lock_req(); perform set_config('request.path', '/rpc/job_move', true); perform public._lock_req(); perform set_config('request.path', '', true);
  -- quá 24 giờ vẫn chờ nộp, không thành bỏ lỡ
  update public.jobs set due_at = now() - interval '30 hours' where id = a; perform public.job_tick(); perform pg_temp.ok((select status = 'todo' from public.jobs where id = a), 'không thành bỏ lỡ');
  -- 4. Dời TikTok: cần lý do, đúng hạn cho phép, 1 lần, sau hạn vẫn tính trễ
  o := public.move_options(a); due := (o #>> '{at,-1}')::timestamptz; s := public.staff_total('wl1');
  perform pg_temp.ok((o ->> 'ok')::boolean and (o ->> 'late')::boolean and due > now(), 'move_options ' || o::text);
  perform pg_temp.err(format('select public.job_move(%s, %L, ''x'')', a, due), 'Ghi rõ lý do%');
  perform pg_temp.err(format('select public.job_move(%s, %L, ''đông khách quá'')', a, now() + interval '9 days'), 'Hạn mới không hợp lệ%');
  perform pg_temp.as_user('wl2@x.vn'); perform pg_temp.err(format('select public.job_move(%s, %L, ''đông khách quá'')', a, due), 'Chỉ dời được việc của chính mình%');
  perform pg_temp.as_user('wl1@x.vn'); perform public.job_move(a, due, 'đông khách quá');
  select * into j from public.jobs where id = a; perform pg_temp.ok(j.due_at = due and j.created_by = 'doi-lich' and (j.moved ->> 'late')::boolean and pg_temp.kinds('wl1') = '' and s - public.staff_total('wl1') = 50, 'dời xong thì mở khoá, trễ trừ 1 lần');
  perform pg_temp.err(format('select public.job_move(%s, %L, ''đông khách quá'')', a, due), 'Việc này đã dời 1 lần%');
  update public.jobs set due_at = now() - interval '2 hours' where id = a; perform pg_temp.ok(pg_temp.kinds('wl1') = 'tiktok!', 'hạn mới bỏ lỡ: chỉ còn báo cáo');
  update public.jobs set due_at = now() + interval '2 hours' where id = a;
  perform public.job_submit(a, '[]', '{}', '', array['https://a.vn/1', 'https://a.vn/2']); select * into j from public.jobs where id = a;
  perform pg_temp.ok(j.status = 'done' and j.late_min > 1700 and j.penalty = 50, 'nộp sau khi dời vẫn tính trễ từ hạn cũ ' || j.late_min);
  -- 5. Trực vệ sinh: đăng ký xong có thẻ riêng ngay, mở vào ngày trực, có cả khi ngày đó nghỉ
  update public.job_templates set active = true where id = cl;
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (t + 3, 'wl1', '08:00', 'x'), (t, 'wl2', '08:00', 'x');
  select * into j from public.jobs where template_id = cl and staff_id = 'wl1'; perform pg_temp.ok(j.id is not null and j.combo is null and j.photo_min = 4 and j.start_at = public._vn_ts(t + 3, '00:00') and j.due_at = public._vn_ts(t + 3, '22:00'), 'thẻ trực vệ sinh ' || coalesce(j::text, 'không có'));
  perform public.rt_generate(); perform pg_temp.ok((select count(*) = 1 from public.jobs where template_id = cl and staff_id = 'wl1'), 'không nhân đôi');
  -- dời trước hạn: trừ 200, chọn đúng 2 ngày trống, ngày bù có thẻ, ngày bù không dời nữa
  insert into public.shifts(staff_id, d, slots) values ('wl1', t + 5, '{1,2}'), ('wl1', t + 6, '{}');
  b := j.id; o := public.move_options(b); perform pg_temp.ok((select (x ->> 'on')::boolean from jsonb_array_elements(o -> 'days') x where x ->> 'd' = (t + 5)::text) and not (select (x ->> 'on')::boolean from jsonb_array_elements(o -> 'days') x where x ->> 'd' = (t + 6)::text), 'ngày có ca'); perform pg_temp.ok((o ->> 'ok')::boolean and (o ->> 'n')::int = 2 and (o ->> 'star')::int = 200, 'move_options vệ sinh ' || o::text);
  f := array[t + 5, t + 6]; s := public.staff_total('wl1');
  perform pg_temp.err(format('select public.clean_move(%s, %L, ''bận việc nhà'')', b, array[t + 5]), 'Chọn đủ 2 ngày%');
  perform pg_temp.err(format('select public.clean_move(%s, %L, ''bận việc nhà'')', b, array[t + 5, t + 3]), 'Ngày % vừa có người%');
  perform public.clean_move(b, f, 'bận việc nhà');
  perform pg_temp.ok(s - public.staff_total('wl1') = 200 and not exists (select 1 from public.cleaning where staff_id = 'wl1' and clean_date = t + 3) and (select count(*) = 2 and bool_and(makeup_for = t + 3) from public.cleaning where staff_id = 'wl1'), 'dời trực');
  perform pg_temp.ok((select count(*) = 2 from public.jobs where template_id = cl and staff_id = 'wl1' and status = 'todo' and (due_at at time zone 'Asia/Ho_Chi_Minh')::date = any(f)) and (select excused from public.jobs where id = b), 'thẻ ngày bù');
  select id into c from public.jobs where template_id = cl and staff_id = 'wl1' and status = 'todo' limit 1; perform pg_temp.ok(not (public.move_options(c) ->> 'ok')::boolean, 'ngày bù không dời nữa');
  -- quá hạn: khoá; ít sao thì trừ tới 0; nộp ảnh thì mở
  select id into c from public.jobs where template_id = cl and staff_id = 'wl2'; update public.jobs set due_at = now() - interval '61 minutes', start_at = null where id = c;
  if ((now() - interval '61 minutes') at time zone 'Asia/Ho_Chi_Minh')::date = t then
    perform pg_temp.ok(pg_temp.kinds('wl2') = 'clean!>', 'trực vệ sinh quá hạn ' || pg_temp.kinds('wl2'));
    perform pg_temp.as_user('wl2@x.vn'); perform public.job_submit(c, ph, '{}', '', '{}'); perform pg_temp.ok(pg_temp.kinds('wl2') = '' and (select cardinality(photos) = 4 from public.cleaning where staff_id = 'wl2' and clean_date = t), 'nộp ảnh thì mở');
  end if;
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (t + 4, 'wl2', '08:00', 'x'); select id into c from public.jobs where template_id = cl and staff_id = 'wl2' and status = 'todo'; perform pg_temp.as_user('wl2@x.vn');
  r := public.clean_move(c, array[t + 7, t + 8], 'bận việc nhà'); perform pg_temp.ok(public.staff_total('wl2') = 0 and (r ->> 'star')::int <= 120, 'không trừ xuống dưới 0');
  -- 6. LINE: mỗi lượt báo 1 lần
  r := public.work_moves_out(); perform pg_temp.ok(jsonb_array_length(r) = 3 and r #>> '{0,kind}' = 'tiktok' and r #>> '{1,star}' = '200' and public.work_moves_out() = '[]', 'báo LINE 1 lần');
  -- 7. Báo cáo ngày: có ca mà chưa nộp thì nợ, đã nộp / nghỉ / ngày khoá sổ thì không
  delete from public.jobs; insert into public.shifts(staff_id, d, slots) values ('wl1', t - 1, '{1,2,3}'), ('wl2', t - 1, '{}');
  perform pg_temp.ok(pg_temp.kinds('wl1') = 'report!' and pg_temp.kinds('wl2') = '', 'báo cáo ngày ' || pg_temp.kinds('wl1'));
  insert into public.locked_dates(d) values (t - 1); perform pg_temp.ok(pg_temp.kinds('wl1') = '', 'ngày khoá sổ'); delete from public.locked_dates where d = t - 1;
  insert into public.daily_results(report_date, staff_id, item_name, status) values (t - 1, 'wl1', 'X', 'Đạt'); perform pg_temp.ok(pg_temp.kinds('wl1') = '', 'đã nộp');
  -- 8. Đăng ký trực: trước hạn chỉ nhắc, quá hạn 60 phút mới khoá
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by, combo) values ('Dang ky', 'wl2', now() - interval '59 minutes', 'clreg:' || (t + 1) || ':wl2:' || (select max(id) from public.cleaning), 'none', 'x', '{"k":"nhac"}') returning id into a;
  perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'chưa quá 60 phút'); update public.jobs set due_at = now() - interval '61 minutes' where id = a; perform pg_temp.ok((public.clean_gate() ->> 'wait')::boolean, 'quá 60 phút');
  delete from public.jobs;
  if extract(isodow from t) <> 6 then perform pg_temp.err(format('select public.clean_register(''wl2'', %L)', t + 1), 'Đăng ký trực vệ sinh mở vào thứ 7%'); end if;
  -- 9. Vệ sinh cuối ngày: tới giờ khoá thì trừ sao 1 lần, vẫn chờ nộp
  insert into public.jobs(title, staff_id, due_at, lock_at, proof, photo_min, checklist, template_id, combo, created_by) values ('VSCN', 'wl1', now() - interval '2 hours', now() - interval '1 minute', 'check', 0, '{a}', tt, '{"k":"vscn","m":"check","pen":100,"sh":false}', 'x') returning id into a;
  s := public.staff_total('wl1'); perform public.job_tick(); perform public.job_tick(); select * into j from public.jobs where id = a;
  perform pg_temp.ok(j.status = 'todo' and j.lock_at is null and j.penalty > 0 and s - public.staff_total('wl1') = j.penalty, 'vscn trừ 1 lần');
  perform pg_temp.as_user('wl1@x.vn'); perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', a, 'checks', '[0]'::jsonb))); perform pg_temp.ok((select status = 'done' and penalty = j.penalty from public.jobs where id = a) and s - public.staff_total('wl1') = j.penalty, 'nộp sau không trừ thêm ' || (s - public.staff_total('wl1')));
  -- 10. Roadshow chạy bù có thẻ nhắc
  insert into public.roadshow(rs_date, staff_id, rs_time, source, makeup_for) values (t + 1, 'wl1', '15:30', 'TT', t - 1); perform pg_temp.ok(exists (select 1 from public.jobs where staff_id = 'wl1' and title = 'Roadshow chạy bù 15:30' and status = 'todo'), 'thẻ chạy bù');
  -- 11. Quản lý không bị khoá, quyền
  perform pg_temp.as_user('wl9@x.vn'); perform pg_temp.ok(not (public.work_gate() ->> 'on')::boolean, 'quản lý');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.job_move(bigint,timestamptz,text)', 'execute') and not has_function_privilege('anon', 'public.work_gate()', 'execute') and not has_function_privilege('authenticated', 'public.work_moves_out()', 'execute') and not has_function_privilege('authenticated', 'public._work_debt(text)', 'execute') and not has_table_privilege('authenticated', 'public.work_moves', 'select'), 'quyền');
end $$;
rollback;
\echo work_lock_test: đạt
