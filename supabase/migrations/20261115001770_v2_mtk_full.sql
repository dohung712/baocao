-- D85 Khảo sát: xác nhận "đã đủ tuyến đường trong khu chưa" (thiếu thì NV bổ sung) + rà chợ, khu công nghiệp, điểm đông người.
create table if not exists public.mtk_zone_check (
  area_key text primary key,                             -- lower(tên khu)
  area text not null,
  roads_at timestamptz, roads_by text,                   -- xác nhận đủ tuyến
  roads_flag text not null default '',                   -- QL trả lại
  places jsonb not null default '["","",""]'::jsonb,     -- chợ · khu công nghiệp / cụm công ty · điểm đông người khác
  places_at timestamptz, places_by text
);
alter table public.mtk_zone_check enable row level security;
revoke all on public.mtk_zone_check from anon, authenticated;

-- Gợi ý lấy từ bản đồ mở (chưa xác nhận, NV kiểm tra lại)
insert into public.mtk_zone_check(area_key, area, places)
select lower(v.area), v.area, jsonb_build_array(v.cho, v.kcn, v.khac) from (values
  ('Phan Đăng Lưu - 30/4', '', '', E'Bệnh viện ĐKQT Vinmec Đà Nẵng\nBệnh viện Mắt Đà Nẵng (68 Phan Đăng Lưu)\nThuế TP Đà Nẵng (190 Phan Đăng Lưu)\nUBND phường Hòa Cường (388 Núi Thành)\nSiêu thị D Mart'),
  ('Xô Viết Nghệ Tĩnh - Phan Đăng Lưu', '', '', ''),
  ('Tiểu La - 30/4', 'Chợ Nguyễn Tri Phương (đường Nguyễn Quang Bích)', '', ''),
  ('Trưng Nữ Vương - Nguyễn Hữu Thọ', '', '', E'Đài Khí tượng Thủy văn Trung Bộ (660 Trưng Nữ Vương)\nĐảng ủy phường Hải Châu (28 Nguyễn Khoái)'),
  ('Xô Viết Nghệ Tĩnh - NHT - CMT8', '', '', E'Bệnh viện Đa khoa Tâm Trí (64 Cách Mạng Tháng 8)\nBảo hiểm xã hội TP (43 Xô Viết Nghệ Tĩnh)\nSở Tư pháp (47 Xô Viết Nghệ Tĩnh)\nChi cục Hải quan (65-67 Xô Viết Nghệ Tĩnh)'),
  ('Thăng Long - Lê Thanh Nghị - XVNT', 'Chợ đầu mối Hòa Cường (65 Lê Nổ)', '', E'Trường Cao đẳng GTVT Trung ương V (3 Quy Mỹ)\nThi hành án dân sự TP (674 Núi Thành)'),
  ('Lê Đại Hành - Cách Mạng Tháng 8', '', '', 'Sở Công Thương (133 Ông Ích Đường)'),
  ('30/4 - Tiểu La', 'Chợ Hòa Cường (đường Lê Thanh Nghị)', '', ''),
  ('Tiểu La - Duy Tân', '', '', ''),
  ('Đối diện siêu thị', '', '', '')
) v(area, cho, kcn, khac)
on conflict (area_key) do nothing;

-- Còn thiếu của 1 NV: tuyến chưa đếm, khu chưa rà công ty / chợ / trường / quán, khu chưa xác nhận đủ tuyến
drop function if exists public._mtk_missing(text);
create function public._mtk_missing(p_staff text, out n_road int, out n_info int, out n_full int, out areas text)
language sql stable security definer set search_path = '' as $$
  with mine as (select public._mtk_mine(p_staff) a),
  r as (select s.* from public.mtk_survey s, mine where lower(s.area) = any(mine.a)),
  f as (select distinct on (lower(area)) area, info_at from r order by lower(area), id),
  z as (select f.area, f.info_at, c.places_at, c.roads_at from f left join public.mtk_zone_check c on c.area_key = lower(f.area))
  select (select count(*) from r where checked_at is null)::int, (select count(*) from z where info_at is null or places_at is null)::int,
    (select count(*) from z where roads_at is null)::int, (select string_agg(area, ' + ' order by area) from z)
$$;

