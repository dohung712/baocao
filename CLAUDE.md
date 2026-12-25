# CLAUDE.md: hướng dẫn cho Claude khi sửa repo này

Người dùng sẽ gửi "Sửa <mã>: …" (mã A1…H2). Chỉ mở đúng file / hàm của mã đó.

## Tiết kiệm token (bắt buộc)
- Không đọc cả file `TOOL.md`, `docs/sql-index.md`, `docs/tool/*.md`, `docs/lich-su-handoff.md`: **grep** đúng mã, từ khoá hoặc tên hàm.
  - Có mã: `grep -n "^| D11 |" docs/tool/*.md` · chưa có mã: `grep -i "tờ rơi" TOOL.md` · hàm SQL: ``grep '`ten_ham`' docs/sql-index.md``
- File code dài: grep tìm chỗ rồi đọc đoạn quanh đó (offset / limit), không đọc cả file. Không mở `index.html` ở gốc, `backend/`, `v2/asr/`.
- `HANDOFF.md` ngắn, chỉ đọc khi cần bối cảnh. Kết quả lệnh dài thì lọc bằng `tail` / `grep`.
- Chỉ chụp màn hình khi đổi bố cục hoặc người dùng nhờ. Thử 2 lần chưa được thì dừng, nói rõ vướng gì.

## Quy trình nhanh
1. Grep mã (cách ở trên) → file JS (`v2/js/pages/…`) và/hoặc hàm SQL (bản mới nhất theo `docs/sql-index.md`; `grep -n "function public.<tên>"` trong file đó).
2. Sửa:
   - JS: Edit trực tiếp.
   - SQL: tạo migration MỚI `supabase/migrations/2026111500XXXX_v2_<tên>.sql` (số kế tiếp), `create or replace` nguyên hàm. Không sửa migration cũ. Đổi chữ ký thì `drop function` trước.
3. Kiểm tra theo mức:
   - Chỉ đổi chữ, màu, CSS: `node --check` file JS vừa sửa, không cần check.sh.
   - Đổi logic JS, SQL, Edge Function: `bash supabase/tests/check.sh` (thêm `--ui` nếu đổi giao diện lớn). Phải ra `diffs=0` và `✅ OK`.
4. Commit + `git -c push.negotiate=true push origin main`, rồi `gh run list -R dohung712/baocao -L 2` để xem workflow "Supabase v2 deploy" và Pages đều success.
5. Nếu đổi chức năng/hàm: sửa dòng của mã trong `docs/tool/<nhóm>.md` (mã mới thì thêm 1 dòng, tối đa khoảng 400 ký tự: làm gì, file, hàm; không ghi nhật ký), rồi chạy `node docs/tool-index.mjs` để tạo lại `TOOL.md` và `docs/sql-index.md`. Chức năng quản lý mới → thêm 1 dòng vào `FEATURES` (và `PLAN` nếu là việc định kỳ) trong `v2/js/pages/admin-home.js`, và 1 dòng gợi ý vào mảng `H` trong `v2/js/help.js`.
6. **Hướng dẫn sống (D16) — BẮT BUỘC mỗi lần đổi chức năng người dùng thấy:** sửa bản gốc RIÊNG `guide.json` (KHÔNG để trong kho mã công khai — trên máy chủ quản: thư mục Dropbox `Topzone 2027\huong-dan\guide.json`) — cập nhật thẻ (`cards`) liên quan, thêm 1 mục `news` (id mới dạng `YYYY-MM-DD-<tên>`, `roles` đúng: nv / ql / gd, 2–4 dòng nói bấm ở đâu), đổi `version`; thêm / sửa bước `onboard` hoặc `qlday` nếu cần. rồi chủ quản nạp vào tool: 📖 Hướng dẫn → ⚙️ Nội dung (lưu ở bảng `guide_content`, đọc qua `guide_get`: phải đăng nhập, mỗi vai trò chỉ nhận phần của mình + vai trò thấp hơn). NV / QL sẽ thấy 🆕 Có gì mới khi mở tool, AI 💬 Hỏi cách dùng tự theo.
7. Trả lời người dùng bằng tiếng Việt, ngắn: đã đổi gì, xem ở đâu.

## Lưu ý
- Dữ liệu thật đang ở v2. **Không chạy lại `migrate_legacy` / `migrate_legacy_all`.**
- Log GitHub Actions công khai: verify chỉ in số đếm, không in tên/số liệu NV.
- Hàm SQL `security definer set search_path = ''` nên luôn ghi `public.` trước tên bảng/hàm.
- Vai trò: owner / manager (theo `stores`) / employee (`staff_id`). Kiểm tra quyền bằng `_require_member`, `_manager_scope`, `_member_for_staff`, `can_see_staff`.
- Giao diện: dùng helper trong `v2/js/ui.js` (`$`, `esc`, `fmt`, `toast`, `modal`, `confirmBox`); sau `await` kiểm tra phần tử còn tồn tại (`if (!$("#x")) return`).
- **Đổi bất kỳ file JS/CSS nào tool nạp (`v2/js`, `v2/css`, `v3/js/pages`) → tăng số `app.js?v=N` trong `v2/index.html`.** `sw.js` (D57) lưu đệm code theo số này; quên tăng thì máy đã dùng tool giữ file CŨ lẫn file MỚI → trang QL trắng / "Không tải được trang … does not provide an export" (sự cố 10/12 sau PR #10). Thẻ phụ (Agent, widget) nạp bằng `import()` + `.catch` để lỗi của nó không làm hỏng trang chính; test `ui/run19.mjs`.
- Kiểm thử cục bộ: Postgres 16 ở `/var/lib/postgresql/pgtest` cổng 5433 (check.sh tự tạo nếu chưa có); UI test dùng `supabase/tests/ui/server.mjs` + `fake-supabase.js` (tài khoản `dohung712@gmail.com` = owner, `nv1001@x.vn` = NV).
- Không tự đặt/gõ mật khẩu của người dùng.
