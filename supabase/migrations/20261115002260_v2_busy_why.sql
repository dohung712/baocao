-- D160 (25/12/2026, chủ quản): nói rõ từng bạn vì sao bị khoá đăng ký bận: đúng các ngày nhận cam kết trễ, các ngày quên bài Tiếng Anh, tuần bị khoá.
-- Chỉ đọc. Nhân viên chỉ xem được của mình (_member_for_staff). Điều kiện khoá vẫn do _busy_lock_why quyết định như cũ.
begin;
create or replace function public.busy_why(p_staff text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w0 date := date_trunc('week', public.vn_today())::date;
begin
  perform public._member_for_staff(p_staff);
  return jsonb_build_object(
    -- số người khác cùng siêu thị đã đăng ký từng ngày (đếm y như busy_set): nhân viên không đọc được hồ sơ người khác nên trang không tự đếm được
    'taken', coalesce((select jsonb_object_agg(q.busy_date, q.n) from (select b.busy_date, count(*) n from public.busy b join public.staff s on s.id = b.staff_id
      where b.busy_date between w0 and w0 + 27 and not s.hidden and b.staff_id <> p_staff and not (b.need_ok and b.off_ok is false)
        and coalesce(s.dept, '') = coalesce((select dept from public.staff where id = p_staff), '') group by 1) q), '{}'::jsonb),
    'commit', coalesce((select jsonb_agg(jsonb_build_object('wk', l.lock_week, 'days', (select jsonb_agg(c.d order by c.d) from public.day_commits c
        where c.staff_id = p_staff and c.late_at is not null and date_trunc('month', c.d) = date_trunc('month', l.d) and c.d <= l.d)) order by l.lock_week)
      from (select lock_week, max(d) d from public.day_commits where staff_id = p_staff and lock_week >= w0 group by 1) l), '[]'::jsonb),
    'en', case when public._en_free(p_staff) then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('from', l.lock_from, 'to', l.lock_to, 'days', (select jsonb_agg(e.d order by e.d) from public.en_days e
        where e.staff_id = p_staff and e.miss_n is not null and date_trunc('week', e.d) = date_trunc('week', l.d))) order by l.lock_from)
      from (select lock_from, max(lock_to) lock_to, max(d) d from public.en_days where staff_id = p_staff and miss_n is not null and lock_to >= w0 group by 1) l), '[]'::jsonb) end);
end $$;
revoke execute on function public.busy_why(text) from public, anon;
grant execute on function public.busy_why(text) to authenticated;
commit;
