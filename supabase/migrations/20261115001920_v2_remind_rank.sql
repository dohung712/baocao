-- D115 (17/12, chủ quản): "🔔 Nên nhắc ai" — xếp hạng NV cần QL nhắc, KHÔNG dùng AI (không tốn lượt Gemini), chạy theo số thật:
--   ⚠️ việc quá hạn chưa nộp (×3) · ❌ việc bỏ lỡ từ hôm qua (×2) · ⏰ nộp trễ hôm nay (×1)
--   🎯 vòng cam kết đang chạy: môn CHƯA cam kết (×2) · môn 🔴 còn xa theo DỰ KIẾN tới hạn (×2, cùng công thức bảng cam kết)
-- Dùng ở: tin tóm tắt sáng / cuối ngày cho QL (Edge notify, _remind_rank) và thẻ 🔔 Nên nhắc ai ở 🏠 Hôm nay của QL (remind_suggest).
-- Không xếp QL / chủ quản và NV ẩn.
create or replace function public._remind_rank(p_date date default null)
returns table(staff_id text, name text, score int, reasons text[], job_ids bigint[])
language sql stable security definer set search_path = '' as $$
  with w as (select d, public._vn_ts(d - 1, '00:00') as t0, public._vn_ts(d, '00:00') as td, public._vn_ts(d + 1, '00:00') as t1
               from (select coalesce(p_date, public.vn_today()) as d) p),
  ql as (select m.staff_id from public.memberships m where m.active and m.role in ('owner', 'manager') and m.staff_id is not null),
  s as (select x.id, x.name from public.staff x where not x.hidden and x.id not in (select q.staff_id from ql q)),
  -- việc 2 ngày (hôm qua + hôm nay); "🔔 Lần 2: X" tính chung với X; lần 1 bỏ lỡ mà lần 2 đã nộp thì không tính bỏ lỡ
  j as (select x.staff_id, x.id, left(regexp_replace(x.title, '^🔔 Lần 2: ', ''), 40) as title, x.status, x.due_at, x.late_min from public.jobs x, w
         where not x.excused and not x.info and x.due_at >= w.t0 and x.due_at < w.t1 and x.staff_id in (select id from s)
           and not (x.status = 'missed' and exists (select 1 from public.jobs l2 where l2.src = 'late2:' || x.id and l2.status = 'done'))),
  jo as (select j.staff_id,
           count(*) filter (where j.status = 'todo' and j.due_at < now()) as over_n,
           array_agg(j.title order by j.due_at) filter (where j.status = 'todo' and j.due_at < now()) as over_t,
           array_agg(j.id order by j.due_at) filter (where j.status = 'todo' and j.due_at < now()) as over_id,
           count(distinct j.title) filter (where j.status = 'missed') as miss_n,
           array_agg(distinct j.title) filter (where j.status = 'missed') as miss_t,
           count(*) filter (where j.status = 'done' and coalesce(j.late_min, 0) > 0 and j.due_at >= (select td from w)) as late_n
          from j group by j.staff_id),
  c as (select m.staff_id, m.item, m.status, m.target_pct, m.achieved_at, coalesce(m.cur_pct, m.pct_now) as cur, m.cur_through, r.next_date
          from public.commitments m join public.commit_rounds r on r.id = m.round_id, w
         where r.id = (select r2.id from public.commit_rounds r2 where r2.round_date <= w.d and r2.next_date >= w.d order by r2.round_date desc limit 1)
           and m.staff_id in (select id from s)),   -- chỉ vòng mới nhất đang chạy (ngày báo cáo vòng cũ = ngày mở vòng mới)
  cp as (select c.*, case when c.cur is null then null when c.cur_through is null then c.cur
                          else c.cur + c.cur / extract(day from c.cur_through) * greatest(0, (c.next_date - c.cur_through) - 1) end as pj from c),
  cf as (select cp.*, (cp.status in ('committed', 'reported') and cp.achieved_at is null and cp.target_pct > 0 and cp.cur is not null and cp.cur < cp.target_pct
                       and not (cp.target_pct - cp.pj <= 30 or cp.pj / cp.target_pct >= 0.75)) as far from cp),
  co as (select cf.staff_id,
           count(*) filter (where cf.status in ('pending', 'none')) as nocm_n,
           array_agg(cf.item order by cf.item) filter (where cf.status in ('pending', 'none')) as nocm_t,
           count(*) filter (where cf.far) as far_n,
           array_agg(cf.item order by cf.item) filter (where cf.far) as far_t
          from cf group by cf.staff_id),
  x as (select s.id, s.name, jo.over_n, jo.over_t, jo.over_id, jo.miss_n, jo.miss_t, jo.late_n, co.nocm_n, co.nocm_t, co.far_n, co.far_t,
               (3 * coalesce(jo.over_n, 0) + 2 * coalesce(jo.miss_n, 0) + coalesce(jo.late_n, 0) + 2 * coalesce(co.far_n, 0) + 2 * coalesce(co.nocm_n, 0))::int as sc
          from s left join jo on jo.staff_id = s.id left join co on co.staff_id = s.id)
  select x.id, x.name, x.sc,
         array_remove(array[
           case when x.over_n > 0 then format('⚠️ %s việc quá hạn: %s%s', x.over_n, array_to_string(x.over_t[1:2], ', '), case when x.over_n > 2 then '…' else '' end) end,
           case when x.miss_n > 0 then format('❌ %s việc bỏ lỡ: %s%s', x.miss_n, array_to_string(x.miss_t[1:2], ', '), case when x.miss_n > 2 then '…' else '' end) end,
           case when x.nocm_n > 0 then format('🎯 chưa cam kết %s môn: %s', x.nocm_n, array_to_string(x.nocm_t[1:3], ', ')) end,
           case when x.far_n > 0 then format('🔴 cam kết còn xa %s môn: %s', x.far_n, array_to_string(x.far_t[1:3], ', ')) end,
           case when x.late_n > 0 then format('⏰ nộp trễ %s việc hôm nay', x.late_n) end
         ], null),
         coalesce(x.over_id, '{}')
    from x where x.sc > 0
   order by x.sc desc, x.name
   limit 15
$$;
revoke execute on function public._remind_rank(date) from public, anon, authenticated;
grant execute on function public._remind_rank(date) to service_role;

-- QL / chủ quản xem trên tool (chỉ NV mình phụ trách)
create or replace function public.remind_suggest(p_date date default null)
returns table(staff_id text, name text, score int, reasons text[], job_ids bigint[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._job_mgr();
  return query select r.staff_id, r.name, r.score, r.reasons, r.job_ids from public._remind_rank(p_date) r where public.can_see_staff(r.staff_id);
end $$;
revoke execute on function public.remind_suggest(date) from public, anon;
grant execute on function public.remind_suggest(date) to authenticated;
