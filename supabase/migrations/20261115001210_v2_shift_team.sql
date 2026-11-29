-- D31 Ca cả nhóm cho NV (29/11/2026, chủ quản yêu cầu): NV xem được ca của TẤT CẢ nhân viên, trừ Quản lý và Trưởng ca.
-- Lý do cũ: NV chỉ đọc được dòng staff của chính mình (can_see_staff) nên ca người khác không có tên → bị lọc mất.
-- shift_team trả tên + ca; NV: bỏ ca riêng tư (bộ phận trong file thuộc SHIFT_PRIVATE_POS) và NV thuộc bộ phận Quản lý / Trưởng ca. QL: thấy hết (private = true để đánh dấu 🔒).
create or replace function public.shift_team(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean;
begin
  m := public._require_member();
  v_mgr := public.is_manager();
  if p_to < p_from or p_to - p_from > 31 then raise exception 'Khoảng ngày không hợp lệ (tối đa 31 ngày).'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('staff_id', sh.staff_id, 'name', st.name, 'dept', st.dept, 'd', sh.d, 'slots', to_jsonb(sh.slots),
             'private', sh.private or public._shift_private(st.dept)) order by sh.d, st.sort, st.name)
      from public.shifts sh join public.staff st on st.id = sh.staff_id and not st.hidden
     where sh.d between p_from and p_to
       and (v_mgr or sh.staff_id = m.staff_id or not (sh.private or public._shift_private(st.dept)))), '[]'::jsonb);
end $$;
revoke execute on function public.shift_team(date, date) from public, anon;
grant execute on function public.shift_team(date, date) to authenticated;