drop function if exists public._mtk_job_text(int, int, text);
create function public._mtk_job_text(p_road int, p_info int, p_full int, p_areas text) returns text
language sql immutable set search_path = '' as $$
  select '📍 ' || coalesce(p_areas, '') || E'\n' || case when p_full > 0 then '• Còn ' || p_full || ' khu chưa xác nhận đã đủ tuyến đường' || E'\n' else '' end
    || case when p_road > 0 then '• Còn ' || p_road || ' tuyến chưa nhập số đếm' || E'\n' else '' end
    || case when p_info > 0 then '• Còn ' || p_info || ' khu chưa rà công ty / khu công nghiệp / chợ / trường / quán' || E'\n' else '' end
    || '📝 Mở trang khảo sát: https://dohung712.github.io/baocao/v2/khaosat.html' || E'\n' || 'Việc tự xong khi nhập đủ.'
$$;

create or replace function public._mtk_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; x record; v_text text;
begin
  for j in select * from public.jobs where src like 'mtk:%' loop
    select * into x from public._mtk_missing(j.staff_id);
    v_text := public._mtk_job_text(x.n_road, x.n_info, x.n_full, x.areas);
    if x.n_road + x.n_info + x.n_full = 0 then
      if j.status <> 'done' then
        update public.jobs set status = 'done', done_at = now(), done_by = 'mtk', done_staff = j.staff_id,
          late_min = greatest(0, floor(extract(epoch from (now() - j.due_at)) / 60))::int, updated_at = now() where id = j.id;
      end if;
    elsif j.status = 'done' and j.done_by = 'mtk' then
      update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = greatest(j.due_at, now() + interval '1 day'),
        detail = v_text, pushed_at = null, reminded_at = null, overdue_at = null, nag_at = null, remind5_at = null, created_at = now(), updated_at = now()
        where id = j.id;
    elsif j.status = 'todo' and j.detail is distinct from v_text then
      update public.jobs set detail = v_text, updated_at = now() where id = j.id;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists mtk_job_sync on public.mtk_zone_check;
create trigger mtk_job_sync after insert or update or delete on public.mtk_zone_check for each statement execute function public._mtk_job_sync();

