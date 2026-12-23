-- D141 (23/12, chủ quản): tab Tiếng Anh riêng, NV theo dõi tiến độ học và kết quả
--   en_state: thêm secs (thời gian học từng bài) cho màn Tiến độ
--   en_finish: chủ quản đang "Xem như nhân viên" thì không ghi kết quả thay bạn đó · học lại bài đã xong thì báo điểm cao nhất
create or replace function public.en_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); r jsonb := public._en_rule(); w date := date_trunc('week', public.vn_today())::date;
begin
  m := public._require_member();
  if m.staff_id is null or not coalesce((r ->> 'on')::boolean, true) or not public._en_learner(m.staff_id) then return jsonb_build_object('on', false, 'rule', r); end if;
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, t);
  return jsonb_build_object('on', true, 'rule', r, 'today', t, 'due', public._en_due(t), 'work', public._en_work(m.staff_id, t),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', e.d, 'n', e.n, 'done', e.done_at, 'score', e.score, 'secs', e.secs, 'missed', e.missed_at is not null, 'miss_n', e.miss_n, 'excused', e.excused_by is not null) order by e.n) from public.en_days e where e.staff_id = m.staff_id), '[]'::jsonb),
    'week_miss', (select count(*) from public.en_days e where e.staff_id = m.staff_id and e.miss_n is not null and e.d >= w),
    'locks', coalesce((select jsonb_agg(jsonb_build_object('from', x.lock_from, 'to', x.lock_to)) from (select lock_from, max(lock_to) lock_to from public.en_days where staff_id = m.staff_id and lock_to >= t group by 1 order by 1) x), '[]'::jsonb));
end $$;
create or replace function public.en_finish(p_n int, p_score int, p_secs int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; e public.en_days; r jsonb := public._en_rule(); v_first int; v_left int;
begin
  m := public._require_member();
  if m.staff_id is null or m.role <> 'employee' then raise exception 'Chỉ nhân viên học mới được ghi kết quả.'; end if;
  if exists (select 1 from public.memberships x where x.email = m.email and x.role <> 'employee') then raise exception 'Đang xem như nhân viên nên không ghi kết quả thay.'; end if;   -- D141: chủ quản bấm Xem như rồi học thử
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, public.vn_today());
  select * into e from public.en_days where staff_id = m.staff_id and n = p_n for update;
  if e.staff_id is null then raise exception 'Bài % chưa tới ngày học. Bạn học trước để luyện thêm được, chưa tính vào tiến độ.', p_n; end if;
  if coalesce(p_score, 0) < (r ->> 'pass')::int then raise exception 'Cần đúng từ % phần trăm mới qua bài.', r ->> 'pass'; end if;
  if e.done_at is null then
    select min(n) into v_first from public.en_days where staff_id = m.staff_id and done_at is null;
    if v_first < p_n then raise exception 'Học bù bài % trước rồi mới tới bài %.', v_first, p_n; end if;
  end if;
  update public.en_days set done_at = coalesce(done_at, now()), score = greatest(coalesce(score, 0), least(p_score, 100)), secs = secs + least(greatest(coalesce(p_secs, 0), 0), 7200), updated_at = now()
   where staff_id = m.staff_id and n = p_n;
  select count(*) into v_left from public.en_days where staff_id = m.staff_id and done_at is null;
  return jsonb_build_object('status', 'success', 'left', v_left, 'makeup', e.missed_at is not null, 'message', case when e.done_at is not null and p_score > e.score then format('Điểm bài %s tăng từ %s%% lên %s%%', p_n, e.score, least(p_score, 100)) when e.done_at is not null then format('Bài %s giữ điểm cao nhất %s%%', p_n, e.score) when e.missed_at is not null then format('Đã học bù bài %s', p_n) else format('Xong bài %s', p_n) end);
end $$;
