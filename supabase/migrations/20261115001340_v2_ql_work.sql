-- D44 🗂️ Công việc (01/12/2026, chủ quản yêu cầu): trang riêng cho QL
--   • Link quan trọng phục vụ công việc (ql_links: nhóm, tên, link, ghi chú, thứ tự)
--   • Dán / kéo thả / chọn ảnh, file → Google Drive "Tool Báo Cáo / Công việc" (ql_files ghi lại từng file)
--   • Danh sách link cũng được ghi thành file "Link công việc.html" trong cùng thư mục Drive (Edge Function tasks mode ql_links_sync)
--   Chỉ quản lý / chủ quản (public.is_manager()) xem, sửa được — NV không thấy.
create table if not exists public.ql_links (
  id bigint generated always as identity primary key,
  grp text not null default '',
  title text not null,
  url text not null,
  note text not null default '',
  sort int not null default 0,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.ql_files (
  id bigint generated always as identity primary key,
  file_id text not null unique,
  name text not null,
  mime text not null default '',
  size bigint,
  url text not null default '',
  note text not null default '',
  created_by text,
  created_at timestamptz not null default now()
);
alter table public.ql_links enable row level security;
alter table public.ql_files enable row level security;
drop policy if exists ql_links_mgr on public.ql_links;
create policy ql_links_mgr on public.ql_links for all to authenticated using (public.is_manager()) with check (public.is_manager());
drop policy if exists ql_files_mgr on public.ql_files;
create policy ql_files_mgr on public.ql_files for all to authenticated using (public.is_manager()) with check (public.is_manager());
revoke all on public.ql_links, public.ql_files from anon, public;
grant select, insert, update, delete on public.ql_links, public.ql_files to authenticated;
grant all on public.ql_links, public.ql_files to service_role;
insert into public.settings(key, value, updated_by) values ('QL_WORK_PATH', '["Tool Báo Cáo", "Công việc"]'::jsonb, 'chu-quan') on conflict (key) do nothing;
