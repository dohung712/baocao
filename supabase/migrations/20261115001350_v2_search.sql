-- 01/12/2026 D45 🔎 Tìm kiếm toàn tool (chủ quản chốt): chỉ tra dữ liệu có trong cơ sở dữ liệu (không AI), phân quyền ở MÁY CHỦ.
--   Chủ sở hữu / QL: tìm được tất cả.
--   NV: tìm được NV · lịch ca + lịch bận của đồng nghiệp · việc + điểm việc của MÌNH (điểm cả đội chỉ khi chủ quản bật EMPLOYEE_SEE_LEADERBOARD)
--       · môn thi đua siêu thị. KHÔNG BAO GIỜ thấy: mọi thông tin của chủ sở hữu (mã NV gắn tài khoản owner), ca riêng tư (shifts.private)
--       của người khác, biên bản vi phạm, quỹ, cài đặt.
-- p_kind: staff | shift | busy | jobs | perf | viol | contest · p_from / p_to: khoảng ngày (tối đa 62 ngày) · p_staff: lọc mã NV
create or replace function public.search_q(p_kind text, p_from date default null, p_to date default null, p_staff text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.memberships; mgr boolean; owners text[]; lb boolean;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_from date := coalesce(p_from, v_today); v_to date := coalesce(p_to, coalesce(p_from, v_today)); x date;
  v_rows jsonb;
begin
  m := public._require_member();
  mgr := m.role in ('owner', 'manager');
  owners := array(select mm.staff_id from public.memberships mm where mm.role = 'owner' and mm.active and mm.staff_id is not null);
  lb := coalesce((select (value #>> '{}')::boolean from public.settings where key = 'EMPLOYEE_SEE_LEADERBOARD'), false);
  if v_to < v_from then x := v_from; v_from := v_to; v_to := x; end if;
  if v_to - v_from > 62 then v_to := v_from + 62; end if;

  if p_kind = 'staff' then
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'dept', s.dept, 'hidden', s.hidden) order by s.sort, s.id), '[]') into v_rows
      from public.staff s
     where (mgr or (not s.hidden and not (s.id = any(owners)) ) or s.id = m.staff_id);

  elsif p_kind = 'shift' then
    select coalesce(jsonb_agg(jsonb_build_object('staff_id', h.staff_id, 'd', h.d, 'slots', h.slots, 'pos', h.pos) order by h.d, h.staff_id), '[]') into v_rows
      from public.shifts h
     where h.d between v_from and v_to and (p_staff is null or h.staff_id = any(p_staff))
       and (mgr or h.staff_id = m.staff_id or (not h.staff_id = any(owners) and not coalesce(h.private, false)));

  elsif p_kind = 'busy' then
    select coalesce(jsonb_agg(jsonb_build_object('staff_id', b.staff_id, 'd', b.busy_date, 'type', b.type, 'shifts', b.shifts, 'bcnb', b.bcnb, 'off_ok', b.off_ok) order by b.busy_date, b.staff_id), '[]') into v_rows
      from public.busy b
     where b.busy_date between v_from and v_to and (p_staff is null or b.staff_id = any(p_staff))
       and (mgr or b.staff_id = m.staff_id or not b.staff_id = any(owners));

  elsif p_kind in ('jobs', 'perf') then
    -- jobs: danh sách việc (NV: chỉ việc của mình) · perf: số liệu để chấm điểm việc (NV: của mình; cả đội khi chủ quản cho xem BXH, trừ chủ sở hữu, không kèm tên việc)
    select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'staff_id', j.staff_id, 'type_id', j.type_id, 'template_id', j.template_id, 'src', j.src,
             'title', case when mgr or j.staff_id = m.staff_id then j.title end, 'due_at', j.due_at, 'status', j.status, 'late_min', j.late_min,
             'excused', j.excused, 'info', j.info, 'rejects', j.rejects, 'done_at', j.done_at,
             'note', case when mgr or j.staff_id = m.staff_id then j.note end, 'nph', coalesce(jsonb_array_length(j.photos), 0)) order by j.due_at desc), '[]') into v_rows
      from (select * from public.jobs jj
             where jj.due_at >= public._vn_ts(v_from, '00:00') and jj.due_at < public._vn_ts(v_to + 1, '00:00')
               and (p_staff is null or jj.staff_id = any(p_staff))
               and (mgr or jj.staff_id = m.staff_id or (p_kind = 'perf' and lb and not jj.staff_id = any(owners)))
             order by jj.due_at desc limit 4000) j;

  elsif p_kind = 'viol' then
    if not mgr then raise exception 'Biên bản chỉ quản lý tìm được.'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('staff_id', v.staff_id, 'd', v.v_date, 'time', v.v_time, 'type', v.type, 'note', v.note, 'points', v.points) order by v.v_date desc), '[]') into v_rows
      from public.violations v
     where v.v_date between v_from and v_to and (p_staff is null or v.staff_id = any(p_staff));

  elsif p_kind = 'contest' then
    select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'type', c.type, 'actual', c.actual, 'target', c.target, 'rate', c.rate_month, 'forecast', c.forecast, 'branch', c.branch) order by c.sort), '[]') into v_rows
      from public.store_contest c;

  else
    raise exception 'Loại tìm kiếm không hợp lệ.';
  end if;
  return jsonb_build_object('kind', p_kind, 'from', v_from, 'to', v_to, 'mgr', mgr, 'lb', lb, 'me', m.staff_id, 'rows', v_rows);
end $$;
revoke execute on function public.search_q(text, date, date, text[]) from public, anon;
grant execute on function public.search_q(text, date, date, text[]) to authenticated;
