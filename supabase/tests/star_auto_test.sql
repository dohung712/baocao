-- D159 ⭐ Sao tự động: nhóm môn, thưởng nửa mức, x2 cuối tuần, trần trừ, không trừ dưới 0, phí bận, việc trễ, không báo cáo, agent xếp nhóm
\set ON_ERROR_STOP 1
select set_config('app.claim_admin', '1', false) \g /dev/null
create or replace function pg_temp.ok(b boolean, m text) returns void language plpgsql as $$ begin if b is not true then raise exception 'HONG: %', m; end if; end $$;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e, 'role', 'authenticated')::text, false) $$;
begin;
insert into public.staff(id, name, dept, base_star) values ('s1', 'NV Một', 'TGDĐ', 1000), ('s2', 'NV Hai', 'TGDĐ', 0), ('s3', 'NV Ba', 'Topzone', 5000);
insert into public.memberships(email, role, staff_id, stores, active) values ('own@t.vn', 'owner', null, '{}', true), ('mg@t.vn', 'manager', null, '{Topzone}', true), ('s1@t.vn', 'employee', 's1', '{TGDĐ}', true), ('s2@t.vn', 'employee', 's2', '{TGDĐ}', true), ('s3@t.vn', 'employee', 's3', '{Topzone}', true);
update public.items set active = false;
insert into public.items(store, name, target, bonus_star, penalty_star, sort) values ('TGDĐ', 'A', 10, 100, 50, 1), ('TGDĐ', 'B', 10, 100, 50, 2), ('TGDĐ', 'C', 10, 100, 50, 3), ('TGDĐ', 'D', 10, 100, 50, 4);
delete from public.settings where key in ('ITEM_RULES', 'CLEAN_GATE', 'COMMIT_RULE');
insert into public.settings(key, value) values ('COMMIT_RULE', '{"on": false}'), ('CLEAN_GATE', 'false');
create function pg_temp.rep(p_s text, p_d date, a numeric, b numeric, c numeric, d numeric) returns jsonb language sql as $$
  select public._compute_report(p_s, p_d, jsonb_build_array(jsonb_build_object('itemName', 'A', 'actual', a), jsonb_build_object('itemName', 'B', 'actual', b), jsonb_build_object('itemName', 'C', 'actual', c), jsonb_build_object('itemName', 'D', 'actual', d)), '', 0, 't', (p_d + time '20:00') at time zone 'Asia/Ho_Chi_Minh', false) $$;
create function pg_temp.st(r jsonb, n text) returns int language sql as $$ select (x ->> 'starChange')::int from jsonb_array_elements(r -> 'rows') x where x ->> 'itemName' = n $$;

