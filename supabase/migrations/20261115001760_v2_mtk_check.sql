-- D84 Trang khảo sát riêng: phân biệt số cũ / NV cập nhật, giao việc + nhắc, quản lý duyệt / trả lại.
alter table public.mtk_survey add column if not exists base jsonb;                          -- số ban đầu (ước lượng) để đối chiếu
alter table public.mtk_survey add column if not exists info_at timestamptz;                 -- (tuyến đầu cụm) NV xác nhận công ty / trường / quán
alter table public.mtk_survey add column if not exists info_by text;
alter table public.mtk_survey add column if not exists flag text not null default '';       -- QL trả lại số đếm
alter table public.mtk_survey add column if not exists info_flag text not null default '';  -- QL nhắc bổ sung công ty / trường / quán
alter table public.mtk_survey add column if not exists ok_at timestamptz;                   -- QL duyệt
alter table public.mtk_survey add column if not exists ok_by text;
update public.mtk_survey set base = data where base is null and checked_at is null;

create table if not exists public.mtk_cfg (id int primary key default 1 check (id = 1), due timestamptz);
alter table public.mtk_cfg enable row level security;
revoke all on public.mtk_cfg from anon, authenticated;

-- Sửa dữ liệu sau khi đã duyệt → phải duyệt lại
create or replace function public._mtk_ok_reset() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.data is distinct from old.data then new.ok_at := null; new.ok_by := null; end if;
  return new;
end $$;
drop trigger if exists mtk_ok_reset on public.mtk_survey;
create trigger mtk_ok_reset before update on public.mtk_survey for each row execute function public._mtk_ok_reset();

-- Còn thiếu của 1 NV: số tuyến chưa đếm, số cụm chưa xác nhận công ty / trường / quán
create or replace function public._mtk_missing(p_staff text, out n_road int, out n_info int, out areas text)
language sql stable security definer set search_path = '' as $$
  with mine as (select public._mtk_mine(p_staff) a),
  r as (select s.* from public.mtk_survey s, mine where lower(s.area) = any(mine.a)),
  f as (select distinct on (lower(area)) area, info_at from r order by lower(area), id)
  select (select count(*) from r where checked_at is null)::int, (select count(*) from f where info_at is null)::int, (select string_agg(area, ' + ' order by area) from f)
$$;

create or replace function public._mtk_job_text(p_road int, p_info int, p_areas text) returns text
language sql immutable set search_path = '' as $$
  select '📍 ' || coalesce(p_areas, '') || E'\n' || case when p_road > 0 then '• Còn ' || p_road || ' tuyến chưa nhập số đếm' || E'\n' else '' end
    || case when p_info > 0 then '• Còn ' || p_info || ' khu chưa xác nhận công ty / trường / quán' || E'\n' else '' end
    || '📝 Mở trang khảo sát: https://dohung712.github.io/baocao/v2/khaosat.html' || E'\n' || 'Việc tự xong khi nhập đủ.'
$$;

-- Thẻ việc khảo sát (jobs.src = mtk:<mã NV>) tự xong / mở lại theo dữ liệu
create or replace function public._mtk_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; x record;
begin
  for j in select * from public.jobs where src like 'mtk:%' loop
    select * into x from public._mtk_missing(j.staff_id);
    if x.n_road + x.n_info = 0 then
      if j.status <> 'done' then
        update public.jobs set status = 'done', done_at = now(), done_by = 'mtk', done_staff = j.staff_id,
          late_min = greatest(0, floor(extract(epoch from (now() - j.due_at)) / 60))::int, updated_at = now() where id = j.id;
      end if;
    elsif j.status = 'done' and j.done_by = 'mtk' then
      update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = greatest(j.due_at, now() + interval '1 day'),
        detail = public._mtk_job_text(x.n_road, x.n_info, x.areas), pushed_at = null, reminded_at = null, overdue_at = null, nag_at = null, remind5_at = null, created_at = now(), updated_at = now()
        where id = j.id;
    elsif j.status = 'todo' and j.detail is distinct from public._mtk_job_text(x.n_road, x.n_info, x.areas) then
      update public.jobs set detail = public._mtk_job_text(x.n_road, x.n_info, x.areas), updated_at = now() where id = j.id;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists mtk_job_sync on public.mtk_survey;
create trigger mtk_job_sync after insert or update or delete on public.mtk_survey for each statement execute function public._mtk_job_sync();

-- QL giao việc + nhắc những người còn thiếu (p_staff null = tất cả). Bấm lại = nhắc lại.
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
    continue when x.n_road + x.n_info = 0;
    insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by)
    values (v_type, 'Khảo sát khu vực: nhập số đếm thực tế', public._mtk_job_text(x.n_road, x.n_info, x.areas), s.id, v_due, 'none', 0, 6, 'mtk:' || s.id, m.email)
    on conflict (src) where src is not null do update set detail = excluded.detail, due_at = excluded.due_at, status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0,
      pushed_at = null, reminded_at = null, overdue_at = null, nag_at = null, remind5_at = null, created_at = now(), updated_at = now();
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Không còn ai thiếu dữ liệu.'; end if;
  insert into public.mtk_cfg(id, due) values (1, v_due) on conflict (id) do update set due = excluded.due;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_REMIND', n::text, jsonb_build_object('due', v_due, 'staff', p_staff));
  return jsonb_build_object('status', 'success', 'message', format('Đã giao việc và nhắc %s người', n));
end $$;

