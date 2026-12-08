-- D104 📥 Tải về & dọn ảnh: chủ quản xoá ẢNH minh chứng của việc đã nộp theo ngày / tuần / tháng (dữ liệu việc giữ nguyên)
--   Ảnh Drive → bỏ vào thùng rác Drive (Apps Script action delete), ảnh dự phòng Supabase (id "sb:") → xoá khỏi bucket thidua-v2.
--   jobs.photos = '[]', ghi lại thời điểm + số ảnh đã xoá để thống kê vẫn biết việc đó từng có bao nhiêu ảnh.
alter table public.jobs add column if not exists photos_purged_at timestamptz;
alter table public.jobs add column if not exists photos_purged_n int;
