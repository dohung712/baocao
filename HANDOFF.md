# HANDOFF: bối cảnh ngắn

- Tool "Thi Đua & BXH v2" cho Siêu thị 351 Nguyễn Hữu Thọ (TGDĐ, Topzone, PG). Web: https://dohung712.github.io/baocao/v2/
- Đang chạy thật: `v2/` + `supabase/` (project `iauxgnnybhzqeirnqaen`). `v3/index.html` tự chuyển sang `v2/`; v2 còn nạp vài trang trong `v3/js/pages/`.
- Bản cũ v1, không dùng: `index.html`, `portal.js`, `backend/`, `README.md` ở gốc.
- Deploy: push `main`. GitHub Pages dựng `v2/`; đổi `supabase/**` thì workflow "Supabase v2 deploy" áp migration và Edge Functions.
- Số BI tính bằng **triệu đồng** (895 = 895 triệu).
- Gemini miễn phí khoảng 20 lượt / ngày / mô hình, dùng chung mọi AI.
- Số migration: luôn xem `ls supabase/migrations | tail -1`, lấy số lớn hơn.

Chỉ mở khi cần: cách chạy thử, cấu trúc thư mục, việc dở và lỗi đã biết ở `docs/lich-su-handoff.md` (mục 2, 4, 7, 8); vai trò, luật tính, cài đặt ở `docs/luat-cai-dat.md`; checklist ở `docs/kiem-tra.md`.
