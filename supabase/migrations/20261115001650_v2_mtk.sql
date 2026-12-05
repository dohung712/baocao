-- D79 📣 Truyền thông (kế hoạch hành động MTK theo cụm dân cư): mỗi NV phụ trách 1 khu vực; ghi phát tờ rơi / chạy loa / truyền thông MXH / treo phướn;
-- NV ghi kết quả, QL đánh giá (điểm tốt / cần cải thiện) theo tuần; QL copy bảng đúng mẫu gửi cấp trên.
create table if not exists public.mtk_area (
  staff_id text primary key references public.staff(id) on update cascade on delete cascade,
  area text not null,
  updated_by text,
  updated_at timestamptz not null default now()
);
create table if not exists public.mtk_log (
  id bigint generated always as identity primary key,
  staff_id text not null references public.staff(id) on update cascade on delete cascade,
  kind text not null check (kind in ('flyer', 'loa', 'mxh', 'phuon')),
  d date not null,
  place text not null default '',      -- địa điểm / tuyến phát · địa điểm loa · kênh MXH · tuyến treo
  time_text text not null default '',  -- thời gian phát / chạy / đăng / treo
  qty integer check (qty is null or qty >= 0),  -- số tờ rơi / số phướn
  info text not null default '',       -- nhân sự tham gia (loa) · nội dung (MXH)
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mtk_log_d_idx on public.mtk_log(d);
create table if not exists public.mtk_week (
  staff_id text not null references public.staff(id) on update cascade on delete cascade,
  week date not null,                  -- thứ 2 đầu tuần
  result text not null default '',     -- NV ghi
  note text not null default '',       -- NV ghi
  good text not null default '',       -- QL đánh giá
  improve text not null default '',    -- QL đánh giá
  result_by text,
  eval_by text,
  updated_at timestamptz not null default now(),
  primary key (staff_id, week)
);
alter table public.mtk_area enable row level security;
alter table public.mtk_log enable row level security;
alter table public.mtk_week enable row level security;
revoke all on public.mtk_area, public.mtk_log, public.mtk_week from anon, authenticated;

alter table public.flyer_assign add column if not exists time_text text not null default '';
alter table public.flyer_assign add column if not exists done_qty integer check (done_qty is null or done_qty >= 0);
alter table public.flyer_assign add column if not exists result text not null default '';

-- Dữ liệu màn Truyền thông: NV chỉ thấy phần của mình, QL / chủ sở hữu thấy tất cả
create or replace function public.mtk_board(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_me text; v_staff jsonb; v_fl jsonb; v_logs jsonb; v_weeks jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  v_me := m.staff_id;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then raise exception 'Khoảng ngày không hợp lệ.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'dept', s.dept, 'area', coalesce(a.area, '')) order by s.sort, s.name), '[]'::jsonb) into v_staff
    from public.staff s left join public.mtk_area a on a.staff_id = s.id where not s.hidden and (v_mgr or s.id = v_me);
  select coalesce(jsonb_agg(jsonb_build_object('task_id', t.id, 'staff_id', a.staff_id, 'd', t.due_date, 'route', t.route_name, 'plan_qty', a.qty,
      'done_qty', a.done_qty, 'time_text', a.time_text, 'result', a.result, 'done_at', a.done_at) order by t.due_date, t.id), '[]'::jsonb) into v_fl
    from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id join public.staff s on s.id = a.staff_id
    where not s.hidden and t.due_date between p_from and p_to and (v_mgr or a.staff_id = v_me);
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'staff_id', l.staff_id, 'kind', l.kind, 'd', l.d, 'place', l.place, 'time_text', l.time_text, 'qty', l.qty, 'info', l.info)
      order by l.d, l.id), '[]'::jsonb) into v_logs
    from public.mtk_log l join public.staff s on s.id = l.staff_id where not s.hidden and l.d between p_from and p_to and (v_mgr or l.staff_id = v_me);
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', w.staff_id, 'week', w.week, 'result', w.result, 'note', w.note, 'good', w.good, 'improve', w.improve) order by w.week), '[]'::jsonb) into v_weeks
    from public.mtk_week w join public.staff s on s.id = w.staff_id
    where not s.hidden and w.week between date_trunc('week', p_from)::date and p_to and (v_mgr or w.staff_id = v_me);
  return jsonb_build_object('mgr', v_mgr, 'staff', v_staff, 'flyers', v_fl, 'logs', v_logs, 'weeks', v_weeks, 'today', public.vn_today());
end $$;