create function pg_temp.mk(p_dept text, p_d date) returns public.star_plans language plpgsql as $$ declare i bigint := public._star_make(p_dept, p_d); p public.star_plans; begin select * into p from public.star_plans where id = i; return p; end $$;
-- 0. Trước ngày bắt đầu: tính như cũ (thưởng theo bảng môn)
update public.settings set value = '{"on": true, "trial_from": "2026-11-01", "from": "2099-01-01"}' where key = 'STAR_AUTO';
select pg_temp.ok(pg_temp.st(pg_temp.rep('s1', '2026-10-05', 10, 0, 0, 0), 'A') = 100 and not public._star_on(public.vn_today()), 'luật cũ giữ nguyên');
delete from public.daily_results;
update public.settings set value = '{"on": true, "trial_from": "2026-11-01", "from": "2026-11-01"}' where key = 'STAR_AUTO';
insert into public.star_levels(dept, item, d_from, g, bonus, pen) values ('TGDĐ', 'A', '2026-11-01', 'push', 500, 250), ('TGDĐ', 'B', '2026-11-01', 'near', 300, 100), ('TGDĐ', 'C', '2026-11-01', 'done', 0, 0);
-- 1. T2 02/11: đạt = đủ mức; 50–99% = nửa mức; môn đã về 0/0; ngày trống đầu không trừ
do $$ declare r jsonb; begin
  r := pg_temp.rep('s1', '2026-11-02', 10, 5, 20, 0);
  perform pg_temp.ok(pg_temp.st(r, 'A') = 500 and pg_temp.st(r, 'B') = 150 and pg_temp.st(r, 'C') = 0 and pg_temp.st(r, 'D') = 0, 'thưởng T2 ' || r::text);
  r := pg_temp.rep('s1', '2026-11-03', 0, 0, 0, 0); perform pg_temp.ok(pg_temp.st(r, 'A') = 0 and pg_temp.st(r, 'B') = 0 and pg_temp.st(r, 'D') = -100, 'ngày trống đầu miễn, D trống ngày 2 ' || r::text);
  r := pg_temp.rep('s1', '2026-11-04', 0, 2, 0, 5); perform pg_temp.ok(pg_temp.st(r, 'A') = -250 and pg_temp.st(r, 'B') = -50 and pg_temp.st(r, 'C') = 0 and pg_temp.st(r, 'D') = 100, 'có bán trừ nửa ' || r::text);
  r := pg_temp.rep('s1', '2026-11-05', 0, 0, 0, 0); perform pg_temp.ok(pg_temp.st(r, 'A') = -250 and pg_temp.st(r, 'B') = -100, 'ngày 3 ' || r::text);
  -- 2. T6 06/11: thưởng x2; trống ngày 4 → 250 x1,5 = 375; trần 500 cho cả ngày
  r := pg_temp.rep('s1', '2026-11-06', 0, 0, 0, 10); perform pg_temp.ok(pg_temp.st(r, 'D') = 400 and pg_temp.st(r, 'A') = -375 and pg_temp.st(r, 'B') = -125, 'x2 T6 + trần 500 ' || r::text);
  perform pg_temp.ok(public._item_streak('s1', 'A', '2026-11-07') = 4 and public._item_streak('s1', 'D', '2026-11-07') = 0, 'chuỗi');
  r := pg_temp.rep('s1', '2026-11-07', 5, 0, 0, 0); perform pg_temp.ok(pg_temp.st(r, 'A') = 500, 'nửa mức x2 T7 ' || r::text);
  -- 3. Người 0 sao không bị trừ
  perform pg_temp.rep('s2', '2026-11-02', 0, 0, 0, 0); r := pg_temp.rep('s2', '2026-11-03', 0, 0, 0, 0);
  perform pg_temp.ok((r ->> 'total_star')::int = 0 and pg_temp.st(r, 'A') = 0, '0 sao không trừ ' || r::text);
  -- 4. Mức đổi giữa chừng: sửa báo cáo cũ vẫn theo mức ngày đó
  insert into public.star_levels(dept, item, d_from, g, bonus, pen) values ('TGDĐ', 'A', '2026-11-09', 'keep', 100, 0);
  perform pg_temp.ok(pg_temp.st(pg_temp.rep('s2', '2026-11-04', 10, 0, 0, 0), 'A') = 500 and pg_temp.st(pg_temp.rep('s2', '2026-11-09', 10, 0, 0, 0), 'A') = 100, 'mức theo ngày');
end $$;
delete from public.daily_results; delete from public.star_levels;

