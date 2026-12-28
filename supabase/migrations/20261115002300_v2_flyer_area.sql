-- D166 (28/12/2026, chủ quản duyệt làm) Tờ rơi theo khu + khách hàng từ tờ rơi + đo hiệu quả.
--  • Đợt phát có 2 kiểu: 'route' (31 tuyến / chợ như cũ) và 'area' (khu trong khảo sát MTK: mỗi người 1 phần gồm các đường riêng, không ai đi trùng; kèm được chợ).
--  • flyer_codes: mỗi khu / tuyến 1 mã dán tem lên tờ rơi. flyer_hits: khách quét tem, máy chủ tự đếm.
--  • flyer_custs: khách hàng từ tờ rơi. DỮ LIỆU CÁ NHÂN: bảng khoá hẳn, chỉ đọc qua hàm; NV chỉ thấy khách của mình, quản lý thấy hết;
--    số điện thoại chỉ lưu khi khách đồng ý; không ghi tên / số vào audit_log, tin nhắc, Telegram.
--  • flyer_plan: kế hoạch tháng lấy từ file Cơ hội (dán hoặc tải file), quản lý sửa rồi mới giao.
begin;
alter table public.flyer_campaigns add column if not exists mode text not null default 'route' check (mode in ('route', 'area'));
alter table public.flyer_campaigns add column if not exists cost_print bigint check (cost_print >= 0);   -- đồng, quản lý nhập; null = chưa nhập
alter table public.flyer_campaigns add column if not exists cost_labor bigint check (cost_labor >= 0);
alter table public.flyer_tasks add column if not exists area text not null default '';                    -- '' = tuyến kiểu cũ
alter table public.flyer_tasks add column if not exists roads jsonb not null default '[]'::jsonb;         -- [{i: mtk_survey.id, n: tên đường}] theo thứ tự đi

create table if not exists public.flyer_plan (
  month text primary key check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  total integer not null default 0 check (total >= 0), rows jsonb not null default '[]'::jsonb,
  updated_by text, updated_at timestamptz not null default now());
create table if not exists public.flyer_codes (
  code text primary key check (code ~ '^[KT][0-9]{1,3}$'), place text not null unique check (place ~ '^(a:.+|r:[0-9]+)$'), created_at timestamptz not null default now());
create table if not exists public.flyer_hits (
  id bigint generated always as identity primary key, at timestamptz not null default now(), d date not null default public.vn_today(),
  code text not null references public.flyer_codes(code) on delete cascade, dev text not null check (dev ~ '^[a-z0-9]{10,40}$'));   -- mã ngẫu nhiên trên máy khách, không phải thông tin cá nhân
create index if not exists flyer_hits_dev on public.flyer_hits (dev, at desc);
create index if not exists flyer_hits_d on public.flyer_hits (d, code);
create table if not exists public.flyer_custs (
  id bigint generated always as identity primary key,
  staff_id text references public.staff(id) on update cascade on delete set null,        -- người nhập / phụ trách; null = quản lý giữ
  campaign_id bigint references public.flyer_campaigns(id) on delete set null,
  place text not null default '',                                                          -- như flyer_codes.place; '' = không rõ khu
  is_new boolean not null,                                                                  -- khách mới (chưa từng mua ở siêu thị)
  stage text not null check (stage in ('ask', 'appt', 'bought', 'lost')),                    -- tham khảo · hẹn ghé · đã mua · thôi không mua
  via text not null check (via in ('street', 'flyer', 'call')),                             -- gặp lúc phát · cầm tờ rơi tới siêu thị · gọi / nhắn hỏi
  came_on date, back_on date, bought_on date,
  name text not null default '' check (length(name) <= 80),
  phone text not null default '' check (phone = '' or phone ~ '^0[0-9]{9,10}$'),
  phone_ok boolean not null default false,
  product text not null default '' check (length(product) <= 120), note text not null default '' check (length(note) <= 400),
  amount bigint check (amount >= 0),
  dup_of bigint references public.flyer_custs(id) on delete set null,                        -- trùng số: cùng 1 khách, không đếm 2 lần
  created_by text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (phone = '' or phone_ok), check (stage <> 'bought' or bought_on is not null));
