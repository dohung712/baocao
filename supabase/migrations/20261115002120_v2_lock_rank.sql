-- 23/12/2026 Chủ quản: hai hàm xếp hạng chỉ dành cho người của siêu thị 351 (đăng nhập chưa đủ, phải có trong memberships).
--  • rank_pool(): thêm _require_member(), cách tính giữ nguyên bản 001300. Máy chủ (service_role, Agent Thi Đua) gọi như cũ.
--  • staff_total(): chỉ các hàm bên trong dùng (report_form, _compute_report, leaderboard, reset_stars, set_staff_total…).
--    Giao diện đọc tổng sao ở view staff_stars (có RLS) nên thu quyền gọi thẳng.
create or replace function public.rank_pool() returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then perform public._require_member(); end if;
  return (
    with cfg as (
      select coalesce((select value from public.settings where key = 'RANK_POS'), '["All In One"]'::jsonb) k,
             coalesce((select value -> 'pos' from public.settings where key = 'XEPCA_CFG'), '{}'::jsonb) ov),
    p as (select distinct on (staff_id) staff_id, pos from public.shifts where coalesce(pos, '') <> '' order by staff_id, d desc),
    s as (select st.id, st.dept, coalesce(nullif((select c.ov ->> st.id from cfg c), ''), p.pos) pos
          from public.staff st left join p on p.staff_id = st.id),
    m as (select s.*, exists (select 1 from cfg c, jsonb_array_elements_text(case when jsonb_typeof(c.k) = 'array' then c.k else '[]'::jsonb end) x
                              where btrim(x) <> '' and lower(s.pos) like '%' || lower(btrim(x)) || '%') ok from s)
    select case when (select count(*) from cfg c, jsonb_array_elements_text(case when jsonb_typeof(c.k) = 'array' then c.k else '[]'::jsonb end) x where btrim(x) <> '') = 0 then null
                else array(select m.id from m where m.ok or (m.pos is null and m.dept in (select m2.dept from m m2 where m2.ok))) end
  );
end $$;
revoke execute on function public.rank_pool() from public, anon;
grant execute on function public.rank_pool() to authenticated, service_role;

revoke execute on function public.staff_total(text) from public, anon, authenticated;
grant execute on function public.staff_total(text) to service_role;
