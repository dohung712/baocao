-- 02/12/2026 D55 Tăng tốc: quyền đọc (RLS) kiểm tra 1 LẦN mỗi truy vấn thay vì mỗi dòng.
--   can_see_staff(x)  → (select is_manager()) or x = (select (app_member()).staff_id)   — đúng cùng nghĩa với hàm can_see_staff
--   is_member() / is_manager() / is_owner() / is_admin() / (app_member()).cột → bọc (select …) để Postgres tính 1 lần (InitPlan)
-- Chỉ đổi điều kiện ĐỌC (USING) của các chính sách SELECT / ALL trong schema public; không đổi ai được xem gì.
do $mig$
declare p record; q text; n int := 0;
begin
  perform set_config('search_path', 'public, extensions', true);
  for p in select c.relname, pol.polname, pg_get_expr(pol.polqual, pol.polrelid) e
             from pg_policy pol join pg_class c on c.oid = pol.polrelid
            where c.relnamespace = 'public'::regnamespace and pol.polcmd in ('r', '*') and pol.polqual is not null
              and pg_get_expr(pol.polqual, pol.polrelid) ~ '(can_see_staff|is_member|is_manager|is_owner|is_admin|app_member)\('
              and pg_get_expr(pol.polqual, pol.polrelid) !~* 'select' loop
    q := p.e;
    q := regexp_replace(q, '\mcan_see_staff\(([a-z_]+)\)', '((select public.is_manager()) or \1 = (select (public.app_member()).staff_id))', 'g');
    q := regexp_replace(q, '(?<!public\.)\m(is_member|is_owner|is_admin|is_manager)\(\)', '(select public.\1())', 'g');
    q := regexp_replace(q, '\(app_member\(\)\)\.([a-z_]+)', '(select (public.app_member()).\1)', 'g');
    execute format('alter policy %I on public.%I using (%s)', p.polname, p.relname, q);
    n := n + 1;
  end loop;
  raise notice 'RLS nhanh: % chính sách', n;
end $mig$;
