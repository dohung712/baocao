-- D80 📣 Truyền thông khớp file kế hoạch: danh sách cụm dân cư theo đúng thứ tự mẫu báo cáo + khảo sát từng tuyến đường của cụm (11 cột như file).
-- Tên cụm là dữ liệu (QL nhập trong tool), không ghi trong mã nguồn.
create table if not exists public.mtk_zone (
  name text primary key,
  sort integer not null default 0
);
create table if not exists public.mtk_survey (
  id bigint generated always as identity primary key,
  area text not null,
  data jsonb not null,          -- mảng 11 ô: tuyến đường, cột đèn, số phướn, nghề, ngày lương, công ty, số NV, ngày nhận lương, thu nhập, trường học, quán ăn vặt / trà sữa
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.mtk_zone enable row level security;
alter table public.mtk_survey enable row level security;
revoke all on public.mtk_zone, public.mtk_survey from anon, authenticated;

create or replace function public.mtk_map() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_area text; v_zones jsonb; v_rows jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  select a.area into v_area from public.mtk_area a where a.staff_id = m.staff_id;
  select coalesce(jsonb_agg(z.name order by z.sort, z.name), '[]'::jsonb) into v_zones from public.mtk_zone z where v_mgr or lower(z.name) = lower(coalesce(v_area, ''));
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'area', s.area, 'data', s.data, 'updated_at', s.updated_at) order by s.area, s.id), '[]'::jsonb) into v_rows
    from public.mtk_survey s where v_mgr or lower(s.area) = lower(coalesce(v_area, ''));
  return jsonb_build_object('zones', v_zones, 'surveys', v_rows);
end $$;

-- QL lưu danh sách cụm (theo đúng thứ tự). Đổi tên tại cùng vị trí thì phân công + khảo sát đi theo tên mới.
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
      update public.mtk_survey set area = v_new[i] where lower(area) = lower(v_old[i]);
    end if;
  end loop;
  delete from public.mtk_zone where true;
  insert into public.mtk_zone(name, sort) select x, o from unnest(v_new) with ordinality as t(x, o);
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_ZONES', cardinality(v_new)::text, to_jsonb(v_new));
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu danh sách cụm dân cư');
end $$;

-- NV nhập khảo sát cho cụm mình phụ trách; QL nhập / sửa mọi cụm
create or replace function public.mtk_survey_save(p_id bigint, p_area text, p_data text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_mine text; v_area text := left(btrim(coalesce(p_area, '')), 120); v_data jsonb; o public.mtk_survey;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  select a.area into v_mine from public.mtk_area a where a.staff_id = m.staff_id;
  if v_area = '' then raise exception 'Chưa có khu vực phụ trách.'; end if;
  if not v_mgr and lower(v_area) <> lower(coalesce(v_mine, '')) then raise exception 'Bạn chỉ nhập được khảo sát khu vực mình phụ trách.'; end if;
  if cardinality(p_data) is distinct from 11 then raise exception 'Dữ liệu khảo sát không đúng.'; end if;
  if btrim(coalesce(p_data[1], '')) = '' then raise exception 'Nhập tên tuyến đường.'; end if;
  select jsonb_agg(left(btrim(coalesce(x, '')), 600) order by n) into v_data from unnest(p_data) with ordinality as t(x, n);
  if p_id is null then
    insert into public.mtk_survey(area, data, updated_by) values (v_area, v_data, m.email);
  else
    select * into o from public.mtk_survey where id = p_id;
    if o.id is null or (not v_mgr and lower(o.area) <> lower(coalesce(v_mine, ''))) then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
    update public.mtk_survey set area = v_area, data = v_data, updated_by = m.email, updated_at = now() where id = p_id;
  end if;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu khảo sát');
end $$;

create or replace function public.mtk_survey_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_mine text; o public.mtk_survey;
begin
  m := public._require_member();
  select a.area into v_mine from public.mtk_area a where a.staff_id = m.staff_id;
  select * into o from public.mtk_survey where id = p_id;
  if o.id is null or (m.role not in ('owner', 'manager') and lower(o.area) <> lower(coalesce(v_mine, ''))) then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
  delete from public.mtk_survey where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_SURVEY_DELETE', p_id::text, to_jsonb(o));
  return jsonb_build_object('status', 'success', 'message', 'Đã xoá dòng khảo sát');
end $$;

revoke execute on function public.mtk_map(), public.mtk_zones_save(text[]), public.mtk_survey_save(bigint, text, text[]), public.mtk_survey_delete(bigint) from public, anon;
grant execute on function public.mtk_map(), public.mtk_zones_save(text[]), public.mtk_survey_save(bigint, text, text[]), public.mtk_survey_delete(bigint) to authenticated;
