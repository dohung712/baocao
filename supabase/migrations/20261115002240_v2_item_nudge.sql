-- D158 (25/12/2026, chủ quản) Sức khỏe, phần Theo dõi: ghi lại lần quản lý nhắc 1 bạn về 1 môn thi đua, để biết nhắc rồi có ra số chưa.
begin;
create table if not exists public.item_nudges (
  staff_id text not null references public.staff(id) on delete cascade,
  item text not null check (length(item) between 1 and 120),
  d date not null default public.vn_today(),
  by_email text,
  at timestamptz not null default now(),
  primary key (staff_id, item, d)
);
alter table public.item_nudges enable row level security;
revoke all on public.item_nudges from anon, authenticated;

-- Ghi sau khi đã gửi thông báo. Cùng phạm vi với nút Nhắc: quản lý chỉ nhắc được siêu thị của mình. Nhắc lại trong ngày thì giữ 1 dòng.
create or replace function public.nudge_save(p_staff text, p_items text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; n integer;
begin
  m := public._manager_scope(p_staff, null);
  if p_staff is null or not exists (select 1 from public.staff s where s.id = p_staff and not s.hidden and (m.role = 'owner' or s.dept = any(m.stores))) then raise exception 'Ngoài phạm vi của bạn.'; end if;
  if coalesce(cardinality(p_items), 0) not between 1 and 40 then raise exception 'Chưa chọn môn.'; end if;
  insert into public.item_nudges(staff_id, item, by_email) select distinct p_staff, trim(x), m.email from unnest(p_items) x where length(trim(x)) between 1 and 120
    on conflict (staff_id, item, d) do update set at = now(), by_email = excluded.by_email;
  get diagnostics n = row_count; return n;
end $$;

-- 31 ngày gần nhất, chỉ quản lý
create or replace function public.nudge_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._manager_scope(null, null);
  return coalesce((select jsonb_agg(jsonb_build_object('s', x.staff_id, 'i', x.item, 'd', x.d) order by x.d desc, x.staff_id, x.item) from public.item_nudges x where x.d >= public.vn_today() - 31), '[]'::jsonb);
end $$;
revoke execute on function public.nudge_save(text, text[]), public.nudge_list() from public, anon;
grant execute on function public.nudge_save(text, text[]), public.nudge_list() to authenticated;
commit;