-- QL giao khu vực phụ trách truyền thông cho từng NV (để trống = bỏ giao)
create or replace function public.mtk_area_save(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r jsonb; v_id text; v_area text; v_n int := 0;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý / chủ sở hữu được giao khu vực.'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_id := r ->> 'staff_id'; v_area := left(btrim(coalesce(r ->> 'area', '')), 120);
    if not exists (select 1 from public.staff s where s.id = v_id and not s.hidden) then raise exception 'Không tìm thấy nhân viên.'; end if;
    if v_area = '' then
      delete from public.mtk_area where staff_id = v_id;
    else
      insert into public.mtk_area(staff_id, area, updated_by) values (v_id, v_area, m.email)
      on conflict (staff_id) do update set area = excluded.area, updated_by = excluded.updated_by, updated_at = now();
    end if;
    v_n := v_n + 1;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_AREA', v_n::text, p_items);
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu khu vực phụ trách');
end $$;

create or replace function public.mtk_log_save(p_id bigint, p_staff text, p_kind text, p_d date, p_place text, p_time text, p_qty int, p_info text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; o public.mtk_log; v_id bigint;
  v_place text := left(btrim(coalesce(p_place, '')), 300); v_time text := left(btrim(coalesce(p_time, '')), 60); v_info text := left(btrim(coalesce(p_info, '')), 600);
begin
  m := public._member_for_staff(p_staff);
  v_mgr := m.role in ('owner', 'manager');
  if p_kind not in ('flyer', 'loa', 'mxh', 'phuon') then raise exception 'Loại hoạt động không đúng.'; end if;
  if p_d is null then raise exception 'Chọn ngày.'; end if;
  if not v_mgr and (p_d < public.vn_today() - 35 or p_d > public.vn_today() + 14) then raise exception 'Chỉ ghi được hoạt động trong 35 ngày qua và 14 ngày tới.'; end if;
  if v_place = '' then raise exception 'Nhập địa điểm / tuyến / kênh.'; end if;
  if v_time = '' then raise exception 'Nhập thời gian.'; end if;
  if p_kind in ('flyer', 'phuon') and coalesce(p_qty, 0) < 1 then raise exception 'Nhập số lượng lớn hơn 0.'; end if;
  if p_kind = 'mxh' and v_info = '' then raise exception 'Nhập nội dung đăng.'; end if;
  if p_kind = 'loa' and v_info = '' then raise exception 'Nhập nhân sự tham gia.'; end if;
  if p_id is null then
    insert into public.mtk_log(staff_id, kind, d, place, time_text, qty, info, created_by)
      values (p_staff, p_kind, p_d, v_place, v_time, case when p_kind in ('flyer', 'phuon') then p_qty end, v_info, m.email) returning id into v_id;
  else
    select * into o from public.mtk_log where id = p_id;
    if o.id is null or o.staff_id <> p_staff then raise exception 'Không tìm thấy hoạt động.'; end if;
    update public.mtk_log set kind = p_kind, d = p_d, place = v_place, time_text = v_time, qty = case when p_kind in ('flyer', 'phuon') then p_qty end, info = v_info, updated_at = now() where id = p_id;
    v_id := p_id;
  end if;
  return jsonb_build_object('status', 'success', 'id', v_id, 'message', 'Đã lưu hoạt động truyền thông');
end $$;

create or replace function public.mtk_log_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.mtk_log;
begin
  m := public._require_member();
  select * into o from public.mtk_log where id = p_id;
  if o.id is null then raise exception 'Không tìm thấy hoạt động.'; end if;
  m := public._member_for_staff(o.staff_id);
  delete from public.mtk_log where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_DELETE', p_id::text, to_jsonb(o));
  return jsonb_build_object('status', 'success', 'message', 'Đã xoá hoạt động');
end $$;

-- NV ghi kết quả đạt được + ghi chú của tuần
create or replace function public.mtk_result_save(p_staff text, p_week date, p_result text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_w date := date_trunc('week', p_week)::date;
begin
  m := public._member_for_staff(p_staff);
  if p_week is null then raise exception 'Thiếu tuần báo cáo.'; end if;
  if m.role not in ('owner', 'manager') and v_w < date_trunc('week', public.vn_today())::date - 35 then raise exception 'Tuần này đã quá cũ, nhờ quản lý ghi hộ.'; end if;
  insert into public.mtk_week(staff_id, week, result, note, result_by) values (p_staff, v_w, left(btrim(coalesce(p_result, '')), 1000), left(btrim(coalesce(p_note, '')), 600), m.email)
  on conflict (staff_id, week) do update set result = excluded.result, note = excluded.note, result_by = excluded.result_by, updated_at = now();
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu kết quả tuần');
end $$;

-- QL đánh giá: điểm tốt / cần cải thiện
create or replace function public.mtk_eval_save(p_staff text, p_week date, p_good text, p_improve text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_w date := date_trunc('week', p_week)::date;
begin
  m := public._member_for_staff(p_staff);
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý / chủ sở hữu được đánh giá.'; end if;
  if p_week is null then raise exception 'Thiếu tuần báo cáo.'; end if;
  insert into public.mtk_week(staff_id, week, good, improve, eval_by) values (p_staff, v_w, left(btrim(coalesce(p_good, '')), 1000), left(btrim(coalesce(p_improve, '')), 1000), m.email)
  on conflict (staff_id, week) do update set good = excluded.good, improve = excluded.improve, eval_by = excluded.eval_by, updated_at = now();
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu đánh giá');
end $$;

-- Người phát tờ rơi bổ sung khung giờ / số tờ thực phát / kết quả cho tuyến được giao
create or replace function public.flyer_detail_save(p_task bigint, p_staff text, p_time text, p_qty int, p_result text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._member_for_staff(p_staff);
  if btrim(coalesce(p_time, '')) = '' then raise exception 'Nhập khung giờ phát.'; end if;
  if p_qty is not null and p_qty < 0 then raise exception 'Số tờ không được âm.'; end if;
  update public.flyer_assign set time_text = left(btrim(p_time), 60), done_qty = p_qty, result = left(btrim(coalesce(p_result, '')), 600) where task_id = p_task and staff_id = p_staff;
  if not found then raise exception 'Bạn không được phân công tuyến này.'; end if;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu thông tin phát tờ rơi');
end $$;

revoke execute on function public.mtk_board(date, date), public.mtk_area_save(jsonb), public.mtk_log_save(bigint, text, text, date, text, text, int, text),
  public.mtk_log_delete(bigint), public.mtk_result_save(text, date, text, text), public.mtk_eval_save(text, date, text, text),
  public.flyer_detail_save(bigint, text, text, int, text) from public, anon;
grant execute on function public.mtk_board(date, date), public.mtk_area_save(jsonb), public.mtk_log_save(bigint, text, text, date, text, text, int, text),
  public.mtk_log_delete(bigint), public.mtk_result_save(text, date, text, text), public.mtk_eval_save(text, date, text, text),
  public.flyer_detail_save(bigint, text, text, int, text) to authenticated;
