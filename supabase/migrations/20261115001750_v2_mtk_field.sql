-- D83 📝 Khảo sát thực tế: đánh dấu tuyến đã đếm (ai, lúc nào), 1 người kiêm thêm cụm, công ty / trường / quán ghi đại diện 1 lần cho cả cụm.
alter table public.mtk_survey add column if not exists checked_at timestamptz;
alter table public.mtk_survey add column if not exists checked_by text;

create table if not exists public.mtk_area_extra (
  staff_id text not null references public.staff(id) on update cascade on delete cascade,
  area text not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (staff_id, area)
);
alter table public.mtk_area_extra enable row level security;
revoke all on public.mtk_area_extra from anon, authenticated;

-- Các cụm 1 NV được khảo sát (cụm chính + kiêm thêm), chữ thường
create or replace function public._mtk_mine(p_staff text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(lower(x.area)), '{}') from (
    select a.area from public.mtk_area a where a.staff_id = p_staff
    union select e.area from public.mtk_area_extra e where e.staff_id = p_staff) x
$$;
revoke execute on function public._mtk_mine(text) from public, anon, authenticated;

create or replace function public.mtk_map() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_mine text[]; v_zones jsonb; v_rows jsonb; v_extra jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  v_mine := public._mtk_mine(m.staff_id);
  select coalesce(jsonb_agg(z.name order by z.sort, z.name), '[]'::jsonb) into v_zones from public.mtk_zone z where v_mgr or lower(z.name) = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'area', s.area, 'data', s.data, 'updated_at', s.updated_at, 'checked_at', s.checked_at, 'checked_by', s.checked_by)
      order by s.area, s.id), '[]'::jsonb) into v_rows
    from public.mtk_survey s where v_mgr or lower(s.area) = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', e.staff_id, 'area', e.area) order by e.staff_id, e.area), '[]'::jsonb) into v_extra
    from public.mtk_area_extra e where v_mgr or e.staff_id = m.staff_id;
  return jsonb_build_object('zones', v_zones, 'surveys', v_rows, 'extra', v_extra);
end $$;

