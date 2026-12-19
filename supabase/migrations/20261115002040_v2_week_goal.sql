-- D132 (19/12/2026, chủ quản chốt) Mốc thứ 2: sáng thứ 2 phải có số môn dự kiến từ 100% ≥ nửa số môn (làm tròn lên) + 1 và doanh thu dự kiến ≥ đích tháng.
--  week_picks: môn quản lý chọn để đạt mốc (mảng rỗng = tool tự chọn) · staff_power: sức bán 1 ngày bạn tự chỉnh, không dưới mức min (null = theo nhịp đang bán)
--  Cách tính: week-lib.js. Máy chủ chia phần còn thiếu vào cam kết sáng, ghi vào day_commits.wk.
begin;
create table if not exists public.week_picks (
  week_end date not null, branch text not null check (branch in ('TGD', 'AAR')), items jsonb not null default '[]'::jsonb,
  updated_by text, updated_at timestamptz not null default now(), primary key (week_end, branch));
create table if not exists public.staff_power (
  staff_id text primary key references public.staff(id) on delete cascade, power numeric,   -- triệu đồng / ngày
  updated_by text, updated_at timestamptz not null default now());
alter table public.week_picks enable row level security;
alter table public.staff_power enable row level security;
revoke all on public.week_picks, public.staff_power from public, anon, authenticated;
grant select on public.week_picks, public.staff_power to authenticated;
grant all on public.week_picks, public.staff_power to service_role;
drop policy if exists week_picks_read on public.week_picks;
create policy week_picks_read on public.week_picks for select to authenticated using ((select public.is_member()));
drop policy if exists staff_power_read on public.staff_power;
create policy staff_power_read on public.staff_power for select to authenticated
  using ((select public.is_manager()) or staff_id = (select (public.app_member()).staff_id));
alter table public.day_commits add column if not exists wk jsonb;   -- { end: hết ngày nào, rev: phần chia hôm nay, base: số theo min, power: sức bán }

create or replace function public.week_pick_save(p_branch text, p_week date, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v jsonb;
begin
  m := public._require_member();
  if not public.is_manager() then raise exception 'Chỉ quản lý được chọn môn cho mốc thứ 2.'; end if;
  if p_branch is null or p_branch not in ('TGD', 'AAR') then raise exception 'Không rõ siêu thị.'; end if;
  if p_week is null or p_week < public.vn_today() or p_week > public.vn_today() + 6 then raise exception 'Đã sang tuần mới, tải lại trang rồi chọn lại.'; end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 40 then raise exception 'Danh sách môn không hợp lệ.'; end if;
  select coalesce(jsonb_agg(left(x, 120)), '[]'::jsonb) into v from jsonb_array_elements_text(coalesce(p_items, '[]'::jsonb)) x where btrim(x) <> '';
  insert into public.week_picks as w (week_end, branch, items, updated_by, updated_at) values (p_week, p_branch, v, m.email, now())
    on conflict (week_end, branch) do update set items = excluded.items, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return jsonb_build_object('status', 'success', 'items', v);
end $$;

-- p_power null = quay về số tool tự tính. NV chỉ sửa của mình, quản lý sửa được cho mọi bạn.
create or replace function public.staff_power_save(p_staff text, p_power numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; v_ym text := to_char(public.vn_today(), 'YYYY-MM'); v_t numeric; v_min numeric; v_floor numeric; c jsonb;
  v_days int := extract(day from (date_trunc('month', public.vn_today()) + interval '1 month - 1 day'))::int;
begin
  m := public._require_member();
  if p_staff is null or (p_staff is distinct from m.staff_id and not public.is_manager()) then raise exception 'Bạn chỉ sửa được sức bán của mình.'; end if;
  if not exists (select 1 from public.staff s where s.id = p_staff) then raise exception 'Không tìm thấy nhân viên.'; end if;
  if p_power is not null then
    select nullif(b.data #>> '{staff,revenue_target}', '')::numeric into v_t from public.bi_files b
      where b.kind = 'staff_card' and b.status = 'ok' and b.staff_id = p_staff and left(b.month::text, 7) = v_ym and coalesce(b.data #>> '{_check,hold}', 'false') <> 'true'
      order by b.data_through desc nulls last, b.processed_at desc limit 1;
    if coalesce(v_t, 0) <= 0 then raise exception 'Chưa có target tháng này trên thẻ BI nên chưa chỉnh được.'; end if;
    select s.value -> v_ym into c from public.settings s where s.key = 'STAFF_MIN';
    select x into v_min from unnest(array[nullif(c ->> p_staff, '')::numeric, nullif(c ->> 'all', '')::numeric, 115]) with ordinality t(x, o) where x between 50 and 300 order by o limit 1;
    v_floor := v_t * v_min / 100 / v_days;
    if p_power < v_floor - 0.05 then raise exception 'Không thấp hơn mức min: % triệu mỗi ngày.', replace(round(v_floor, 1)::text, '.', ','); end if;
    if p_power > v_floor * 10 then raise exception 'Số quá lớn, kiểm tra lại đơn vị (triệu đồng).'; end if;
  end if;
  insert into public.staff_power as w (staff_id, power, updated_by, updated_at) values (p_staff, p_power, m.email, now())
    on conflict (staff_id) do update set power = excluded.power, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return jsonb_build_object('status', 'success', 'power', p_power, 'floor', v_floor);
end $$;
revoke execute on function public.week_pick_save(text, date, jsonb), public.staff_power_save(text, numeric) from public, anon;
grant execute on function public.week_pick_save(text, date, jsonb), public.staff_power_save(text, numeric) to authenticated;
commit;