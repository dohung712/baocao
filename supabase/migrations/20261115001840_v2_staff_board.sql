-- D90 (07/12, chủ quản): bảng theo dõi chi tiết NV, cả siêu thị cùng xem (🏅 Xếp hạng → 👥 Chi tiết NV) + thi đua siêu thị bấm môn → ai bán
--  bi_files RLS: NV chỉ thấy thẻ của mình → 3 hàm security definer trả số đã rút gọn (không trả ảnh / link / nhận xét nội bộ), mọi thành viên gọi được.

-- 1) Thẻ BI mới nhất của từng NV (tháng mới nhất, bỏ số nghi sai): số chính + % từng môn thi đua + môn chưa có số
create or replace function public.staff_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_month text;
begin
  perform public._require_member();
  select max(b.month::text) into v_month from public.bi_files b where b.kind = 'staff_card' and b.status = 'ok';
  return coalesce((
    select jsonb_agg(x.o order by x.rev desc nulls last)
    from (
      select distinct on (b.staff_id) (b.data -> 'staff' ->> 'revenue_qd')::numeric rev, b.data_through,
        jsonb_build_object(
          'staff_id', b.staff_id, 'name', coalesce(st.name, b.data -> 'staff' ->> 'name'), 'dept', st.dept,
          'through', b.data_through, 'month', b.month::text, 'processed_at', b.processed_at,
          'el', b.data -> 'days_elapsed', 'tot', b.data -> 'days_total',
          's', jsonb_build_object('revenue_qd', b.data -> 'staff' -> 'revenue_qd', 'revenue_target', b.data -> 'staff' -> 'revenue_target', 'pct_target', b.data -> 'staff' -> 'pct_target',
                'bills', b.data -> 'staff' -> 'bills', 'attach_pct', b.data -> 'staff' -> 'attach_pct', 'installment_pct', b.data -> 'staff' -> 'installment_pct',
                'contest_pct', b.data -> 'staff' -> 'contest_pct', 'contest_passed', b.data -> 'staff' -> 'contest_passed', 'contest_total', b.data -> 'staff' -> 'contest_total',
                'group_rank', b.data -> 'staff' -> 'group_rank', 'group_size', b.data -> 'staff' -> 'group_size'),
          'programs', case when jsonb_typeof(b.data -> 'programs') = 'array'
                           then (select coalesce(jsonb_agg(jsonb_build_object('name', p ->> 'name', 'pct', p -> 'pct')), '[]'::jsonb) from jsonb_array_elements(b.data -> 'programs') p) else '[]'::jsonb end,
          'nodata', case when jsonb_typeof(b.data -> 'nodata_programs') = 'array' then b.data -> 'nodata_programs' else '[]'::jsonb end) o
      from public.bi_files b left join public.staff st on st.id = b.staff_id
      where b.kind = 'staff_card' and b.status = 'ok' and b.staff_id is not null and b.month::text = v_month
        and not coalesce((b.data -> '_check' ->> 'hold')::boolean, false)
      order by b.staff_id, b.data_through desc nulls last, b.processed_at desc
    ) x), '[]'::jsonb);
end $$;
revoke execute on function public.staff_board() from public, anon;
grant execute on function public.staff_board() to authenticated;

-- 2) Phiếu 1 NV theo ngày: kết quả báo cáo từng môn mỗi ngày (daily_results) + số việc giao trong ngày (xong / trễ / bỏ lỡ)
create or replace function public.staff_sheet(p_staff text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_to date := least(coalesce(p_to, current_date), coalesce(p_from, current_date) + 62);
begin
  perform public._require_member();
  if not exists (select 1 from public.staff where id = p_staff) then raise exception 'Không tìm thấy nhân viên.'; end if;
  return jsonb_build_object(
    'results', (select coalesce(jsonb_agg(jsonb_build_object('d', r.report_date, 'item', r.item_name, 'actual', r.actual, 'pct', r.rate_pct, 'star', r.star_change, 'status', r.status) order by r.report_date, r.item_name), '[]'::jsonb)
                from public.daily_results r where r.staff_id = p_staff and r.report_date between p_from and v_to),
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('d', j.d, 'total', j.n, 'done', j.dn, 'late', j.lt, 'missed', j.ms, 'open', j.op) order by j.d), '[]'::jsonb)
             from (select (due_at at time zone 'Asia/Ho_Chi_Minh')::date d, count(*) n, count(*) filter (where status = 'done') dn,
                          count(*) filter (where status = 'done' and coalesce(late_min, 0) > 0) lt, count(*) filter (where status = 'missed') ms, count(*) filter (where status = 'todo') op
                   from public.jobs where staff_id = p_staff and not excused
                     and (due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and v_to group by 1) j));
end $$;
revoke execute on function public.staff_sheet(text, date, date) from public, anon;
grant execute on function public.staff_sheet(text, date, date) to authenticated;

-- 3) Cam kết + hành động của cả siêu thị theo vòng (không trả nội dung báo cáo)
create or replace function public.commit_board(p_round bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id bigint := p_round;
begin
  perform public._require_member();
  if v_id is null then select id into v_id from public.commit_rounds order by round_date desc limit 1; end if;
  return jsonb_build_object('round', v_id,
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'd', r.round_date, 'next', r.next_date) order by r.round_date desc), '[]'::jsonb) from (select * from public.commit_rounds order by round_date desc limit 10) r),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('staff_id', c.staff_id, 'name', st.name, 'item', c.item, 'target', c.target_pct, 'status', c.status, 'achieved', c.achieved_at is not null,
                'cur', coalesce(c.cur_pct, c.pct_now), 'verdict', c.verdict, 'acts', a.n, 'done', a.dn, 'open', a.op, 'over', a.ov, 'missed', a.ms, 'photo', a.ph) order by st.name, c.item), '[]'::jsonb)
             from public.commitments c join public.staff st on st.id = c.staff_id
             left join lateral (select count(*) n, count(*) filter (where j.status = 'done') dn, count(*) filter (where j.status = 'todo') op,
                                       count(*) filter (where j.status = 'todo' and j.due_at < now()) ov, count(*) filter (where j.status = 'missed') ms,
                                       count(*) filter (where j.status = 'done' and jsonb_array_length(j.photos) > 0) ph
                                from public.jobs j where j.id = any(c.job_ids) and j.src is null) a on true
             where c.round_id = v_id));
end $$;
revoke execute on function public.commit_board(bigint) from public, anon;
grant execute on function public.commit_board(bigint) to authenticated;
