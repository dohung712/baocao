-- D170: việc lấy giá giao theo ca, khoá sau 60 phút, không dời, số liệu tuần (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
delete from public.job_templates; delete from public.jobs;
insert into public.staff(id, name, dept, base_star) values ('pj1', 'Pj Sáng', 'TGDĐ', 0), ('pj2', 'Pj Chiều', 'Topzone', 0), ('pj3', 'Pj Nghỉ', 'Topzone', 0), ('pj4', 'Pj Off', 'Topzone', 0), ('pj5', 'Pj Khác', 'Topzone', 0);
insert into public.memberships(email, role, staff_id, stores, active) values ('pj1@x.vn', 'employee', 'pj1', '{TGDĐ}', true);
do $$
declare t date := public.vn_today() + 1; k bigint; a bigint; r jsonb; mon date := date_trunc('week', public.vn_today())::date - 7;
begin
  insert into public.shifts(staff_id, d, slots, source) values ('pj1', t, '{1,2,3}', 'test'), ('pj2', t, '{4,5,6}', 'test'), ('pj3', t, '{}', 'test'), ('pj4', t, '{1,2,3}', 'test'), ('pj5', t, '{1,2,3}', 'test');
  insert into public.busy(staff_id, busy_date, type) values ('pj4', t, 'OFF');
  insert into public.job_templates(key, title, rule, raw, active) values ('pj', 'Lấy giá Apple trước 9h', '{"v":2,"who":"staff","need_shift":true,"staff_ids":["pj1","pj2","pj3","pj4"],"stores":["TGDD","TOPZONE","PG"],"kind":"each","days":"daily","times":[{"hm":"09:00"}],"proof":"photo","photo_min":1}', '{}', true) returning id into k;
  perform public.rt_generate(t);
  perform pg_temp.ok((select array_agg(staff_id order by staff_id) = '{pj1,pj2}' and bool_and(to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') = '09:00') and bool_and(photo_min = 1 and combo is null) from public.jobs where template_id = k), 'giao đúng người có ca, hạn 9h cả ca chiều');
  update public.job_templates set rule = rule || '{"need_shift":false}' where id = k; perform public.rt_generate(t);
  perform pg_temp.ok((select count(*) = 4 from public.jobs where template_id = k), 'không ghi "có ca" thì vẫn giao như cũ'); delete from public.jobs;
  -- khoá sau 60 phút, không dời được
  update public.settings set value = value || jsonb_build_object('warn_from', public.vn_today() - 9, 'from', public.vn_today() - 9) where key = 'WORK_LOCK';
  delete from public.shifts where staff_id = 'pj1' and d <= public.vn_today();
  insert into public.jobs(title, staff_id, due_at, proof, photo_min, template_id, created_by) values ('Lấy giá Apple trước 9h', 'pj1', now() - interval '59 minutes', 'photo', 1, k, 'lap-lai') returning id into a;
  r := public._work_debt('pj1') -> 0; perform pg_temp.ok(r ->> 't' = 'gia' and not (r ->> 'lock')::boolean and not (r ->> 'move')::boolean and r ->> 'title' like 'Lấy giá Apple%ngày%', 'chưa khoá ' || coalesce(r::text, ''));
  update public.jobs set due_at = now() - interval '61 minutes' where id = a; perform pg_temp.ok(public._work_locked('pj1'), 'khoá sau 60 phút');
  perform set_config('request.jwt.claims', '{"email":"pj1@x.vn","role":"authenticated"}', true);
  perform pg_temp.ok(not (public.move_options(a) ->> 'ok')::boolean, 'không dời');
  update public.jobs set due_at = now() - interval '30 hours' where id = a; perform public.job_tick(); perform public._late_auto();
  perform pg_temp.ok((select status = 'todo' from public.jobs where id = a) and (select count(*) = 1 from public.jobs where staff_id = 'pj1'), 'không bỏ lỡ, không báo lần 2');
  delete from public.jobs;
  -- số liệu tuần trước
  insert into public.jobs(title, staff_id, due_at, proof, template_id, created_by, status, done_at, excused) values
    ('Lấy giá Apple trước 9h', 'pj1', public._vn_ts(mon, '09:00'), 'photo', k, 'lap-lai', 'done', public._vn_ts(mon, '08:50'), false),
    ('Lấy giá Apple trước 9h', 'pj1', public._vn_ts(mon + 1, '09:00'), 'photo', k, 'lap-lai', 'done', public._vn_ts(mon + 1, '09:25'), false),
    ('Lấy giá Apple trước 9h', 'pj1', public._vn_ts(mon + 6, '09:00'), 'photo', k, 'lap-lai', 'todo', null, false),
    ('Lấy giá Apple trước 9h', 'pj2', public._vn_ts(mon, '09:00'), 'photo', k, 'lap-lai', 'todo', null, true),
    ('Lấy giá Apple trước 9h', 'pj2', public._vn_ts(mon - 1, '09:00'), 'photo', k, 'lap-lai', 'todo', null, false),
    ('Báo cáo TikTok', 'pj2', public._vn_ts(mon, '22:00'), 'photo', k, 'lap-lai', 'todo', null, false);
  r := public.price_week(mon);
  perform pg_temp.ok(jsonb_array_length(r) = 1 and r #>> '{0,days}' = '3' and r #>> '{0,ok}' = '1' and r #>> '{0,late,0,min}' = '25' and r #>> '{0,miss,0}' = (mon + 6)::text, 'tuần ' || r::text);
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.price_week(date)', 'execute'), 'nhân viên không gọi được');
end $$;
rollback;