create index if not exists flyer_custs_staff on public.flyer_custs (staff_id, back_on);
create index if not exists flyer_custs_phone on public.flyer_custs (phone) where phone <> '';
create index if not exists flyer_custs_camp on public.flyer_custs (campaign_id);
do $$ declare t text; begin foreach t in array array['flyer_plan', 'flyer_codes', 'flyer_hits', 'flyer_custs'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('grant all on public.%I to service_role', t); end loop; end $$;

-- Mã tem: K = khu, T = tuyến / chợ. Có rồi thì giữ nguyên (tem đã dán không đổi nghĩa); khu / tuyến mới thì cấp số kế tiếp.
create or replace function public._flyer_codes_sync() returns void language plpgsql security definer set search_path = '' as $$
declare r record; n int;
begin
  perform pg_advisory_xact_lock(hashtext('flyer_codes'));
  for r in select 'K' k, 'a:' || x.area p, x.s::bigint s, x.area n from (select v.area, min(coalesce(z.sort, 999)) s from public.mtk_survey v left join public.mtk_zone z on z.name = v.area group by v.area) x
           where not exists (select 1 from public.flyer_codes c where c.place = 'a:' || x.area)
           union all select 'T', 'r:' || f.id, f.sort, f.name from public.flyer_routes f where not exists (select 1 from public.flyer_codes c where c.place = 'r:' || f.id) order by 1, 3, 4 loop
    select coalesce(max(substr(c.code, 2)::int), 0) + 1 into n from public.flyer_codes c where left(c.code, 1) = r.k;
    insert into public.flyer_codes(code, place) values (r.k || n, r.p) on conflict do nothing;
  end loop;
end $$;
select public._flyer_codes_sync();

-- Đợt mới nhất đã phát ở khu / tuyến này trong 60 ngày → gắn khách vào đúng đợt
create or replace function public._flyer_camp_at(p_place text, p_d date) returns bigint language sql stable security definer set search_path = '' as $$
  select t.campaign_id from public.flyer_tasks t join public.flyer_campaigns c on c.id = t.campaign_id
  where c.start_date <= p_d and c.end_date >= p_d - 60 and ((p_place like 'a:%' and t.area = substr(p_place, 3)) or (p_place like 'r:%' and t.route_id::text = substr(p_place, 3)))
  order by c.start_date desc, c.id desc limit 1 $$;

create or replace function public.flyer_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_routes jsonb := '[]'::jsonb; v_camps jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  if v_mgr then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.sort, r.id), '[]'::jsonb) into v_routes from public.flyer_routes r;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'total_qty', c.total_qty, 'start_date', c.start_date, 'end_date', c.end_date,
      'deadline_hm', c.deadline_hm, 'created_at', c.created_at, 'go_together', c.go_together, 'mode', c.mode,
      'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'route_id', t.route_id, 'route_name', t.route_name, 'map_url', t.map_url, 'qty', t.qty,
          'due_date', t.due_date, 'due_hm', t.due_hm, 'area', t.area, 'roads', t.roads,
          'assigns', (select coalesce(jsonb_agg(jsonb_build_object('staff_id', a.staff_id, 'name', s.name, 'dept', s.dept, 'qty', a.qty, 'photos', a.photos, 'done_at', a.done_at)
                        || case when v_mgr or a.staff_id = m.staff_id then jsonb_build_object('done_qty', a.done_qty, 'result', a.result, 'time_text', a.time_text) else '{}'::jsonb end order by s.sort, s.name), '[]'::jsonb)
                      from public.flyer_assign a join public.staff s on s.id = a.staff_id where a.task_id = t.id))
        order by t.due_date, t.id), '[]'::jsonb) from public.flyer_tasks t where t.campaign_id = c.id))
      || case when v_mgr then jsonb_build_object('cost_print', c.cost_print, 'cost_labor', c.cost_labor) else '{}'::jsonb end order by c.start_date desc, c.id desc), '[]'::jsonb)
    into v_camps from public.flyer_campaigns c where c.end_date >= public.vn_today() - case when v_mgr then 120 else 30 end;
  return jsonb_build_object('routes', v_routes, 'campaigns', v_camps, 'today', public.vn_today(), 'deadline_hm', public.setting_text('FLYER_DEADLINE_HM', '20:00'));
end $$;

