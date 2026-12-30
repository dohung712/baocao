-- D168 (30/12/2026, chủ quản): tab Truyền thông chia 5 tab nhỏ (Tổng quan, MXH, Roadshow, Livestream, Tờ rơi) để theo dõi từng việc.
-- media_watch: 7 ngày gần nhất của từng mục + các việc lặp lại nhóm "Truyền thông" của ngày đang xem (cả việc cũ đã ngừng, để còn lịch sử) + tờ rơi.
--   Không có ảnh, chỉ số lượng và tên. NV: việc lặp lại và tờ rơi chỉ thấy phần của mình.
create or replace function public.media_watch(p_date date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; d0 date := least(coalesce(p_date, public.vn_today()), public.vn_today()); c jsonb := public._media_cfg(); mgr boolean; v_from date; v_days jsonb; v_jobs jsonb; v_fl jsonb;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  v_from := greatest(d0 - 6, coalesce(nullif(c ->> 'from', '')::date, d0));
  select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date,
      'items', (select jsonb_agg(jsonb_build_object('kind', k.kind, 'channel', k.ch, 'name', (select name from public.staff where id = w.s), 'off', public._media_off(w.s, g.d::date),
            'n', coalesce(jsonb_array_length(x.shots), 0), 'min', (c ->> (k.kind || '_min'))::int, 'ok', x.done_at is not null, 'late', coalesce(x.late, false), 'at', x.done_at, 'due', public._media_due(g.d::date, k.kind || '_hm')) order by k.o)
          from (values ('mxh', 'tz', 1), ('mxh', 'tgdd', 2), ('live', 'tz', 3), ('live', 'tgdd', 4)) k(kind, ch, o)
          left join public.media_days x on x.d = g.d::date and x.kind = k.kind and x.channel = k.ch cross join lateral (select public._media_who(g.d::date, k.kind, k.ch) s) w),
      'rs', jsonb_build_object('need', (c ->> 'rs_people')::int, 'due', public._media_due(g.d::date, 'rs_hm'),
          'done', (select coalesce(jsonb_agg(distinct s.name), '[]'::jsonb) from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = g.d::date and r.report_date is not null),
          'moved', (select coalesce(jsonb_agg(distinct s.name), '[]'::jsonb) from public.roadshow r join public.staff s on s.id = r.staff_id where r.makeup_for = g.d::date))) order by g.d desc), '[]'::jsonb)
    into v_days from generate_series(v_from::timestamp, d0::timestamp, interval '1 day') g(d);
  -- việc lặp lại nhóm Truyền thông: đúng ngày, hoặc hôm nay thì cả việc nộp trước được (hạn trong 3 ngày tới)
  select coalesce(jsonb_agg(jsonb_build_object('title', y.title, 'live', y.title ~* 'live', 'due', y.due_at, 'total', y.total, 'done', y.done, 'off', not y.active, 'miss', case when mgr then y.miss else '[]'::jsonb end) order by y.due_at, y.title), '[]'::jsonb)
    into v_jobs from (
      select t.title, t.active, j.due_at, count(*) total, count(*) filter (where j.status = 'done') done, coalesce(jsonb_agg(s.name order by s.name) filter (where j.status <> 'done'), '[]'::jsonb) miss
        from public.jobs j join public.job_templates t on t.id = j.template_id join public.staff s on s.id = j.staff_id
       where t.raw ->> 'nhom viec' ~* 'truyền thông' and (mgr or j.staff_id = m.staff_id)
         and j.due_at >= public._vn_ts(d0, '00:00') and j.due_at < public._vn_ts(d0 + case when d0 = public.vn_today() then 4 else 1 end, '00:00')
       group by t.title, t.active, j.due_at) y;
  select jsonb_build_object('name', c1.name, 'from', c1.start_date, 'to', c1.end_date, 'total', count(a.id), 'done', count(a.done_at), 'qty', coalesce(sum(a.qty), 0), 'done_qty', coalesce(sum(coalesce(a.done_qty, a.qty)) filter (where a.done_at is not null), 0))
    into v_fl from public.flyer_campaigns c1 join public.flyer_tasks t on t.campaign_id = c1.id join public.flyer_assign a on a.task_id = t.id
   where c1.start_date <= d0 and c1.end_date >= d0 - 2 and (mgr or a.staff_id = m.staff_id) group by c1.id order by c1.end_date desc, c1.id desc limit 1;
  return jsonb_build_object('d', d0, 'days', v_days, 'jobs', v_jobs, 'flyer', v_fl);
end $$;
revoke execute on function public.media_watch(date) from public, anon; grant execute on function public.media_watch(date) to authenticated;