-- 5. Phí bận: trừ 100, đổi ca không trừ thêm, bỏ / từ chối / đổi sang OFF thì hoàn; còn sao là mở, trừ tới 0; 0 sao thì chặn; quản lý đăng ký hộ không thu
do $$ declare d date := public.vn_today() + 12; begin
  insert into public.busy(busy_date, staff_id, type, shifts, created_by) values (d, 's1', 'BAN', '{1}', 's1@t.vn'); perform pg_temp.ok(public.staff_total('s1') = 900, 'trừ 100');
  update public.busy set shifts = '{2}' where staff_id = 's1'; perform pg_temp.ok(public.staff_total('s1') = 900, 'đổi ca không trừ thêm');
  update public.busy set need_ok = true, off_ok = false where staff_id = 's1'; perform pg_temp.ok(public.staff_total('s1') = 1000, 'từ chối thì hoàn');
  update public.busy set off_ok = true where staff_id = 's1'; perform pg_temp.ok(public.staff_total('s1') = 900, 'duyệt lại thì trừ');
  update public.busy set type = 'OFF', shifts = '{}' where staff_id = 's1'; perform pg_temp.ok(public.staff_total('s1') = 1000, 'OFF không tính phí');
  update public.busy set type = 'BAN', shifts = '{1}' where staff_id = 's1'; perform pg_temp.ok(public.staff_total('s1') = 900, 'OFF đổi sang bận thì trừ');
  delete from public.busy where staff_id = 's1'; perform pg_temp.ok(public.staff_total('s1') = 1000, 'bỏ thì hoàn');
  begin insert into public.busy(busy_date, staff_id, type, shifts, created_by) values (d, 's2', 'BAN', '{1}', 's2@t.vn'); perform pg_temp.ok(false, 'phải chặn'); exception when others then perform pg_temp.ok(sqlerrm like 'Bạn đang có 0 sao%', sqlerrm); end;
  update public.staff set base_star = 40 where id = 's2'; insert into public.busy(busy_date, staff_id, type, shifts, created_by) values (d, 's2', 'BAN', '{1}', 's2@t.vn'); perform pg_temp.ok(public.staff_total('s2') = 0, 'còn 40 sao vẫn mở, trừ tới 0');
  delete from public.busy where staff_id = 's2'; perform pg_temp.ok(public.staff_total('s2') = 40, 'hoàn đúng 40'); update public.staff set base_star = 0 where id = 's2'; delete from public.star_adjustments where staff_id = 's2';
  insert into public.busy(busy_date, staff_id, type, shifts, created_by) values (d, 's2', 'BAN', '{1}', 'own@t.vn'); perform pg_temp.ok(public.staff_total('s2') = 0 and not exists (select 1 from public.star_fines where staff_id = 's2'), 'quản lý mở riêng');
end $$;

-- 6. Việc: mức chung, việc lần 2 bỏ qua, trần 300 mỗi ngày, hoàn đúng số đã trừ, dừng ở 0
do $$ declare j public.jobs; k int; v int; begin
  insert into public.jobs(title, staff_id, due_at) values ('V1', 's1', now() + interval '1 hour') returning * into j; perform pg_temp.ok(j.pen_late = 50 and j.pen_miss = 100, 'mức việc ' || j.pen_late || '/' || j.pen_miss);
  insert into public.jobs(title, staff_id, due_at, src) values ('V2', 's1', now() + interval '1 hour', 'late2') returning * into j; perform pg_temp.ok(j.pen_late = 0 and j.pen_miss = 0, 'lần 2 bỏ qua');
  insert into public.jobs(title, staff_id, due_at, group_key) values ('V3', 's1', now() + interval '1 hour', 'g') returning * into j; perform pg_temp.ok(j.pen_late = 0 and j.pen_miss = 100, 'việc chung');
  insert into public.jobs(title, staff_id, due_at, combo) values ('V4', 's1', now() + interval '1 hour', '{"k": "cuoi"}') returning * into j; perform pg_temp.ok(j.pen_miss = 0 and (j.combo ->> 'pen')::int = 50, 'thẻ gộp');
  insert into public.jobs(title, staff_id, due_at, combo) values ('V5', 's1', now() + interval '1 hour', '{"k": "dau"}'), ('V6', 's1', now() + interval '1 hour', '{"k": "dau"}');
  update public.jobs set due_at = now() - interval '30 hours' where title in ('V5', 'V6'); v := public.staff_total('s1'); perform public.job_tick();
  perform pg_temp.ok(v - public.staff_total('s1') = 100 and (select count(*) from public.jobs where status = 'missed') = 2, 'thẻ gộp bỏ lỡ trừ 1 lần 100, thực tế ' || (v - public.staff_total('s1')));
  for k in 1..5 loop perform public._job_star('s1', -100, 'x', 900 + k, 't'); end loop;
  perform pg_temp.ok(v - public.staff_total('s1') = 300, 'trần 300 mỗi ngày');
  perform public._job_star('s1', 100, 'hoàn', 901, 't'); perform public._job_star('s1', 100, 'hoàn', 905, 't'); perform pg_temp.ok(v - public.staff_total('s1') = 200, 'hoàn đúng số đã trừ');
  perform public._job_star('s2', -100, 'x', 950, 't'); perform pg_temp.ok(public.staff_total('s2') = 0, 'dừng ở 0');
  insert into public.star_adjustments(staff_id, delta, kind, reason) values ('s3', -9000, 'adjust', 'tay'); perform pg_temp.ok(public.staff_total('s3') = 0, 'trừ tay dừng ở 0');
