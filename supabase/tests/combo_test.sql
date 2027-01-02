-- D122 thẻ gộp: rt_generate gom việc theo cột "Gộp vào" + combo_submit (dòng chung / riêng, Không phát sinh / Có + ảnh)
\set ON_ERROR_STOP 1
update public.settings set value = value || '{"on":false}' where key = 'CLEAN_ROUND';   -- đợt vệ sinh D186 có bài thử riêng
insert into staff(id, name, dept) values ('cb1', 'NV Gop Mot', 'Topzone'), ('cb2', 'NV Gop Hai', 'Topzone'), ('cb3', 'NV Gop Ba', 'Topzone'), ('cb4', 'NV Gop Bon', 'Topzone')
on conflict do nothing;
insert into memberships(email, role, staff_id, stores) values ('cb1@x.vn', 'employee', 'cb1', '{Topzone}'), ('cb2@x.vn', 'employee', 'cb2', '{Topzone}') on conflict do nothing;
update settings set value = '"2026-12-21"' where key = 'COMBO_FROM';
delete from jobs where staff_id in ('cb1', 'cb2', 'cb3', 'cb4');
delete from job_templates where key like 'cbt-%';
delete from shifts where staff_id in ('cb1', 'cb2', 'cb3', 'cb4');
-- ngày thử: T2 tuần sau mốc (luôn ở tương lai)
create temp table cbd as select (greatest(public.vn_today() + 1, '2026-12-21'::date) + ((8 - extract(dow from greatest(public.vn_today() + 1, '2026-12-21'::date))::int) % 7))::date d;
-- cb1 sáng (Ca 1–3), cb2 tối (Ca 4–6), cb3 đúp (1–6), cb4 gãy (1–2 + 5–6)
insert into shifts(staff_id, d, slots) select 'cb1', d, '{1,2,3}'::int[] from cbd union all select 'cb2', d, '{4,5,6}'::int[] from cbd
  union all select 'cb3', d, '{1,2,3,4,5,6}'::int[] from cbd union all select 'cb4', d, '{1,2,5,6}'::int[] from cbd;
insert into job_templates(key, row_no, title, rule) values
 ('cbt-xuat', 901, 'Xuất chuyển kho', '{"who":"slots","kind":"group","stores":["TOPZONE"],"days":"daily","times":[{"hm":"14:00","slot":3},{"hm":"21:15","slot":6}],"proof":"photo","photo_min":1,"combo":[{"k":"cuoi","m":"yn"}]}'),
 ('cbt-don', 902, 'Kiểm tra đơn hàng đi giao', '{"who":"rotate","kind":"each","stores":["TOPZONE"],"days":"daily","times":[{"hm":"09:00"},{"hm":"13:00"},{"hm":"17:00"},{"hm":"21:00"}],"proof":"none","photo_min":0,"combo":[{"k":"dau","m":"tick"},{"k":"cuoi","m":"tick"}]}'),
 ('cbt-cc', 903, 'CV Cuối Ca', '{"who":"at","kind":"each","stores":["TOPZONE"],"days":"daily","times":[{"hm":"14:45"},{"hm":"21:45"}],"proof":"check","photo_min":1,"checklist":["Đã chấm công","Đã nộp tiền giữ"],"combo":[{"k":"cuoi"}]}'),
 ('cbt-live', 904, 'Live Tiktok', '{"who":"rotate","kind":"each","stores":["TOPZONE"],"days":"daily","times":[{"hm":"12:00"},{"hm":"18:00"}],"proof":"check","checklist":["Ảnh"],"photo_min":1,"combo":[{"k":"tt"}]}'),
 ('cbt-tt', 905, 'Báo cáo truyền thông', '{"who":"all","kind":"each","stores":["TOPZONE"],"days":"daily","times":[{"hm":"11:00"}],"proof":"photo","photo_min":1,"combo":[{"k":"tt"}]}'),
 ('cbt-led', 906, 'Chạy tủ Led', '{"who":"at","kind":"group","stores":["TOPZONE"],"days":"daily","times":[{"hm":"08:30"}],"proof":"photo","photo_min":2,"combo":[{"k":"off"}]}'),
 ('cbt-riêng', 907, 'Báo cáo tiktok', '{"who":"all","kind":"each","stores":["TOPZONE"],"days":"daily","times":[{"hm":"22:00"}],"proof":"none","links_min":2,"photo_min":0}');