-- Dữ liệu thêm của màn Tờ rơi mới. NV: danh sách khu / tuyến + mã để ghi khách, đường của phần mình. QL: thêm mọi đường, người phụ trách khu, kế hoạch, lượt quét.
create or replace function public.flyer_hub() returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; o jsonb;
begin
  m := public._require_member(); v_mgr := m.role in ('owner', 'manager');
  if v_mgr then perform public._flyer_codes_sync(); end if;
  o := jsonb_build_object('mgr', v_mgr, 'today', public.vn_today(),
    'places', (select coalesce(jsonb_agg(jsonb_build_object('k', c.place, 'code', c.code, 'n', case when c.place like 'a:%' then substr(c.place, 3) else r.name end) order by left(c.code, 1), substr(c.code, 2)::int), '[]'::jsonb)
      from public.flyer_codes c left join public.flyer_routes r on c.place = 'r:' || r.id
      where r.id is not null or exists (select 1 from public.mtk_survey v where c.place = 'a:' || v.area)),
    'roads', (select coalesce(jsonb_agg(jsonb_build_object('i', v.id, 'a', v.area, 's', v.seq, 'n', v.data ->> 0, 'pay', v.data ->> 4, 'c', v.geo -> 'c', 'p', v.geo -> 'p', 'u', v.geo ->> 'u') order by v.area, v.seq nulls last, v.id), '[]'::jsonb)
      from public.mtk_survey v where v_mgr or v.id in (select (x ->> 'i')::bigint from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id
        join public.flyer_campaigns c on c.id = t.campaign_id, jsonb_array_elements(t.roads) x where a.staff_id = m.staff_id and c.end_date >= public.vn_today() - 30)));
  if v_mgr then
    o := o || jsonb_build_object(
      'owners', (select coalesce(jsonb_agg(jsonb_build_object('a', z.area, 's', z.staff_id)), '[]'::jsonb) from (select area, staff_id from public.mtk_area union select area, staff_id from public.mtk_area_extra) z),
      'plans', (select coalesce(jsonb_agg(jsonb_build_object('month', p.month, 'total', p.total, 'rows', p.rows, 'at', p.updated_at) order by p.month desc), '[]'::jsonb)
        from public.flyer_plan p where p.month >= to_char(public.vn_today() - interval '3 months', 'YYYY-MM')),
      'hits', (select coalesce(jsonb_agg(jsonb_build_object('d', h.d, 'code', h.code, 'n', h.n)), '[]'::jsonb) from (select d, code, count(*)::int n from public.flyer_hits where d >= public.vn_today() - 120 group by 1, 2) h));
  end if;
  return o;
end $$;

