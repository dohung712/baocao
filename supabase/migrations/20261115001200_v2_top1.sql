-- D30 🏆 Trợ Lý top 1 (29/11/2026, chủ quản chốt): mỗi NV 1 trợ lý riêng. 22:00 hằng ngày soạn bản tổng kết:
--   ✅ việc đã làm hôm nay (đúng hạn / trễ / bỏ lỡ, ảnh) · 📊 kết quả (doanh số BI, thi đua, sao, hạng, báo cáo ngày)
--   ⭐ đánh giá + 🎯 lời khuyên (AI viết riêng, giọng động viên, chỉ dựa số thật) · 📅 ngày mai: ca + việc quan trọng
-- Gửi thông báo đẩy → mở trang 🏆 Trợ Lý top 1. NV chỉ xem bản của mình; QL / Admin xem tất cả + nhận bản tổng hợp khi soạn xong.
create table if not exists public.top1_reports (
  id bigint generated always as identity primary key,
  staff_id text not null references public.staff(id) on update cascade on delete cascade,
  d date not null,
  data jsonb not null default '{}'::jsonb,   -- số liệu đã tính (để trang hiển thị bảng)
  text text not null default '',             -- bản tổng kết đầy đủ
  summary text not null default '',          -- 1 dòng cho thông báo đẩy
  pushed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (staff_id, d)
);
create index if not exists top1_reports_d_idx on public.top1_reports(d);
alter table public.top1_reports enable row level security;
drop policy if exists top1_read on public.top1_reports;
create policy top1_read on public.top1_reports for select to authenticated using (public.can_see_staff(staff_id));
grant select on public.top1_reports to authenticated;
revoke insert, update, delete on public.top1_reports from authenticated;
revoke all on public.top1_reports from anon;

insert into public.settings(key, value) values
  ('TOP1_ON', 'true'::jsonb), ('TOP1_TIME', '"22:00"'::jsonb), ('TOP1_BATCH', '5'::jsonb)
on conflict (key) do nothing;