do $$ declare d date := (select d from cbd); r jsonb; n int; x record;
begin
  r := public.rt_generate(d);
  -- tủ Led "Bỏ" → không giao
  if exists (select 1 from public.jobs where title = 'Chạy tủ Led' and staff_id like 'cb%') then raise exception 'Bỏ vẫn giao'; end if;
  -- việc Riêng giữ như cũ (không combo)
  if (select count(*) from public.jobs where title = 'Báo cáo tiktok' and staff_id like 'cb%' and combo is null) <> 4 then raise exception 'việc riêng sai'; end if;
  -- cb1 sáng: Đầu ca hạn 08:00 (07:30 + 30'), Cuối ca 14:45, xuất kho (14:00 → ca S) dạng Có / Không
  select count(*) into n from public.jobs where staff_id = 'cb1' and combo ->> 'k' = 'dau';
  if n <> 1 then raise exception 'cb1 đầu ca % dòng', n; end if;
  if (select to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') from public.jobs where staff_id = 'cb1' and combo ->> 'k' = 'dau') <> '08:00' then raise exception 'hạn đầu ca cb1 sai'; end if;
  if (select string_agg(distinct to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'), ',') from public.jobs where staff_id = 'cb1' and combo ->> 'k' = 'cuoi') <> (case when public._wl_day(d) then '15:00' else '14:45' end) then raise exception 'hạn cuối ca cb1 sai'; end if;
  if (select to_char(start_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') from public.jobs where staff_id = 'cb1' and title = 'Xuất chuyển kho') <> '13:45' then raise exception 'mở nộp cuối ca sai'; end if;
  if (select combo ->> 'm' from public.jobs where staff_id = 'cb1' and title = 'Xuất chuyển kho') <> 'yn' then raise exception 'xuất kho phải Có/Không'; end if;
  if (select count(*) from public.jobs where staff_id = 'cb1' and combo ->> 'k' = 'cuoi') <> 3 then raise exception 'cb1 cuối ca phải 3 dòng'; end if;
  -- CV cuối ca: tick 2 mục, không cần ảnh
  if (select proof || photo_min from public.jobs where staff_id = 'cb1' and title = 'CV Cuối Ca') <> 'check0' then raise exception 'CV cuối ca phải tick không ảnh'; end if;
  -- cb2 tối: cuối ca 21:45; cb3 đúp: đầu ca 08:00, cuối ca 21:45 (1 dòng xuất kho, nhóm T); cb4 gãy: đầu 08:00, cuối 21:45
  if (select string_agg(distinct to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'), ',') from public.jobs where staff_id = 'cb2' and combo ->> 'k' = 'cuoi') <> (case when public._wl_day(d) then '22:00' else '21:45' end) then raise exception 'cb2 cuối ca sai'; end if;
  if (select to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') from public.jobs where staff_id = 'cb2' and combo ->> 'k' = 'dau') <> '15:30' then raise exception 'cb2 đầu ca sai'; end if;
  if (select count(*) from public.jobs where staff_id = 'cb3' and title = 'Xuất chuyển kho') <> 1 then raise exception 'cb3 xuất kho phải 1 dòng'; end if;
  if (select group_key from public.jobs where staff_id = 'cb3' and title = 'Xuất chuyển kho') not like '%|cuoi|T|TOPZONE' then raise exception 'cb3 xuất kho phải nhóm ca tối'; end if;
  if (select to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') from public.jobs where staff_id = 'cb4' and combo ->> 'k' = 'dau') <> '08:00' then raise exception 'cb4 gãy đầu ca sai'; end if;
  if (select count(distinct due_at) from public.jobs where staff_id = 'cb4' and combo ->> 'k' = 'cuoi') <> 1 then raise exception 'cb4 gãy phải 1 thẻ cuối ca'; end if;
  -- Truyền thông: Live = dòng chung tick, báo cáo = ảnh / link riêng; hạn giữa ca (cb1 07:30–15:00 → 11:15)
  if (select combo ->> 'm' || (combo ->> 'sh') from public.jobs where staff_id = 'cb1' and title = 'Live Tiktok') <> 'ticktrue' then raise exception 'live phải tick chung'; end if;
  if (select combo ->> 'm' || (combo ->> 'sh') from public.jobs where staff_id = 'cb1' and title = 'Báo cáo truyền thông') <> 'attfalse' then raise exception 'truyền thông phải ảnh/link riêng'; end if;
  if (select to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') from public.jobs where staff_id = 'cb1' and title = 'Báo cáo truyền thông') <> '11:15' then raise exception 'hạn TT giữa ca sai'; end if;
  -- chạy lại không nhân đôi
  n := (select count(*) from public.jobs where staff_id like 'cb%');
  perform public.rt_generate(d);
  if (select count(*) from public.jobs where staff_id like 'cb%') <> n then raise exception 'chạy lại bị nhân đôi'; end if;
  -- mở nộp sớm để thử nộp
  update public.jobs set start_at = null, due_at = now() + interval '1 hour' + (id % 1000) * interval '1 second' where staff_id like 'cb%' and combo is not null;
end $$;

-- ===== combo_submit =====
set role authenticated;
select set_config('request.jwt.claims', '{"email":"cb1@x.vn","role":"authenticated"}', false) \g /dev/null
do $$ declare r jsonb; id_x bigint; id_cc bigint; id_d bigint; ok boolean;
begin
  select id into id_x from public.jobs where staff_id = 'cb1' and title = 'Xuất chuyển kho';
  select id into id_cc from public.jobs where staff_id = 'cb1' and title = 'CV Cuối Ca';
  select id into id_d from public.jobs where staff_id = 'cb1' and combo ->> 'k' = 'dau';
  -- Có phát sinh mà không ảnh → lỗi
  ok := false; begin perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', id_x, 'v', 'has'))); exception when others then ok := sqlerrm like '%cần 1 ảnh%'; end;
  if not ok then raise exception 'Có phát sinh phải cần ảnh'; end if;
  -- checklist thiếu → lỗi
  ok := false; begin perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', id_cc, 'checks', jsonb_build_array(0)))); exception when others then ok := sqlerrm like 'Tick đủ%'; end;
  if not ok then raise exception 'checklist phải đủ'; end if;
  -- việc người khác → lỗi
  ok := false; begin perform public.combo_submit(jsonb_build_array(jsonb_build_object('id', (select id from public.jobs where staff_id = 'cb2' and combo ->> 'k' = 'dau')))); exception when others then ok := sqlerrm like '%không phải việc của bạn%' or sqlerrm like 'Không tìm thấy%'; end;
  if not ok then raise exception 'không được nộp việc người khác'; end if;
  r := public.combo_submit(jsonb_build_array(jsonb_build_object('id', id_x, 'v', 'none'), jsonb_build_object('id', id_cc, 'checks', jsonb_build_array(0, 1)), jsonb_build_object('id', id_d)));
  if (r ->> 'done')::int <> 3 then raise exception 'phải lưu 3 mục: %', r; end if;
end $$;
reset role;
do $$ begin
  -- dòng chung xuất kho ca S: cb1 + cb4 (gãy, có Ca 3? không — cb4 làm Ca 1–2, 5–6 → nhóm T) ; ca S chỉ cb1 → kiểm tra đầu ca: cb1, cb3, cb4 cùng nhóm S đã xong
  if (select count(*) from public.jobs where combo ->> 'k' = 'dau' and staff_id in ('cb3', 'cb4') and status = 'done' and done_staff = 'cb1') <> 2 then raise exception 'đầu ca chung phải xong cho cả ca S'; end if;
  if (select status from public.jobs where combo ->> 'k' = 'dau' and staff_id = 'cb2') <> 'todo' then raise exception 'ca tối không bị xong theo'; end if;
  if (select note || (combo ->> 'v') from public.jobs where staff_id = 'cb1' and title = 'Xuất chuyển kho') <> 'Không phát sinhnone' then raise exception 'ghi Không phát sinh sai'; end if;
  -- dòng riêng (CV cuối ca) không lan sang người khác
  if exists (select 1 from public.jobs where title = 'CV Cuối Ca' and staff_id <> 'cb1' and status = 'done' and staff_id like 'cb%') then raise exception 'dòng riêng bị lan'; end if;
end $$;
-- Bỏ lần 2: mục trễ của dòng thẻ gộp → tự đóng, không tạo "🔔 Lần 2"
do $$ declare jid bigint; begin
  select id into jid from public.jobs where staff_id = 'cb2' and combo ->> 'k' = 'dau';
  update public.jobs set due_at = now() - interval '2 hours' where id = jid;
  insert into public.agent_items(key, kind, staff_id, job_id, title) values ('late:cbtest', 'late', 'cb2', jid, 'x') on conflict (key) do update set status = 'open';
  perform public._late_auto();
  if exists (select 1 from public.jobs where src = 'late2:' || jid) then raise exception 'không được tạo Lần 2 cho thẻ gộp'; end if;
  if (select status from public.agent_items where key = 'late:cbtest') <> 'done' then raise exception 'mục trễ thẻ gộp phải đóng'; end if;
end $$;
delete from agent_items where key = 'late:cbtest';
delete from jobs where staff_id in ('cb1', 'cb2', 'cb3', 'cb4');
delete from job_templates where key like 'cbt-%';
delete from shifts where staff_id in ('cb1', 'cb2', 'cb3', 'cb4');
-- D122 ảnh tổng kết: NV Topzone chỉ thấy ảnh Topzone; chủ quản thấy cả 2
delete from day_shots where url like 'cbt-%';
insert into day_shots (d, store, url) values ((now() at time zone 'Asia/Ho_Chi_Minh')::date, 'TGDD', 'cbt-a'), ((now() at time zone 'Asia/Ho_Chi_Minh')::date, 'TOPZONE', 'cbt-b')
  on conflict (d, store) do update set url = excluded.url;
select set_config('request.jwt.claims', '{"email":"cb1@x.vn","role":"authenticated"}', false) \g /dev/null
do $$ begin
  if (select string_agg(store, ',') from public.day_shot_list(1) where url like 'cbt-%') is distinct from 'TOPZONE' then raise exception 'day_shot_list NV sai phạm vi'; end if;
end $$;
select set_config('request.jwt.claims', '{"email":"dohung712@gmail.com","role":"authenticated"}', false) \g /dev/null
do $$ begin
  if (select count(*) from public.day_shot_list(1) where url like 'cbt-%') <> 2 then raise exception 'day_shot_list chủ quản phải thấy 2'; end if;
end $$;
select set_config('request.jwt.claims', '', false) \g /dev/null
delete from day_shots where url like 'cbt-%';
select 'combo_test OK';