create or replace function public.flyer_plan_save(p_month text, p_total int, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._flyer_mgr();
  if coalesce(p_month, '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Chọn tháng của kế hoạch.'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 62 or length(p_rows::text) > 60000 then raise exception 'Kế hoạch quá dài hoặc không đúng dạng.'; end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x where coalesce(x ->> 'from', '') !~ '^\d{4}-\d\d-\d\d$' or coalesce(x ->> 'to', '') !~ '^\d{4}-\d\d-\d\d$' or x ->> 'to' < x ->> 'from'
      or coalesce((x ->> 'qty')::int, 0) < 0 or jsonb_typeof(x -> 'places') is distinct from 'array') then raise exception 'Có dòng kế hoạch sai ngày, khu hoặc số tờ.'; end if;
  insert into public.flyer_plan(month, total, rows, updated_by) values (p_month, greatest(0, coalesce(p_total, 0)), p_rows, m.email)
    on conflict (month) do update set total = excluded.total, rows = excluded.rows, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu kế hoạch');
end $$;

-- Tạo đợt từ bảng phân công quản lý đã xem / sửa. Máy chủ tự kiểm tra lại luật chia, tự lấy tên đường / tuyến / link từ CSDL (không tin tên máy khách gửi).
-- p = { name, mode, start, days, hm, total, tasks: [{ place, roads: [id], assigns: [{ s, q }] }] }
create or replace function public.flyer_campaign_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_start date := (p ->> 'start')::date; v_days int := coalesce((p ->> 'days')::int, 0); v_end date; v_mode text := p ->> 'mode'; v_total int := coalesce((p ->> 'total')::int, 0);
  v_hm text := coalesce(nullif(btrim(p ->> 'hm'), ''), public.setting_text('FLYER_DEADLINE_HM', '20:00')); t jsonb; a jsonb; v_place text; v_area text; v_camp bigint; v_task bigint; v_q int; v_sum int := 0;
  v_roads jsonb; v_ids bigint[]; v_used bigint[] := '{}'; r public.flyer_routes; v_n int := 0; v_k int; v_name text; v_url text; v_part jsonb := '{}'::jsonb; v_cnt jsonb;
begin
  m := public._flyer_mgr();
  if v_mode is null or v_mode not in ('route', 'area') then raise exception 'Chọn chia theo tuyến hay theo khu.'; end if;
  if v_start is null or v_start < public.vn_today() then raise exception 'Ngày bắt đầu không được ở quá khứ.'; end if;
  if v_days not between 1 and 7 then raise exception 'Số ngày của đợt từ 1 đến 7.'; end if;
  if v_hm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Giờ hạn không đúng (vd 20:00).'; end if;
  if v_total < 1 then raise exception 'Nhập số lượng tờ rơi cần phát.'; end if;
  if jsonb_typeof(p -> 'tasks') is distinct from 'array' or jsonb_array_length(p -> 'tasks') not between 1 and 80 then raise exception 'Chưa chia phần nào.'; end if;
  v_end := v_start + v_days - 1;
  -- mỗi người 1 phần bằng nhau (lệch tối đa 1 tờ), người còn làm việc
  if exists (select 1 from jsonb_array_elements(p -> 'tasks') x, jsonb_array_elements(x -> 'assigns') y where coalesce((y ->> 'q')::int, 0) < 1) then raise exception 'Có người được giao 0 tờ. Bớt người hoặc tăng số tờ.'; end if;
  if (select max(q) - min(q) from (select sum((y ->> 'q')::int) q from jsonb_array_elements(p -> 'tasks') x, jsonb_array_elements(x -> 'assigns') y group by y ->> 's') z) > 1 then raise exception 'Số tờ mỗi người chưa bằng nhau.'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'tasks') x, jsonb_array_elements(x -> 'assigns') y where not exists (select 1 from public.staff s where s.id = y ->> 's' and not s.hidden)) then raise exception 'Có nhân sự không còn trong danh sách.'; end if;
  insert into public.flyer_campaigns(name, total_qty, start_date, end_date, deadline_hm, created_by, go_together, mode)
    values (left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Đợt phát tờ rơi ' || to_char(v_start, 'DD/MM')), 80), v_total, v_start, v_end, v_hm, m.email,
      exists (select 1 from jsonb_array_elements(p -> 'tasks') x where jsonb_array_length(x -> 'assigns') > 1), v_mode) returning id into v_camp;
  select jsonb_object_agg(z.k, z.n) into v_cnt from (select x ->> 'place' k, count(*) n from jsonb_array_elements(p -> 'tasks') x group by 1) z;
  for t in select x from jsonb_array_elements(p -> 'tasks') x loop
    v_place := t ->> 'place'; v_k := jsonb_array_length(t -> 'assigns'); v_roads := '[]'::jsonb; v_area := ''; r := null;
    if v_k < 1 or v_k <> (select count(distinct y ->> 's') from jsonb_array_elements(t -> 'assigns') y) then raise exception 'Có phần chưa có người hoặc trùng người.'; end if;
    select sum((y ->> 'q')::int) into v_q from jsonb_array_elements(t -> 'assigns') y;
    if v_place like 'a:%' then
      v_area := substr(v_place, 3);
      if v_k <> 1 then raise exception 'Chia theo khu: mỗi phần đúng 1 người.'; end if;
      select array_agg(x::bigint) into v_ids from jsonb_array_elements_text(t -> 'roads') x;
      if v_ids is null then raise exception 'Khu %: có phần chưa có đường nào.', v_area; end if;
      if v_ids && v_used or cardinality(v_ids) <> (select count(distinct i) from unnest(v_ids) i) then raise exception 'Khu %: có đường bị giao cho 2 người.', v_area; end if;
      v_used := v_used || v_ids;
      select jsonb_agg(jsonb_build_object('i', v.id, 'n', v.data ->> 0) order by o.ord), (array_agg(v.geo ->> 'u' order by o.ord))[1] into v_roads, v_url
        from unnest(v_ids) with ordinality o(id, ord) join public.mtk_survey v on v.id = o.id and v.area = v_area;
      if coalesce(jsonb_array_length(v_roads), 0) <> cardinality(v_ids) then raise exception 'Khu %: có đường không thuộc khu này. Tải lại trang rồi chia lại.', v_area; end if;
      v_part := jsonb_set(v_part, array[v_place], to_jsonb(coalesce((v_part ->> v_place)::int, 0) + 1));
      v_name := v_area || case when (v_cnt ->> v_place)::int > 1 then ' · phần ' || (v_part ->> v_place) || '/' || (v_cnt ->> v_place) else '' end || ' · ' || cardinality(v_ids) || ' đường';
    else
      select * into r from public.flyer_routes f where 'r:' || f.id = v_place;
      if r.id is null then raise exception 'Có tuyến không còn trong danh mục.'; end if;
      if v_place = any(select jsonb_object_keys(v_part)) then raise exception 'Tuyến % bị ghi 2 lần.', r.name; end if;
      v_part := v_part || jsonb_build_object(v_place, 1); v_name := r.name; v_url := r.map_url;
      if v_k > 1 and btrim(r.name) !~ '^[Cc]h(ợ|Ợ)\s' then raise exception 'Tuyến % chỉ 1 người. Chỉ tuyến Chợ mới nhiều người.', r.name; end if;
      if v_k > 4 then raise exception 'Tối đa 4 người cho một chợ.'; end if;
      update public.flyer_routes set last_used = v_end where id = r.id;
    end if;
    insert into public.flyer_tasks(campaign_id, route_id, route_name, map_url, qty, due_date, due_hm, area, roads) values (v_camp, r.id, v_name, coalesce(v_url, ''), v_q, v_end, v_hm, v_area, v_roads) returning id into v_task;
    for a in select y from jsonb_array_elements(t -> 'assigns') y loop insert into public.flyer_assign(task_id, staff_id, qty) values (v_task, a ->> 's', (a ->> 'q')::int); end loop;
    v_sum := v_sum + v_q; v_n := v_n + 1;
  end loop;
  if v_sum <> v_total then raise exception 'Tổng các phần là % tờ, khác % tờ cần phát.', v_sum, v_total; end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_CAMPAIGN_SAVE', v_camp::text, jsonb_build_object('qty', v_total, 'tasks', v_n, 'days', v_days, 'mode', v_mode));
  return jsonb_build_object('status', 'success', 'campaign_id', v_camp, 'message', format('Đã tạo đợt %s tờ, %s phần, hạn chung %s %s', v_total, v_n, to_char(v_end, 'DD/MM'), v_hm));
