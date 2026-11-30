-- 30/11/2026 Chủ quản: "Bảng Xếp hạng chỉ xếp bộ phận All In One".
-- rank_pool(): mã NV được xếp hạng = bộ phận (lịch ca gần nhất, hoặc chỉnh tay XEPCA_CFG.pos) khớp RANK_POS (mặc định ["All In One"]).
--   NV chưa có lịch ca (chưa rõ bộ phận) vẫn được xếp nếu thuộc nhóm (dept) đã có người All In One — vd NV Topzone mới.
--   RANK_POS = [] → xếp mọi NV (trả null). Chỉ trả mã NV, không trả số liệu.
insert into public.settings(key, value, updated_by) values ('RANK_POS', '["All In One"]'::jsonb, 'chu-quan') on conflict (key) do nothing;

create or replace function public.rank_pool() returns text[]
language sql stable security definer set search_path = '' as $$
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
$$;
revoke execute on function public.rank_pool() from public, anon;
grant execute on function public.rank_pool() to authenticated;