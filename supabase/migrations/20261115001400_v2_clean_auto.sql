-- 01/12/2026 D47 🧹 Lịch vệ sinh tự vận hành (chủ quản chốt) — logic ở Edge Function advisor (_shared/cleanauto.ts, cron 10 phút / lần)
--   cleaning.late_at: đã xử lý "báo cáo trễ" (nộp ảnh sau ngày vệ sinh / không nộp) → 📥 Duyệt clean_late + việc đăng ký vệ sinh bù
--   CLEAN_AUTO (bật), CLEAN_AUTO_HM 09:00 (giao việc đăng ký cho ngày trống trong 2 ngày tới + xét trễ), CLEAN_SUM_HM 08:00 (tổng kết ngày 1 & 16),
--   CLEAN_LATE_FROM: luật trễ áp từ ngày vệ sinh này (không phạt ngược các ngày trước khi có luật)
alter table public.cleaning add column if not exists late_at timestamptz;
insert into public.settings(key, value, updated_by) values
  ('CLEAN_AUTO', 'true'::jsonb, 'chu-quan'), ('CLEAN_AUTO_HM', '"09:00"'::jsonb, 'chu-quan'), ('CLEAN_SUM_HM', '"08:00"'::jsonb, 'chu-quan'), ('CLEAN_LATE_FROM', '"2026-12-01"'::jsonb, 'chu-quan')
on conflict (key) do nothing;