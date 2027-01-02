-- D181 + D182: giao việc và đồng bộ trang tính chỉ ghi dòng có thay đổi, mỗi việc 1 lần (dữ liệu giả)
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
-- Đếm số lần ghi thật: trigger chạy sau mỗi UPDATE, kể cả khi dữ liệu không đổi
create temp table ghi(t text, id bigint);
create or replace function pg_temp.dem() returns trigger language plpgsql as $$ begin insert into ghi values (tg_table_name, new.id); return null; end $$;
create trigger zz_dem after update on public.jobs for each row execute function pg_temp.dem();
create trigger zz_dem after update on public.job_templates for each row execute function pg_temp.dem();
create trigger zz_dem after update on public.job_types for each row execute function pg_temp.dem();
create or replace function pg_temp.so(p text) returns int language sql as $$ with x as (delete from ghi where t = p returning 1) select count(*)::int from x $$;
delete from public.jobs; delete from public.job_templates;
insert into public.staff(id, name, dept, base_star) values ('wl1', 'Mẫu Một', 'TGDĐ', 0), ('wl2', 'Mẫu Hai', 'Topzone', 0);
do $$
declare t date := public.vn_today() + 1; r jsonb; n int; a bigint; rows jsonb; rule jsonb := '{"v":2,"stores":["TGDD","TOPZONE","PG"],"days":"daily","proof":"photo","photo_min":1,"tg":true}';
begin
  insert into public.shifts(staff_id, d, slots, source) values ('wl1', t, '{1,2,3}', 'test'), ('wl2', t, '{1,2,3}', 'test');
  rows := jsonb_build_array(
    jsonb_build_object('key', 'w1', 'row', 2, 'title', 'Việc riêng', 'type', 'Mẫu loại', 'raw', '{"a":1}'::jsonb, 'rule', rule || '{"who":"all","kind":"each","times":[{"hm":"12:00"}],"detail":"Ghi chú","late":{"after":30},"open":{"before":60}}'),
    jsonb_build_object('key', 'w2', 'row', 3, 'title', 'Việc nhóm', 'type', 'Mẫu loại', 'rule', rule || '{"who":"at","kind":"group","times":[{"hm":"10:00"}],"pen_late":2}'),
    jsonb_build_object('key', 'w3', 'row', 4, 'title', 'Việc gộp', 'type', 'Mẫu loại', 'rule', rule || '{"who":"all","kind":"each","proof":"check","checklist":["Một","Hai"],"times":[{"hm":"11:00"}],"combo":[{"k":"cuoi"}]}'),
    jsonb_build_object('key', 'w4', 'row', 5, 'title', 'Nhắc họp', 'type', 'Mẫu loại', 'rule', rule || '{"who":"all","kind":"each","info":true,"times":[{"hm":"09:30"}],"event":{"hm":"10:30"}}'));
  perform public._rt_save_templates(rows, 'thu'); perform public.rt_generate(t);
  select count(*) into n from public.jobs; perform pg_temp.ok(n = 8, 'giao đủ 8 việc, đang ' || n);
  delete from ghi;
  -- Chạy lại y hệt: không ghi dòng nào
  r := public._rt_save_templates(rows, 'thu');
  perform pg_temp.ok((r ->> 'n')::int = 4 and (r ->> 'off')::int = 0, 'vẫn báo đủ 4 dòng trang tính ' || r::text);
  perform pg_temp.ok(pg_temp.so('job_templates') = 0 and pg_temp.so('job_types') = 0, 'trang tính không đổi thì không ghi');
  r := public.rt_generate(t); n := pg_temp.so('jobs');
  perform pg_temp.ok(n = 0 and (r ->> 'new')::int = 0 and (r ->> 'removed')::int = 0, 'không đổi thì không ghi, đang ghi ' || n || ' ' || r::text);
  -- Đổi một ô trong trang tính: chỉ mẫu đó và 2 việc của nó được ghi
  rows := jsonb_set(rows, '{0,title}', '"Việc riêng mới"');
  perform public._rt_save_templates(rows, 'thu'); perform public.rt_generate(t);
  perform pg_temp.ok(pg_temp.so('job_templates') = 1 and pg_temp.so('jobs') = 2 and (select count(*) = 2 from public.jobs where title = 'Việc riêng mới'), 'đổi tên thì ghi đúng 2 việc');
  rows := jsonb_set(rows, '{2,rule,checklist}', '["Một","Hai","Ba"]');
  perform public._rt_save_templates(rows, 'thu'); perform public.rt_generate(t);
  perform pg_temp.ok(pg_temp.so('jobs') = 2 and (select bool_and(cardinality(checklist) = 3) from public.jobs where combo is not null), 'đổi danh sách tick của thẻ gộp');
  -- Từng cột bị lệch đều được sửa lại như cũ
  for a in select id from public.jobs loop
    update public.jobs set detail = 'lệch', start_at = now(), lock_at = now(), photo_max = 9 where id = a;
  end loop;
  delete from ghi; perform public.rt_generate(t);
  perform pg_temp.ok(pg_temp.so('jobs') = 8 and not exists (select 1 from public.jobs where detail = 'lệch' or photo_max = 9), 'lệch thì sửa lại');
  perform public.rt_generate(t); perform pg_temp.ok(pg_temp.so('jobs') = 0, 'sửa xong thì thôi ghi');
  -- Việc đã nộp không bị đụng
  select id into a from public.jobs where title = 'Nhắc họp' and staff_id = 'wl1';
  update public.jobs set status = 'missed', detail = 'giữ' where id = a; delete from ghi;
  perform public.rt_generate(t); perform pg_temp.ok(pg_temp.so('jobs') = 0 and (select detail = 'giữ' from public.jobs where id = a), 'việc đã xong giữ nguyên');
  -- Bỏ dòng khỏi trang tính: tắt mẫu, gỡ việc chưa làm; thêm lại thì giao lại
  perform public._rt_save_templates(rows - 1, 'thu'); r := public.rt_generate(t);
  perform pg_temp.ok((r ->> 'removed')::int = 2 and not exists (select 1 from public.jobs where title = 'Việc nhóm'), 'bỏ dòng thì gỡ việc ' || r::text);
  perform public._rt_save_templates(rows, 'thu'); r := public.rt_generate(t);
  perform pg_temp.ok((r ->> 'new')::int = 2, 'thêm lại thì giao lại ' || r::text);
  -- D182: 3 mốc giờ cùng gộp vào Cuối ca của 2 NV, mỗi NV vẫn 1 việc; mốc cuối thắng; chạy lại không ghi
  rows := rows || jsonb_build_object('key', 'w5', 'row', 6, 'title', 'Nhiều mốc', 'type', 'Mẫu loại', 'rule', rule || '{"who":"at","kind":"group","times":[{"hm":"09:30"},{"hm":"10:30"},{"hm":"11:30"}],"combo":[{"k":"cuoi","m":"tick"}]}');
  rows := rows || jsonb_build_object('key', 'w6', 'row', 7, 'title', 'Cả ngày', 'type', 'Mẫu loại', 'rule', rule || '{"who":"all","kind":"group","times":[{"hm":"09:30"},{"hm":"16:30"}],"combo":[{"k":"cuoi","m":"tick"}]}');
  perform public._rt_save_templates(rows, 'thu'); delete from ghi; r := public.rt_generate(t);
  perform pg_temp.ok((r ->> 'new')::int = 4 and pg_temp.so('jobs') = 4, 'nhiều mốc: thêm 4 việc, chỉ ghi thêm nhóm ' || r::text);
  perform pg_temp.ok((select count(*) = 2 and bool_and(combo ->> 'b' = 'T' and split_part(group_key, '|', 4) = 'T' and cardinality(group_staff) = 1) from public.jobs where title = 'Cả ngày'), 'mốc sau cùng thắng');
  r := public.rt_generate(t); perform pg_temp.ok(pg_temp.so('jobs') = 0 and (r ->> 'new')::int = 0, 'nhiều mốc: chạy lại không ghi');
  -- Hạng mục bị ẩn được bật lại
  update public.job_types set active = false where name = 'Mẫu loại'; perform public._rt_save_templates(rows, 'thu');
  perform pg_temp.ok((select active from public.job_types where name = 'Mẫu loại'), 'hạng mục bật lại');
end $$;
rollback;
