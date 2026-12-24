-- D153: ảnh vệ sinh nộp ở đâu cũng được ghi nhận · chưa đăng ký lịch vệ sinh thì khoá chức năng khác
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
delete from public.cleaning where clean_date >= public.vn_today() - 5;
insert into public.staff(id, name, dept) values ('cl1', 'Cl Một', 'TGDĐ'), ('cl2', 'Cl Hai', 'Topzone'), ('cl9', 'Cl Quản', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('cl1@x.vn', 'employee', 'cl1', '{TGDĐ}', true), ('cl2@x.vn', 'employee', 'cl2', '{Topzone}', true), ('cl9@x.vn', 'owner', 'cl9', '{}', true);
do $$
#variable_conflict use_column
declare t date := public.vn_today(); r jsonb; c public.cleaning; v_t bigint; v_o bigint; a bigint; b bigint; hit boolean;
  ph jsonb := '[{"id":"drive_anh_vesinh_00001"},{"id":"drive_anh_vesinh_00002"},{"id":"drive_anh_vesinh_00003"},{"id":"drive_anh_vesinh_00004"}]';
  v2 text[] := array['v2:clean/a/1.jpg', 'v2:clean/a/2.jpg', 'v2:clean/a/3.jpg', 'v2:clean/a/4.jpg'];
begin
  insert into public.job_templates(key, title, rule, raw, active) values ('d153-thu', 'Ve sinh thu', '{"v":2,"who":"cleaning"}', '{}', false) returning id into v_t;
  -- 1. nộp ở thẻ việc → Lịch vệ sinh có ảnh, đúng hạn
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (t, 'cl1', '08:00', 'x');
  insert into public.jobs(title, staff_id, due_at, proof, photo_min, template_id, combo, created_by) values ('Ve sinh thu', 'cl1', public._vn_ts(t, '23:59'), 'photo', 4, v_t, '{"k":"cuoi","m":"photo"}', 'x') returning id into a;
  perform pg_temp.as_user('cl1@x.vn');
  perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', a, 'photos', ph)));
  select * into c from public.cleaning where staff_id = 'cl1' and clean_date = t;
  perform pg_temp.ok(cardinality(c.photos) = 4 and c.report_date = t and c.report_time is not null and c.late_at is null, 'thẻ việc → lịch');
  -- quản lý bắt nộp lại: hết ảnh, còn ngày nộp đầu; nộp lại thì có ảnh mới
  perform pg_temp.as_user('cl9@x.vn'); perform public.job_reject(a, 'mờ', now() + interval '1 day');
  select * into c from public.cleaning where id = c.id; perform pg_temp.ok(cardinality(c.photos) = 0 and c.report_date = t, 'bắt nộp lại');
  perform pg_temp.as_user('cl1@x.vn'); perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', a, 'photos', ph)));
  select * into c from public.cleaning where id = c.id; perform pg_temp.ok(cardinality(c.photos) = 4 and c.report_date = t, 'nộp lại (hạn đã dời ngày)');
  -- 2. nộp ở Lịch vệ sinh → thẻ việc xong, kể cả khi chưa nhận cam kết
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (t - 1, 'cl2', '08:00', 'x');
  insert into public.jobs(title, staff_id, due_at, proof, photo_min, template_id, created_by) values ('Ve sinh thu', 'cl2', public._vn_ts(t - 1, '22:00'), 'photo', 4, v_t, 'x') returning id into b;
  insert into public.day_commits(d, staff_id, target, sold, rev_need, items, created_at) values (t, 'cl2', 600, 200, 20, '[]', now());
  perform pg_temp.as_user('cl2@x.vn'); perform public.clean_report(t - 1, v2);
  perform pg_temp.ok((select status = 'done' and note like 'Đã nộp 4 ảnh%' from public.jobs where id = b), 'lịch → thẻ việc');
  perform pg_temp.ok((select v2 = photos and report_date = t from public.cleaning where staff_id = 'cl2' and clean_date = t - 1), 'ảnh ở lịch giữ nguyên');
  begin perform public.clean_report(t - 1, v2); hit := false; exception when others then hit := true; end; perform pg_temp.ok(hit, 'không nộp trùng');
  delete from public.day_commits where staff_id = 'cl2';
  -- 3. khoá: có việc đăng ký chưa làm
  perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'chưa giao thì không khoá');
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by, combo) values ('Dang ky', 'cl2', now() + interval '1 day', 'clreg:' || (t + 1) || ':cl2:' || (select max(id) from public.cleaning), 'none', 'x', '{"k":"nhac"}') returning id into a;
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by, combo) values ('Bu', 'cl2', now() + interval '2 day', 'clmake:1-1:cl2:' || (select max(id) from public.cleaning), 'none', 'x', '{"k":"nhac"}') returning id into b;
  insert into public.jobs(title, staff_id, due_at, proof, created_by) values ('Viec khac', 'cl2', now() + interval '1 day', 'none', 'x') returning id into v_o;
  insert into public.shifts(staff_id, d, slots, hours, source) values ('cl2', t + 1, '{}', 0, 'test'), ('cl2', t + 2, '{1,2}', 6, 'test') on conflict (staff_id, d) do update set slots = excluded.slots;
  r := public.clean_gate();
  perform pg_temp.ok((r ->> 'wait')::boolean and (r ->> 'n')::int = 2 and (r ->> 'makeup')::boolean and jsonb_array_length(r -> 'days') = 5, 'khoá, còn 2 ngày ' || r::text);
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r -> 'days') x where x ->> 'd' = (t + 1)::text) and r -> 'days' -> 0 ->> 'd' = (t + 2)::text and (r -> 'days' -> 0 ->> 'on')::boolean, 'ngày nghỉ xếp sau');
  begin perform public.job_submit(v_o, '[]', '{}', '', '{}'); hit := false; exception when others then hit := sqlerrm like '%chưa đăng ký lịch vệ sinh%'; end; perform pg_temp.ok(hit, 'chặn nộp việc khác');
  perform public.clean_register('cl2', t + 2);
  perform pg_temp.ok((select status = 'done' from public.jobs where id = a) and (select status = 'todo' from public.jobs where id = b), '1 lần đăng ký chỉ xong 1 việc');
  perform public.clean_register('cl2', t + 3);
  perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'đủ ngày thì mở');
  perform public.job_submit(v_o, '[]', '{}', '', '{}'); perform pg_temp.ok((select status = 'done' from public.jobs where id = v_o), 'mở khoá thì nộp được');
  -- bỏ lỡ hạn vẫn khoá cho tới khi đăng ký; quản lý, việc được miễn thì không
  perform pg_temp.as_user('cl1@x.vn');
  insert into public.jobs(title, staff_id, due_at, src, status, proof, created_by) values ('Dang ky', 'cl1', now() - interval '1 day', 'clreg:' || t || ':cl1:' || (select max(id) from public.cleaning), 'missed', 'none', 'x') returning id into a;
  perform pg_temp.ok((public.clean_gate() ->> 'wait')::boolean, 'bỏ lỡ vẫn khoá');
  update public.settings set value = 'false' where key = 'CLEAN_GATE'; perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'tắt được'); update public.settings set value = 'true' where key = 'CLEAN_GATE';
  perform public.clean_register('cl1', t + 4); perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'đăng ký thì mở');
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by) values ('Bu', 'cl1', now() + interval '1 day', 'clmake:2-1:cl1:0', 'none', 'x') returning id into b;
  insert into public.agent_items(key, kind, staff_id, title, status, data) values ('cl:t', 'clean_late', 'cl1', 'x', 'rejected', jsonb_build_object('job_ids', jsonb_build_array(b)));
  perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'được miễn bù thì không khoá');
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by) values ('Dang ky', 'cl9', now() + interval '1 day', 'clreg:' || t || ':cl9:0', 'none', 'x');
  perform pg_temp.as_user('cl9@x.vn'); perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'quản lý không bị khoá');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.clean_gate()', 'execute') and not has_function_privilege('authenticated', 'public._clean_owe(text)', 'execute'), 'quyền');
end $$;
rollback;
\echo clean_gate_test: đạt
