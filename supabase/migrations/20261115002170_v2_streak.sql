-- D151 (24/12/2026, chủ quản chốt) Sức khỏe 7 ngày: số BI từng ngày của mọi nhân viên để tính chuỗi (cách tính ở streak-lib.js)
--   _streak_data = bản cho máy chủ (Telegram sáng, đề xuất cam kết) · streak_board = bản cho trang web: đã đăng nhập là xem được cả siêu thị, giống Xếp hạng
create or replace function public._streak_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  with w as (select public.vn_today() as t, public.vn_today() - 31 as f),
  s as (select x.id, x.name, x.dept from public.staff x where not x.hidden and x.dept in ('TGDĐ', 'Topzone')),
  c as (select distinct on (b.staff_id, b.data_through) b.staff_id, b.data_through as d, b.data
          from public.bi_files b join s on s.id = b.staff_id, w
         where b.kind = 'staff_card' and b.status = 'ok' and b.data_through >= w.f and b.data_through < w.t
           and not coalesce((b.data -> '_check' ->> 'hold')::boolean, false)
         order by b.staff_id, b.data_through, b.processed_at desc)
  select jsonb_build_object(
    'today', w.t, 'from', w.f,
    'alias', coalesce((select value from public.settings where key = 'BI_ALIAS'), '{}'::jsonb),
    'items', coalesce((select jsonb_agg(distinct i.name) from public.store_contest i where i.branch in ('TGD', 'AAR')), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'dept', s.dept) order by s.id) from s), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object('s', c.staff_id, 'd', c.d, 'r', c.data -> 'staff' -> 'revenue_qd', 't', c.data -> 'staff' -> 'revenue_target', 'n', c.data -> 'staff' -> 'contest_total',
        'p', case when jsonb_typeof(c.data -> 'programs') = 'array' then (select coalesce(jsonb_agg(jsonb_build_array(p ->> 'name', p -> 'pct')), '[]'::jsonb) from jsonb_array_elements(c.data -> 'programs') p) else '[]'::jsonb end,
        'z', case when jsonb_typeof(c.data -> 'nodata_programs') = 'array' then c.data -> 'nodata_programs' else '[]'::jsonb end) order by c.staff_id, c.d) from c), '[]'::jsonb),
    'off', coalesce((select jsonb_agg(jsonb_build_object('s', h.staff_id, 'd', h.d)) from public.shifts h join s on s.id = h.staff_id
        where h.d >= w.f and h.d < w.t and coalesce(cardinality(h.slots), 0) = 0 and (h.ranges is null or to_jsonb(h.ranges) in ('[]'::jsonb, 'null'::jsonb))), '[]'::jsonb),
    'commits', coalesce((select jsonb_agg(jsonb_build_object('s', k.staff_id, 'd', k.d,
        'i', case when jsonb_typeof(k.pick) = 'array' then (select coalesce(jsonb_agg(distinct x ->> 'n'), '[]'::jsonb) from jsonb_array_elements(k.pick) x) else '[]'::jsonb end,
        'ok', case when jsonb_typeof(k.got_items) = 'array' then (select coalesce(jsonb_agg(distinct x ->> 'n'), '[]'::jsonb) from jsonb_array_elements(k.got_items) x where x -> 'ok' = 'true'::jsonb) else '[]'::jsonb end))
        from public.day_commits k join s on s.id = k.staff_id where k.accepted_at is not null and k.d >= date_trunc('month', w.t)::date and k.d <= w.t), '[]'::jsonb))
  from w
$$;
revoke execute on function public._streak_data() from public, anon, authenticated;
grant execute on function public._streak_data() to service_role;

create or replace function public.streak_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_member();
  return public._streak_data();
end $$;
revoke execute on function public.streak_board() from public, anon;
grant execute on function public.streak_board() to authenticated;
