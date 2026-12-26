-- D165 (26/12/2026, chủ quản) Doanh thu và target theo tháng của 2 siêu thị. Chỉ quản lý xem và nhập: bảng khoá hẳn, chỉ đi qua 3 hàm có kiểm quyền.
-- KHÔNG ghi số thật vào đây (kho mã công khai): số nhập trong tool hoặc nạp thẳng vào Supabase.
begin;
create table if not exists public.month_revenue (
  month text not null check (month ~ '^20[2-9][0-9]-(0[1-9]|1[0-2])$'),
  store text not null check (store in ('TGD', 'AAR')),
  target numeric(12, 2) not null check (target > 0 and target < 1000000),      -- triệu, doanh thu quy đổi
  actual numeric(12, 2) check (actual >= 0 and actual < 1000000),              -- trống = mới có target
  through date,                                                                -- trống = đủ cả tháng, có ngày = mới tính tới hết ngày đó
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (month, store),
  check (through is null or to_char(through, 'YYYY-MM') = month)
);
alter table public.month_revenue enable row level security;
revoke all on public.month_revenue from public, anon, authenticated;

create or replace function public.month_rev_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._manager_scope(null, null);
  return coalesce((select jsonb_agg(jsonb_build_object('m', r.month, 's', r.store, 't', r.target, 'a', r.actual, 'to', r.through) order by r.month, r.store) from public.month_revenue r), '[]'::jsonb);
end $$;

-- Lưu 1 tháng, luôn đủ 2 siêu thị: p_rows = {"TGD": {"t": số, "a": số hoặc null}, "AAR": {…}}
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
    if t is null or t <= 0 or t >= 1000000 then raise exception 'Target phải là số triệu lớn hơn 0.'; end if;
    if a < 0 or a >= 1000000 then raise exception 'Doanh thu phải là số triệu từ 0 trở lên.'; end if;
    if a is not null and p_month > to_char(today, 'YYYY-MM') then raise exception 'Tháng chưa tới thì chỉ nhập target.'; end if;
    if a is not null and p_through is null and last > today then raise exception 'Tháng chưa hết: chọn ngày số liệu tính tới.'; end if;
    insert into public.month_revenue(month, store, target, actual, through, updated_by) values (p_month, s, t, a, case when a is null then null else p_through end, m.email)
      on conflict (month, store) do update set target = excluded.target, actual = excluded.actual, through = excluded.through, updated_at = now(), updated_by = excluded.updated_by;
  end loop;
end $$;

-- Xoá 1 tháng nhập nhầm
create or replace function public.month_rev_del(p_month text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._manager_scope(null, null);
  delete from public.month_revenue where month = p_month;
  if not found then raise exception 'Tháng này chưa có số.'; end if;
end $$;
revoke execute on function public.month_rev_list(), public.month_rev_save(text, date, jsonb), public.month_rev_del(text) from public, anon;
grant execute on function public.month_rev_list(), public.month_rev_save(text, date, jsonb), public.month_rev_del(text) to authenticated;
commit;
