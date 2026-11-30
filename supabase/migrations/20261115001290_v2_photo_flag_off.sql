-- 30/11/2026 Chủ quản: "Ảnh báo cáo bị gắn cờ hôm nay hiển thị hơi nhiều → tạm ẩn chức năng gắn cờ".
-- PHOTO_FLAG_ON = false: không quét ảnh trùng / ảnh cũ / AI lấy mẫu nữa, các cờ đang mở bị ẩn khỏi 📥 Duyệt + bản tin (không xoá).
-- Bật lại: 🤖 Trợ lý AI → 📸 Kiểm tra ảnh báo cáo → tick "Đang bật".
insert into public.settings(key, value, updated_by) values ('PHOTO_FLAG_ON', 'false'::jsonb, 'chu-quan')
on conflict (key) do update set value = 'false'::jsonb, updated_by = 'chu-quan', updated_at = now();