create or replace function public.mtk_field_save(p_id bigint, p_data text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.mtk_survey; v_name text;
begin
  m := public._require_member();
  select * into o from public.mtk_survey where id = p_id;
  if o.id is null then raise exception 'Không tìm thấy dòng khảo sát.'; end if;
  perform public.mtk_survey_save(p_id, o.area, p_data);
  select s.name into v_name from public.staff s where s.id = m.staff_id;
  update public.mtk_survey set checked_at = now(), checked_by = coalesce(v_name, 'Quản lý'), flag = '', ok_at = null, ok_by = null where id = p_id;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu số đếm thực tế');
end $$;

create or replace function public.mtk_zone_info_save(p_area text, p_info text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_first bigint; v_idx int[] := array[5, 6, 7, 9, 10]; r record; v_data jsonb; v_name text; i int;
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
  select s.name into v_name from public.staff s where s.id = m.staff_id;
  update public.mtk_survey set info_at = now(), info_by = coalesce(v_name, 'Quản lý'), info_flag = '' where id = v_first;
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu và xác nhận công ty / trường / quán');
end $$;

-- QL duyệt số đã đếm
create or replace function public.mtk_ok(p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_name text; n int;
begin
  m := public._job_mgr();
  select s.name into v_name from public.staff s where s.id = m.staff_id;
  update public.mtk_survey set ok_at = now(), ok_by = coalesce(v_name, 'Quản lý') where id = any(p_ids) and checked_at is not null and ok_at is null;
  get diagnostics n = row_count;
  return jsonb_build_object('status', 'success', 'message', format('Đã duyệt %s tuyến', n));
end $$;

-- QL trả lại: p_kind 'count' (số đếm 1 tuyến) hoặc 'info' (công ty / trường / quán của cụm chứa tuyến p_id)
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
  else raise exception 'Loại không đúng.'; end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MTK_RETURN', p_id::text, jsonb_build_object('kind', p_kind, 'note', v_note));
  return jsonb_build_object('status', 'success', 'message', 'Đã trả lại cho nhân viên');
end $$;

create or replace function public.mtk_map() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_mine text[]; v_zones jsonb; v_rows jsonb; v_extra jsonb; v_staff jsonb; v_jobs jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  v_mine := public._mtk_mine(m.staff_id);
  select coalesce(jsonb_agg(z.name order by z.sort, z.name), '[]'::jsonb) into v_zones from public.mtk_zone z where v_mgr or lower(z.name) = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'area', s.area, 'data', s.data, 'base', s.base, 'updated_at', s.updated_at, 'checked_at', s.checked_at, 'checked_by', s.checked_by,
      'info_at', s.info_at, 'info_by', s.info_by, 'flag', s.flag, 'info_flag', s.info_flag, 'ok_at', s.ok_at, 'ok_by', s.ok_by) order by s.area, s.id), '[]'::jsonb) into v_rows
    from public.mtk_survey s where v_mgr or lower(s.area) = any(v_mine);
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', e.staff_id, 'area', e.area) order by e.staff_id, e.area), '[]'::jsonb) into v_extra
    from public.mtk_area_extra e where v_mgr or e.staff_id = m.staff_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'areas',
      (select coalesce(jsonb_agg(x.area order by x.o, x.area), '[]'::jsonb) from (select a.area, 0 o from public.mtk_area a where a.staff_id = s.id union all select e.area, 1 from public.mtk_area_extra e where e.staff_id = s.id) x)) order by s.sort, s.name), '[]'::jsonb) into v_staff
    from public.staff s where not s.hidden and (v_mgr or s.id = m.staff_id);
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', j.staff_id, 'status', j.status, 'due_at', j.due_at, 'seen', j.pushed_at is not null)), '[]'::jsonb) into v_jobs
    from public.jobs j where j.src like 'mtk:%' and (v_mgr or j.staff_id = m.staff_id);
  return jsonb_build_object('zones', v_zones, 'surveys', v_rows, 'extra', v_extra, 'staff', v_staff, 'jobs', v_jobs, 'mgr', v_mgr, 'me', m.staff_id);
end $$;

-- Thẻ việc khảo sát tự xong theo dữ liệu, không bấm nộp tay
do $mig$
declare d text := pg_get_functiondef('public.job_submit(bigint,jsonb,integer[],text,text[])'::regprocedure); a text := $q$if j.src ~ '^(rs|fl):' and j.status <> 'done' then$q$;
begin
  if position(a in d) = 0 then raise exception 'job_submit: không thấy đoạn cần sửa'; end if;
  if position('^mtk:' in d) = 0 then
    execute replace(d, a, $q$if j.src ~ '^mtk:' and j.status <> 'done' then raise exception 'Việc này tự xong khi bạn nhập đủ ở trang Khảo sát.'; end if;
  if j.src ~ '^(rs|fl):' and j.status <> 'done' then$q$);
  end if;
end $mig$;

revoke execute on function public._mtk_ok_reset(), public._mtk_missing(text), public._mtk_job_text(int, int, text), public._mtk_job_sync() from public, anon, authenticated;
revoke execute on function public.mtk_remind(date, text, text[]), public.mtk_field_save(bigint, text[]), public.mtk_zone_info_save(text, text[]), public.mtk_ok(bigint[]),
  public.mtk_return(bigint, text, text), public.mtk_map() from public, anon;
grant execute on function public.mtk_remind(date, text, text[]), public.mtk_field_save(bigint, text[]), public.mtk_zone_info_save(text, text[]), public.mtk_ok(bigint[]),
  public.mtk_return(bigint, text, text), public.mtk_map() to authenticated;
