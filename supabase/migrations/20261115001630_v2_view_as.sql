-- D72 (04/12, chủ quản): "👁️ Xem như nhân viên / quản lý" phải đúng QUYỀN của vai đó, không chỉ đổi giao diện.
-- Trình duyệt gửi header x-view-as ("emp:<base64 mã NV>" | "mgr:<base64 JSON bộ phận>"). CHỈ tài khoản chủ quản dùng được và CHỈ HẠ quyền;
-- tài khoản khác gửi header này không có tác dụng. Mọi RLS / hàm đều đi qua app_member() nên áp dụng đồng loạt.
create or replace function public.app_member() returns public.memberships
language sql stable security definer set search_path = '' as $$
  select x.* from public.memberships m
  cross join lateral (select coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-view-as', '') as h) v
  cross join lateral jsonb_populate_record(m, case
      when m.role = 'owner' and v.h ~ '^emp:[A-Za-z0-9+/]+=*$' then jsonb_build_object('role', 'employee', 'staff_id', convert_from(decode(substr(v.h, 5), 'base64'), 'utf8'), 'is_admin', false)
      when m.role = 'owner' and v.h ~ '^mgr:[A-Za-z0-9+/]+=*$' then jsonb_build_object('role', 'manager', 'stores', convert_from(decode(substr(v.h, 5), 'base64'), 'utf8')::jsonb, 'is_admin', false)
      else '{}'::jsonb end) x
  where m.email = lower(coalesce(auth.jwt() ->> 'email', '')) and m.active
$$;
