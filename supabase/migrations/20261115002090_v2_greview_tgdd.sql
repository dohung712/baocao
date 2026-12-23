-- D142 (23/12/2026, chủ quản) Đánh giá Google: nhân viên TGDĐ cùng tham gia với Topzone. Vẫn 1 map TopZone 351, 1 đích 1000.
begin;
update public.settings s set value = s.value || '{"depts": ["Topzone", "TGDĐ"]}'::jsonb where s.key = 'GREVIEW';
create or replace function public.greview_claim(p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._greview_me(); v text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); t date := public.vn_today();
begin
  if length(v) not between 2 and 80 then raise exception 'Ghi đúng tên khách đang hiện trên Google.'; end if;
  if not exists (select 1 from public.staff s where s.id = m.staff_id and not s.hidden and public._greview_cfg() -> 'depts' ? s.dept) then raise exception 'Mục này chưa mở cho nhóm của bạn.'; end if;
  perform pg_advisory_xact_lock(hashtext('greview' || m.staff_id));
  if exists (select 1 from public.greview_claims c where c.staff_id = m.staff_id and lower(c.name) = lower(v) and c.d > t - 7 and c.st <> 'no') then raise exception 'Bạn đã ghi khách % rồi.', v; end if;
  if (select count(*) from public.greview_claims c where c.staff_id = m.staff_id and c.d = t) >= 40 then raise exception 'Hôm nay đã ghi 40 khách, báo quản lý kiểm tra giúp.'; end if;
  insert into public.greview_claims(staff_id, d, name) values (m.staff_id, t, v);
  return public._greview_own(m.staff_id);
end $$;
revoke execute on function public.greview_claim(text) from public, anon, authenticated;
grant execute on function public.greview_claim(text) to authenticated;
commit;