end $$;

create or replace function public.flyer_cost_save(p_id bigint, p_print bigint, p_labor bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._flyer_mgr();
  if p_print < 0 or p_labor < 0 then raise exception 'Chi phí không được âm.'; end if;
  update public.flyer_campaigns set cost_print = p_print, cost_labor = p_labor where id = p_id;
  if not found then raise exception 'Không tìm thấy đợt.'; end if;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu chi phí');
end $$;

-- Khách từ tờ rơi: NV chỉ nhận khách của mình; quản lý nhận hết. 400 ngày gần nhất.
create or replace function public.flyer_cust_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean;
begin
  m := public._require_member(); v_mgr := m.role in ('owner', 'manager');
  if not v_mgr and m.staff_id is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(to_jsonb(c) - 'created_by' || jsonb_build_object('staff', s.name) order by c.id desc), '[]'::jsonb)
    from public.flyer_custs c left join public.staff s on s.id = c.staff_id where (v_mgr or c.staff_id = m.staff_id) and c.created_at > now() - interval '400 days');
end $$;

-- Thêm / sửa 1 khách. Trùng số điện thoại: lần đầu trả { status: 'dup' } và KHÔNG ghi; p.force = true thì ghi và nối vào khách cũ (tính là 1 người).
create or replace function public.flyer_cust_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_id bigint := (p ->> 'id')::bigint; o public.flyer_custs; d public.flyer_custs; c public.flyer_custs; v_t date := public.vn_today(); v_ph text := regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g');
begin
  m := public._require_member(); v_mgr := m.role in ('owner', 'manager');
  if not v_mgr then
    if m.staff_id is null then raise exception 'Tài khoản chưa gắn mã nhân viên.'; end if;
    perform public._member_for_staff(m.staff_id);
  end if;
  if v_id is not null then
    select * into o from public.flyer_custs x where x.id = v_id for update;
    if o.id is null or (not v_mgr and o.staff_id is distinct from m.staff_id) then raise exception 'Không tìm thấy khách này trong danh sách của bạn.'; end if;
  end if;
  c.staff_id := case when v_mgr then nullif(p ->> 'staff_id', '') else m.staff_id end;
  if c.staff_id is not null and not exists (select 1 from public.staff s where s.id = c.staff_id) then raise exception 'Không có nhân viên này.'; end if;
  c.stage := p ->> 'stage'; c.via := p ->> 'via'; c.is_new := (p ->> 'is_new')::boolean; c.place := coalesce(p ->> 'place', '');
  if c.is_new is null then raise exception 'Chọn khách mới hay khách cũ.'; end if;
  if c.stage is null or c.stage not in ('ask', 'appt', 'bought', 'lost') then raise exception 'Chọn tình trạng của khách.'; end if;
  if c.via is null or c.via not in ('street', 'flyer', 'call') then raise exception 'Chọn khách biết siêu thị từ đâu.'; end if;
  if c.place <> '' and not exists (select 1 from public.flyer_codes k where k.place = c.place) then raise exception 'Khu / mã tờ rơi không đúng.'; end if;
  if left(v_ph, 2) = '84' and length(v_ph) in (11, 12) then v_ph := '0' || substr(v_ph, 3); end if;
  if v_ph <> '' and v_ph !~ '^0[0-9]{9,10}$' then raise exception 'Số điện thoại chưa đúng (10 số, bắt đầu bằng 0).'; end if;
  c.phone_ok := v_ph <> '' and coalesce((p ->> 'phone_ok')::boolean, false);
  if v_ph <> '' and not c.phone_ok then raise exception 'Chỉ lưu số điện thoại khi khách đã đồng ý.'; end if;
  c.name := left(btrim(coalesce(p ->> 'name', '')), 80); c.product := left(btrim(coalesce(p ->> 'product', '')), 120); c.note := left(btrim(coalesce(p ->> 'note', '')), 400);
  if c.stage = 'appt' and c.name = '' and v_ph = '' then raise exception 'Khách hẹn ghé: ghi tên hoặc số điện thoại để nhận ra khách.'; end if;
  c.back_on := case when c.stage in ('ask', 'appt') then (p ->> 'back_on')::date end;
  if c.back_on is not null and c.back_on > v_t + 180 then raise exception 'Ngày hẹn gọi lại quá xa.'; end if;
  c.came_on := coalesce((p ->> 'came_on')::date, case when c.via = 'flyer' or c.stage = 'bought' then coalesce(o.came_on, v_t) end);
  c.bought_on := case when c.stage = 'bought' then coalesce((p ->> 'bought_on')::date, o.bought_on, v_t) end;
  c.amount := case when c.stage = 'bought' then (p ->> 'amount')::bigint end;
  if c.came_on > v_t or c.bought_on > v_t then raise exception 'Ngày khách tới / mua không được ở tương lai.'; end if;
  if c.amount < 0 or c.amount > 2000000000 then raise exception 'Số tiền chưa đúng.'; end if;
  c.dup_of := o.dup_of;
  if v_ph = '' then c.dup_of := null;
  elsif v_ph is distinct from o.phone then
    c.dup_of := null; perform pg_advisory_xact_lock(hashtext('flcust' || v_ph));
    select * into d from public.flyer_custs x where x.phone = v_ph and x.id is distinct from v_id and x.dup_of is null order by x.id limit 1;
    if d.id is not null then
      if not coalesce((p ->> 'force')::boolean, false) then   -- NV không được biết ai đang giữ khách
        return jsonb_build_object('status', 'dup', 'on', (d.created_at at time zone 'Asia/Ho_Chi_Minh')::date) || case when v_mgr or d.staff_id = m.staff_id
          then jsonb_build_object('id', d.id, 'name', d.name, 'staff', (select s.name from public.staff s where s.id = d.staff_id)) else '{}'::jsonb end;
      end if;
      c.dup_of := d.id;
    end if;
  end if;
  c.campaign_id := case when c.place = '' then null when o.id is not null and o.place = c.place then o.campaign_id else public._flyer_camp_at(c.place, coalesce((o.created_at at time zone 'Asia/Ho_Chi_Minh')::date, v_t)) end;
  if v_id is null then
    insert into public.flyer_custs(staff_id, campaign_id, place, is_new, stage, via, came_on, back_on, bought_on, name, phone, phone_ok, product, note, amount, dup_of, created_by)
      values (c.staff_id, c.campaign_id, c.place, c.is_new, c.stage, c.via, c.came_on, c.back_on, c.bought_on, c.name, v_ph, c.phone_ok, c.product, c.note, c.amount, c.dup_of, m.email) returning id into v_id;
  else
    update public.flyer_custs set staff_id = c.staff_id, campaign_id = c.campaign_id, place = c.place, is_new = c.is_new, stage = c.stage, via = c.via, came_on = c.came_on, back_on = c.back_on, bought_on = c.bought_on,
      name = c.name, phone = v_ph, phone_ok = c.phone_ok, product = c.product, note = c.note, amount = c.amount, dup_of = c.dup_of, updated_at = now() where id = v_id;
  end if;
  return jsonb_build_object('status', 'success', 'id', v_id, 'message', 'Đã lưu khách');