end $$;

-- 7. Agent xếp nhóm
insert into public.items(store, name, target, sort) values ('TGDĐ', 'E', 1, 5), ('TGDĐ', 'F', 1, 6), ('TGDĐ', 'G', 1, 7), ('TGDĐ', 'H', 1, 8), ('TGDĐ', 'I', 1, 9);
delete from public.store_contest;
insert into public.store_contest(name, type, branch, rate_month, forecast) values ('A', '', 'TGD', 105, 200), ('B', '', 'TGD', 60, 115), ('C', '', 'TGD', 50, 90), ('D', '', 'TGD', 40, 79), ('E', '', 'TGD', 38, 60), ('F', '', 'TGD', 30, 55), ('G', '', 'TGD', 25, 45), ('H', '', 'TGD', 5, 10);
insert into public.bi_files(file_id, kind, channel, data_through, status) values ('t1', 'store_contest', 'TGD', '2026-12-13', 'ok');
do $$ declare p public.star_plans; g jsonb; r jsonb; begin
  p := pg_temp.mk('TGDĐ', '2026-12-14');
  select jsonb_object_agg(x ->> 'name', x ->> 'g') into g from jsonb_array_elements(p.rows) x;
  perform pg_temp.ok(g = '{"A": "done", "B": "keep", "C": "near", "D": "push", "E": "push", "F": "push", "G": "care", "H": "hard", "I": "care"}', 'nhóm ' || g::text);
  perform pg_temp.ok(public._star_make('TGDĐ', '2026-12-14') = p.id, 'không tạo trùng');
  r := public._star_set('TGDĐ', 'G', 'push', null, null, 't'); perform pg_temp.ok(r ->> 'where' = 'open' and (r ->> 'bonus')::int = 500, 'sửa danh sách');
  r := public._star_set('TGDĐ', 'C', null, 350, null, 't'); perform pg_temp.ok((r ->> 'bonus')::int = 350 and (r ->> 'pen')::int = 100 and r ->> 'g' = 'near', 'sửa số');
  r := public._star_apply(p.id, 't'); perform pg_temp.ok(r ->> 'status' = 'on' and (select l.bonus from public._star_level('TGDĐ', 'G', '2026-12-15') l) = 500 and (select l.bonus from public._star_level('TGDĐ', 'C', '2026-12-15') l) = 350, 'áp dụng');
  r := public._star_set('TGDĐ', 'H', 'care', null, null, 't'); perform pg_temp.ok(r ->> 'where' = 'now' and (select l.g from public._star_level('TGDĐ', 'H', public.vn_today()) l) = 'care', 'sửa ngay');
  perform pg_temp.ok((select l.g from public._star_level('TGDĐ', 'A', '2026-12-31') l) = 'done' and (select l.g from public._star_level('TGDĐ', 'A', '2027-01-01') l) = 'care', 'đã về không kéo sang tháng mới');
  insert into public.settings(key, value) values ('PUSH_FOCUS', '{"2027-01": {"TGD": ["H"]}}') on conflict (key) do update set value = excluded.value;
  -- đầu tháng: dựa số tháng trước, không có nhóm Đã về, môn trọng tâm mới vào Chủ lực
  p := pg_temp.mk('TGDĐ', '2027-01-01');
  perform pg_temp.ok(not p.rows @> '[{"g": "done"}]' and p.rows @> '[{"name": "A", "g": "keep"}, {"name": "H", "g": "push"}, {"name": "D", "g": "push"}, {"name": "F", "g": "care"}]', 'đầu tháng');
  -- số BI quá cũ trong tháng: giữ nhóm đang chạy
  p := pg_temp.mk('TGDĐ', '2026-12-21'); perform pg_temp.ok(p.stale and p.rows @> '[{"name": "G", "g": "push"}]' and p.rows @> '[{"name": "H", "g": "hard"}]', 'BI cũ giữ nhóm ' || p.rows::text);
