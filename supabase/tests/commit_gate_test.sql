-- D131: siêu thị dưới đích thì bận / OFF phải duyệt · cam kết trễ (nhắc, trừ sao, khoá tuần) · chưa nhận cam kết thì chưa xong việc khác · NV tự sửa ca
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
insert into public.staff(id, name, dept) values ('cg1', 'Cg Một', 'TGDĐ'), ('cg2', 'Cg Hai', 'TGDĐ'), ('cg3', 'Cg Ba', 'Topzone'), ('cg4', 'Cg Bốn', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values
  ('cg1@x.vn', 'employee', 'cg1', '{TGDĐ}', true), ('cg2@x.vn', 'employee', 'cg2', '{TGDĐ}', true), ('cg3@x.vn', 'employee', 'cg3', '{Topzone}', true), ('cgq@x.vn', 'owner', 'cg4', '{}', true);
insert into public.settings(key, value) values ('BUSY_LOCK_ENABLED', 'false'::jsonb), ('SHIFT_SLOTS', '["00:00-00:01","00:01-00:02","12:00-15:00","15:00-18:00","18:00-21:00","23:58-23:59"]'::jsonb),
  ('COMMIT_RULE', '{"from": "2026-01-01"}'::jsonb), ('STORE_GOAL', jsonb_build_object('pct', 130, 'months', jsonb_build_object(to_char(public.vn_today(), 'YYYY-MM'), '{"pct": 115}'::jsonb)))
  on conflict (key) do update set value = excluded.value;
insert into public.bi_files(file_id, kind, channel, staff_id, month, data_through, status, data) values
  ('cgA', 'store_revenue', 'TGD', null, to_char(public.vn_today(), 'YYYY-MM'), public.vn_today(), 'ok', '{"view":"month","days_elapsed":10,"days_total":30,"revenue":{"dt_qd":1000,"target":3000,"forecast":3150}}'),
  ('cgB', 'store_revenue', 'AAR', null, to_char(public.vn_today(), 'YYYY-MM'), public.vn_today(), 'ok', '{"view":"month","days_elapsed":10,"days_total":30,"revenue":{"dt_qd":1200,"target":3000,"forecast":3600}}'),
  ('cgC', 'staff_card', 'TGD', 'cg1', to_char(public.vn_today(), 'YYYY-MM') || '-01', public.vn_today(), 'ok', '{"days_elapsed":10,"days_total":30,"staff":{"revenue_qd":200,"revenue_target":600}}'),
  ('cgD', 'staff_card', 'TGD', 'cg2', to_char(public.vn_today(), 'YYYY-MM'), public.vn_today(), 'ok', '{"days_elapsed":10,"days_total":30,"staff":{"revenue_qd":240,"revenue_target":600}}');
do $$
#variable_conflict use_column
declare t date := public.vn_today(); d date := public.vn_today() + 3; r jsonb; b public.busy; c public.day_commits; ai public.agent_items; hit boolean; n int; v_job bigint; m1 date := date_trunc('month', public.vn_today())::date;
begin
  -- 1. Siêu thị dự kiến 105% < 115%: cg1 (100%) phải duyệt, cg2 (120%) thì không, Topzone 120% thì không
  perform pg_temp.as_user('cg1@x.vn');
  r := public.busy_gate('cg1'); perform pg_temp.ok((r ->> 'need')::boolean and (r ->> 'fc')::numeric = 105 and (r ->> 'goal')::numeric = 115 and (r ->> 'mine')::numeric = 100, 'gate cg1 ' || r::text);
  r := public.busy_set('cg1', d, 'OFF', '{}'); perform pg_temp.ok((r ->> 'pending')::boolean, 'cg1 phải chờ duyệt');
  select * into b from public.busy where staff_id = 'cg1' and busy_date = d; perform pg_temp.ok(b.need_ok and b.off_ok is null, 'busy chờ duyệt');
  perform public.busy_bcnb('cg1', d, true);
  perform pg_temp.as_user('cg2@x.vn');
  r := public.busy_set('cg2', d, 'BAN', '{2,3}'); perform pg_temp.ok(not (r ? 'pending'), 'cg2 vượt đích thì đăng ký bình thường');
  perform pg_temp.as_user('cg3@x.vn');
  r := public.busy_gate('cg3'); perform pg_temp.ok(not (r ->> 'need')::boolean, 'Topzone đạt đích thì không cần duyệt');
  -- chưa duyệt thì chưa tính trùng lịch; duyệt rồi thì tính
  insert into public.shifts(staff_id, d, slots, hours, source) values ('cg1', d, '{3,4}', 6, 'test') on conflict (staff_id, d) do update set slots = excluded.slots;
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public._shift_conflicts(d, d)) e where e ->> 'staff_id' = 'cg1'), 'chưa duyệt chưa tính bận');
  select * into ai from public.agent_items where key = 'busyok:cg1:' || d; perform pg_temp.ok(ai.status = 'open' and ai.needs_decision, 'vào trang Duyệt');
  perform pg_temp.as_user('cgq@x.vn');
  r := public.agent_decide(array[ai.id], 'approve'); perform pg_temp.ok(jsonb_array_length(r -> 'notify') = 1, 'báo kết quả cho NV');
  select * into b from public.busy where staff_id = 'cg1' and busy_date = d; perform pg_temp.ok(b.off_ok and b.bcnb, 'đã duyệt');
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(public._shift_conflicts(d, d)) e where e ->> 'staff_id' = 'cg1'), 'duyệt rồi tính bận');
  -- đổi đăng ký thì chờ duyệt lại; QL từ chối bằng Xếp ca thì thẻ Duyệt đóng theo
  perform pg_temp.as_user('cg1@x.vn');
  r := public.busy_set('cg1', d, 'BAN', '{3}'); select * into b from public.busy where staff_id = 'cg1' and busy_date = d; perform pg_temp.ok(b.need_ok and b.off_ok is null, 'đổi thì chờ lại');
  perform pg_temp.as_user('cgq@x.vn');
  perform public.busy_off_decide('cg1', d, false); select * into ai from public.agent_items where key = 'busyok:cg1:' || d; perform pg_temp.ok(ai.status = 'rejected', 'thẻ Duyệt đóng theo');
  r := public.busy_set('cg1', d + 1, 'OFF', '{}'); perform pg_temp.ok(not (r ? 'pending'), 'QL đăng ký hộ thì có hiệu lực');

  -- 2. Cam kết: ca bắt đầu 00:00, chưa nhận
  insert into public.shifts(staff_id, d, slots, hours, source) values ('cg1', t, '{1,2}', 3, 'test'), ('cg2', t, '{1,2}', 3, 'test') on conflict (staff_id, d) do update set slots = excluded.slots;
  insert into public.day_commits(d, staff_id, target, sold, rev_need, items, created_at) values
    (t, 'cg1', 600, 200, 20, '[{"n":"Laptop","q":10,"sl":false},{"n":"Sim","q":2,"sl":true}]', now() - interval '3 hours'), (t, 'cg2', 600, 240, 20, '[]', now());
  insert into public.jobs(staff_id, title, due_at, status) values ('cg1', 'Việc thử', now() + interval '1 hour', 'todo') returning id into v_job;
  perform pg_temp.as_user('cg1@x.vn');
  perform pg_temp.ok((public.commit_state() ->> 'wait')::boolean, 'đang chờ nhận');
  hit := false; begin update public.jobs set status = 'done' where id = v_job; exception when others then hit := sqlerrm like 'Nhận cam kết hôm nay trước%'; end; perform pg_temp.ok(hit, 'chưa nhận thì không xong việc khác');
  hit := false; begin insert into public.daily_results(report_date, staff_id, item_name, actual, rate_pct, star_change, status, compensation) values (t, 'cg1', 'x', 1, 1, 0, 'Chưa về', 'DUNG_SAO'); exception when others then hit := sqlerrm like 'Nhận cam kết hôm nay trước%'; end; perform pg_temp.ok(hit, 'chưa nhận thì không gửi báo cáo');
  if (now() at time zone 'Asia/Ho_Chi_Minh')::time > '00:40' then
    perform set_config('request.jwt.claims', '', true);
    r := public.commit_late_tick(); perform pg_temp.ok(r #>> '{late,0,staff_id}' = 'cg1' and (r #>> '{late,0,n}')::int = 1 and jsonb_array_length(r -> 'late') = 1, 'trễ lần 1 ' || r::text);
    perform pg_temp.ok(not (public.commit_late_tick() ? 'late'), 'chỉ báo 1 lần');
    select * into c from public.day_commits where staff_id = 'cg1' and day_commits.d = t; perform pg_temp.ok(c.late_star = 0 and c.lock_week is null, 'lần 1 chỉ nhắc');
    -- sửa ca đúng (vào ca muộn hơn) → gỡ trễ
    perform pg_temp.as_user('cg1@x.vn');
    r := public.shift_fix('cg1', jsonb_build_array(jsonb_build_object('d', t, 'slots', '[6]'::jsonb)), 'ca thật'); perform pg_temp.ok((r ->> 'applied')::int = 1 and (r ->> 'pending')::int = 0, 'NV tự sửa ca ngay ' || r::text);
    select * into c from public.day_commits where staff_id = 'cg1' and day_commits.d = t; perform pg_temp.ok(c.late_at is null, 'gỡ trễ theo ca đúng');
    perform public.shift_fix('cg1', jsonb_build_array(jsonb_build_object('d', t, 'slots', '[1]'::jsonb)), '');
    -- lần 2: trừ sao; lần 3: khoá tuần
    insert into public.day_commits(d, staff_id, late_at, late_n) values (case when t = m1 then m1 + 1 else m1 end, 'cg1', now(), 1);
    r := public.day_commit_save(20, '[]'); perform pg_temp.ok((r #>> '{late,n}')::int = 2 and (r #>> '{late,star}')::int = 100, 'lần 2 trừ 100 sao ' || r::text);
    select count(*) into n from public.star_adjustments where staff_id = 'cg1' and delta = -100; perform pg_temp.ok(n = 1, 'có dòng trừ sao');
    update public.day_commits set late_at = null, late_n = null, late_star = 0 where staff_id = 'cg1' and day_commits.d = t;
    insert into public.day_commits(d, staff_id, late_at, late_n) values (case when t = m1 + 2 then m1 + 3 else m1 + 2 end, 'cg1', now(), 2);
    r := public._commit_late('cg1', t); perform pg_temp.ok((r ->> 'n')::int = 3 and r ->> 'lock_week' is not null and (r ->> 'star')::int = 0, 'lần 3 khoá ' || r::text);
    hit := false; begin perform public.busy_set('cg1', (r ->> 'lock_week')::date + 1, 'OFF', '{}'); exception when others then hit := sqlerrm like 'Bạn nhận cam kết trễ%'; end; perform pg_temp.ok(hit, 'tuần bị khoá thì không đăng ký được');
  else perform public.day_commit_save(20, '[]'); end if;
  update public.jobs set status = 'done' where id = v_job;   -- nhận rồi thì xong việc được
  -- 3. Cuối ngày: % hoàn thành + hành động
  hit := false; begin perform public.day_commit_report('cg1', t, 10, '[]', 'ngắn'); exception when others then hit := sqlerrm like 'Ghi rõ hành động%'; end; perform pg_temp.ok(hit, 'phải ghi hành động');
  r := public.day_commit_report('cg1', t, 10, '[{"n":"Laptop","got":12},{"n":"Sim","got":1}]', 'Gọi 10 khách cũ, tư vấn kèm laptop cho 3 khách, chốt 1 máy');
  perform pg_temp.ok((r #>> '{rep,rev_pct}')::int = 50 and (r #>> '{rep,pct}')::int = 67 and (r #>> '{rep,items,0,pct}')::int = 120, 'tính % ' || r::text);
  -- 4. Sửa ca: hôm qua được, OFF vẫn duyệt, quá hôm qua thì không
  r := public.shift_fix('cg1', jsonb_build_array(jsonb_build_object('d', t - 1, 'slots', '[3,4]'::jsonb), jsonb_build_object('d', t + 5, 'off', true)), 'đổi ca');
  perform pg_temp.ok((r ->> 'applied')::int = 1 and (r ->> 'pending')::int = 1, 'sửa hôm qua ngay, OFF chờ duyệt ' || r::text);
  perform pg_temp.ok(exists (select 1 from public.agent_items where key = 'shiftself:cg1:' || (t - 1) and not needs_decision), 'quản lý có tin biết');
  hit := false; begin perform public.shift_fix('cg1', jsonb_build_array(jsonb_build_object('d', t - 2, 'slots', '[3]'::jsonb)), ''); exception when others then hit := true; end; perform pg_temp.ok(hit, 'không sửa quá hôm qua');
  -- NV khác không gọi được hàm nội bộ, hôm nghỉ không phải nhận
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.commit_late_tick()', 'execute') and not has_function_privilege('authenticated', 'public._commit_late(text, date)', 'execute'), 'quyền hàm');
  perform pg_temp.as_user('cg2@x.vn'); update public.shifts set slots = '{}' where staff_id = 'cg2' and shifts.d = t;
  perform pg_temp.ok(not (public.commit_state() ->> 'wait')::boolean, 'hôm nghỉ không phải nhận');
  raise notice 'commit_gate_test OK';
end $$;
rollback;
