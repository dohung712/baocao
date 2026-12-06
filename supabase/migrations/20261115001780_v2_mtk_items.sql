-- D86 Khảo sát: công ty / trường / quán của khu lưu theo từng địa điểm (tên, địa chỉ, nhân sự, ngày lương, thu nhập), hiện sẵn để NV rà và sửa.
-- Khi lưu, hệ thống tự ghép lại thành chữ đúng mẫu 11 cột của file khảo sát (Excel / Copy khảo sát vẫn như cũ).
alter table public.mtk_zone_check add column if not exists items jsonb not null default '{}'::jsonb;   -- { co:[{n,a,s,p,i}], sc:[{n,a}], sh:[{k,n,a}] }

create or replace function public.mtk_zone_items_save(p_area text, p_items jsonb, p_places text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_co jsonb; v_sc jsonb; v_sh jsonb; v_cty text; v_nv text; v_pay text; v_sch text; v_shop text; v_kind text; v_part text; v_area text; r jsonb;
  cl constant text := E'\n';
begin
  if jsonb_typeof(p_items) <> 'object' or coalesce(cardinality(p_places), 0) <> 3 then raise exception 'Dữ liệu khảo sát không đúng.'; end if;
  if (select count(*) from jsonb_array_elements(coalesce(p_items -> 'co', '[]'::jsonb))) > 15 or (select count(*) from jsonb_array_elements(coalesce(p_items -> 'sc', '[]'::jsonb))) > 15
     or (select count(*) from jsonb_array_elements(coalesce(p_items -> 'sh', '[]'::jsonb))) > 30 then raise exception 'Quá nhiều địa điểm trong 1 khu.'; end if;
  -- làm sạch: chỉ giữ các trường cho phép, cắt 200 ký tự, bỏ dòng không có tên
  select coalesce(jsonb_agg(jsonb_build_object('n', left(btrim(x ->> 'n'), 200), 'a', left(btrim(coalesce(x ->> 'a', '')), 200), 's', left(btrim(coalesce(x ->> 's', '')), 100),
      'p', left(btrim(coalesce(x ->> 'p', '')), 100), 'i', left(btrim(coalesce(x ->> 'i', '')), 100)) order by o), '[]'::jsonb) into v_co
    from jsonb_array_elements(coalesce(p_items -> 'co', '[]'::jsonb)) with ordinality t(x, o) where btrim(coalesce(x ->> 'n', '')) <> '';
  select coalesce(jsonb_agg(jsonb_build_object('n', left(btrim(x ->> 'n'), 200), 'a', left(btrim(coalesce(x ->> 'a', '')), 200)) order by o), '[]'::jsonb) into v_sc
    from jsonb_array_elements(coalesce(p_items -> 'sc', '[]'::jsonb)) with ordinality t(x, o) where btrim(coalesce(x ->> 'n', '')) <> '';
  select coalesce(jsonb_agg(jsonb_build_object('k', case when x ->> 'k' in ('Trà sữa', 'Ăn vặt', 'Cà phê') then x ->> 'k' else 'Khác' end, 'n', left(btrim(x ->> 'n'), 200), 'a', left(btrim(coalesce(x ->> 'a', '')), 200)) order by o), '[]'::jsonb) into v_sh
    from jsonb_array_elements(coalesce(p_items -> 'sh', '[]'::jsonb)) with ordinality t(x, o) where btrim(coalesce(x ->> 'n', '')) <> '';

  v_cty := case when jsonb_array_length(v_co) = 0 then '' else 'Đại diện ' || jsonb_array_length(v_co) || ' đơn vị:' || cl ||
    (select string_agg(o || '. ' || (x ->> 'n') || case when x ->> 'a' <> '' then ' (' || (x ->> 'a') || ')' else '' end, cl order by o) from jsonb_array_elements(v_co) with ordinality t(x, o)) end;
  v_nv := case when jsonb_array_length(v_co) = 0 then '' else 'Số nhân viên:' || cl ||
    (select string_agg(o || '. ' || coalesce(nullif(x ->> 's', ''), '?') || case when x ->> 'i' <> '' then ' · thu nhập ' || (x ->> 'i') else '' end, cl order by o) from jsonb_array_elements(v_co) with ordinality t(x, o)) end;
  v_pay := case when jsonb_array_length(v_co) = 0 then '' else 'Ngày lương:' || cl ||
    (select string_agg(o || '. ' || coalesce(nullif(x ->> 'p', ''), '?'), cl order by o) from jsonb_array_elements(v_co) with ordinality t(x, o)) end;
  v_sch := coalesce((select string_agg(o || '. ' || (x ->> 'n') || case when x ->> 'a' <> '' then ' (' || (x ->> 'a') || ')' else '' end, cl order by o) from jsonb_array_elements(v_sc) with ordinality t(x, o)), '');
  v_shop := '';
  foreach v_kind in array array['Trà sữa', 'Ăn vặt', 'Cà phê', 'Khác'] loop
    select string_agg('- ' || (x ->> 'n') || case when x ->> 'a' <> '' then ' - ' || (x ->> 'a') else '' end, cl order by o) into v_part
      from jsonb_array_elements(v_sh) with ordinality t(x, o) where x ->> 'k' = v_kind;
    if v_part is not null then v_shop := v_shop || case when v_shop = '' then '' else cl end || v_kind || ':' || cl || v_part; end if;
  end loop;

  -- ghi chữ vào dòng đầu của khu + xác nhận (kiểm quyền trong hàm này)
  perform public.mtk_zone_info_save(p_area, array[v_cty, v_nv, v_pay, v_sch, v_shop, p_places[1], p_places[2], p_places[3]]);
  select area into v_area from public.mtk_zone_check where area_key = lower(p_area);
  update public.mtk_zone_check set items = jsonb_build_object('co', v_co, 'sc', v_sc, 'sh', v_sh) where area_key = lower(p_area);
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu và xác nhận công ty · trường · quán · chợ');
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
  select coalesce(jsonb_agg(jsonb_build_object('area', c.area, 'roads_at', c.roads_at, 'roads_by', c.roads_by, 'roads_flag', c.roads_flag, 'places', c.places, 'places_at', c.places_at, 'places_by', c.places_by, 'items', c.items) order by c.area), '[]'::jsonb) into v_checks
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

revoke execute on function public.mtk_zone_items_save(text, jsonb, text[]), public.mtk_map() from public, anon;
grant execute on function public.mtk_zone_items_save(text, jsonb, text[]), public.mtk_map() to authenticated;
