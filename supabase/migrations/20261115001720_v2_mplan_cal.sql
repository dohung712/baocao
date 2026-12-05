-- D82 Kế hoạch quản lý: cấu hình nhắc qua Google Calendar / Gmail (danh sách email nhận thêm, mã đọc cho Apps Script). Chỉ quản lý.
create table if not exists public.mplan_cfg (
  key text primary key check (key in ('emails', 'feed_token')),
  value jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.mplan_cfg enable row level security;
drop policy if exists mplan_cfg_mgr on public.mplan_cfg;
create policy mplan_cfg_mgr on public.mplan_cfg for all to authenticated using (public.is_manager()) with check (public.is_manager());
revoke all on public.mplan_cfg from anon, public, authenticated;
grant select, insert, update, delete on public.mplan_cfg to authenticated;
grant all on public.mplan_cfg to service_role;
