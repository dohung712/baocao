-- 01/12/2026 D44b 📌 Triển khai công việc (chủ quản: "đưa thêm chức năng gửi ảnh hoặc copy nguyên triển khai công việc đưa vào · QL sắp xếp, điều chỉnh vị trí ưu tiên")
--   ql_posts: 1 bài triển khai = tiêu đề + nguyên văn nội dung dán vào + ảnh (đã tải lên Drive "Tool Báo Cáo / Công việc", cũng có trong ql_files)
--   prio: 1 🔴 Gấp · 2 🟡 Quan trọng · 3 ⚪ Thường — xếp theo prio rồi sort (QL kéo thả / ↑ ↓). done = đã xong (xuống cuối, mờ)
--   Toàn bộ danh sách được ghi thành "Triển khai công việc.html" trong cùng thư mục Drive (Edge Function tasks mode ql_posts_sync).
--   Chỉ quản lý / chủ quản (public.is_manager()).
create table if not exists public.ql_posts (
  id bigint generated always as identity primary key,
  title text not null default '',
  body text not null default '',
  images jsonb not null default '[]'::jsonb,
  prio int not null default 3 check (prio between 1 and 3),
  sort int not null default 0,
  done boolean not null default false,
  created_by text,
  created_at timestamptz not null default now(),
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.ql_posts enable row level security;
drop policy if exists ql_posts_mgr on public.ql_posts;
create policy ql_posts_mgr on public.ql_posts for all to authenticated using (public.is_manager()) with check (public.is_manager());
revoke all on public.ql_posts from anon, public;
grant select, insert, update, delete on public.ql_posts to authenticated;
grant all on public.ql_posts to service_role;