create or replace function public.mtk_zones_save(p_names text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_new text[] := '{}'; v_old text[]; v_n text; i int;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý / chủ sở hữu được sửa danh sách cụm.'; end if;
  foreach v_n in array coalesce(p_names, '{}') loop
    v_n := left(btrim(v_n), 120);
    if v_n <> '' and not exists (select 1 from unnest(v_new) x where lower(x) = lower(v_n)) then v_new := v_new || v_n; end if;
  end loop;
  if cardinality(v_new) > 40 then raise exception 'Tối đa 40 cụm.'; end if;
  select coalesce(array_agg(z.name order by z.sort, z.name), '{}') into v_old from public.mtk_zone z;
  for i in 1 .. least(cardinality(v_old), cardinality(v_new)) loop
    if v_old[i] <> v_new[i]
       and not exists (select 1 from unnest(v_new) x where x = v_old[i])
       and not exists (select 1 from unnest(v_old) x where x = v_new[i]) then
      update public.mtk_area set area = v_new[i], updated_by = m.email, updated_at = now() where lower(area) = lower(v_old[i]);
      update public.mtk_area_extra set area = v_new[i], updated_by = m.email, updated_at = now() where lower(area) = lower(v_old[i]);
      update public.mtk_survey set area = v_new[i] where lower(area) = lower(v_old[i]);
    end if;
  end loop;
  delete from public.mtk_zone where true;
  insert into public.mtk_zone(name, sort) select x, o from unnest(v_new) with ordinality as t(x, o);
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_ZONES', cardinality(v_new)::text, to_jsonb(v_new));
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu danh sách cụm dân cư');
end $$;

create or replace function public.mtk_survey_save(p_id bigint, p_area text, p_data text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_mine text[]; v_area text := left(btrim(coalesce(p_area, '')), 120); v_data jsonb; o public.mtk_survey;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  v_mine := public._mtk_mine(m.staff_id);
  if v_area = '' then raise exception 'Chưa có khu vực phụ trách.'; end if;
  if not v_mgr and not (lower(v_area) = any(v_mine)) then raise exception 'Bạn chỉ nhập được khảo sát khu vực mình phụ trách.'; end if;
  if cardinality(p_data) is distinct from 11 then raise exception 'Dữ liệu khảo sát không đúng.'; end if;
  if btrim(coalesce(p_data[1], '')) = '' then raise exception 'Nhập tên tuyến đường.'; end if;
  select jsonb_agg(left(btrim(coalesce(x, '')), 800) order by n) into v_data from unnest(p_data) with ordinality as t(x, n);
  if p_id is null then
    insert into public.mtk_survey(area, data, updated_by) values (v_area, v_data, m.email);
  else
    select * into o from public.mtk_survey where id = p_id;
    if o.id is null or (not v_mgr and not (lower(o.area) = any(v_mine))) then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
    update public.mtk_survey set area = v_area, data = v_data, updated_by = m.email, updated_at = now() where id = p_id;
  end if;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu khảo sát');
end $$;

create or replace function public.mtk_survey_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.mtk_survey;
begin
  m := public._require_member();
  select * into o from public.mtk_survey where id = p_id;
  if o.id is null or (m.role not in ('owner', 'manager') and not (lower(o.area) = any(public._mtk_mine(m.staff_id)))) then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
  delete from public.mtk_survey where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_SURVEY_DELETE', p_id::text, to_jsonb(o));
  return jsonb_build_object('status', 'success', 'message', 'Đã xoá dòng khảo sát');
end $$;

-- Lưu số đã đếm thực tế của 1 tuyến
create or replace function public.mtk_field_save(p_id bigint, p_data text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.mtk_survey; v_name text;
begin
  m := public._require_member();
  select * into o from public.mtk_survey where id = p_id;
  if o.id is null then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
  perform public.mtk_survey_save(p_id, o.area, p_data);
  select s.name into v_name from public.staff s where s.id = m.staff_id;
  update public.mtk_survey set checked_at = now(), checked_by = coalesce(v_name, 'Quản lý') where id = p_id;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu số đếm thực tế');
end $$;

-- Công ty / số NV / ngày lương công ty / trường học / quán: ghi đại diện 1 lần cho cả cụm (giữ ở tuyến đầu tiên, xoá ở các tuyến khác)
create or replace function public.mtk_zone_info_save(p_area text, p_info text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_first bigint; v_idx int[] := array[5, 6, 7, 9, 10]; r record; v_data jsonb; i int;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') and not (lower(coalesce(p_area, '')) = any(public._mtk_mine(m.staff_id))) then raise exception 'Bạn chỉ nhập được khảo sát khu vực mình phụ trách.'; end if;
  if cardinality(p_info) is distinct from 5 then raise exception 'Dữ liệu khảo sát không đúng.'; end if;
  select min(s.id) into v_first from public.mtk_survey s where lower(s.area) = lower(p_area);
  if v_first is null then raise exception 'Thêm ít nhất 1 tuyến đường trước.'; end if;
  for r in select * from public.mtk_survey s where lower(s.area) = lower(p_area) loop
    v_data := r.data;
    for i in 1 .. 5 loop
      v_data := jsonb_set(v_data, array[v_idx[i]::text], to_jsonb(case when r.id = v_first then left(btrim(coalesce(p_info[i], '')), 800) else '' end));
    end loop;
    if v_data <> r.data then update public.mtk_survey set data = v_data, updated_by = m.email, updated_at = now() where id = r.id; end if;
  end loop;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu thông tin đại diện khu vực');
end $$;

-- QL giao thêm 1 cụm kiêm nhiệm cho NV (để trống = bỏ)
create or replace function public.mtk_extra_save(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r jsonb; v_id text; v_area text;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý / chủ sở hữu được giao khu vực.'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_id := r ->> 'staff_id'; v_area := left(btrim(coalesce(r ->> 'area', '')), 120);
    if not exists (select 1 from public.staff s where s.id = v_id and not s.hidden) then raise exception 'Không tìm thấy nhân viên.'; end if;
    delete from public.mtk_area_extra where staff_id = v_id;
    if v_area <> '' then insert into public.mtk_area_extra(staff_id, area, updated_by) values (v_id, v_area, m.email); end if;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_AREA_EXTRA', '', p_items);
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu cụm kiêm thêm');
end $$;

revoke execute on function public.mtk_map(), public.mtk_zones_save(text[]), public.mtk_survey_save(bigint, text, text[]), public.mtk_survey_delete(bigint),
  public.mtk_field_save(bigint, text[]), public.mtk_zone_info_save(text, text[]), public.mtk_extra_save(jsonb) from public, anon;
grant execute on function public.mtk_map(), public.mtk_zones_save(text[]), public.mtk_survey_save(bigint, text, text[]), public.mtk_survey_delete(bigint),
  public.mtk_field_save(bigint, text[]), public.mtk_zone_info_save(text, text[]), public.mtk_extra_save(jsonb) to authenticated;
