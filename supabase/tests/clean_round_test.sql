-- D186: mỗi bạn 1 ngày vệ sinh trong đợt, không ngày nào trống (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.err(q text, pat text) returns void language plpgsql as $$ begin execute q; raise exception 'FAIL: phải lỗi: %', pat; exception when others then if sqlerrm not like pat then raise; end if; end $$;
create or replace function pg_temp.reg(s text, d date) returns text language sql as $$ select format('select public.clean_register(%L, %L)', s, d) $$;
create or replace function pg_temp.days(s text) returns int[] language sql as $$ select coalesce(array_agg(d - public.vn_today() order by d), '{}') from public._clean_days(s) d $$;
select set_config('app.claim_admin', '1', true) \g /dev/null
update public.staff set hidden = true; delete from public.cleaning; delete from public.jobs; delete from public.shifts where d >= public.vn_today(); delete from public.busy where busy_date >= public.vn_today();
insert into public.staff(id, name, dept) select 'cr' || g, 'Cr ' || g, case when g < 4 then 'TGDĐ' when g < 6 then 'Topzone' else 'PG' end from generate_series(1, 6) g;
insert into public.staff(id, name, dept) values ('crq', 'Cr QL', 'TGDĐ');
insert into public.memberships(email, role, staff_id, stores, active) select 'cr' || g || '@x.vn', 'employee', 'cr' || g, case when g in (4, 5) then '{Topzone}'::text[] else '{TGDĐ}'::text[] end, true from generate_series(1, 6) g;
insert into public.memberships(email, role, staff_id, stores, active) values ('crq@x.vn', 'owner', 'crq', '{}', true);
do $$ declare t date := public.vn_today(); r jsonb; v text; i int; begin
  perform pg_temp.ok((select value ->> 'from' = '2027-01-01' and value ->> 'to' = '2027-01-11' from public.settings where key = 'CLEAN_ROUND') and public.setting_text('CLEAN_FILL_HM', '') = '21:00', 'cài đặt');
  update public.settings set value = '{"on":true,"warn_from":"2026-01-01","from":"2026-01-01","grace":60,"star":200}' where key = 'WORK_LOCK';
  -- đợt thử: hôm qua tới ngày +4 (4 ngày trống), 6 bạn. cr6 đã trực hôm qua
  update public.settings set value = jsonb_build_object('on', true, 'from', t - 1, 'to', t + 4) where key = 'CLEAN_ROUND';
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (t - 1, 'cr6', '08:00', 'x');
  insert into public.shifts(staff_id, d, slots) values ('cr1', t + 1, '{}'), ('cr1', t + 2, '{1,2}');
  insert into public.busy(staff_id, busy_date, type) values ('cr1', t + 3, 'OFF');
  perform pg_temp.ok((select array_agg(x order by x) from public._clean_need() x) = array['cr1', 'cr2', 'cr3', 'cr4', 'cr5'], 'ai còn thiếu');
  perform pg_temp.ok(pg_temp.days('cr1') = array[2, 4] and pg_temp.days('cr2') = array[1, 2, 3, 4], 'không gợi ý ngày nghỉ của mình');
  perform pg_temp.ok(not pg_temp.days('cr6') && array[1, 2, 3, 4], 'đã có ngày thì không lấy chỗ bạn khác');

  -- khoá ngay, không chờ 60 phút; đăng ký xong mở ngay
  perform pg_temp.as_user('cr1@x.vn'); r := public.clean_gate();
  perform pg_temp.ok((r ->> 'wait')::boolean and (r ->> 'to')::date = t + 4 and jsonb_array_length(r -> 'days') = 2 and (r ->> 'n')::int = 1, 'màn che ' || r::text);
  perform pg_temp.err(pg_temp.reg('cr1', t + 1), 'Ngày % bạn nghỉ%'); perform pg_temp.err(pg_temp.reg('cr1', t + 9), 'Còn ngày trống gần hơn%'); perform pg_temp.err(pg_temp.reg('cr2', t + 1), '%');
  perform public.clean_register('cr1', t + 2);
  perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean and not public._clean_wait('cr1'), 'đăng ký xong thì mở');
  perform pg_temp.as_user('cr6@x.vn'); perform pg_temp.ok(not (public.clean_gate() ->> 'wait')::boolean, 'đã trực trong đợt thì không che');
  perform pg_temp.err(pg_temp.reg('cr6', t + 1), case when extract(isodow from t) = 6 then 'Các ngày trống tới%' else 'Đăng ký trực vệ sinh mở vào thứ 7%' end);
  perform pg_temp.as_user('cr2@x.vn'); perform pg_temp.err(pg_temp.reg('cr2', t + 2), 'Ngày % đã có %');
  r := public.clean_round(); perform pg_temp.ok(jsonb_array_length(r -> 'free') = 3 and jsonb_array_length(r -> 'need') = 4, 'tóm tắt đợt');

  -- hết ngày trong đợt: bạn còn lại lấy ngày trống kế tiếp, ai cũng có 1 ngày, không ngày nào trống
  for i in 2 .. 5 loop v := 'cr' || i; perform pg_temp.as_user(v || '@x.vn'); perform public.clean_register(v, (select min(d) from public._clean_days(v) d)); end loop;
  perform pg_temp.ok(not exists (select 1 from public._clean_need()) and (select array_agg(clean_date - t order by clean_date) from public.cleaning where clean_date > t) = array[1, 2, 3, 4, 5] and (select max(n) from (select count(*) n from public.cleaning group by staff_id) x) = 1, 'đủ 6 bạn, kín lịch');

  -- tự xếp: bỏ ngày mai → xếp lại 1 bạn không nghỉ, chỉ 1 lần; ngày đã có người thì thôi
  delete from public.cleaning where clean_date = t + 1; perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  r := public.clean_fill(t + 1); perform pg_temp.ok(r ->> 'staff' = 'cr2' and public.clean_fill(t + 1) is null and (select count(*) = 1 from public.cleaning where clean_date = t + 1), 'tự xếp bạn chưa có ngày ' || coalesce(r::text, 'null'));
  perform pg_temp.ok(public.clean_fill(t + 2) is null and public.clean_fill(t - 1) is null, 'chỉ xếp hôm nay và ngày mai');
  -- hết đợt: về luật cũ, tự xếp vẫn chạy và ưu tiên bạn được giao ngày đó
  update public.settings set value = value || jsonb_build_object('from', t - 9, 'to', t - 1) where key = 'CLEAN_ROUND';
  delete from public.cleaning where clean_date = t + 1;
  perform pg_temp.ok(public.clean_round() is null and not exists (select 1 from public._clean_need()) and not public._clean_wait('cr2'), 'hết đợt thì không che');
  insert into public.jobs(title, staff_id, due_at, src, proof, created_by, combo) values ('Dang ky', 'cr4', now() + interval '1 hour', 'clreg:' || (t + 1) || ':cr4:' || (select max(id) from public.cleaning), 'none', 'x', '{"k":"nhac"}');
  r := public.clean_fill(t + 1); perform pg_temp.ok(r ->> 'staff' = 'cr4' and (select status = 'done' from public.jobs where src like 'clreg:%'), 'ưu tiên bạn được giao, việc đăng ký tự xong');
  -- cả nhóm nghỉ thì không ép ai
  delete from public.cleaning where clean_date = t + 1; insert into public.shifts(staff_id, d, slots) select 'cr' || g, t + 1, '{}' from generate_series(1, 6) g on conflict (staff_id, d) do update set slots = '{}';
  perform pg_temp.ok(public.clean_fill(t + 1) is null, 'không xếp người đang nghỉ');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.clean_fill(date)', 'execute') and not has_function_privilege('anon', 'public.clean_round()', 'execute') and has_function_privilege('authenticated', 'public.clean_register(text, date)', 'execute'), 'quyền');
end $$;
rollback;