end $$;
-- 8. Chưa tới ngày tính thật thì duyệt chỉ là xem thử
update public.settings set value = '{"on": true, "trial_from": "2026-11-01", "from": "2099-01-01"}' where key = 'STAR_AUTO';
delete from public.star_plans; delete from public.star_levels;
do $$ declare r jsonb; begin r := public._star_apply(public._star_make('TGDĐ', '2026-12-14'), 't'); perform pg_temp.ok(r ->> 'status' = 'trial' and not exists (select 1 from public.star_levels), 'xem thử'); end $$;

-- 9. Không báo cáo: có ca, không báo cáo → trừ 300 đúng 1 lần; quyền xem / sửa
update public.settings set value = jsonb_build_object('on', true, 'trial_from', '2026-11-01', 'from', public.vn_today() - 3, 'no_report_hm', '00:00') where key = 'STAR_AUTO';
delete from public.star_adjustments; delete from public.score_log; delete from public.busy;
insert into public.shifts(d, staff_id, slots) values (public.vn_today() - 1, 's1', '{1,2}'), (public.vn_today() - 1, 's2', '{1,2}'), (public.vn_today() - 1, 's3', '{}');
do $$ declare e jsonb; v int := public.staff_total('s1'); begin
  e := public.star_tick(); perform pg_temp.ok(v - public.staff_total('s1') = 300 and public.staff_total('s2') = 0 and (select count(*) from jsonb_array_elements(e) x where x ->> 't' = 'noreport') = 2, 'không báo cáo ' || e::text);
  e := public.star_tick(); perform pg_temp.ok(v - public.staff_total('s1') = 300, 'chỉ 1 lần');
end $$;
select pg_temp.as_user('s1@t.vn') \g /dev/null
do $$ declare v jsonb := public.star_view(); begin
  perform pg_temp.ok(v -> 'plans' = '[]' and jsonb_array_length(v -> 'levels') = 9 and (v ->> 'on')::boolean, 'NV xem ' || v::text);
  begin perform public.star_set('TGDĐ', 'A', 'push'); perform pg_temp.ok(false, 'NV không được sửa'); exception when others then perform pg_temp.ok(sqlerrm like 'Chỉ quản lý%', sqlerrm); end;
end $$;
select pg_temp.as_user('mg@t.vn') \g /dev/null
do $$ begin begin perform public.star_set('TGDĐ', 'A', 'push'); perform pg_temp.ok(false, 'ngoài phạm vi'); exception when others then perform pg_temp.ok(sqlerrm like 'Ngoài phạm vi%', sqlerrm); end;
  begin perform public.star_cfg_save('{"busy": 50}'); perform pg_temp.ok(false, 'chỉ chủ quản'); exception when others then perform pg_temp.ok(sqlerrm like 'Chỉ chủ quản%', sqlerrm); end; end $$;
select pg_temp.as_user('own@t.vn') \g /dev/null
do $$ begin perform pg_temp.ok((public.star_cfg_save('{"busy": 50, "push": [600, 200]}') -> 'push' ->> 0)::int = 600, 'đổi mức');
  begin perform public.star_cfg_save('{"from": "2020-01-01"}'); perform pg_temp.ok(false, 'khoá lạ'); exception when others then perform pg_temp.ok(sqlerrm like 'Mức from%', sqlerrm); end; end $$;
rollback;
\echo star_auto_test OK
