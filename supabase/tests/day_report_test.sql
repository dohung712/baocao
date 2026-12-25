-- D157 Báo cáo cuối ngày: ghi tìm khách + giải trình, đếm ngày liền chưa về số, gom số từng NV, quyền xem
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
insert into public.staff(id, name, dept) values ('dr1', 'Dr Một', 'TGDĐ'), ('dr2', 'Dr Hai', 'Topzone');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('dr1@x.vn', 'employee', 'dr1', '{TGDĐ}', true), ('dr2@x.vn', 'employee', 'dr2', '{Topzone}', true), ('drq@x.vn', 'owner', null, '{}', true);
do $$
declare t date := public.vn_today(); r jsonb; x jsonb; hit boolean;
begin
  -- Môn A: 1 ngày về số rồi 3 ngày chưa về (1 ngày tăng ca vẫn tính), tính cả hôm nay. Môn B hôm nay về số
  insert into public.daily_results(report_date, staff_id, item_name, actual, rate_pct, star_change, status, compensation) values
    (t - 3, 'dr1', 'Môn A', 2, 100, 100, 'Về số', 'DUNG_SAO'), (t - 2, 'dr1', 'Môn A', 0, 0, -50, 'Chưa về', 'DUNG_SAO'), (t - 1, 'dr1', 'Môn A', 0, 0, 0, 'Chưa về', 'TANG_CA'),
    (t, 'dr1', 'Môn A', 1, 50, -50, 'Chưa về', 'DUNG_SAO'), (t - 1, 'dr1', 'Môn B', 0, 0, 0, 'Chưa về', 'DUNG_SAO'), (t, 'dr1', 'Môn B', 3, 150, 100, 'Về số', 'DUNG_SAO'),
    (t, 'dr1', 'Nộp trễ', 1, null, -100, 'Nộp trễ', 'PHAT_TRE');
  perform pg_temp.ok(public._miss_days('dr1', 'Môn A', t) = 3 and public._miss_days('dr1', 'Môn A', t - 1) = 2 and public._miss_days('dr1', 'Môn B', t) = 0, 'đếm ngày chưa về');
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by, status, late_min) values
    ('Việc 1', 'dr1', t::timestamp at time zone 'Asia/Ho_Chi_Minh' + interval '10 hours', 'x1', 'none', 'x', 'done', 5), ('Việc 2', 'dr1', t::timestamp at time zone 'Asia/Ho_Chi_Minh' + interval '11 hours', 'x2', 'none', 'x', 'missed', 0),
    ('Mai', 'dr1', (t + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh', 'x3', 'none', 'x', 'todo', 0);

  perform pg_temp.as_user('dr1@x.vn');
  perform public.day_note_save('dr1', t, '{"n": 10, "hen": 2, "note": "Gọi khách cũ"}', '[{"n": "Môn A", "t": "Hết hàng, mai xin chuyển kho"}, {"n": "Môn B", "t": " "}]');
  r := public.day_note_get('dr1', t); perform pg_temp.ok((r -> 'note' -> 'leads' ->> 'n')::int = 10 and jsonb_array_length(r -> 'note' -> 'why') = 1, 'đọc lại phần ghi ' || r::text);
  hit := false; begin perform public.day_note_save('dr1', t, '{"n": 1, "hen": 2}', '[]'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'hẹn nhiều hơn liên hệ');
  hit := false; begin perform public.day_note_save('dr1', t, '{"n": -1}', '[]'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'số âm');
  hit := false; begin perform public.day_note_save('dr1', t - 30, '{}', '[]'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'quá 7 ngày');
  hit := false; begin perform public.day_note_save('dr2', t, '{}', '[]'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'không ghi cho người khác');
  hit := false; begin perform public.day_sum(t, 'dr2'); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không xem người khác');
  hit := false; begin perform public.day_sum(t); exception when others then hit := true; end; perform pg_temp.ok(hit, 'NV không xem tất cả');
  r := public.day_sum(t, 'dr1'); x := r -> 0;
  perform pg_temp.ok(jsonb_array_length(r) = 1 and jsonb_array_length(x -> 'items') = 2 and jsonb_array_length(x -> 'pen') = 1 and x ->> 'at' is not null, 'gom môn ' || x::text);
  perform pg_temp.ok((x -> 'items' -> 0 ->> 'miss')::int = 3 and (x -> 'items' -> 0 ->> 't')::numeric = 2 and (x -> 'items' -> 0 ->> 'prev')::numeric = 0, 'ngày chưa về + target');
  perform pg_temp.ok((x -> 'jobs' ->> 'n')::int = 2 and (x -> 'jobs' ->> 'late')::int = 1 and (x -> 'jobs' ->> 'miss')::int = 1 and x -> 'jobs' -> 'left' -> 0 ->> 't' = 'Việc 2', 'việc trong ngày');

  perform pg_temp.as_user('drq@x.vn');
  r := public.day_sum(t);
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r) e where e ->> 'id' in ('dr1', 'dr2')) = 2, 'QL thấy đủ');
  perform pg_temp.ok((select e ->> 'at' is null and e -> 'leads' = 'null'::jsonb from jsonb_array_elements(r) e where e ->> 'id' = 'dr2'), 'chưa nộp');
  perform pg_temp.ok(public._lock_area('day_note_save') = 'input' and public._lock_area('day_sum') = 'input', 'khoá D154');
end $$;
rollback;
\echo day_report: ok
