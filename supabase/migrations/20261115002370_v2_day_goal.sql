-- D177 (02/01/2027, chủ quản chốt): mức min của nhân viên chưa đặt riêng = đích doanh thu siêu thị của tháng (STORE_GOAL), thay cho 115% cố định.
--   Chỉ đổi mức sàn khi nhân viên tự chỉnh sức bán; phần còn lại của hàm giữ nguyên bản D132.
begin;
create or replace function public.staff_power_save(p_staff text, p_power numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; v_ym text := to_char(public.vn_today(), 'YYYY-MM'); v_t numeric; v_min numeric; v_floor numeric; c jsonb; g jsonb; mo jsonb;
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
    g := coalesce((select s.value from public.settings s where s.key = 'STORE_GOAL'), '{}'::jsonb); mo := coalesce(g -> 'months' -> v_ym, '{}'::jsonb);
    select x into v_min from unnest(array[nullif(c ->> p_staff, '')::numeric, nullif(c ->> 'all', '')::numeric,
      greatest(100, least(300, coalesce((mo ->> 'rev')::numeric, (mo ->> 'pct')::numeric, (g ->> 'rev')::numeric, (g ->> 'pct')::numeric, 120)))]) with ordinality t(x, o) where x between 50 and 300 order by o limit 1;
    v_floor := v_t * v_min / 100 / v_days;
    if p_power < v_floor - 0.05 then raise exception 'Không thấp hơn mức min: % triệu mỗi ngày.', replace(round(v_floor, 1)::text, '.', ','); end if;
    if p_power > v_floor * 10 then raise exception 'Số quá lớn, kiểm tra lại đơn vị (triệu đồng).'; end if;
  end if;
  insert into public.staff_power as w (staff_id, power, updated_by, updated_at) values (p_staff, p_power, m.email, now())
    on conflict (staff_id) do update set power = excluded.power, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return jsonb_build_object('status', 'success', 'power', p_power, 'floor', v_floor);
end $$;
revoke execute on function public.staff_power_save(text, numeric) from public, anon;
grant execute on function public.staff_power_save(text, numeric) to authenticated;
commit;
