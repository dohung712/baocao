-- D165 (26/12/2026, chủ quản) Tháng đã qua được để trống target (năm cũ chỉ còn doanh thu). Tháng này và tháng tới vẫn bắt buộc có target.
-- KHÔNG ghi số thật vào đây (kho mã công khai). Quyền giữ như mig 2280: chỉ quản lý, bảng khoá hẳn.
begin;
alter table public.month_revenue alter column target drop not null;
alter table public.month_revenue drop constraint if exists month_revenue_co_so;
alter table public.month_revenue add constraint month_revenue_co_so check (target is not null or actual is not null);

create or replace function public.month_rev_save(p_month text, p_through date, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; s text; t numeric; a numeric; today date := public.vn_today(); last date;
begin
  m := public._manager_scope(null, null);
  if p_month is null or p_month !~ '^20[2-9][0-9]-(0[1-9]|1[0-2])$' then raise exception 'Chọn tháng cần nhập.'; end if;
  if p_month > to_char(today + interval '3 months', 'YYYY-MM') then raise exception 'Chỉ nhập trước được tối đa 3 tháng.'; end if;
  last := ((p_month || '-01')::date + interval '1 month' - interval '1 day')::date;
  if p_through = last then p_through := null; end if;
  if p_through is not null and (to_char(p_through, 'YYYY-MM') <> p_month or p_through > today) then raise exception 'Ngày tính tới phải nằm trong tháng đang nhập và không quá hôm nay.'; end if;
  foreach s in array array['TGD', 'AAR'] loop
    t := (p_rows -> s ->> 't')::numeric; a := (p_rows -> s ->> 'a')::numeric;
    if t <= 0 or t >= 1000000 then raise exception 'Target phải là số triệu lớn hơn 0.'; end if;
    if t is null and p_month >= to_char(today, 'YYYY-MM') then raise exception 'Tháng này và tháng tới phải có target.'; end if;
    if t is null and a is null then raise exception 'Tháng không có target thì phải có doanh thu.'; end if;
    if a < 0 or a >= 1000000 then raise exception 'Doanh thu phải là số triệu từ 0 trở lên.'; end if;
    if a is not null and p_month > to_char(today, 'YYYY-MM') then raise exception 'Tháng chưa tới thì chỉ nhập target.'; end if;
    if a is not null and p_through is null and last > today then raise exception 'Tháng chưa hết: chọn ngày số liệu tính tới.'; end if;
    insert into public.month_revenue(month, store, target, actual, through, updated_by) values (p_month, s, t, a, case when a is null then null else p_through end, m.email)
      on conflict (month, store) do update set target = excluded.target, actual = excluded.actual, through = excluded.through, updated_at = now(), updated_by = excluded.updated_by;
  end loop;
end $$;
revoke execute on function public.month_rev_save(text, date, jsonb) from public, anon;
grant execute on function public.month_rev_save(text, date, jsonb) to authenticated;
commit;
