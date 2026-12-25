-- D154: khoá từng phần / tạm khoá / nghỉ việc / mở lại (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.gate(f text) returns boolean language plpgsql as $$ begin perform set_config('request.path', '/rpc/' || f, true); perform public._lock_req(); return false; exception when others then return sqlerrm like 'Quản lý đang tạm khoá phần%'; end $$;
insert into public.staff(id, name, dept) values ('lk1', 'Lk Một', 'TGDĐ'), ('lk2', 'Lk Hai', 'TGDĐ'), ('lk9', 'Lk Quản', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('lk1@x.vn', 'employee', 'lk1', '{TGDĐ}', true), ('lk2@x.vn', 'employee', 'lk2', '{TGDĐ}', true), ('lk9@x.vn', 'owner', 'lk9', '{}', true);
select set_config('app.claim_admin', '', true) \g /dev/null
do $$
declare a bigint; b bigint; c bigint; hit boolean; f text;
begin
  -- mọi hàm trong danh sách khoá phải có thật
  for f in select unnest(array['job_submit', 'job_receive', 'combo_submit', 'clean_gate', 'day_commit_save', 'submit_daily_report', 'cum_submit', 'day_commit_report', 'score_board', 'staff_board', 'busy_register', 'busy_set', 'shift_fix']) loop
    perform pg_temp.ok(public._lock_area(f) is not null and exists (select 1 from pg_proc where proname = f), 'hàm ' || f);
  end loop;
  insert into public.jobs(title, staff_id, due_at, proof, created_by, group_key) values ('Trong luc khoa', 'lk1', now() + interval '3 minutes', 'none', 'x', 'g-lk') returning id into a;
  insert into public.jobs(title, staff_id, due_at, proof, created_by, group_key) values ('Trong luc khoa', 'lk2', now() + interval '3 minutes', 'none', 'x', 'g-lk') returning id into b;
  insert into public.jobs(title, staff_id, due_at, proof, created_by) values ('Mai moi toi han', 'lk1', now() + interval '1 day', 'none', 'x') returning id into c;
  -- quyền
  perform pg_temp.as_user('lk1@x.vn');
  begin perform public.staff_lock_set('lk2', 'temp'); hit := false; exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không khoá được ai');
  begin perform public.staff_unlock('lk1'); hit := false; exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không tự mở');
  perform pg_temp.ok(not pg_temp.gate('job_submit'), 'chưa khoá thì qua');
  perform pg_temp.as_user('lk9@x.vn');
  begin perform public.staff_lock_set('lk9', 'temp'); hit := false; exception when others then hit := true; end; perform pg_temp.ok(hit, 'không khoá quản lý');
  begin perform public.staff_lock_set('lk1', 'part', '{}'); hit := false; exception when others then hit := true; end; perform pg_temp.ok(hit, 'phải chọn phần');
  begin perform public.staff_lock_set('lk1', 'temp', '{}', now() - interval '1 hour'); hit := false; exception when others then hit := true; end; perform pg_temp.ok(hit, 'ngày mở phải ở tương lai');
  -- khoá Công việc
  perform public.staff_lock_set('lk1', 'part', '{jobs}', now() + interval '1 day', 'thử');
  perform pg_temp.ok((select excused and status = 'done' from public.jobs where id = a), 'việc tới hạn lúc khoá được miễn');
  perform pg_temp.ok((select not excused and status = 'todo' from public.jobs where id = b), 'bạn cùng nhóm không bị miễn');
  perform pg_temp.ok((select not excused from public.jobs where id = c), 'việc còn xa hạn giữ nguyên');
  perform pg_temp.ok(not pg_temp.gate('job_submit'), 'quản lý không bị chặn');
  perform pg_temp.as_user('lk1@x.vn');
  perform pg_temp.ok(pg_temp.gate('job_submit') and not pg_temp.gate('score_board') and not pg_temp.gate('busy_set') and not pg_temp.gate('my_lock'), 'chỉ chặn đúng phần');
  perform pg_temp.ok(public.my_lock() ->> 'reason' = 'thử', 'NV xem được lý do');
  perform pg_temp.as_user('lk2@x.vn'); perform pg_temp.ok(not pg_temp.gate('job_submit') and public.my_lock() is null, 'người khác không ảnh hưởng');
  -- đổi sang khoá số liệu + thông báo
  perform pg_temp.as_user('lk9@x.vn'); perform public.staff_lock_set('lk1', 'part', '{view,input,push,bay}');
  perform pg_temp.ok((select areas = '{input,push,view}' from public.staff_locks where staff_id = 'lk1'), 'bỏ phần lạ');
  perform pg_temp.ok(public._push_off() ? 'lk1' and not public._push_off() ? 'lk2', 'dừng thông báo');
  perform pg_temp.as_user('lk1@x.vn'); perform pg_temp.ok(pg_temp.gate('score_board') and pg_temp.gate('cum_submit') and not pg_temp.gate('job_submit'), 'khoá số liệu');
  -- tạm khoá, tới giờ tự mở
  perform pg_temp.as_user('lk9@x.vn'); perform public.staff_lock_set('lk1', 'temp', '{}', now() + interval '1 hour');
  perform pg_temp.ok((select not active from public.memberships where email = 'lk1@x.vn') and (select not hidden from public.staff where id = 'lk1'), 'tạm khoá: tắt đăng nhập, không ẩn');
  perform pg_temp.as_user('lk1@x.vn'); perform pg_temp.ok((public.app_member()).email is null and public.my_lock() ->> 'kind' = 'temp', 'hết quyền, vẫn thấy lý do');
  update public.staff_locks set until = now() - interval '1 second' where staff_id = 'lk1';
  perform set_config('request.jwt.claims', '', true); perform public._lock_tick();
  perform pg_temp.ok((select active from public.memberships where email = 'lk1@x.vn') and not exists (select 1 from public.staff_locks where staff_id = 'lk1'), 'tự mở');
  -- nghỉ việc rồi mở lại
  perform pg_temp.as_user('lk9@x.vn'); perform public.staff_lock_set('lk1', 'quit');
  perform pg_temp.ok((select hidden from public.staff where id = 'lk1') and public._push_off() ? 'lk1', 'nghỉ việc: ẩn + dừng thông báo');
  perform public.staff_unlock('lk1');
  perform pg_temp.ok((select not hidden from public.staff where id = 'lk1') and (select active from public.memberships where email = 'lk1@x.vn') and not public._push_off() ? 'lk1', 'mở lại đủ');
  -- khoá kiểu cũ (không có dòng khoá) vẫn mở được; bật ở Phân quyền thì khoá tự bỏ
  update public.memberships set active = false where email = 'lk1@x.vn'; update public.staff set hidden = true where id = 'lk1';
  perform public.staff_unlock('lk1'); perform pg_temp.ok((select active from public.memberships where email = 'lk1@x.vn') and (select not hidden from public.staff where id = 'lk1'), 'mở khoá kiểu cũ');
  perform public.staff_lock_set('lk1', 'temp'); update public.memberships set active = true where email = 'lk1@x.vn';
  perform pg_temp.ok(not exists (select 1 from public.staff_locks where staff_id = 'lk1'), 'bật ở Phân quyền');
  perform pg_temp.ok((select count(*) >= 5 from public.audit_log where target = 'lk1' and action = 'STAFF_LOCK'), 'có nhật ký');
  perform public.staff_lock_set('lk1', 'part', '{jobs,view}');
end $$;
-- RLS: bảng bị khoá trả về rỗng
select pg_temp.as_user('lk1@x.vn') \g /dev/null
set local role authenticated;
do $$ begin if exists (select 1 from public.jobs) then raise exception 'FAIL: RLS jobs'; end if; if exists (select 1 from public.store_contest) then raise exception 'FAIL: RLS store_contest'; end if; end $$;
select set_config('request.jwt.claims', '{"email":"lk2@x.vn"}', true) \g /dev/null
do $$ begin if not exists (select 1 from public.jobs) then raise exception 'FAIL: RLS jobs người khác'; end if; end $$;
reset role;
rollback;
\echo OK staff_lock
