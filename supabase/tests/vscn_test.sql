-- D123 🧽 Vệ sinh cuối ngày: thẻ gộp riêng (k vscn) — ca cuối theo siêu thị, tick đủ + ảnh, hạn 22:00, khoá cuối ngày,
-- trễ −200⭐ lần đầu trong tháng, mỗi lần sau +50; không ai nộp tới giờ khoá → cả ca bị trừ
\set ON_ERROR_STOP 1
insert into staff(id, name, dept) values ('vc1', 'NV Vscn Mot', 'Topzone'), ('vc2', 'NV Vscn Hai', 'Topzone'), ('vc3', 'NV Vscn Ba', 'Topzone'), ('vc4', 'NV Vscn Bon', 'TGDĐ')
on conflict do nothing;
insert into memberships(email, role, staff_id, stores) values ('vc1@x.vn', 'employee', 'vc1', '{Topzone}') on conflict do nothing;
update settings set value = '"2026-12-21"' where key = 'COMBO_FROM';
delete from jobs where staff_id in ('vc1', 'vc2', 'vc3', 'vc4');
delete from job_templates where key like 'vct-%';
delete from shifts where staff_id in ('vc1', 'vc2', 'vc3', 'vc4');
create temp table vcd as select (greatest(public.vn_today() + 1, '2026-12-21'::date) + ((8 - extract(dow from greatest(public.vn_today() + 1, '2026-12-21'::date))::int) % 7))::date d;
-- vc1, vc2 Topzone ca tối · vc3 Topzone ca sáng (không nhận) · vc4 TGDĐ ca tối
insert into shifts(staff_id, d, slots) select 'vc1', d, '{4,5,6}'::int[] from vcd union all select 'vc2', d, '{4,5,6}'::int[] from vcd
  union all select 'vc3', d, '{1,2,3}'::int[] from vcd union all select 'vc4', d, '{4,5,6}'::int[] from vcd;
insert into job_templates(key, row_no, title, rule) values
 ('vct-vs', 951, 'Vệ sinh cuối ngày và báo cáo hình ảnh lên LINE', '{"who":"slots","kind":"group","stores":["TOPZONE","TGDD"],"days":"daily","times":[{"hm":"22:00","slot":6}],"proof":"check","photo_min":1,"checklist":["Quét sàn, lau sàn nhà","Đổ rác","Dọn khu vực bán hàng, bàn thu ngân","Hàng chuyển kho để gọn gàng"],"pen_late":200,"pen_step":50,"late":{"eod":true},"open":{"before":60},"combo":[{"k":"vscn"}]}');

do $$ declare d date := (select d from vcd);
begin
  perform public.rt_generate(d);
  if (select string_agg(staff_id, ',' order by staff_id) from public.jobs where combo ->> 'k' = 'vscn' and staff_id like 'vc%') <> 'vc1,vc2,vc4' then raise exception 'chỉ ca cuối nhận việc'; end if;
  if (select to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || to_char(start_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || to_char(lock_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')
        from public.jobs where staff_id = 'vc1' and combo ->> 'k' = 'vscn') <> '22:0021:0023:59' then raise exception 'hạn / mở / khoá sai'; end if;
  if (select proof || photo_min || cardinality(checklist) || (combo ->> 'm') || (combo ->> 'pen') || (combo ->> 'step') || (combo ->> 'sh') from public.jobs where staff_id = 'vc1' and combo ->> 'k' = 'vscn')
     <> 'check14check20050true' then raise exception 'cấu hình dòng sai'; end if;
  if (select group_key from public.jobs where staff_id = 'vc1' and combo ->> 'k' = 'vscn') is distinct from (select group_key from public.jobs where staff_id = 'vc2' and combo ->> 'k' = 'vscn')
     or (select group_key from public.jobs where staff_id = 'vc1' and combo ->> 'k' = 'vscn') = (select group_key from public.jobs where staff_id = 'vc4' and combo ->> 'k' = 'vscn') then
    raise exception 'dòng chung phải theo siêu thị'; end if;
  -- giả lập: Topzone đã quá hạn 10 phút (còn mở nộp), TGDĐ đã qua giờ khoá
  update public.jobs set due_at = now() - interval '10 minutes', start_at = null, lock_at = now() + interval '1 hour' where staff_id in ('vc1', 'vc2') and combo ->> 'k' = 'vscn';
  update public.jobs set due_at = now() - interval '2 hours', start_at = null, lock_at = now() - interval '1 minute' where staff_id = 'vc4' and combo ->> 'k' = 'vscn';
end $$;

set role authenticated;
select set_config('request.jwt.claims', '{"email":"vc1@x.vn","role":"authenticated"}', false) \g /dev/null
do $$ declare id1 bigint := (select id from public.jobs where staff_id = 'vc1' and combo ->> 'k' = 'vscn'); r jsonb; ok boolean;
begin
  ok := false; begin perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', id1, 'checks', jsonb_build_array(0, 1, 2)))); exception when others then ok := sqlerrm like 'Tick đủ%'; end;
  if not ok then raise exception 'phải tick đủ 4 mục'; end if;
  ok := false; begin perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', id1, 'checks', jsonb_build_array(0, 1, 2, 3)))); exception when others then ok := sqlerrm like '%cần 1 ảnh%'; end;
  if not ok then raise exception 'phải có ảnh báo cáo'; end if;
  r := public.combo_submit(jsonb_build_array(jsonb_build_object('id', id1, 'checks', jsonb_build_array(0, 1, 2, 3), 'photos', jsonb_build_array('a.jpg'))));
  if (r ->> 'penalty')::int <> 200 then raise exception 'trễ lần đầu phải −200: %', r; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', false) \g /dev/null

do $$ declare j public.jobs; m date := date_trunc('month', public.vn_today())::date;
begin
  -- người nộp bị trừ, người cùng ca xong theo, không bị trừ
  if (select status || penalty from public.jobs where staff_id = 'vc2' and combo ->> 'k' = 'vscn') <> 'done0' then raise exception 'vc2 phải xong theo, không trừ'; end if;
  -- thang tăng dần: đã bị trừ 2 ngày trước trong tháng → lần này −300
  select * into j from public.jobs where staff_id = 'vc1' and combo ->> 'k' = 'vscn';
  insert into public.jobs(title, staff_id, due_at, proof, status, penalty, combo, created_by) values
    ('x', 'vc1', public._vn_ts(m, '22:00'), 'none', 'done', 200, '{"k":"vscn"}', 't'), ('x', 'vc1', public._vn_ts(m + 1, '22:00'), 'none', 'missed', 250, '{"k":"vscn"}', 't');
  if public._combo_pen(j, m + 2) <> 300 then raise exception 'lần trễ thứ 3 phải −300, ra %', public._combo_pen(j, m + 2); end if;
  if public._combo_pen(j, m) <> 200 then raise exception 'đầu tháng phải −200'; end if;
  -- TGDĐ: qua giờ khoá không ai nộp → job_tick trừ cả ca
  perform public.job_tick();
  if (select status || penalty from public.jobs where staff_id = 'vc4' and combo ->> 'k' = 'vscn') <> 'missed200' then raise exception 'không ai nộp phải −200 cả ca: %', (select status || penalty from public.jobs where staff_id = 'vc4' and combo ->> 'k' = 'vscn'); end if;
end $$;

delete from jobs where staff_id in ('vc1', 'vc2', 'vc3', 'vc4');
delete from job_templates where key like 'vct-%';
delete from shifts where staff_id in ('vc1', 'vc2', 'vc3', 'vc4');
select 'vscn_test OK';