end $$;

-- NV xoá khách mình nhập trong ngày (nhập nhầm); quản lý xoá bất kỳ (khách yêu cầu xoá thông tin)
create or replace function public.flyer_cust_delete(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.flyer_custs; v_next bigint;
begin
  m := public._require_member();
  select * into c from public.flyer_custs x where x.id = p_id for update;
  if c.id is null or (m.role not in ('owner', 'manager') and c.staff_id is distinct from m.staff_id) then raise exception 'Không tìm thấy khách này trong danh sách của bạn.'; end if;
  if m.role not in ('owner', 'manager') and (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date <> public.vn_today() then raise exception 'Chỉ xoá được khách nhập trong hôm nay. Khách cũ thì nhờ quản lý xoá.'; end if;
  select min(id) into v_next from public.flyer_custs where dup_of = p_id;   -- xoá khách gốc: dòng trùng cũ nhất lên thay, vẫn tính 1 người
  update public.flyer_custs set dup_of = case when id = v_next then null else v_next end where dup_of = p_id;
  delete from public.flyer_custs where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_CUST_DELETE', p_id::text, '{}'::jsonb);
  return jsonb_build_object('status', 'success', 'message', 'Đã xoá khách');
end $$;

-- Xoá tên, số, ghi chú của khách cũ (giữ số đếm cho báo cáo)
create or replace function public.flyer_cust_purge(p_before date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; n int;
begin
  m := public._flyer_mgr();
  if p_before is null or p_before > public.vn_today() - 30 then raise exception 'Chỉ xoá thông tin khách cũ hơn 30 ngày.'; end if;
  update public.flyer_custs set name = '', phone = '', phone_ok = false, note = '', back_on = null, updated_at = now()
    where updated_at < (p_before::timestamp at time zone 'Asia/Ho_Chi_Minh') and (name <> '' or phone <> '' or note <> '');
  get diagnostics n = row_count;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_CUST_PURGE', p_before::text, jsonb_build_object('n', n));
  return jsonb_build_object('status', 'success', 'n', n, 'message', format('Đã xoá tên và số điện thoại của %s khách', n));
end $$;

-- Khách quét tem trên tờ rơi (Edge Function flyer gọi). Mã lạ, máy đã quét mã này trong 30 ngày, quá 300 lượt / mã / ngày: bỏ qua, không báo lỗi.
create or replace function public.flyer_hit(p_code text, p_dev text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_dev is null or p_dev !~ '^[a-z0-9]{10,40}$' or not exists (select 1 from public.flyer_codes c where c.code = p_code) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('flhit' || p_dev));
  if exists (select 1 from public.flyer_hits h where h.dev = p_dev and h.code = p_code and h.at > now() - interval '30 days') then return false; end if;
  if (select count(*) from public.flyer_hits h where h.code = p_code and h.d = public.vn_today()) >= 300 then return false; end if;
  insert into public.flyer_hits(code, dev) values (p_code, p_dev); return true;
end $$;

-- Đổi người của 1 phần (bản 0880 + chặn nhiều người trong 1 phần của khu)
create or replace function public.flyer_task_assign(p_task bigint, p_staff text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t public.flyer_tasks; v_n int; v_i int := 0; v_sid text; v_list text[];
begin
  m := public._flyer_mgr();
  select * into t from public.flyer_tasks where id = p_task;
  if t.id is null then raise exception 'Không tìm thấy tuyến trong đợt.'; end if;
  select array_agg(distinct x) into v_list from unnest(coalesce(p_staff, '{}')) x where exists (select 1 from public.staff s where s.id = x and not s.hidden);
  v_n := coalesce(array_length(v_list, 1), 0);
  if v_n < 1 then raise exception 'Chọn ít nhất 1 nhân sự.'; end if;
  if v_n > 4 then raise exception 'Tối đa 4 nhân sự cho một tuyến.'; end if;
  if t.area <> '' and v_n > 1 then raise exception 'Mỗi phần của khu chỉ 1 người. Muốn thêm người thì tạo đợt mới và chọn thêm người cho khu.'; end if;
  delete from public.flyer_assign where task_id = p_task and not (staff_id = any(v_list));
  foreach v_sid in array v_list loop
    v_i := v_i + 1;
    insert into public.flyer_assign(task_id, staff_id, qty) values (p_task, v_sid, case when v_i <= t.qty % v_n then ceil(t.qty::numeric / v_n)::int else floor(t.qty::numeric / v_n)::int end)
    on conflict (task_id, staff_id) do update set qty = excluded.qty;
  end loop;
  update public.flyer_tasks set notified_at = null where id = p_task and notified_at is not null and due_date >= public.vn_today();
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_ASSIGN', p_task::text, jsonb_build_object('staff', v_list));
  return jsonb_build_object('status', 'success', 'message', format('Đã cập nhật %s nhân sự cho %s', v_n, t.route_name));
end $$;

-- Việc tờ rơi của 1 NV (bản 1730 + hẹn gọi lại khách)
create or replace function public.flyer_todo(p_staff text, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; d date := coalesce(p_date, public.vn_today()); o jsonb := '[]'::jsonb; v_s text; v_due boolean;
begin
  m := public._member_for_staff(p_staff);
  select string_agg(t.route_name || ' (' || to_char(t.due_date, 'DD/MM') || ')', ' · ' order by t.due_date) into v_s from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id
    where a.staff_id = p_staff and a.done_at is null and t.due_date < d and t.due_date >= d - 14;
  if v_s is not null then o := o || jsonb_build_object('k', 'fl_over', 'icon', '📄', 'lv', 'bad', 't', 'Tờ rơi quá hạn chưa báo cáo', 'd', left(v_s, 160), 'go', 'cv:flyer'); end if;
  select string_agg(t.route_name || ' · ' || a.qty || ' tờ · hạn ' || case when t.due_date = d then 'hôm nay ' else to_char(t.due_date, 'DD/MM') || ' ' end || t.due_hm, ' | ' order by t.due_date, t.due_hm),
      bool_or(t.due_date = d)
    into v_s, v_due from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id join public.flyer_campaigns c on c.id = t.campaign_id
    where a.staff_id = p_staff and a.done_at is null and c.start_date <= d and t.due_date >= d;
  if v_s is not null then o := o || jsonb_build_object('k', 'fl_today', 'icon', '📄', 'lv', case when v_due then 'warn' else 'info' end,
    't', case when v_due then 'Hôm nay hết hạn phát tờ rơi' else 'Đang có đợt phát tờ rơi' end, 'd', left(v_s, 160), 'go', 'cv:flyer'); end if;
  select string_agg('từ ' || to_char(c.start_date, 'DD/MM') || ' ' || t.route_name || ' · ' || a.qty || ' tờ · hạn ' || to_char(t.due_date, 'DD/MM'), ' | ' order by c.start_date, t.id)
    into v_s from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id join public.flyer_campaigns c on c.id = t.campaign_id
    where a.staff_id = p_staff and a.done_at is null and c.start_date between d + 1 and d + 7;
  if v_s is not null then o := o || jsonb_build_object('k', 'fl_next', 'icon', '📄', 'lv', 'info', 't', 'Sắp phát tờ rơi', 'd', left(v_s, 160), 'go', 'cv:flyer'); end if;
  -- khách hẹn gọi lại: CHỈ ghi số lượng, không tên / số điện thoại (dòng này có thể vào ảnh báo cáo gửi nhóm)
  select count(*) || ' khách' || case when count(*) filter (where u.back_on < d) > 0 then ' (quá hẹn ' || count(*) filter (where u.back_on < d) || ')' else '' end, bool_or(u.back_on < d)
    into v_s, v_due from public.flyer_custs u where u.staff_id = p_staff and u.back_on <= d and u.stage in ('ask', 'appt');
  if v_due is not null then o := o || jsonb_build_object('k', 'fl_call', 'icon', '📞', 'lv', case when v_due then 'bad' else 'warn' end, 't', 'Hẹn gọi lại khách tờ rơi', 'd', v_s, 'go', 'cv:flyer'); end if;
  return o;
end $$;

-- Khoá "Công việc" (D154) chặn cả phần ghi khách
create or replace function public._lock_area(p_fn text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_fn in ('job_submit', 'job_receive', 'combo_submit', 'agent_request', 'task_ack', 'todo_list', 'flyer_todo', 'clean_gate', 'clean_register', 'clean_report', 'zone_check',
                  'tiktok_submit', 'flyer_report', 'flyer_detail_save', 'rs_register', 'rs_report', 'mtk_survey_save', 'mtk_log_save', 'mtk_field_save', 'mtk_extra_save',
                  'day_commit_save', 'commit_save', 'commit_target', 'commit_request', 'greview_claim', 'flyer_cust_list', 'flyer_cust_save', 'flyer_cust_delete') then 'jobs'
    when p_fn in ('submit_daily_report', 'preview_daily_report', 'save_revenue', 'save_media', 'cum_submit', 'day_commit_report', 'commit_report', 'pg_report_save',
                  'save_rating', 'delete_rating', 'delete_report_day', 'day_note_get', 'day_note_save', 'day_sum') then 'input'
    when p_fn in ('score_board', 'leaderboard', 'staff_board', 'staff_sheet', 'streak_board', 'commit_board', 'search_all', 'search_q') then 'view'
    when p_fn in ('busy_register', 'busy_set', 'busy_delete', 'busy_bcnb', 'shift_fix', 'pg_week_save') then 'shift'
  end;
$$;

revoke execute on function public._flyer_codes_sync(), public._flyer_camp_at(text, date) from public, anon, authenticated;
revoke execute on function public.flyer_hit(text, text) from public, anon, authenticated;
grant execute on function public.flyer_hit(text, text) to service_role;
revoke execute on function public.flyer_hub(), public.flyer_plan_save(text, int, jsonb), public.flyer_campaign_save(jsonb), public.flyer_cost_save(bigint, bigint, bigint), public.flyer_cust_list(), public.flyer_cust_save(jsonb), public.flyer_cust_delete(bigint), public.flyer_cust_purge(date) from public, anon;
grant execute on function public.flyer_hub(), public.flyer_plan_save(text, int, jsonb), public.flyer_campaign_save(jsonb), public.flyer_cost_save(bigint, bigint, bigint), public.flyer_cust_list(), public.flyer_cust_save(jsonb), public.flyer_cust_delete(bigint), public.flyer_cust_purge(date) to authenticated;
commit;
