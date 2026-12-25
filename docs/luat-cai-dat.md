# Vai trò, luật tính, cài đặt, kỹ thuật

## Vai trò và đăng nhập

| Vai trò | Đăng nhập | Thấy gì |
|---|---|---|
| **Chủ quản** (owner) | email `dohung712@gmail.com` + mật khẩu (hoặc link/mã qua email) | Tất cả, kể cả Cài đặt, Môn, Tài khoản, Phân quyền, Nhật ký, dán target tháng |
| **Quản lý** (manager) | email + mật khẩu | Quản lý: Duyệt, Điểm & DT, Khoá sổ, Nhân sự, Telegram (trong các bộ phận được giao) |
| **Nhân viên** (employee) | **Mã NV** + mật khẩu (tài khoản nội bộ `nv<mã>@thidua351.vn`) | Báo cáo, CV, Xếp hạng, Của tôi… (trừ các trang/chức năng bị ẩn ở F4) |


## Luật tính

**Sao ngày (B3)**: % = thực đạt ÷ target ngày.
- Đạt ≥ 100% thì **Về số**, cộng `bonus_star` của môn. Chỉ môn đánh dấu mới nhân: môn X2 hoặc X3 đạt ≥ `DOUBLE_BONUS_RATE` (150%) → ×2; môn X3 đạt ≥ `TRIPLE_BONUS_RATE` (200%) → ×3.
- Dưới 100% thì **Chưa về**, chuỗi ngày chưa về tăng lên (chỉnh bằng giao diện ở F2b, có bảng xem trước; "ngày thứ N" trên giao diện = chuỗi N−1 trong cài đặt; tăng ca = 99 nghĩa là không dùng):
  - chuỗi < `STREAK_OVERTIME` (3) và < `STREAK_PENALTY_STAR` (5): chỉ ghi nhận;
  - chuỗi ≥ `STREAK_OVERTIME`: tăng ca;
  - chuỗi ≥ `STREAK_PENALTY_STAR`: trừ `penalty_star` × hệ số. Hệ số là 1,5 / 2 / 5 khi chuỗi đạt `PEN_T2_MIN` / `PEN_T3_MIN` / `PEN_T4_MIN` (4 / 6 / 8). Không đủ sao thì chuyển sang tăng ca.
  - `ITEM_RULES` chỉnh riêng ot/pen/noPen theo môn, bộ phận hoặc NV.
- Nộp sau `CUTOFF_TIME` (22:20): trừ `LATE_STEP` × số lần trễ trong tháng.

**Điểm xếp hạng (C10)**, kỳ tháng hoặc tuần (target tính theo tỷ lệ số ngày của kỳ):
- DT = `W_REVENUE` (40) × min(1, lũy kế DT ÷ target DT)
- Thi đua = `W_CONTEST` (40) × trung bình min(1, lũy kế môn ÷ target tháng môn)
- Phục vụ = `W_SERVICE` (20) × điểm thô ÷ điểm thô cao nhất siêu thị. Điểm thô = 5★ − 4★×1 − 3★×2 − 2★×3 − 1★×4 − khiếu nại×5 (`RATING_DEDUCT`).
- Vi phạm: − `VIOLATION_POINTS` (2) mỗi lỗi, trừ vào tổng.

**Target tháng (C1–C3)**:
- Target tháng mỗi NV = Tổng ÷ số NS trong báo cáo.
- Target báo cáo ngày = 200% × target tháng ÷ số ngày làm việc (mặc định số ngày trong tháng − `DAYS_OFF`), làm tròn lên, tối thiểu 0,5. Điểm thi đua xếp hạng vẫn so với target tháng.

## Cài đặt (bảng `settings`)
`JOB_MISS_HOURS JOB_REMIND_BEFORE_MIN JOB_REMIND_LEAN_MIN NOTIFY_LEAN QL_BRIEF_ON QL_BRIEF_AM QL_BRIEF_PM JOB_DRIVE_PATH SHIFT_DRIVE_PATH SHIFT_SLOTS SHIFT_LAST PG_DEPTS PG_ADDONS TASK_HIDE_GRACE_DAYS TASK_AUTO_HIDE_DAYS FUND_CATEGORIES FUND_PARTNERS FUND_IMPORTED_AT HELP_DELAY_S DAILY_TARGET_PCT DAILY_TARGET_MIN STAR_POINTS SCORE_SEE_ALL TRIPLE_BONUS_RATE STORE_NAME CUTOFF_TIME STREAK_OVERTIME STREAK_PENALTY_STAR PEN_T2_MIN PEN_T3_MIN PEN_T4_MIN PEN_M1..M4 LATE_STEP DOUBLE_BONUS_RATE AUTO_STREAK_ENABLED EMPLOYEE_SEE_LEADERBOARD ITEM_RULES HIDE W_REVENUE W_CONTEST W_SERVICE VIOLATION_POINTS VIOLATION_TYPES RATING_DEDUCT REVENUE_UNIT DAYS_OFF TIKTOK_* RS_MIN_KM RS_MIN_MIN BUSY_MAX_WEEKDAY NOTIFY_ENABLED NOTIFY_CHAT_IDS NOTIFY_ITEMS JOBDUE_TG_MODE`
Khoá bí mật (bảng `private_settings`, không đọc được từ web): `TELEGRAM_BOT_TOKEN GEMINI_API_KEY CRON_SECRET PUSH_VAPID_JWK DRIVE_UPLOAD_URL DRIVE_UPLOAD_SECRET`


## Kỹ thuật

```
v2/                      web tĩnh (GitHub Pages), ES modules thuần, supabase-js 2.76.0 (jsdelivr)
  js/app.js              menu PAGES, đăng nhập, điều hướng
  js/store.js            client Supabase, S (cache staff/items/settings), realtime, isHidden
  js/ui.js               $, esc, fmt, toast, modal, confirmBox, ngày tháng
  js/pages/*.js          mỗi trang 1 file, export render(view)
supabase/migrations/     SQL, áp lần lượt, mỗi file chỉ chạy 1 lần (bảng v2_migrations)
supabase/functions/      Edge functions Deno: notify, accounts, assistant
supabase/tests/          kiểm thử cục bộ (Postgres 16 cổng 5433) + ui/ (Playwright)
backend/                 bản cũ (policy.js = luật gốc dùng để đối chiếu), không sửa
```

**Deploy**: push `main`, rồi:
- GitHub Pages tự cập nhật `v2/` (≈1 phút);
- workflow **Supabase v2 deploy** (khi đổi `supabase/**`) áp migration mới, deploy functions, chạy verify.

Secret duy nhất: `SUPABASE_ACCESS_TOKEN`. Log workflow là **công khai**, nên không in dữ liệu cá nhân.

**Quy tắc khi sửa SQL**:
- Không sửa file migration đã áp. Thêm file mới `supabase/migrations/2026111500XXXX_v2_<tên>.sql` (số lớn hơn) với `create or replace`. Bản mới nhất là bản đang chạy (tra `docs/sql-index.md`).
- Đổi tham số hàm thì `drop function` bản cũ trước.
- Hàm dùng `security definer set search_path = ''`, nên mọi tên bảng phải có `public.`.
- **Không chạy lại `migrate_legacy`.** Dữ liệu thật đang ở v2.

**Kiểm tra trước khi push**: `bash supabase/tests/check.sh` (≈1 phút), thêm `--ui` để kiểm thử giao diện. Script dựng lại DB, chạy đối chiếu luật cũ (diffs=0), RLS/modules/scoring rồi kiểm tra cú pháp JS.
