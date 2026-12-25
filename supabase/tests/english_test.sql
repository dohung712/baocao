-- D139: Tiếng Anh cho Topzone: giao bài theo ngày làm việc, học bù trước, đếm quên theo tuần, khoá đăng ký bận, lần 4 gửi duyệt OFF, miễn thì đếm lại
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
insert into public.staff(id, name, dept) values ('en1', 'En Một', 'Topzone'), ('en2', 'En Hai', 'TGDĐ'), ('en3', 'En Ba', 'Topzone'), ('en4', 'En Bốn', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values
  ('en1@x.vn', 'employee', 'en1', '{Topzone}', true), ('en2@x.vn', 'employee', 'en2', '{TGDĐ}', true), ('en3@x.vn', 'employee', 'en3', '{Topzone}', true), ('enq@x.vn', 'owner', 'en4', '{}', true);
insert into public.settings(key, value) values ('BUSY_LOCK_ENABLED', 'false'::jsonb), ('SHIFT_SLOTS', '["07:30-09:00","09:00-12:00","12:00-15:00","15:00-18:00","18:00-21:00","21:00-22:00"]'::jsonb),
  ('EN_RULE', '{"from": "2026-01-01", "hm": "23:59", "warn": "00:00"}'::jsonb) on conflict (key) do update set value = excluded.value;
do $$
#variable_conflict use_column
declare t date := public.vn_today(); w0 date := date_trunc('week', public.vn_today())::date - 7; r jsonb; e public.en_days; ai public.agent_items; hit boolean; n int; i int;
begin
  -- 1. Giao bài: có ca mới giao, OFF thì không, TGDĐ học tự nguyện, PG không học
  insert into public.shifts(staff_id, d, slots, hours, source) values ('en1', t, '{2,3}', 6, 'test'), ('en2', t, '{2,3}', 6, 'test'), ('en3', t, '{}', 0, 'test');
  perform pg_temp.as_user('en2@x.vn'); r := public.en_state(); perform pg_temp.ok((r ->> 'on')::boolean and (r ->> 'free')::boolean and jsonb_array_length(r -> 'days') = 1, 'D161: TGDĐ học tự nguyện ' || r::text);
  update public.en_days set d = t - 5 where staff_id = 'en2'; perform public.en_tick(); r := public.en_state();
  perform pg_temp.ok((r ->> 'week_miss')::int = 0 and jsonb_array_length(r -> 'locks') = 0 and not (r #>> '{days,0,missed}')::boolean and public._busy_lock_why('en2', t + 7) is null, 'D161: TGDĐ nghỉ 5 ngày không tính quên, không khoá');
  update public.staff set dept = 'PG' where id = 'en2'; delete from public.en_days where staff_id = 'en2'; perform pg_temp.ok(not (public.en_state() ->> 'on')::boolean, 'PG không học'); update public.staff set dept = 'TGDĐ' where id = 'en2';
  perform pg_temp.as_user('en3@x.vn'); r := public.en_state(); perform pg_temp.ok((r ->> 'on')::boolean and jsonb_array_length(r -> 'days') = 0, 'OFF không giao bài ' || r::text);
  perform pg_temp.as_user('en1@x.vn'); r := public.en_state(); perform pg_temp.ok(r #>> '{days,0,n}' = '1' and jsonb_array_length(r -> 'days') = 1, 'có ca thì giao bài 1');
  r := public.en_state(); perform pg_temp.ok(jsonb_array_length(r -> 'days') = 1, '1 ngày 1 bài');
  -- 2. Học: chưa đủ điểm, bài chưa tới ngày, xong bài
  hit := false; begin perform public.en_finish(1, 60, 100); exception when others then hit := sqlerrm like 'Cần đúng từ 80%'; end; perform pg_temp.ok(hit, 'dưới 80% chưa qua');
  hit := false; begin perform public.en_finish(2, 100, 100); exception when others then hit := sqlerrm like 'Bài 2 chưa tới lượt%'; end; perform pg_temp.ok(hit, 'bài chưa giao');
  r := public.en_finish(1, 88, 400); perform pg_temp.ok((r ->> 'left')::int = 0 and not (r ->> 'makeup')::boolean, 'xong bài 1');
  r := public.en_finish(1, 80, 60); select * into e from public.en_days where staff_id = 'en1' and n = 1; perform pg_temp.ok(e.score = 88 and e.secs = 460, 'học lại giữ điểm cao');
  -- D141: học lại báo điểm cao nhất, en_state có thời gian học, chủ quản đang xem như NV thì xem được mà không ghi được
  perform pg_temp.ok(r ->> 'message' = 'Bài 1 giữ điểm cao nhất 88%', 'báo giữ điểm ' || r::text);
  r := public.en_finish(1, 100, 0); perform pg_temp.ok(r ->> 'message' = 'Điểm bài 1 tăng từ 88% lên 100%', 'báo tăng điểm ' || r::text);
  perform pg_temp.ok((public.en_state() #>> '{days,0,secs}')::int = 460, 'en_state có secs');
  perform pg_temp.as_user('enq@x.vn'); perform set_config('request.headers', json_build_object('x-view-as', 'emp:' || encode('en1', 'base64'))::text, true);
  perform pg_temp.ok((public.en_state() #>> '{days,0,score}')::int = 100, 'xem như NV thấy đúng kết quả của bạn đó');
  hit := false; begin perform public.en_finish(1, 100, 500); exception when others then hit := sqlerrm like 'Đang xem như người khác%'; end; perform pg_temp.ok(hit, 'xem như NV không ghi kết quả thay');
  perform set_config('request.headers', '', true); perform pg_temp.as_user('en1@x.vn');
  select * into e from public.en_days where staff_id = 'en1' and n = 1; perform pg_temp.ok(e.secs = 460, 'thời gian học không bị cộng thêm');
  hit := false; begin update public.en_days set score = 1; exception when others then hit := true; end;   -- (chạy bằng postgres nên không kiểm tra quyền ở đây)
  -- 3. Quên 4 ngày trong tuần trước (thứ 2 tới thứ 5): lần 1 nhắc, lần 2 khoá 1 tuần, lần 3 khoá 2 tuần, lần 4 xin OFF
  delete from public.en_days where staff_id = 'en1';
  for i in 0..3 loop
    insert into public.shifts(staff_id, d, slots, hours, source) values ('en1', w0 + i, '{2,3}', 6, 'test') on conflict (staff_id, d) do update set slots = excluded.slots;
    insert into public.en_days(staff_id, d, n) values ('en1', w0 + i, i + 1);
  end loop;
  perform set_config('request.jwt.claims', '', true); r := public.en_tick();
  select count(*) into n from public.en_days where staff_id = 'en1' and missed_at is not null; perform pg_temp.ok(n = 4, 'ghi quên 4 ngày');
  select * into e from public.en_days where staff_id = 'en1' and n = 1; perform pg_temp.ok(e.miss_n = 1 and e.lock_from is null and e.missed_at = public._en_due(w0), 'lần 1 chỉ nhắc');
  select * into e from public.en_days where staff_id = 'en1' and n = 2; perform pg_temp.ok(e.miss_n = 2 and e.lock_from = w0 + 7 and e.lock_to = w0 + 13, 'lần 2 khoá tuần sau ' || e.lock_from);
  select * into e from public.en_days where staff_id = 'en1' and n = 3; perform pg_temp.ok(e.miss_n = 3 and e.lock_from = w0 + 7 and e.lock_to = w0 + 20, 'lần 3 khoá 2 tuần');
  select * into ai from public.agent_items where key = 'enoff:en1:' || (w0 + 3); perform pg_temp.ok(ai.status = 'open' and ai.needs_decision, 'lần 4 vào trang Duyệt');
  perform pg_temp.ok(not exists (select 1 from public.agent_items where key = 'enoff:en1:' || (w0 + 2)), 'lần 3 chưa xin OFF');
  perform pg_temp.ok((select count(*) from public.en_days where staff_id = 'en1' and d = t and n = 5) = 1 or public._en_due(t) < now(), 'hôm nay giao tiếp bài 5');
  -- 4. Khoá đăng ký bận đúng tuần, đúng lý do; quản lý vẫn đăng ký hộ được
  perform pg_temp.as_user('en1@x.vn');
  r := public.busy_gate('en1'); perform pg_temp.ok(r -> 'locks' ? (w0 + 7)::text and r -> 'locks' ? (w0 + 14)::text and not (r -> 'locks' ? (w0 + 21)::text) and r #>> array['why', (w0 + 14)::text] like '%Tiếng Anh%', 'gate ' || r::text);
  hit := false; begin perform public.busy_set('en1', w0 + 15, 'OFF', '{}'); exception when others then hit := sqlerrm like 'Bạn quên bài Tiếng Anh từ 2 lần trong tuần nên tuần%'; end; perform pg_temp.ok(hit, 'khoá đăng ký');
  perform public.busy_set('en1', w0 + 22, 'OFF', '{}');
  perform pg_temp.as_user('enq@x.vn'); perform public.busy_set('en1', w0 + 15, 'OFF', '{}');
  -- 5. Học bù theo thứ tự
  perform pg_temp.as_user('en1@x.vn');
  hit := false; begin perform public.en_finish(2, 100, 10); exception when others then hit := sqlerrm like 'Học bù bài 1 trước%'; end; perform pg_temp.ok(hit, 'phải học bù bài cũ trước');
  r := public.en_finish(1, 100, 10); perform pg_temp.ok((r ->> 'makeup')::boolean, 'học bù bài 1');
  select * into e from public.en_days where staff_id = 'en1' and n = 1; perform pg_temp.ok(e.miss_n = 1, 'học bù vẫn tính là đã quên');
  hit := false; begin perform public.en_excuse('en1', w0, true); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không tự miễn');
  -- 6. Duyệt OFF: phải chọn ngày, duyệt xong ca thành OFF
  perform pg_temp.as_user('enq@x.vn');
  insert into public.shifts(staff_id, d, slots, hours, source) values ('en1', t + 2, '{2,3}', 6, 'test') on conflict (staff_id, d) do update set slots = excluded.slots;
  hit := false; begin perform public.agent_decide(array[ai.id], 'approve'); exception when others then hit := sqlerrm like 'Chọn ngày OFF%'; end; perform pg_temp.ok(hit, 'phải chọn ngày');
  r := public.agent_decide(array[ai.id], 'approve', ((t + 2)::text || ' 12:00+07')::timestamptz); perform pg_temp.ok(r #>> '{notify,0,text}' like '%cho OFF ca ngày%', 'báo NV');
  perform pg_temp.ok((select cardinality(slots) from public.shifts where staff_id = 'en1' and shifts.d = t + 2) = 0, 'ca thành OFF');
  -- 7. Miễn 1 lần → đếm lại: còn 3 lần, khoá 2 tuần giữ, lần 2 cũ thành lần 1
  perform public.en_excuse('en1', w0, true, 'máy hỏng');
  select * into e from public.en_days where staff_id = 'en1' and n = 1; perform pg_temp.ok(e.miss_n is null and e.excused_by is not null, 'đã miễn');
  select * into e from public.en_days where staff_id = 'en1' and n = 2; perform pg_temp.ok(e.miss_n = 1 and e.lock_from is null, 'đếm lại');
  perform public.en_excuse('en1', w0 + 1, true); perform public.en_excuse('en1', w0 + 2, true);
  perform pg_temp.ok(not public._busy_locked('en1', w0 + 14), 'miễn hết thì mở khoá');
  perform public.en_excuse('en1', w0, false); perform public.en_excuse('en1', w0 + 1, false); perform public.en_excuse('en1', w0 + 2, false);
  perform pg_temp.ok(public._busy_locked('en1', w0 + 14) and (select status from public.agent_items where key = 'enmiss:en1:' || w0) = 'open' and (select status from public.agent_items where key = 'enoff:en1:' || (w0 + 3)) <> 'open', 'bỏ miễn: khoá lại, mục quản lý đã quyết không mở lại');
  -- 8. Báo quên 1 lần, nhắc trong ngày 1 lần
  perform set_config('request.jwt.claims', '', true);
  update public.en_days set told_at = null, warned_at = null where staff_id = 'en1'; r := public.en_tick();
  perform pg_temp.ok(not (public.en_tick() ?| array['warn', 'miss']), 'chỉ báo 1 lần ' || r::text);
  -- 9. Hết 30 bài thì thôi giao
  delete from public.en_days where staff_id = 'en1'; insert into public.en_days(staff_id, d, n, done_at) select 'en1', t - 40 + g, g, now() from generate_series(1, 30) g;
  perform public._en_assign('en1', t); perform pg_temp.ok((select count(*) from public.en_days where staff_id = 'en1') = 30, 'đủ 30 bài');
end $$;
-- D144: ôn câu cũ, điểm lần đầu, điểm nói, kiểm tra miệng
do $$ declare t date := public.vn_today(); r jsonb; g jsonb; c public.en_cards; e public.en_days; hit boolean; k int;
begin
  perform set_config('request.jwt.claims', '', true);
  delete from public.en_days where staff_id = 'en1'; insert into public.en_days(staff_id, d, n) values ('en1', t - 1, 1), ('en1', t, 2);
  perform pg_temp.as_user('en1@x.vn');
  -- bài chưa giao thì không ghi; điểm nói + từ sai; điểm lần đầu giữ nguyên khi làm lại
  r := public.en_log(1, '[{"k":"doc","n":1,"i":0,"pct":50,"bad":[1,3,"x"]},{"k":"doc","n":1,"i":1,"pct":120,"bad":[]},{"k":"doc","n":9,"i":0,"pct":100},{"k":"doc","n":1,"i":44,"pct":100}]', 63);
  perform pg_temp.ok((r ->> 'n')::int = 2, 'chỉ ghi câu của bài đã giao ' || r::text);
  select * into c from public.en_cards where staff_id = 'en1' and n = 1 and i = 0; perform pg_temp.ok(c.say = 50 and c.bad = '{1,3}' and c.due = t + 1 and c.seen = 0, 'điểm nói');
  perform pg_temp.ok((select say from public.en_cards where staff_id = 'en1' and n = 1 and i = 1) = 100, 'điểm nói tối đa 100');
  perform public.en_log(1, '[]', 100); select * into e from public.en_days where staff_id = 'en1' and n = 1; perform pg_temp.ok(e.first_score = 63 and e.tries = 2 and e.done_at is null, 'điểm lần đầu ' || e.first_score);
  perform public.en_finish(1, 100, 60); perform pg_temp.ok((select count(*) from public.en_cards where staff_id = 'en1' and n = 1) = 6 and (select min(due) from public.en_cards where staff_id = 'en1') = t + 1, 'học xong thì 6 câu vào phần ôn từ mai');
  perform public.en_log(1, '[]', 20); perform pg_temp.ok((select tries from public.en_days where staff_id = 'en1' and n = 1) = 2, 'học lại bài cũ không đổi điểm lần đầu');
  -- chưa tới hạn mà nhớ thì không tính; tới hạn: 3, 7, 14, 30 ngày; quên thì về mai
  perform public.en_log(null, '[{"k":"nho","n":1,"i":0,"ok":true}]'); perform pg_temp.ok((select seen from public.en_cards where staff_id = 'en1' and n = 1 and i = 0) = 0, 'luyện trước hạn');
  for k in 1..5 loop
    update public.en_cards set due = t where staff_id = 'en1' and n = 1 and i = 0; perform public.en_log(null, '[{"k":"nho","n":1,"i":0,"ok":true,"how":"mic"}]');
    select * into c from public.en_cards where staff_id = 'en1' and n = 1 and i = 0; perform pg_temp.ok(c.due - t = (array[3,7,14,30,30])[k], 'nhớ lần ' || k || ' giãn ' || (c.due - t));
  end loop;
  perform public.en_log(null, '[{"k":"nho","n":1,"i":0,"ok":false,"how":"xep"},{"k":"nho","n":1,"i":1,"ok":false}]'); select * into c from public.en_cards where staff_id = 'en1' and n = 1 and i = 0;
  perform pg_temp.ok(c.due = t + 1 and c.box = 0 and c.last_ok is false and c.how = 'xep' and c.seen = 6 and c.ok = 5, 'quên thì mai hỏi lại');
  r := public.en_state(); perform pg_temp.ok(jsonb_array_length(r -> 'cards') = 6 and r #>> '{cards,0,at}' = t::text and r #>> '{days,0,first}' = '63' and (r #>> '{rule,review}')::int = 5, 'en_state ' || (r -> 'cards' -> 0)::text);
  -- NV không xem / không tự chấm miệng
  hit := false; begin perform public.en_grasp(); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không xem nắm bài của người khác');
  hit := false; begin perform public.en_oral_save('en1', '[{"n":1,"k":0,"ok":true},{"n":1,"k":1,"ok":true},{"n":2,"k":0,"ok":true}]'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không tự chấm');
  -- quản lý: thiếu chấm thì báo, câu chưa đạt đưa lại vào phần ôn, chấm lại trong ngày thì thay kết quả
  update public.en_cards set box = 2, due = t + 7, last_ok = true, last_at = null where staff_id = 'en1' and n = 1 and i = 4;
  perform pg_temp.as_user('enq@x.vn');
  hit := false; begin perform public.en_oral_save('en1', '[{"n":1,"k":0,"ok":true},{"n":1,"k":1},{"n":2,"k":0,"ok":true}]'); exception when others then hit := sqlerrm like 'Chưa chấm đủ%'; end; perform pg_temp.ok(hit, 'chấm đủ mới lưu');
  r := public.en_oral_save('en1', '[{"n":1,"k":0,"i":4,"ok":false,"x":"<b>"},{"n":1,"k":1,"i":3,"ok":true},{"n":2,"k":0,"i":3,"ok":true}]'); perform pg_temp.ok(r ->> 'message' = 'Đã lưu, đạt 2/3. Từ ngày mai tool hỏi lại 1 câu chưa đạt', r ->> 'message');
  select * into c from public.en_cards where staff_id = 'en1' and n = 1 and i = 4; perform pg_temp.ok(c.box = 0 and c.due = t + 1 and c.last_ok is false and c.last_at < now() - interval '20 hours', 'câu chưa đạt hỏi lại từ mai');
  perform public.en_oral_save('en1', '[{"n":1,"k":0,"i":4,"ok":true},{"n":1,"k":1,"i":3,"ok":true},{"n":2,"k":0,"i":3,"ok":true}]'); perform pg_temp.ok((select count(*) = 1 and min(ok) = 3 and not bool_or(items::text like '%<b>%') from public.en_oral where staff_id = 'en1'), 'mỗi ngày 1 kết quả');
  g := (select x from jsonb_array_elements(public.en_grasp()) x where x ->> 'staff_id' = 'en1');
  perform pg_temp.ok(g -> 'done' = '[1]' and (g ->> 'say')::int = 75 and (g ->> 'said')::int = 2 and (g ->> 'asked')::int = 3 and (g ->> 'know')::int = 0 and jsonb_array_length(g -> 'weak') = 3 and g #>> '{oral,0,ok}' = '3', 'nắm bài ' || g::text);
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.en_grasp()) x where x ->> 'staff_id' = 'en2'), 'chỉ nhân viên đang học');
end $$;
-- quyền đọc: NV chỉ thấy của mình, không ghi thẳng được
insert into public.en_days(staff_id, d, n) values ('en3', public.vn_today() - 20, 1);
-- D146: quản lý tự học, có lưu, không hạn, không quên, không khoá
insert into public.staff(id, name, dept) values ('en5', 'En Năm', 'Quản Lý');
insert into public.memberships(email, role, staff_id, stores, active) values ('en5@x.vn', 'employee', 'en5', '{Topzone}', true), ('en6@x.vn', 'manager', null, '{Topzone}', true);
do $$ declare t date := public.vn_today(); r jsonb; hit boolean; k int; n0 int;
begin
  foreach k in array array[4, 5] loop   -- en4: chủ quản có mã NV · en5: tài khoản nhân viên nhóm Quản Lý. Không có ca vẫn có bài
    perform pg_temp.as_user(case k when 4 then 'enq@x.vn' else 'en5@x.vn' end);
    r := public.en_state(); perform pg_temp.ok((r ->> 'on')::boolean and (r ->> 'free')::boolean and jsonb_array_length(r -> 'days') = 1 and r #>> '{days,0,n}' = '1', 'quản lý có bài 1 ' || r::text);
    r := public.en_finish(1, 90, 100); perform pg_temp.ok((r ->> 'left')::int = 0, 'xong bài 1'); perform public.en_state(); perform public.en_finish(2, 90, 100);
    r := public.en_state(); perform pg_temp.ok(jsonb_array_length(r -> 'days') = 3 and r #>> '{days,2,done}' is null, 'học 2 bài trong 1 ngày rồi có bài 3');
    hit := false; begin perform public.en_finish(5, 100, 10); exception when others then hit := true; end; perform pg_temp.ok(hit, 'vẫn học lần lượt');
    -- bỏ 5 ngày không học: không quên, không khoá, bài chờ dời về hôm nay
    update public.en_days set d = t - 5 where staff_id = 'en' || k and n = 3; perform public.en_tick(); r := public.en_state();
    perform pg_temp.ok((r ->> 'week_miss')::int = 0 and jsonb_array_length(r -> 'locks') = 0 and not (r #>> '{days,2,missed}')::boolean and (r #>> '{days,2,d}')::date = t, 'không tính quên ' || (r -> 'days')::text);
    perform pg_temp.ok(not exists (select 1 from public.agent_items where kind = 'en_off' and staff_id = 'en' || k) and public._busy_lock_why('en' || k, t + 7) is null, 'không vào Duyệt, không khoá bận');
  end loop;
  update public.en_days set warned_at = null where staff_id in ('en4', 'en5'); r := public.en_tick(); perform pg_temp.ok(coalesce(r::text, '') !~ 'en4|en5', 'không nhắc quản lý ' || r::text);
  -- chủ quản xem như quản lý thì không ghi; quản lý không có mã NV thì chỉ xem thử
  perform pg_temp.as_user('enq@x.vn'); perform set_config('request.headers', json_build_object('x-view-as', 'mgr:' || encode('["Topzone"]', 'base64'))::text, true);
  hit := false; begin perform public.en_finish(3, 100, 10); exception when others then hit := sqlerrm like 'Đang xem như%'; end; perform pg_temp.ok(hit, 'xem như quản lý không ghi'); perform set_config('request.headers', '', true);
  perform pg_temp.as_user('en6@x.vn'); perform pg_temp.ok(not (public.en_state() ->> 'on')::boolean, 'không có mã NV thì không giao bài');
  -- quản lý không lẫn vào bảng theo dõi; quy định của nhân viên giữ nguyên
  perform pg_temp.as_user('enq@x.vn'); perform pg_temp.ok(public.en_grasp()::text !~ '"en[45]"', 'bảng nắm bài chỉ có Topzone');
  -- thôi làm quản lý, chuyển qua học ở Topzone: bỏ bài chờ, giữ bài đã học, học tiếp theo ca
  update public.staff set dept = 'Topzone' where id = 'en5'; perform pg_temp.as_user('en5@x.vn'); r := public.en_state();
  perform pg_temp.ok(not (r ->> 'free')::boolean and jsonb_array_length(r -> 'days') = 2, 'chuyển về nhân viên');
  hit := false; begin insert into public.en_days(staff_id, d, n) values ('en1', t + 40, 20), ('en1', t + 40, 21); exception when unique_violation then hit := true; end; perform pg_temp.ok(hit, 'nhân viên vẫn 1 ngày 1 bài');
end $$;
-- D147: nhật ký micro. Ghi đúng người, cắt số lạ, xem như người khác thì không ghi vào tên bạn đó, quản lý thấy máy bạn nào chưa nghe được
do $$ declare g jsonb; q public.en_mic; n int;
begin
  delete from public.en_mic; perform pg_temp.as_user('en1@x.vn');
  perform public.en_mic_log('{"how": "may", "res": "ok", "pct": 500, "wait": 420, "secs": 3.2, "ms": 180, "load": 700, "app": true, "ua": "iPhone"}');
  select * into q from public.en_mic; perform pg_temp.ok(q.staff_id = 'en1' and q.pct = 100 and q.secs = 3.2 and q.app and q.ua = 'iPhone', 'ghi 1 dòng ' || to_jsonb(q)::text);
  perform public.en_mic_log('{"how": "may", "res": "mang"}'), public.en_mic_log('{"how": "web", "res": "no-speech"}'); perform public.en_mic_log(jsonb_build_object('how', 'may', 'res', 'NotAllowedError', 'msg', repeat('x', 500)));
  perform public.en_mic_log('{"how": "lạ", "res": "ok"}'), public.en_mic_log('{}'), public.en_mic_log(null); select count(*), max(length(msg)) into n, q.pct from public.en_mic; perform pg_temp.ok(n = 4 and q.pct = 100, 'bỏ dòng sai, cắt chữ dài ' || n);
  update public.en_mic set at = now() - interval '1 minute' where res <> 'NotAllowedError';
  perform pg_temp.as_user('enq@x.vn'); g := (select x -> 'mic' from jsonb_array_elements(public.en_grasp()) x where x ->> 'staff_id' = 'en1'); perform pg_temp.ok(g = '{"n": 4, "ok": 1, "why": "NotAllowedError"}', 'quản lý thấy máy chưa nghe được ' || g::text);
  perform set_config('request.headers', json_build_object('x-view-as', 'emp:' || encode('en1', 'base64'))::text, true); perform public.en_mic_log('{"how": "may", "res": "ok"}'); perform set_config('request.headers', '', true);
  perform pg_temp.ok((select count(*) from public.en_mic where staff_id = 'en1') = 4 and (select count(*) from public.en_mic) = 5, 'xem như bạn đó thì không ghi vào tên bạn đó');
  update public.en_mic set at = now() - interval '31 days'; perform public.en_mic_log('{"how": "may", "res": "ok"}'); perform pg_temp.ok((select count(*) from public.en_mic) = 1, 'quá 30 ngày thì xoá');
  insert into public.en_mic(staff_id, how, res) select 'en1', 'may', 'im' from generate_series(1, 400); perform pg_temp.as_user('en1@x.vn'); perform public.en_mic_log('{"how": "may", "res": "ok"}'); perform pg_temp.ok((select count(*) from public.en_mic where staff_id = 'en1') = 400, 'máy lỗi lặp thì không ghi mãi');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.en_mic_log(jsonb)', 'execute') and has_function_privilege('authenticated', 'public.en_mic_log(jsonb)', 'execute'), 'chưa đăng nhập thì không ghi');
end $$;
-- D148: học trước được ghi nhận, tối đa 3 bài một ngày, tới ngày làm việc tự tính
insert into public.staff(id, name, dept) values ('en7', 'En Bảy', 'Topzone');
insert into public.memberships(email, role, staff_id, stores, active) values ('en7@x.vn', 'employee', 'en7', '{Topzone}', true);
do $$ declare t date := public.vn_today(); r jsonb; e public.en_days; hit boolean;
begin
  -- trước ngày bắt đầu, chưa có ca: vẫn học trước được
  update public.settings set value = value || jsonb_build_object('from', t + 1) where key = 'EN_RULE'; perform pg_temp.as_user('en7@x.vn');
  r := public.en_state(); perform pg_temp.ok(r ->> 'next' = '1' and r -> 'days' = '[]', 'học trước bài 1 ' || (r -> 'next')::text);
  perform public.en_log(1, '[{"k":"doc","n":1,"i":0,"pct":75,"bad":[1]}]', 50); r := public.en_state();
  perform pg_temp.ok(r -> 'days' = '[]' and r ->> 'next' = '1' and jsonb_array_length(r -> 'cards') = 1, 'làm dở thì không thành bài nợ');
  hit := false; begin perform public.en_finish(2, 100, 9); exception when others then hit := sqlerrm like 'Bài 2 chưa tới lượt%'; end; perform pg_temp.ok(hit, 'học lần lượt');
  r := public.en_finish(1, 100, 60); perform pg_temp.ok(r ->> 'message' like 'Đã ghi nhận bài 1 học trước%' and (r ->> 'left')::int = 0, r::text);
  perform public.en_finish(2, 90, 60); perform public.en_finish(3, 90, 60);
  hit := false; begin perform public.en_finish(4, 90, 60); exception when others then hit := sqlerrm like 'Hôm nay bạn đã học đủ 3 bài%'; end; perform pg_temp.ok(hit, 'tối đa 3 bài');
  r := public.en_state(); perform pg_temp.ok(r -> 'next' = 'null' and r ->> 'today_n' = '3' and r #>> '{days,0,first}' = '50' and (r #>> '{days,2,ahead}')::boolean, 'đủ 3 bài ' || (r -> 'days')::text);
  perform public.en_finish(1, 100, 5);
  -- hôm sau đi làm: tự tính bài 1, không nhắc, không thành bài phải học
  update public.settings set value = value || jsonb_build_object('from', t) where key = 'EN_RULE';
  update public.en_days set done_at = done_at - interval '1 day', d = d - 1 where staff_id = 'en7';
  insert into public.shifts(staff_id, d, slots, hours, source) values ('en7', t, '{2,3}', 6, 'test');
  r := public.en_state(); select * into e from public.en_days where staff_id = 'en7' and n = 1;
  perform pg_temp.ok((e.d = t and not e.ahead) and jsonb_array_length(r -> 'days') = 3 and r ->> 'next' = '4', 'bài 1 tính cho hôm nay ' || (r -> 'days')::text);
  perform set_config('request.jwt.claims', '', true); r := public.en_tick(); perform pg_temp.ok(coalesce(r::text, '') !~ 'en7', 'không nhắc');
  -- hôm nay đổi thành OFF thì trả lại bài để dành, có ca lại thì tính lại
  update public.shifts set slots = '{}' where staff_id = 'en7' and d = t; perform public.en_tick(); perform pg_temp.ok((select count(*) from public.en_days where staff_id = 'en7' and ahead) = 3, 'OFF thì trả lại');
  update public.shifts set slots = '{2}' where staff_id = 'en7' and d = t; perform public.en_tick(); perform pg_temp.ok((select count(*) from public.en_days where staff_id = 'en7' and ahead) = 2, 'tính lại 1 bài');
  -- làm dở bài học trước rồi tới ngày: thành bài hôm nay, giữ điểm lần đầu; còn nợ thì không học trước
  delete from public.en_days where staff_id = 'en7'; insert into public.en_days(staff_id, d, n, ahead, first_score) values ('en7', t - 1, 1, true, 40); perform pg_temp.as_user('en7@x.vn'); r := public.en_state();
  perform pg_temp.ok(jsonb_array_length(r -> 'days') = 1 and r #>> '{days,0,first}' = '40' and r -> 'next' = 'null' and not (r #>> '{days,0,ahead}')::boolean, 'bài dở thành bài hôm nay ' || (r -> 'days')::text);
  -- quên hôm qua, học bù rồi học trước cùng ngày: đếm quên không dính bài học trước
  delete from public.en_days where staff_id = 'en7'; insert into public.en_days(staff_id, d, n, done_at, missed_at) values ('en7', t, 1, now(), now()); insert into public.en_days(staff_id, d, n, done_at, ahead) values ('en7', t, 2, now(), true);
  perform public._en_recount('en7', date_trunc('week', t)::date); perform pg_temp.ok((select miss_n from public.en_days where staff_id = 'en7' and n = 2) is null and (select miss_n from public.en_days where staff_id = 'en7' and n = 1) = 1, 'đếm quên đúng dòng');
end $$;
insert into public.en_days(staff_id, d, n) values ('en3', public.vn_today() - 20, 1) on conflict do nothing;   -- en_tick ở trên đã dọn dòng mẫu này
select pg_temp.as_user('en3@x.vn') \g /dev/null
set local role authenticated;
do $$ declare hit boolean := false; begin
  if (select count(*) from public.en_days) <> 1 then raise exception 'FAIL: NV thấy bài của người khác'; end if;
  begin update public.en_days set done_at = now(); exception when insufficient_privilege then hit := true; end;
  if not hit then raise exception 'FAIL: NV ghi thẳng được'; end if;
  hit := false; begin perform 1 from public.en_cards; exception when insufficient_privilege then hit := true; end; if not hit then raise exception 'FAIL: đọc thẳng en_cards'; end if;
  hit := false; begin perform 1 from public.en_oral; exception when insufficient_privilege then hit := true; end; if not hit then raise exception 'FAIL: đọc thẳng en_oral'; end if;
  hit := false; begin perform 1 from public.en_mic; exception when insufficient_privilege then hit := true; end; if not hit then raise exception 'FAIL: đọc thẳng en_mic'; end if;
end $$;
reset role;
rollback;
\echo english ok