create or replace function public.mtk_remind(p_date date, p_hm text, p_staff text[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_due timestamptz; s record; x record; n int := 0; v_type bigint;
begin
  m := public._job_mgr();
  if p_date is null or coalesce(p_hm, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Chọn ngày và giờ hạn.'; end if;
  v_due := public._vn_ts(p_date, p_hm);
  if v_due <= now() then raise exception 'Giờ hạn đã qua, chọn lại.'; end if;
  select id into v_type from public.job_types where name = 'Truyền thông';
  for s in select st.id from public.staff st where not st.hidden and (p_staff is null or st.id = any(p_staff))
      and (exists (select 1 from public.mtk_area a where a.staff_id = st.id) or exists (select 1 from public.mtk_area_extra e where e.staff_id = st.id)) loop
    continue when not public.can_see_staff(s.id);
    select * into x from public._mtk_missing(s.id);
    continue when x.n_road + x.n_info + x.n_full = 0;
    insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by)
    values (v_type, 'Khảo sát khu vực: nhập số đếm thực tế', public._mtk_job_text(x.n_road, x.n_info, x.n_full, x.areas), s.id, v_due, 'none', 0, 6, 'mtk:' || s.id, m.email)
    on conflict (src) where src is not null do update set detail = excluded.detail, due_at = excluded.due_at, status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0,
      pushed_at = null, reminded_at = null, overdue_at = null, nag_at = null, remind5_at = null, created_at = now(), updated_at = now();
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Không còn ai thiếu dữ liệu.'; end if;
  insert into public.mtk_cfg(id, due) values (1, v_due) on conflict (id) do update set due = excluded.due;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_REMIND', n::text, jsonb_build_object('due', v_due, 'staff', p_staff));
  return jsonb_build_object('status', 'success', 'message', format('Đã giao việc và nhắc %s người', n));
end $$;

-- p_info: 5 ô công ty / trường / quán, thêm 3 ô chợ · khu công nghiệp · điểm đông người
create or replace function public.mtk_zone_info_save(p_area text, p_info text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_first bigint; v_area text; v_idx int[] := array[5, 6, 7, 9, 10]; r record; v_data jsonb; v_name text; i int; v_places jsonb;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') and not (lower(coalesce(p_area, '')) = any(public._mtk_mine(m.staff_id))) then raise exception 'Bạn chỉ nhập được khảo sát khu vực mình phụ trách.'; end if;
  if coalesce(cardinality(p_info), 0) not in (5, 8) then raise exception 'Dữ liệu khảo sát không đúng.'; end if;
  select s.id, s.area into v_first, v_area from public.mtk_survey s where lower(s.area) = lower(p_area) order by s.id limit 1;
  if v_first is null then raise exception 'Thêm ít nhất 1 tuyến đường trước.'; end if;
  select s.name into v_name from public.staff s where s.id = m.staff_id;
  if cardinality(p_info) = 8 then
    if btrim(coalesce(p_info[6], '')) = '' or btrim(coalesce(p_info[7], '')) = '' or btrim(coalesce(p_info[8], '')) = '' then raise exception 'Điền đủ chợ, khu công nghiệp, điểm đông người. Không có thì ghi "Không có".'; end if;
    v_places := jsonb_build_array(left(btrim(p_info[6]), 800), left(btrim(p_info[7]), 800), left(btrim(p_info[8]), 800));
    insert into public.mtk_zone_check(area_key, area, places, places_at, places_by) values (lower(v_area), v_area, v_places, now(), coalesce(v_name, 'Quản lý'))
    on conflict (area_key) do update set places = excluded.places, places_at = excluded.places_at, places_by = excluded.places_by;
  end if;
  for r in select * from public.mtk_survey s where lower(s.area) = lower(p_area) loop
    v_data := r.data;
    for i in 1 .. 5 loop
      v_data := jsonb_set(v_data, array[v_idx[i]::text], to_jsonb(case when r.id = v_first then left(btrim(coalesce(p_info[i], '')), 800) else '' end));
    end loop;
    if v_data <> r.data then update public.mtk_survey set data = v_data, updated_by = m.email, updated_at = now() where id = r.id; end if;
  end loop;
  update public.mtk_survey set info_at = now(), info_by = coalesce(v_name, 'Quản lý'), info_flag = '' where id = v_first;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu và xác nhận');
end $$;

-- Xác nhận đủ tuyến (p_full) hoặc bổ sung tuyến còn thiếu (p_new: tên đường)
create or replace function public.mtk_roads_confirm(p_area text, p_full boolean, p_new text[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_area text; v_name text; v text; n int := 0;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') and not (lower(coalesce(p_area, '')) = any(public._mtk_mine(m.staff_id))) then raise exception 'Bạn chỉ nhập được khảo sát khu vực mình phụ trách.'; end if;
  select a into v_area from (select s.area a, 0 o from public.mtk_survey s where lower(s.area) = lower(p_area) union all select z.name, 1 from public.mtk_zone z where lower(z.name) = lower(p_area)) q order by o limit 1;
  if v_area is null then raise exception 'Không tìm thấy khu vực.'; end if;
  if coalesce(cardinality(p_new), 0) > 40 then raise exception 'Mỗi lần thêm tối đa 40 tuyến.'; end if;
  foreach v in array coalesce(p_new, '{}'::text[]) loop
    v := left(btrim(coalesce(v, '')), 120);
    continue when v = '' or exists (select 1 from public.mtk_survey s where lower(s.area) = lower(v_area) and lower(s.data ->> 0) = lower(v));
    insert into public.mtk_survey(area, data, updated_by) values (v_area, jsonb_build_array(v, '', '', '', '', '', '', '', '', '', ''), m.email);
    n := n + 1;
  end loop;
  if not coalesce(p_full, false) and n = 0 then raise exception 'Ghi tên tuyến còn thiếu (tuyến đã có trong danh sách thì không thêm lại).'; end if;
  if not exists (select 1 from public.mtk_survey s where lower(s.area) = lower(v_area)) then raise exception 'Khu chưa có tuyến đường nào.'; end if;
  select s.name into v_name from public.staff s where s.id = m.staff_id;
  insert into public.mtk_zone_check(area_key, area, roads_at, roads_by)
  values (lower(v_area), v_area, case when p_full then now() end, case when p_full then coalesce(v_name, 'Quản lý') end)
  on conflict (area_key) do update set roads_at = excluded.roads_at, roads_by = excluded.roads_by, roads_flag = '';
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_ROADS', v_area, jsonb_build_object('full', p_full, 'added', n));
  return jsonb_build_object('status', 'success', 'message', case when n > 0 then format('Đã thêm %s tuyến', n) || case when p_full then ' và xác nhận đủ' else '' end else 'Đã xác nhận đủ tuyến' end);
end $$;

-- QL trả lại: 'count' (số đếm 1 tuyến) · 'info' (công ty / chợ / trường / quán) · 'roads' (thiếu tuyến) — info, roads tính theo khu chứa tuyến p_id
create or replace function public.mtk_return(p_id bigint, p_kind text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.mtk_survey; v_note text := left(btrim(coalesce(p_note, '')), 300);
begin
  m := public._job_mgr();
  select * into o from public.mtk_survey where id = p_id;
  if o.id is null then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
  if v_note = '' then raise exception 'Ghi lý do để nhân viên biết cần sửa gì.'; end if;
  if p_kind = 'count' then
    update public.mtk_survey set checked_at = null, checked_by = null, ok_at = null, ok_by = null, flag = v_note where id = p_id;
  elsif p_kind = 'info' then
    update public.mtk_survey set info_at = null, info_by = null, info_flag = v_note where id = (select min(id) from public.mtk_survey where lower(area) = lower(o.area));
  elsif p_kind = 'roads' then
    insert into public.mtk_zone_check(area_key, area, roads_flag) values (lower(o.area), o.area, v_note)
    on conflict (area_key) do update set roads_at = null, roads_by = null, roads_flag = excluded.roads_flag;
  else raise exception 'Loại không đúng.'; end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_RETURN', p_id::text, jsonb_build_object('kind', p_kind, 'note', v_note));
  return jsonb_build_object('status', 'success', 'message', 'Đã trả lại cho nhân viên');
end $$;

create or replace function public.mtk_map() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_mine text[]; v_zones jsonb; v_rows jsonb; v_extra jsonb; v_staff jsonb; v_jobs jsonb; v_checks jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  v_mine := public._mtk_mine(m.staff_id);
  select coalesce(jsonb_agg(z.name order by z.sort, z.name), '[]'::jsonb) into v_zones from public.mtk_zone z where v_mgr or lower(z.name) = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'area', s.area, 'data', s.data, 'base', s.base, 'updated_at', s.updated_at, 'checked_at', s.checked_at, 'checked_by', s.checked_by,
      'info_at', s.info_at, 'info_by', s.info_by, 'flag', s.flag, 'info_flag', s.info_flag, 'ok_at', s.ok_at, 'ok_by', s.ok_by) order by s.area, s.id), '[]'::jsonb) into v_rows
    from public.mtk_survey s where v_mgr or lower(s.area) = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('area', c.area, 'roads_at', c.roads_at, 'roads_by', c.roads_by, 'roads_flag', c.roads_flag, 'places', c.places, 'places_at', c.places_at, 'places_by', c.places_by) order by c.area), '[]'::jsonb) into v_checks
    from public.mtk_zone_check c where v_mgr or c.area_key = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', e.staff_id, 'area', e.area) order by e.staff_id, e.area), '[]'::jsonb) into v_extra
    from public.mtk_area_extra e where v_mgr or e.staff_id = m.staff_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'areas',
      (select coalesce(jsonb_agg(x.area order by x.o, x.area), '[]'::jsonb) from (select a.area, 0 o from public.mtk_area a where a.staff_id = s.id union all select e.area, 1 from public.mtk_area_extra e where e.staff_id = s.id) x)) order by s.sort, s.name), '[]'::jsonb) into v_staff
    from public.staff s where not s.hidden and (v_mgr or s.id = m.staff_id);
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', j.staff_id, 'status', j.status, 'due_at', j.due_at, 'seen', j.pushed_at is not null)), '[]'::jsonb) into v_jobs
    from public.jobs j where j.src like 'mtk:%' and (v_mgr or j.staff_id = m.staff_id);
  return jsonb_build_object('zones', v_zones, 'surveys', v_rows, 'checks', v_checks, 'extra', v_extra, 'staff', v_staff, 'jobs', v_jobs, 'mgr', v_mgr, 'me', m.staff_id);
end $$;

revoke execute on function public._mtk_missing(text), public._mtk_job_text(int, int, int, text), public._mtk_job_sync() from public, anon, authenticated;
revoke execute on function public.mtk_remind(date, text, text[]), public.mtk_zone_info_save(text, text[]), public.mtk_roads_confirm(text, boolean, text[]),
  public.mtk_return(bigint, text, text), public.mtk_map() from public, anon;
grant execute on function public.mtk_remind(date, text, text[]), public.mtk_zone_info_save(text, text[]), public.mtk_roads_confirm(text, boolean, text[]),
  public.mtk_return(bigint, text, text), public.mtk_map() to authenticated;
