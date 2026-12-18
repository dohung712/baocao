# Thi Đua & BXH v2: bản đồ tool

Web: **https://dohung712.github.io/baocao/v2/** · Repo: `dohung712/baocao` · Supabase project: `iauxgnnybhzqeirnqaen`
Siêu thị 351 Nguyễn Hữu Thọ · bộ phận **Thế Giới Di Động** và **Topzone**

> **Cách dùng file này:** mỗi chức năng có một **mã** (A1, B2, …). Muốn sửa thì gửi theo mẫu ở mục 9, ví dụ
> `Sửa C3: target ngày làm tròn 1 số lẻ`. Claude đọc mục đó là biết ngay file và hàm cần sửa, không phải dò lại cả tool.

---

## 1. Vai trò và đăng nhập

| Vai trò | Đăng nhập | Thấy gì |
|---|---|---|
| **Chủ quản** (owner) | email `dohung712@gmail.com` + mật khẩu (hoặc link/mã qua email) | Tất cả, kể cả Cài đặt, Môn, Tài khoản, Phân quyền, Nhật ký, dán target tháng |
| **Quản lý** (manager) | email + mật khẩu | Quản lý: Duyệt, Điểm & DT, Khoá sổ, Nhân sự, Telegram (trong các bộ phận được giao) |
| **Nhân viên** (employee) | **Mã NV** + mật khẩu (tài khoản nội bộ `nv<mã>@thidua351.vn`) | Báo cáo, CV, Xếp hạng, Của tôi… (trừ các trang/chức năng bị ẩn ở F4) |

---

## 2. Bảng chức năng

Tên file viết tắt: `js/` = `v2/js/`, `pages/` = `v2/js/pages/`. Hàm SQL tra file ở **mục 8**.

### 0. Bắt đầu ở đâu
| Mã | Chức năng | Trên web | File |
|---|---|---|---|
| H0 | **🏠 Hôm nay** (trang mở đầu của mọi người, D12): ca làm hôm nay (lịch ca), vòng tiến độ việc hôm nay, **Quá hạn** (việc QL giao + mục cũ mức đỏ), **Việc hôm nay** (thẻ việc → nộp ảnh), **Nhắc từ các mục khác** (`todo_list` + `flyer_todo`: TikTok, vệ sinh, roadshow, lũy kế, lịch bận…), **Sắp tới**, lịch ca 7 ngày, lưới **Tất cả chức năng** (mục cũ của CV mở đúng 1 tab), thẻ **🔔 Bật thông báo** (Web Push; iPhone cần thêm ra màn hình chính). QL có thẻ mở 📋 Giao việc | 🏠 Hôm nay | `pages/today.js`, `js/jobs-common.js` (jobCard, openSubmit, openCv), `js/push.js`, `js/lib-shift.js` (slotText) |
| H1 | **🏠 Hôm nay sắp theo 4 mục, làm cho điện thoại** (thanh chip dính trên đầu để nhảy mục): **1 📌 Công việc cần làm** (quá hạn, hôm nay, nhắc mục cũ, sắp tới; bấm thẻ việc → nộp ảnh; QL có nút ➕ Giao thêm việc mở thẳng tab Giao việc) · **2 💰 Doanh thu siêu thị** (số BI B16: toàn siêu thị + TGDĐ / Topzone: lũy kế / target, dự kiến, còn thiếu, cần / ngày; thẻ 🎯 chỉ tiêu của NV) · **3 🏁 Thi đua siêu thị** (dòng TỔNG của `store_contest`: số môn, về số, sát nút, chưa phát sinh + 6 môn cần đẩy, thiếu bao nhiêu, cần / ngày) · **4 🏅 Xếp hạng tháng** (`score_board` tháng này so tiến độ: hạng của mình, danh sách bộ phận mình / cả siêu thị; bấm 1 người → chi tiết điểm). Cuối trang: lịch ca 7 ngày, Tất cả chức năng (thu gọn). Mục 2–3 ẩn khi tắt `store`, mục 4 ẩn khi tắt `score` | Hôm nay | `pages/today.js`, `js/score-detail.js` (chi tiết điểm dùng chung với Xếp hạng) | `score_board`, `store_contest`, `bi_files` |
| H1b | **📊 Tổng quan tháng** (khung đầu của Tổng quan): stat tile Đã báo cáo hôm nay · Doanh thu QĐ tháng % target (✅/⚠️/🔴 so tiến độ chuẩn = ngày ÷ số ngày trong tháng) · Vi phạm tháng · NV âm sao; meter doanh thu từng bộ phận (thanh = lũy kế / target tháng, vạch đứng = tiến độ chuẩn hôm nay); 🏆 top 3 / 🆘 3 người cần hỗ trợ (không trùng). Quản lý chỉ thấy bộ phận mình | Quản lý → 🏠 Tổng quan | `pages/admin-home.js` (kpiHtml) — số liệu `score_board` (p_full = false, target nhân lại theo tiến độ) |
| H1 | **🏠 Tổng quan** (tab đầu của Quản lý): Việc cần làm ngay (chờ duyệt, chưa báo cáo, thiếu target, lần dán kết quả siêu thị, phục vụ tuần trước, Telegram) · Lịch quản lý ngày/tuần/tháng có tick · Tìm chức năng (gõ chữ → nút mở đúng chỗ) · Tuỳ chỉnh nhanh | Quản lý → 🏠 Tổng quan | `pages/admin-home.js` (FEATURES = danh mục chức năng, PLAN = lịch) |

| H2 | **Gợi ý tự hiện**: rê chuột lên một mục `HELP_DELAY_S` giây (mặc định 15) hoặc nhấn giữ 0,8 giây trên điện thoại → bong bóng giải thích; mỗi người bật/tắt ở nút tài khoản | Mọi trang | `js/help.js` (mảng H: selector → tiêu đề, nội dung) |

> Thêm chức năng mới thì thêm 1 dòng vào `FEATURES` trong `admin-home.js` (mã, tên, chỗ, từ khoá, đích mở) để ô tìm kiếm thấy được.

### A. Đăng nhập và tài khoản
| Mã | Chức năng | Trên web | File giao diện | Hàm / bảng SQL |
|---|---|---|---|---|
| A1 | Đăng nhập bằng mã NV / email, bắt đổi mật khẩu lần đầu | Màn hình đăng nhập | `js/app.js`, `js/store.js` (staffEmail) | `memberships`, `app_member` |
| A2 | Tạo / đặt lại mật khẩu tài khoản NV | Quản lý → Tài khoản NV | `pages/admin.js` (accounts) | Edge function `accounts` |
| A3 | Phân quyền: **Chủ quản — toàn quyền** (nhiều người được; 16/11/2026: mọi quản lý đang hoạt động đã được nâng lên, migration 0830; luôn còn ≥ 1 chủ quản, trigger `memberships_keep_owner`) hoặc quản lý theo bộ phận; **🔑 Đặt mật khẩu** cho tài khoản email (quản lý vào ngay bằng email + mật khẩu, tuỳ chọn bắt đổi lần đầu) | Quản lý → Phân quyền | `pages/admin.js` (members, setPw) | `memberships`, RLS `is_manager`, `can_see_staff`; Edge function `accounts` (set_member_password) |

### B. Báo cáo ngày và sao
| Mã | Chức năng | Trên web | File giao diện | Hàm / bảng SQL |
|---|---|---|---|---|
| B1 | Form báo cáo ngày: môn, target, chuỗi. **Môn để trống = 0** (không bắt buộc nhập). **Môn không trừ sao** (sao phạt 0 hoặc quy tắc `noPen` ở ITEM_RULES) nằm **cuối form**, nền xanh dương, nhóm **thu gọn mặc định** (nút "🛡️ N môn không trừ sao · đã nhập x", tự mở khi đang sửa báo cáo có số; Enter bỏ qua môn đang ẩn). Mỗi môn hiện **Tháng lũy kế/target tháng** (đến hết hôm qua). Dòng gọn: bỏ chữ "Bỏ trống = 0" từng dòng (ghi 1 lần đầu bảng). Quản lý mở trang luôn chọn NV có trong danh sách (mã NV của tài khoản đang ẩn không còn làm lệch ô chọn) | Báo cáo | `pages/report.js` (orderItems, nopenOpen, drawRows, itemsFilled, payload) | `report_form` (cờ `noPen`, `monthTarget`, `monthDone`), `_item_no_pen`, `_staff_items`, `_cum_tool` |
| B2 | Danh sách môn của NV: **= môn thi đua tháng** nếu đã giao (trừ môn bị bỏ tích **Bật** ở Môn & Sao — chọn dòng môn của bộ phận NV trước, rồi Chung; dòng được chọn tắt thì ẩn, migration 0890 sửa cả nhánh chưa giao môn tháng), chưa giao thì theo bộ phận / môn riêng | (tự động) | n/a | `_staff_items`, `_work_days` |
| B15 | **📦 Báo cáo PG** (NV thuộc `PG_DEPTS`, mặc định "PG"; **không tính sao**): Hôm nay **Số lượng + Doanh thu** (bắt buộc, không bán ghi 0) · **Bán kèm được gì?** chip `PG_ADDONS` (VAS, Bảo hiểm, PSDP, Tai nghe, Sim; chủ quản sửa ở Cài đặt), chọn món → ô **SL + DT** món đó · **Lũy kế tháng** tool tự cộng = số đầu kỳ (kind `opening`, nhập 1 lần khi bắt đầu giữa tháng, banner nhắc) + các ngày + hôm nay · danh sách các ngày trong tháng · 📋 Copy tin gửi Zalo. Gửi → `pg_reports` + 1 dòng đánh dấu `daily_results` ("📦 Báo cáo PG", 0 sao, status `Báo cáo PG`, compensation `PG`) để mọi chỗ "đã/chưa báo cáo" (Báo cáo, Tổng quan, Telegram, Trợ lý, Nhân sự) tính đúng mà không đụng sao / tỉ lệ về số. Quản lý: chọn NV PG ở Báo cáo để nộp hộ; Tổng quan → bảng 📦 PG tháng | Báo cáo (chọn NV PG) · Quản lý → 🏠 Tổng quan | `pages/report-pg.js` (pgReport, openingModal, isPgStaff), `pages/report.js` (load), `pages/admin-home.js` (kpiHtml → PG), `pages/admin.js` (settings) | `pg_reports`, `pg_report_form`, `pg_report_save`, `_pg_cum`, `_is_pg`, settings `PG_DEPTS`, `PG_ADDONS` |
| B3 | Tính sao: về số/chưa về, x2, chuỗi, tăng ca, trừ sao lũy tiến, phạt nộp trễ | Báo cáo → Xem trước/Nộp | `pages/report.js` | `_compute_report`, `preview_daily_report`, `submit_daily_report`, `_item_streak`, `ITEM_RULES` |
| B4 | Ô doanh thu QĐ trong ca, **bắt buộc** (không bán ghi 0; ẩn được ở F4) | Báo cáo (cuối form) | `pages/report.js` (#xRev, needRev/revFilled) | `save_revenue`, `revenue_entries` |
| B4b | **Xuất ảnh báo cáo** (PNG) kiểu "BÁO CÁO CHỐT THI ĐUA CA NGÀY": target, thực đạt, %, sao ±, H.QUA (lần báo cáo trước), chuỗi, bù/tăng ca, kỷ luật, bán thêm, DT, tổng kết. Sau khi gửi + nút "🖼️ Ảnh báo cáo" | Báo cáo | `js/report-image.js` (reportPng, shareOrDownload), `pages/report.js` (imageBlob) | n/a |
| B4c | Giao diện điện thoại 6.1–6.9" (390–440px): ô nhập to, thanh tiến độ, thanh gửi dính đáy | Báo cáo | `css/app.css` (khối "Báo cáo: tối ưu điện thoại") | n/a |
| B13 | **📣 Báo cáo truyền thông ngày**: số lần truyền thông + số lần báo cáo Line truyền thông (chọn 0/1/2/3 hoặc gõ số khác), chỉ ghi nhận; có trong ảnh báo cáo; ẩn được ở F4 (`report.media`). QL xem tổng tháng | Báo cáo · Quản lý → Điểm & DT → 📣 Truyền thông | `pages/report.js` (MEDIA, saveMedia), `pages/admin-score.js` (media), `js/report-image.js` | `save_media`, `media_reports` |
| B14 | **📌 Việc cần làm & lịch sắp tới** trong báo cáo cuối ngày (+ ảnh báo cáo, tin copy): TikTok quá hạn / hạn hôm nay / mai hạn (nộp sớm +100⭐), vệ sinh (quá ngày, hôm nay, khu vực, mai trực), roadshow chưa báo cáo / mai có, CV chưa đọc/hoàn thành, thứ 2 cập nhật lũy kế + phục vụ (CN nhắc trước), đăng ký bận trước 22h T6 (T5, T6), mai OFF/bận, đang chờ QL duyệt. Bấm mục → mở đúng chỗ | Báo cáo | `pages/report.js` (drawTodo), `js/report-image.js` | `todo_list` |
| B12 | **Thưởng nóng** 2.000⭐: môn "Target thấp", NV bán trong ngày ≥ 30% target tháng siêu thị hoặc > 1000% target ngày → popup hoa chúc mừng, quản lý duyệt mới cộng (vào `star_adjustments`) | Báo cáo (sau khi gửi) / Quản lý → Duyệt | `pages/report.js` (celebrate), `pages/admin.js` (approve) | `check_hot_bonus`, `review_hot_bonus`, `hot_bonuses` |
| B5 | Bán thêm ngoài thi đua (đề xuất), duyệt | Báo cáo / Quản lý → Duyệt | `pages/report.js`, `pages/admin.js` (approve) | `extra_proposals`, `review_proposal` |
| B6 | Sửa / xoá báo cáo đã nộp, yêu cầu sửa và duyệt | Lịch sử / Quản lý → Duyệt | `pages/history.js`, `pages/admin.js` | `review_change`, `delete_report_day`, `delete_result` |
| B7 | Khoá sổ ngày | Quản lý → Khoá sổ | `pages/admin.js` (lock) | `locked_dates` |
| B8 | BXH sao (tổng sao) | BXH sao | `pages/ranking.js` | `leaderboard`, `staff_stars`, `staff_total` | **30/11: chỉ xếp NV bộ phận All In One** — 
ank_pool() (setting RANK_POS, bộ phận theo lịch ca gần nhất / XEPCA_CFG.pos; NV chưa có ca thuộc nhóm có người All In One vẫn được xếp) → 
ankFilter (store.js) lọc + xếp lại hạng ở tab Điểm, Sao, Hôm nay, Của tôi, Trang chủ QL.
| B9 | Lịch sử báo cáo | Lịch sử | `pages/history.js` | `daily_results` |
| B10 | Thi đua siêu thị (chỉ tiêu chung) + cột **Còn thiếu / Cần mỗi ngày** (số ngày còn lại lấy theo ảnh BI, không có thì theo lịch) | Siêu thị | `pages/store.js` | `store_contest`, `save_store_contest` |
| B16 | **Số liệu BI từ ảnh chụp**: QL bỏ ảnh chụp app BI công ty (Doanh thu hợp nhất, BC Thi đua lũy kế, thẻ NV) vào Drive `Tool Báo Cáo/00 - Nhập doanh thu và thi đua` (đường dẫn = cài đặt `BI_DRIVE_PATH`) → AI (Gemini) đọc → doanh thu QĐ / target / dự kiến / còn thiếu / cần bán mỗi ngày từng kênh + toàn siêu thị; ảnh BC Thi đua mới nhất mỗi kênh **thay bảng B10** (TGD, AAR + dòng TỔNG cộng 2 kênh); bảng NV theo BI; NV thấy thẻ chỉ tiêu của mình ở 🏠 Hôm nay. Tự đọc mỗi 5 phút từ 06:00–22:59, **chỉ ảnh úp / sửa trong ngày** (≤ 2 ảnh / lượt, 12 ảnh ≈ 30 phút; ảnh lỗi tự đọc lại sau 10 phút, tối đa 4 lần; AI quá tải → dừng lượt, lượt sau đọc tiếp; nút "Đọc lại" đọc được cả ảnh cũ); AI: `common.ts` gemini() thử `GEMINI_MODELS` (gemini-3.8-flash…), hỏng hết thì tự tìm model flash mới nhất qua ListModels, nút 🤖 Kiểm tra AI (Edge `bi` mode ai_check); dữ liệu cũ giữ nguyên trong `bi_files` (mỗi ảnh 1 dòng), bảng thi đua mỗi ngày lưu 1 bản ở `store_contest_snapshots`, QL bấm "Đọc ảnh mới" hoặc chọn ảnh từ máy; ảnh lỗi → "Đọc lại". Mã siêu thị → kênh: cài đặt `BI_STORES`. Cần Apps Script **bản 3** (`list`, `get`) | Siêu thị (khối 📥 Số liệu BI, 📊 Doanh thu, 👥 NV theo BI); Hôm nay (🎯 Chỉ tiêu) | `js/bi.js`, `pages/store.js`, `pages/today.js`; Edge `bi` (sync / upload / apply), `_shared/bi.ts`, `notify/jobs.ts` (biAuto) | `bi_files`, `_store_contest_set`, `bi_forget` | **30/11: đọc ít lỗi** — (3) checkBi kiểm tra % = thực hiện / mục tiêu (hoặc so tiến độ), đạt ≤ tổng, ngày hợp lệ → lỗi thì AI đọc lại 1 lần chỉ rõ ô nghi sai (
eadBi); (2) Tesseract.js trên máy QL (2/js/bi-ocr.js: lúc 📷 Chọn ảnh + so ngầm ≤ 3 ảnh / lần mở trang Siêu thị, Edge i mode img / ocr / accept, ocrCompare) → số chính không khớp = data._check.hold: không ghi thẻ NV / bảng thi đua / không hiện, chờ QL ✅ Số đúng hoặc Đọc lại; (4) AI hết lượt (429) không tính lần thử, tự đọc lại sau 1 giờ (≤ 24 lần, data.busy). **30/11b: 📅 lịch sử theo ngày** — trang Siêu thị chọn ngày có số BI (loadBi(asOf): ảnh có data_through ≤ ngày, cùng tháng; bảng thi đua dựng lại từ ảnh BC Thi đua contestRowsFrom) · **📁 ảnh xong chuyển thư mục** — Apps Script bản 7 action move (+ get nhận path2 = thư mục Đã úp lên tool, tìm cả thư mục con): ảnh đọc OK, không bị giữ → <BI>/Đã úp lên tool/<ngày số liệu>/ + đổi tên YYYY-MM-DD HHhMM Doanh thu|Thi đua|Thẻ NV <kênh | mã tên> (moveDone, data._moved; biSync / upload / accept).
| B16b | **Duyệt số BI của NV trước khi nối vào bảng điểm**: mỗi thẻ NV đọc được → 1 đề xuất (DT QĐ lũy kế + môn thi đua ghép tên với môn tháng của NV, giá trị = % trên thẻ × target tháng trong tool; môn số lượng làm tròn). Đề xuất cũ chưa duyệt của cùng NV / tháng → "có ảnh mới hơn". QL tick dòng cần lấy → **Duyệt** = ghi phần chênh lệch đến **ngày số liệu BI** (DT → `revenue_entries` adjust, môn → `item_adjustments`, ghi `score_log` kind cumulative / action bi_approve) như C12 → C10, Của tôi dùng số mới; **Từ chối** = không ghi. QL bộ phận chỉ duyệt NV bộ phận mình, ngày đã khoá sổ không duyệt được. Có đề xuất mới → thông báo đẩy cho QL | Siêu thị → 🟡 Số BI của NV chờ duyệt (chỉ QL) | `js/bi-approve.js`, `pages/store.js`; `_shared/bi.ts` (proposeFromCards, matchAll) | `bi_proposals`, `_bi_propose`, `bi_review` |
| B16c | **Tự cập nhật số BI của NV (bỏ bước duyệt, 23/11/2026)** + **giờ cập nhật trên mọi khối số**: cài đặt `BI_AUTO_APPLY` = true (migration 0990) → thẻ NV đọc xong ghi luôn vào lũy kế đến ngày số liệu BI (`_bi_apply`, `score_log` action `bi_auto`); thẻ không ghi được (ngày đã khoá sổ, hoặc tắt tự cập nhật) mới nằm ở "cần xử lý tay" + thông báo đẩy cho QL. Trang Siêu thị: bảng 🔄 Số BI của NV (lần cập nhật mới nhất từng NV + 🕒 giờ). Hiện 🕒 *Cập nhật lúc HH:MM DD/MM · BI chụp …* ở Doanh thu, Thi đua (Siêu thị + 🏠 Hôm nay), NV theo BI, thẻ 🎯 chỉ tiêu NV, mục 🏅 Xếp hạng (giờ DT & môn của NV cập nhật từ BI). Tắt tự cập nhật: đặt `BI_AUTO_APPLY` = false | Siêu thị · 🏠 Hôm nay | `js/bi.js`, `js/bi-approve.js`, `pages/today.js`, `pages/store.js`, `_shared/bi.ts` | `_bi_apply`, `_bi_propose`, `bi_review`, `BI_AUTO_APPLY` |
| B16d | **Phân tích từng NV theo thẻ BI** (23/11/2026): AI đọc đủ thẻ NV mẫu mới — điểm 5 mảng (Doanh thu / Năng suất / Hiệu quả / Đơn giá / Thi đua), nhận xét BI, mọi số + **TB nhóm** (chip "TB …"), % trả chậm, % quy đổi, năng suất / giờ công, **hiệu quả khai thác** (so 100% TB), thi đua (đạt / gần đạt / cần cố gắng / chưa có số, TB siêu thị), đơn giá, **tỷ trọng ngành hàng**, **DT QĐ 6 tháng**. Bảng phân tích (`js/staff-insight.js` analyze): 📌 đánh giá nhanh (DT so TB, tốc độ tháng này so tháng trước & TB 3 tháng, đang tập trung ngành nào / quá dồn, hiệu quả mạnh / yếu, thi đua sát nút, **trả chậm có tập trung không**, năng suất, so lần đọc trước) + biểu đồ tháng, thanh hiệu quả / thi đua. Mở từ: Siêu thị → bảng 👥 NV theo BI (bấm dòng; thêm cột Đang tập trung · Trả chậm · Thi đua / TB · So T. trước), 🏠 Hôm nay → thẻ 🎯 → 📊 Xem phân tích, Xếp hạng → chi tiết → 📊 Phân tích BI. NV chỉ xem thẻ của mình (RLS), QL xem mọi NV | Siêu thị · Hôm nay · Xếp hạng | `js/staff-insight.js`, `js/bi.js`, `_shared/bi.ts` (BI_SCHEMA, BI_PROMPT) | `bi_files.data` |

### C. Target tháng và xếp hạng điểm
| Mã | Chức năng | Trên web | File giao diện | Hàm / bảng SQL |
|---|---|---|---|---|
| C1 | **Dán báo cáo target tháng**: đọc văn bản "=== SIÊU THỊ …" | Quản lý → Điểm & DT → Target tháng | `js/lib-targets.js` (parseTargetReport), `pages/admin-score.js` (importPreview) | `import_month_targets` |
| C2 | Giao môn từng NV + số ngày làm việc + target DT | Target tháng → "Giao môn" / ô Target DT | `pages/admin-score.js` (targets) | `save_monthly_target`, `monthly_targets`, `_ensure_contest_items` |
| C3 | Target **báo cáo ngày** = `DAILY_TARGET_PCT` (200%) × target tháng ÷ số ngày làm việc, làm tròn lên 2 số lẻ, tối thiểu `DAILY_TARGET_MIN` (0,5). Xếp hạng thi đua (C10) vẫn theo target tháng | (tự động); chỉnh ở Cài đặt chung | `js/star-rules.js` (dailyTarget) | `_daily_target`, `_staff_items`, `_work_days` (`DAYS_OFF`) |
| C4 | Môn target ngày < 1 thì không trừ sao chuỗi | Tick khi dán target | `pages/admin-score.js` | `import_month_targets` → `ITEM_RULES` (noPen) |
| C5 | Doanh thu QĐ lũy kế + điều chỉnh có lịch sử | Điểm & DT → Doanh thu | `pages/admin-score.js` (revenue) | `adjust_revenue`, `delete_revenue_adjust` |
| C6 | Phục vụ (lượt 5★…1★, khiếu nại) | Điểm & DT → Phục vụ; NV tự nhập ở Của tôi | `pages/admin-score.js`, `pages/me.js` | `save_rating`, `delete_rating`, `ratings` |
| C7 | Vi phạm (−2 điểm/lỗi), hiện giờ + số ảnh biên bản (úp biên bản có ảnh ở D10) | Điểm & DT → Vi phạm | `pages/admin-score.js` | `add_violation` (thêm `p_time`, `p_photos`), `delete_violation` (trả `photos` để dọn Drive) |
| C8 | Cộng/trừ sao, reset sao, reset chuỗi | Điểm & DT → Sao & reset | `pages/admin-score.js` | `adjust_stars`, `reset_stars`, `reset_streaks`, `star_adjustments` |
| C9 | Lịch sử điều chỉnh (target, DT, sao, phục vụ, vi phạm) | Điểm & DT → Lịch sử | `pages/admin-score.js` (log) | `score_log` |
| C10 | **Bảng xếp hạng điểm** DT 40 · Thi đua 40 · Phục vụ 20 − vi phạm. Cài đặt `SCORE_SEE_ALL`: `"detail"` (mặc định từ 0970) NV bấm đồng đội xem cả DT và từng môn · `true` cả siêu thị chỉ điểm (DT, môn chỉ của mình) · `false` chỉ của mình. Bấm 1 dòng → chi tiết điểm đến từ đâu | Xếp hạng | `pages/score.js` (draw), `js/score-detail.js` | `score_board` |
| C12 | **📈 Cập nhật lũy kế tuần**: NV nhập lũy kế tháng đến hết hôm qua (DT QĐ + từng môn theo **loại tính**: 🔢 Số lượng / 💰 DT quy đổi / 💵 DT thực) chỉ vào **thứ 2** hoặc khi QL **mở khoá** (tất cả / vài NV, có hạn giờ); tool ghi phần chênh lệch (DT → `revenue_entries` adjust, môn → `item_adjustments`) nên bảng điểm dùng số đúng. Cảnh báo nhập lẻ cho môn số lượng, số gấp > 5 lần target. Nhắc ở dải đầu trang + Telegram "Nhắc cập nhật lũy kế tuần" (T2 10:00, mục `cum`) | Dải nhắc / Của tôi → 📈 Cập nhật lũy kế · QL: Điểm & DT → 📈 Lũy kế tuần | `js/cumulative.js` (openCum, MEASURE), `pages/admin-score.js` (cum), `js/reminders.js`, `notify/summary2.ts` (cumMsg) | `cum_form`, `cum_submit`, `cum_unlock`, `set_item_measure`, `_cum_window`, `_cum_tool`, `_item_measure`, `items.measure`, setting `CUM_UNLOCK`; `score_board` cộng `item_adjustments` |
| C13 | **🏆 Thưởng hạng tháng**: xếp hạng điểm (C10) **riêng từng bộ phận** (`RANK_REWARD_DEPTS` = TGDĐ, Topzone; PG không xếp), top 5 nhận `RANK_REWARDS` = 4000/3500/3000/2500/2000⭐ (0 điểm không thưởng, bằng điểm cùng hạng). QL xem đề xuất (kể cả tháng đang chạy), bấm **Chốt** mới cộng vào `star_adjustments` (một lần cho mỗi NV mỗi tháng, ghi Lịch sử) | Quản lý → Điểm & DT → 🏆 Thưởng hạng | `pages/admin-score.js` (rank) | `rank_reward_preview`, `rank_reward_close`, `rank_rewards`, `score_board` |
| C11 | Trang cá nhân: điểm, lũy kế môn, DT, lịch sử | Của tôi | `pages/me.js` | `score_board`, `monthly_targets`, `daily_results` |

### D. CV (công việc)
| Mã | Chức năng | Trên web | File giao diện | Hàm / bảng SQL |
|---|---|---|---|---|
| D1 | TikTok (mốc tính phạt `TIKTOK_START_DATE` = 16/11/2026, migration 0860: kỳ quá hạn trước đó bỏ qua): nộp **trước** ngày hạn +`TIKTOK_REWARD` (100⭐, trạng thái SỚM) · **đúng ngày hạn** không thưởng không trừ · trễ bị trừ mỗi ngày như cũ. Link phải mới, không trùng link đã nộp của bất kỳ ai. Hiện giờ đăng video đọc từ mã video trong link (link rút gọn vt.tiktok.com không đọc được); lượt xem / bình luận không lấy tự động được | CV → TikTok | `pages/cv.js` (ttPosted) | `tiktok_submit`, `tiktok_manage`, `tiktok_submissions` |
| D3b | **Khoá đăng ký bận/OFF**: NV chỉ tự đăng ký cho tuần sau trước `BUSY_DEADLINE_HM` (22:00) thứ 6; sau hạn nhờ QL (QL đăng ký hộ được). Bật/tắt `BUSY_LOCK_ENABLED`. Telegram "Nhắc hạn đăng ký bận/OFF tuần sau" (T6 20:00, mục `busydl`) | CV → Lịch bận (banner hạn) | `pages/cv.js` (busy) | `busy_register`, `busy_deadline` |
| D2 | Vệ sinh: lịch + ảnh; QL đổi người trực (🔁) | CV → Vệ sinh | `pages/cv.js`, `js/photos.js` | `clean_*`, `clean_reassign`, bucket `thidua-v2` |
| D9 | Nhắc việc NV theo lịch đăng ký: dải nhắc trên đầu mọi trang (trực vệ sinh hôm nay/ngày mai, khu vực chưa báo xong; ✕ ẩn trong ngày) + Telegram "Nhắc vệ sinh đầu ngày" (`cleanam`, 08:30, QL chỉnh giờ ở E1) | mọi trang (dải vàng) | `js/reminders.js`, `app.js` (`remind`), `notify/summary2.ts` (`cleanRemindMsg`, `cleanMsg`) | `cleaning`, `clean_zones`, `clean_zone_checks` |
| D8 | Khu vực vệ sinh theo bộ phận (khu vực + người phụ trách / việc theo ca / vị trí & tiêu chí), **chữ đậm**, NV báo "Xong hôm nay", QL thêm/sửa/xoá, chủ quản sửa tiêu chí chung | CV → Vệ sinh (trên lịch) | `pages/cv-zones.js` | bảng `clean_zones`, `clean_zone_checks`; `zone_save`, `zone_delete`, `zone_check`; setting `CLEAN_CRITERIA`. NV gắn theo mã (`staff_ids`, migration 0810); chưa gắn thì đoán theo tên, "Hiếu Linh" tự tách 2 người, "PG SS" tìm trong bộ phận PG |
| D3 | Lịch bận/OFF + kiểm tra HRM | CV → Lịch bận | `pages/cv.js`, `js/lib-hrm.js` | `busy_*` |
| D4 | Roadshow | CV → Roadshow | `pages/cv.js` | `rs_*` |
| D10 | **📄 Biên bản vi phạm**: QL úp biên bản (NV, ngày, giờ, loại lỗi, ghi chú, chụp/chọn 1–10 ảnh, bắt buộc ≥ 1 ảnh khi đã nối Drive) → ảnh nén rồi tải lên Google Drive (thư mục `Bien ban YYYY-MM`) → ghi 1 vi phạm (trừ `VIOLATION_POINTS`). Bảng **số lần vi phạm** theo NV trong tháng (điểm trừ, lần gần nhất có giờ), bấm NV để lọc; danh sách biên bản có ảnh, người lập, thời gian. QL xoá (ghi lý do, ảnh Drive vào thùng rác). Ai thấy gì theo RLS `violations` (`can_see_staff`): chủ quản tất cả, QL theo bộ phận, NV chỉ của mình | CV → 📄 Biên bản | `pages/cv-vio.js`, Edge function `tasks` (upload / delete), `js/photos.js` (compress, fillPhotos) | `violations.v_time`, `violations.photos`, `add_violation`, `delete_violation`; ẩn được ở F4 (`cv.vio`) |
| D11 | **📄 Phát tờ rơi** (QL / chủ sở hữu quản lý, NV + PG xem & báo cáo): danh mục tuyến / chợ (`flyer_routes`: tên, link bản đồ, số tờ, **số người cùng phát 1–4**, bật/tắt; seed 31 tuyến từ file "Ma trận tờ rơi", bỏ dòng trùng). **Tạo đợt** (D11b, 05/12/2026): nhập số tờ (+ ngày bắt đầu, số ngày của đợt 1–7 mặc định 3, giờ hạn `FLYER_DEADLINE_HM` 20:00, ☑ đề xuất đi chung, bỏ tick người không phát) → **👀 Xem trước** (`p_preview`, không ghi) → ✅ Tạo đợt. Chia **đều tuyệt đối theo người** (tổng ÷ số người, lệch ≤ 1 tờ). **D11c (05/12/2026): mỗi tuyến đường chỉ 1 người, không ghép 2–3 người chung tuyến; chỉ tuyến Chợ (tên bắt đầu "Chợ") mới chia 2–4 người theo cột Số người.** Chọn dần tuyến lâu chưa phát, xếp theo thứ tự danh mục; mỗi người (ai lâu chưa phát nhận trước) nhận các tuyến liền nhau tới khi đủ phần (phần > số tờ 1 tuyến → 2, 3 tuyến), phần rải theo tỷ lệ số tờ các tuyến (vd 59 tờ / 2 tuyến 50 → 30 + 29); số tờ danh mục là mức tối đa, phần thừa bỏ trống. Không đủ tuyến → thử cho phát vượt danh mục 10/20/30% (`over_pct`, xem trước cảnh báo), vẫn không đủ thì báo thêm tuyến / bớt người / giảm số tờ. **Mọi tuyến cùng hạn = ngày cuối đợt + giờ hạn** (`flyer_campaigns.go_together`: tuyến ≥ 2 người ghi "👥 đi chung với" ở app, thẻ việc, Telegram). Sửa tuyến: chỉ đổi hạn thì giữ phần từng người; đổi người / số tờ thì chia đều lại trong tuyến. QL sửa người / ngày / giờ hạn / số tờ từng tuyến, xoá đợt, copy danh sách gửi nhóm. NV nộp 1–6 ảnh chụp màn hình album trên nhóm (`v2:flyer/…`); QL nộp hộ / xoá ảnh cho nộp lại. Việc cần làm trong báo cáo ngày (`flyer_todo`). **Nhắc**: dải nhắc đầu app cho NV (quá hạn / đang trong đợt · hạn chung / sắp bắt đầu 1–7 ngày, `flyer_todo`, `js/reminders.js`) ngay khi QL tạo đợt. **Telegram** (vào nhóm nhận thông báo): đợt mới → báo khung phát + hạn chung, tuyến, người, đi chung (mục `flyernew`, `flyer_campaigns.announced_at`, gửi ở lần tick kế tiếp ≤ 5 phút); trước giờ hạn `FLYER_REMIND_BEFORE_MIN` (120) phút nhắc người chưa nộp ảnh (mục `flyerpre`, `flyer_tasks.reminded_at`, đổi ngày/giờ hạn thì nhắc lại); tới giờ hạn gửi QL danh sách ✅/❌ (mục `flyer`, `flyer_tasks.notified_at`). Migration 0880 + 0930 + 1730 + 1740 | CV → 📄 Tờ rơi | `pages/cv-flyer.js`, `pages/report.js` (todoAll), `notify/index.ts` (flyerText, tick), `notify/summary2.ts` (flyerMsg) | `flyer_routes`, `flyer_campaigns`, `flyer_tasks`, `flyer_assign`, `flyer_board`, `flyer_generate`, `flyer_route_save`, `flyer_route_delete`, `flyer_task_assign`, `flyer_task_update`, `flyer_campaign_delete`, `flyer_report`, `flyer_report_clear`, `flyer_todo` |
| D7 | **Việc**: 🔗 Link trang tính (chỉ QL) · ⏰ Việc QL có deadline (QL bấm Hoàn thành + ghi chú) · 📢 Triển khai toàn NV / theo bộ phận (NV bấm "Đã đọc & nắm rõ") · 📌 Giao việc NV (NV bấm "Hoàn thành" + ghi chú). QL dán nội dung + đính kèm ảnh, PDF, Excel, Word, PowerPoint, file nén ≤ 10MB/file (lưu Google Drive qua Apps Script; chữ trong Word/Excel/PowerPoint được đọc bằng `js/lib-office.js` để AI tóm tắt) → ✨ AI tóm tắt (Gemini, lời nhắc + khuôn JSON trong `supabase/functions/tasks/prompt.ts`): **tiêu đề, hạn hoàn tất (+giờ), thời gian áp dụng, nội dung chính (đủ mọi mức %/điều kiện), lưu ý, người hỗ trợ, gợi ý lặp lại / lâu dài**; mẫu chuẩn `supabase/tests/fixtures/task-unipass.*` kiểm tra mỗi lần deploy (`ai_summary_test.mjs`); link trong nội dung hiện thành nút → cảnh báo nếu chọn nhắc lại chưa đúng (cả khi không dùng AI, dò chữ "hằng tuần, quy định…") → tick ⭐ Quan trọng, nhắc lại tuần / tháng / 2 tháng (mỗi kỳ NV xác nhận lại), 📌 Lâu dài. **Việc thời vụ tự ẩn** với NV sau hạn + `TASK_HIDE_GRACE_DAYS` (3) ngày, không có hạn thì sau `TASK_AUTO_HIDE_DAYS` (30) ngày; QL tìm lại bằng ô 🔎. QL xem tiến độ ai đã đọc / hoàn thành lúc nào, copy lời nhắc | CV → 📋 Việc | `pages/cv-tasks.js`, Edge function `tasks` (summarize / upload / delete), `supabase/apps-script/drive-upload.gs` | `tasks`, `task_acks`, `task_save`, `task_set_status`, `task_ack`, `_task_period`, `_task_hide_after`, `can_see_task`; khoá `GEMINI_API_KEY`, `DRIVE_UPLOAD_URL`, `DRIVE_UPLOAD_SECRET` (GitHub Secrets → `set-private.mjs`) |
| D6 | **Quỹ thu chi** (thay tool quy cũ dùng Firebase): số dư, thu/chi tháng, thêm khoản (mọi thành viên), sửa/xoá (quản lý; người tạo trong 24 giờ), lọc tháng/loại/danh mục/người, thống kê, copy, CSV, nhật ký; danh mục & đối tác (chủ quản). Dữ liệu cũ chép 1 lần bằng GitHub Actions | CV → 💵 Quỹ | `pages/cv-fund.js` | `fund_tx`, `fund_save`, `fund_delete`, `fund_log`, settings `FUND_CATEGORIES`, `FUND_PARTNERS`; `supabase/scripts/import-quy.mjs` |
| D5 | Thống kê CV theo NV | CV → Thống kê | `pages/cv.js` | (đọc các bảng trên) |
| D12 | **📋 Bảng việc — giao việc & nộp ảnh** (migration 0940): QL giao việc (hạng mục, tên, hướng dẫn, người làm **theo ca** (lịch ca) / **chọn người** (thấy ai OFF / bận) / **cả bộ phận**, ngày + giờ hạn, **lặp mỗi ngày đến** (≤ 31 ngày), minh chứng 📷 ảnh tối thiểu–tối đa / ☑️ checklist + ảnh / ✅ chỉ bấm hoàn thành, **⭐ trừ khi nộp trễ** và **⭐ trừ khi bỏ lỡ** do QL khai báo). **Không cần duyệt**: NV nộp là xong (`job_submit`; trễ thì trừ `pen_late` một lần). Quá hạn `JOB_MISS_HOURS` (24) giờ chưa nộp → **Bỏ lỡ**, trừ `pen_miss` (`job_tick`, notify tick 5 phút). Ảnh nén trên máy → Edge `tasks` mode `job_upload` → Apps Script bản 2 → Drive `JOB_DRIVE_PATH` / `<Mã - Tên NV>` / `<Hạng mục>` / `<YYYY-MM-DD>_<HHhMM>_<việc>_<n>.jpg`; thư mục NV lưu ở `job_folders`. QL: **📊 Hôm nay** (từng NV: chip việc theo trạng thái, 🔔 Nhắc = thông báo đẩy, 📁 thư mục Drive; bấm chip → xem ảnh, nộp hộ, đổi hạn / người (cả lần giao), mở lại (hoàn sao), xoá (hoàn sao, ảnh giữ trên Drive)) · **📈 Thống kê** (khoảng ngày, bộ phận, hạng mục: theo NV, NV × ngày (số ảnh, màu trạng thái), theo hạng mục, bấm tên NV xem từng việc + ảnh, CSV) · **🗂️ Hạng mục** (tên, biểu tượng, thứ tự, đang dùng, đưa vào Telegram) · **⚙️ Cài đặt** (giờ bỏ lỡ, phút nhắc trước, ẩn / hiện tab CV cũ với NV, ai đã bật thông báo, kiểm tra Drive) | 🏠 Hôm nay · 📋 Giao việc | `pages/jobs.js`, `js/jobs-common.js` (stateOf, openSubmit, openManage), `pages/today.js`, Edge `tasks` (job_upload), `supabase/apps-script/drive-upload.gs` (bản 2) | `job_types`, `jobs`, `job_folders`, `job_type_save`, `job_type_delete`, `job_assign`, `job_update`, `job_delete`, `job_reopen`, `job_submit`, `job_tick`, `_job_star` (ghi `star_adjustments` + `score_log`), `_vn_ts`, `_mins_txt`; settings `JOB_MISS_HOURS`, `JOB_REMIND_BEFORE_MIN`, `JOB_DRIVE_PATH` |
| D12b | **🗓️ Lịch ca** từ tool sắp ca: file Excel / CSV dạng bảng “Quản lý phân ca” (hàng ngày `T2 (23/11)` gộp 6 cột; `Bộ phận · User · Họ tên · Tổng · Ca 1…Ca 6`, ô số giờ > 0 = làm ca đó). Notify tick đọc file mới trong `SHIFT_DRIVE_PATH` **chỉ sáng `SHIFT_AUTO_DAYS` (T6, T7, CN) 06:00 → `SHIFT_AUTO_BEFORE` (09:00), 30 phút / lần** (D117; ngày khác QL bấm 📥), file tuần đã qua chuyển vào thư mục con `SHIFT_OLD_DIR` "Tuần cũ" (Apps Script `latest`, file chưa đổi thì không tải lại) → `_shift_save`; QL bấm 📥 Lấy file từ Drive hoặc chọn file trên máy (xem trước, ai chưa khớp mã) → `shift_import`. Ghép NV theo mã User, không có thì theo họ tên. Giờ từng ca `SHIFT_SLOTS` | 🗓️ Ca làm việc → 🗓️ Lịch ca (`#lichca`) | `pages/jobs.js` (shift), `js/lib-shift.js` = `functions/_shared/shift.ts` (sửa cả hai), `notify/jobs.ts` (shiftAuto, importShiftFile; SheetJS `npm:xlsx@0.18.5`) | `shifts`, `_shift_save`, `shift_import`; settings `SHIFT_DRIVE_PATH`, `SHIFT_SLOTS`, `SHIFT_LAST`, `SHIFT_SEEN`, `SHIFT_FILE_TO`, `SHIFT_AUTO_DAYS`, `SHIFT_AUTO_BEFORE`, `SHIFT_OLD_DIR` |
| D12c | **🔔 Thông báo đẩy** (Web Push, chạy cả khi tắt Telegram): việc mới (`pushed_at`), nhắc trước hạn `JOB_REMIND_BEFORE_MIN` phút (`reminded_at`), quá hạn (`overdue_at`), QL bấm 🔔 Nhắc. Khoá VAPID tự tạo lần đầu (private_settings `PUSH_VAPID_JWK`). App cài được ra màn hình chính (manifest, `sw.js` chỉ nhận thông báo, không lưu đệm) | 🏠 Hôm nay (bật) · 📋 Giao việc | `js/push.js`, `v2/sw.js`, `v2/manifest.webmanifest`, `v2/icons/`, Edge `push` (key / test / send), `functions/_shared/webpush.ts`, `notify/jobs.ts` (jobMaintenance) | `push_subs`, `push_subscribe`, `push_unsubscribe`, `push_status`, `push_overview` |
| D12d | **Lịch ca ↔ Lịch bận (23/11/2026, theo bảng HRM thực tế)**: 6 ca 07:30–09:00 · 09:00–12:00 · 12:00–15:00 · 15:00–18:00 · 18:00–21:00 · 21:00–22:00 (đã khớp HRM). Bộ đọc file hiểu cả dạng HRM (cột Nhân viên gộp "18450 - Hùng") lẫn dạng User / Họ tên tách cột; lưu **bộ phận trong file** (`shifts.pos`). **NV chỉ xem ca của NV**, không xem ca Quản lý / Trưởng ca (`SHIFT_PRIVATE_POS`, RLS `shifts.private`; QL thấy hết, có 🔒). 🏠 Hôm nay → **👥 Ca cả nhóm** (chọn ngày → từng ca ai làm). **Lịch bận làm lại**: CV → Lịch bận → 📝 Đăng ký tuần (từng ngày Đi làm / OFF / Bận + chọn Ca 1–6 có giờ; NV tự sửa / bỏ trước hạn; `busy_set`) · 📅 Lịch tháng · ⚠️ Đối chiếu ca (thay dán bảng HRM). Tool tự đọc **mọi file** Excel / CSV mới / vừa sửa trong thư mục lịch ca (TGDĐ, Topzone… mỗi bên 1 file; nhớ ở `SHIFT_SEEN`), mỗi file chỉ thay lịch NV có trong file. **Lưu lịch ca → tự so với lịch bận** (`_shift_conflicts`): OFF mà có ca, bận ca X mà bị xếp ca X, bận chưa ghi ca → báo Telegram `shiftcheck` + thông báo đẩy QL + ô đỏ ở Giao việc → Lịch ca + thẻ ngày ở Đăng ký tuần | CV → Lịch bận · 🏠 Hôm nay · Giao việc → Lịch ca | `js/lib-shift.js` + `_shared/shift.ts` (parseShiftAoa), `pages/cv-busy.js`, `js/team-shift.js`, `pages/jobs.js` (shift), `notify/jobs.ts` (shiftConflictMsg) | `shifts.pos/private`, `_shift_private`, `_shift_conflicts`, `shift_conflicts`, `busy_set`, `_shift_save` |
| D13 | **🔁 Việc lặp lại từ trang tính** (23/11/2026): QL dán link trang tính (Giao việc → 🔁 Lặp lại; cài đặt `RT_SHEET_ID`), Apps Script **bản 4** (`sheet_read`) đọc 30 phút / lần; `_shared/rtask.ts` hiểu từng dòng không cần AI (siêu thị TGDĐ / Topzone / PG · hằng ngày / thứ 2–CN / theo lịch đăng ký · "Ca 3 và Ca 6" ghép "14h00 và 21h15" · "2 tiếng 1 lần" nhiều mốc · "Từ 8h đến trước 11h" · "Trước khi hết ca 30 phút, không có ca thì 17h" · nộp ảnh / ≥ n link · "có thể báo cáo trước") → `job_templates`. `rt_generate` mỗi lượt giao việc hôm nay theo **lịch ca**: "nhân sự trong ca" = **cả ca nhận, 1 người nộp là xong** (`group_key`, `group_staff`, `done_staff`); "All nhân sự" = từng NV (có ca / mọi NV); "Theo lịch đăng ký" = người đăng ký vệ sinh; hạn đã qua lúc giao thì không tạo; đổi ca → bỏ việc chưa làm. Nhắc **chỉ thông báo đẩy, đích danh**: vào ca (tổng quan việc), trước hạn 1 giờ, trước hạn 5 phút (`RT_REMIND_SOON_MIN`), quá hạn cứ 15 phút (`RT_NAG_EVERY_MIN`); **không nhắc sau 22:15** (`RT_NAG_UNTIL`). Trễ chỉ ghi nhận, không trừ sao. Telegram: `jobday` (22:20) / `jobweek` theo nhóm việc, việc cả ca tính 1 lần, dòng số lần trễ. TikTok + báo cáo vệ sinh theo lịch đăng ký chuyển sang Bảng việc (tắt sao TikTok cũ: `TIKTOK_START_DATE` rỗng; tắt tin Telegram `tiktok`, `clean`; bỏ tab CV → TikTok) | Giao việc → 🔁 Lặp lại · 🏠 Hôm nay | `_shared/rtask.ts`, `notify/jobs.ts` (rtAuto, shiftStartNudges, collapseGroups), `tasks` (rt_link, rt_sync), `pages/jobs-rt.js`, `js/jobs-common.js` (link, cả ca) | `job_templates`, `job_nudges`, `rt_generate`, `_rt_save_templates`, `job_submit(…, p_links)`, `jobs.group_key/group_staff/done_staff/links/links_min/start_at/remind5_at/nag_at` |
| D13b | **📲 Theo dõi thông báo** (23/11/2026): mỗi thông báo đẩy gửi cho 1 NV ghi 1 dòng `push_log` (loại: việc mới / trước hạn / sắp hết hạn / quá hạn / nhắc lại / vào ca / QL nhắc, các việc liên quan, số máy, gửi được). Thông báo mang mã `ack` (id + HMAC từ khoá riêng VAPID); service worker báo lại Edge Function `push` (mode `ack`, không cần đăng nhập): **tới máy** / **bấm mở** / **gạt tắt** (iPhone không báo gạt tắt). NV mở trang Hôm nay → `job_seen` ghi `jobs.seen_at` (**đã xem**). QL: hộp chi tiết việc có khung "📲 Thông báo & đã xem" từng NV; bảng Hôm nay hiện 🔕 (chưa bật thông báo) và 👀 (đã xem). Telegram `jobday`: dòng chưa bật thông báo · đã nhắc mà vẫn trễ (số nhắc, tới máy, bấm mở, gạt tắt) · chưa mở xem việc trễ. Nhật ký giữ 60 ngày | Giao việc → chi tiết việc · Telegram jobday | `_shared/webpush.ts` (pushMany ghi log, ackSign/ackVerify), `push` (ack), `notify/jobs.ts` (kind, loadPush, pushLines), `sw.js`, `js/push-track.js` | `push_log`, `jobs.seen_at`, `job_seen` |
| D13c | **Mẫu báo cáo NV dễ đọc** (24/11/2026, chủ quản yêu cầu): hộp nộp việc / chi tiết QL: dòng **📷 Báo cáo** chữ đỏ đậm, ghi chú (📝, đủ n ảnh) chữ nhỏ cuối hộp; khung **ai phải làm** (`rule.scope`: 👥 việc của ca — 1 người làm xong cho cả ca · 👤 việc trong ca — ai có ca cũng làm · 📌 việc mặc định — có ca hay không đều làm · 🧹 theo lịch vệ sinh · 👤 việc giao riêng); Ghi chú "Có ca hay không ca đều làm" → từng NV mọi ngày (Truyền thông). Việc **chỉ nhận ảnh chụp màn hình** (`rule.screenshot`: cột Báo cáo có "chụp màn hình" hoặc `SCREENSHOT_KEYS` = truyền thông hằng ngày, vệ sinh bàn tư vấn + quầy SBH, vệ sinh thứ 2): ẩn nút chụp, khung đỏ, kiểm tra ảnh (EXIF có thông số máy ảnh hoặc khổ < 1,55 → không nhận). Việc ảnh khác: thêm ô link bổ sung không bắt buộc | Hôm nay · Giao việc | `_shared/rtask.ts`, `js/jobs-common.js` (scopeOf, splitDetail, looksLikeScreenshot) | `job_templates.rule.scope/screenshot/links_opt` |
| D13d | **Ảnh nghi không phải chụp màn hình → NV cam kết, QL kiểm tra** (24/11/2026, chủ quản chọn thay vì chặn): việc chỉ nhận ảnh chụp màn hình mà ảnh bị tool nghi (EXIF máy ảnh / khổ < 1,55) → ảnh viền đỏ + khung bắt tick ☐ ĐÃ BÁO CÁO TRÊN LINE ☐ CAM KẾT ĐÚNG mới nộp được; nộp xong `job_shot_flag` → mục `shot_check` trong 📥 Duyệt (kèm ảnh); Trợ lý báo ngay trưởng ca / QL (thông báo đẩy "📱 N ảnh báo cáo cần kiểm tra"). QL: ✅ Ảnh đúng · ↩️ Bắt nộp lại (`agent_decide` reject: mở lại việc, hạn mới, NV nhận thông báo) | 📥 Duyệt · hộp nộp việc | `js/jobs-common.js`, `pages/duyet.js`, `notify/agent.ts` | `job_shot_flag`, `agent_decide` (shot_check) |
| D18 | **Phân cấp quyền + bảo mật + chụp trang + đổi giao diện** (24/11/2026, chủ quản chốt; không đưa vào "Có gì mới"): **Admin** = 1 tài khoản `memberships.is_admin` (nhận bằng `claim_admin()`, không ghi email trong mã) — độc quyền cấp quyền Quản lý (trigger `_memberships_guard`), ẩn chức năng (`settings.HIDE` chỉ Admin ghi), đặt mật khẩu (`accounts` set_password / set_member_password / bulk). **Quản lý** = role owner không phải Admin (đủ quyền còn lại) + role manager cũ xem toàn bộ NV (`can_see_staff`), luôn thấy đủ chức năng. **Nhân viên** (`js/guard.js`): copy / cắt tối đa 500 ký tự, in chìm tên + mã + giờ chéo màn hình, chặn in. **📸** (`js/snap.js`, Admin / QL): nút nổi chụp trang hoặc hộp đang mở (html-to-image) → chia sẻ / tải PNG. **📱/💻** (`js/layout.js`): điện thoại xem bố cục laptop (viewport 1280) và ngược lại; máy tính mở cửa sổ hẹp dạng điện thoại | mọi trang | `js/roles.js`, `js/guard.js`, `js/snap.js`, `js/layout.js`, `pages/admin.js`, `accounts` | `memberships.is_admin`, `is_admin`, `claim_admin`, `_memberships_guard`, policy `settings_owner_write` |
| D19 | **📸 chụp từng mục / chụp báo cáo + 🗓️ lịch làm việc PG** (24/11/2026): nút 📸 nổi: hộp chi tiết đang mở → chụp riêng phần báo cáo (bỏ nút, đổi hạn, thông báo đã xem) để gửi lại NV; không thì hộp chọn mục (cả trang / từng mục, nhiều mục → nhiều ảnh); mỗi mục có nút 📸 nhỏ (MutationObserver tự gắn). Ảnh Drive trong bản chụp lấy qua Edge Function `imgproxy` (đăng nhập, chỉ mã file Drive). **Lịch PG**: trang Báo cáo của PG có thẻ 🗓️ lịch tuần sau (T2–CN, mỗi ngày OFF hoặc nhiều khung giờ 07:30–22:00 `PG_WEEK_FROM/TO`), hạn 22:00 T7 (sau hạn ghi `late`); `pg_week_save` lưu `pg_schedule` + đưa vào `shifts` (ca trùng ≥ 30 phút, source `pg-tuan`) → giao việc / nhắc vào ca. Trợ lý: T6, T7 18:00 nhắc PG chưa điền; quá hạn → Cần biết `pg_week`. QL xem bảng: Giao việc → 🗓️ Lịch ca → 🗓️ Lịch PG tuần | Báo cáo (PG) · mọi trang (📸) | `js/snap.js`, `js/pg-week.js`, `imgproxy`, `notify/agent.ts` | `pg_schedule`, `pg_week_save`, `_hm_min` |
| D20 | **🙈 Ẩn chức năng kiểu mới** (24/11/2026, chủ quản chốt): setting `HIDE2` = { khoá: { label, hide: ["*"] hoặc [bộ phận] } } (chỉ Admin ghi, policy `settings_owner_write`); khoá theo cấp trang (`cv`) › tab (`<trang>.<data-t>` hoặc `data-hub`) › mục (`<trang>.s.<slug tiêu đề>`), ẩn cấp cha là ẩn cấp con (`isHidden`). Admin bấm 🙈 trên đầu trang → chế độ ẩn (`js/hidemode.js`): mỗi menu / tab / mục có nút 👁️ ◐ 🙈 → hộp "ai đang thấy" (Admin & QL luôn thấy, tick từng bộ phận NV, tự lưu), thanh tìm theo tên + 📋 đang ẩn. NV: tab / mục bị ẩn biến mất (MutationObserver), trang bị ẩn không vào được. HIDE cũ chuyển sang HIDE2 (migration 1130) | mọi trang · Quản lý → Cài đặt | `js/hidemode.js`, `js/store.js` (isHidden) | `HIDE2` |
| D21 | **🙂 Avatar NV + tiêu đề mục đậm hơn** (24/11/2026): `staff_avatars` (ảnh vuông 160px data URL, chỉ thành viên xem; `avatar_set`: NV đổi của mình, Admin / QL đổi mọi NV). `js/avatar.js` tự gắn avatar (hoặc chữ cái đầu trên nền màu) trước tên ở mọi phần tử có `data-sid` / `data-sd` (Hôm nay: đầu trang + xếp hạng, trang Xếp hạng, Giao việc → Hôm nay); bấm avatar của mình ở Hôm nay để chọn / chụp / gỡ ảnh. CSS: tiêu đề trang 24px 800, tiêu đề thẻ có vạch nhấn xanh–vàng, tiêu đề mục Hôm nay nền nhạt + viền trái đậm | Hôm nay · Xếp hạng · Giao việc | `js/avatar.js`, `css/app.css` | `staff_avatars`, `avatar_set` |
| D22 | **Giao việc → báo ngay** (24/11/2026): sau `job_assign` (trả `batch`), giao diện gọi Edge Function `push` mode `job_new` → thông báo đẩy ngay cho từng NV được giao (1 việc: tên + hạn; lặp nhiều ngày: số ngày + hạn đầu / cuối; nhiều việc: danh sách), ghi `push_log` kind new, đánh dấu `jobs.pushed_at` để lượt 5 phút không báo lại. Việc lặp lại từ trang tính / nộp bù vẫn báo ở lượt 5 phút | Giao việc → ➕ | `push/index.ts`, `pages/jobs.js` | — |
| D23 | **Nhắc việc sắp theo giờ + việc thông báo + chữ chạy + Roadshow dời / báo trước** (24/11/2026): Hôm nay: chưa xong theo giờ hạn (quá hạn trước) · đã xong gom xuống mục "✅ Đã xong" cuối. Giao việc → Minh chứng "📢 Thông báo (bấm Đã nhận)": `jobs.info`, `event_at` (ngày / giờ diễn ra) → thẻ "📢 Thông báo · 📅 Diễn ra …", nút 👍 Đã nhận, nhắc trước 60 / 15 phút (`ev60_at`, `ev15_at`, push kind event), không bị nhắc quá hạn / báo lên trên. **📢 Chữ chạy** (`tickers`, `ticker_save`, `ticker_delete`, `js/ticker.js`): QL đăng ở Giao việc → 📢 Chữ chạy (nội dung, link, từ – đến, mọi người / từng bộ phận), dải chạy đầu mọi trang tới khi hết hạn, bấm xem đủ + mở link. Roadshow: `rs_report` bỏ chặn chưa tới giờ; `rs_move` dời lượt chưa báo cáo (NV của mình, QL mọi người), nút ↔ Dời lịch | Hôm nay · Giao việc · CV → Roadshow | `pages/today.js`, `js/jobs-common.js`, `pages/jobs.js`, `js/ticker.js`, `pages/cv.js`, `notify/jobs.ts`, `notify/agent.ts` | `jobs.info/event_at/ev60_at/ev15_at`, `job_assign`, `tickers`, `rs_move`, `rs_report` |
| D24 | **🔁 Việc lặp lại mẫu mới** (25/11/2026, chủ quản chốt): trang tính có tab **"Việc lặp lại (mẫu mới)"** (cài đặt `RT_SHEET_TAB`, không thấy tab thì đọc tab đầu kiểu cũ) — mỗi cột 1 ý, ô chọn sẵn, tab "Cách điền" giải thích. `_shared/rtask2.ts` hiểu: Ai nhận (cả ca 1 người xong / cả ca ai cũng làm / mọi NV có ca hay không / **chia lượt trong ca** `who=rotate` / lịch vệ sinh / **người cụ thể** `staff_ids`), Lặp lại (hằng ngày / theo thứ / ngày trong tháng `dom` (-1 = cuối tháng) / 1 lần `once`), **Ngày không giao** `skip`, Giờ hạn (danh sách · "Mỗi N giờ HH:MM-HH:MM" · "Hết ca -Np" + giờ dự phòng), **Mở nộp** `open` (ngay / trước hạn N phút / từ giờ cố định / từ N ngày trước) → `jobs.start_at`, NV bấm nộp trước giờ bị chặn (🔒 Chưa mở nộp; QL nộp thay được), **Quá hạn** `late` (vẫn nộp / khoá sau N giờ / khoá cuối ngày / khoá ngay) → `jobs.lock_at`, tới giờ `job_tick` chuyển bỏ lỡ (trừ sao `pen_late`), Cách xác nhận (ảnh / ảnh chụp màn hình / link / tick / ảnh + tick / bấm hoàn tất / đã nhận thông tin), Giờ diễn ra `event` → `jobs.event_at` (nhắc 60 / 15 phút), Đang dùng. Dòng lỗi không giao, lỗi + cách hiểu ghi ngược cột **Tool hiểu** (Apps Script **bản 5** `sheet_col`). Trigger `jobs_lock_shift`: đổi hạn → dời giờ khoá, mở lại việc bỏ lỡ → bỏ khoá. Migration 1160. |
| D25 | **📈 Thống kê bấm số xem danh sách + 🔎 tìm nhanh + 🤖 AI nhận xét** (25/11/2026): Giao việc → Thống kê: bấm ô tổng (Việc / Đã nộp / Nộp trễ / Bỏ lỡ / Chưa nộp / Ảnh), số trong bảng theo NV / hạng mục, ô NV × ngày → bảng việc (ngày, hạn, NV, việc, trạng thái, nộp lúc, trễ, ảnh; bấm tên việc mở chi tiết). Ô tìm từ khoá (`js/jobs-drill.js` `kwFilter`, không dùng AI): trễ / bỏ lỡ / chưa nộp / quá hạn / đúng hạn / đã nộp / không ảnh · hôm nay / hôm qua / dd/mm / T2…CN · "> 60p" · TGDĐ / Topzone / PG · chữ còn lại khớp tên NV / việc / hạng mục / ghi chú. Nút 🤖 AI nhận xét gửi tối đa 80 dòng đang xem cho Cố vấn AI (`advisor` mode ask). |
| D26 | **Hạng mục + tab Việc theo nhân viên** (26/11/2026): trang tính có tab **"Hạng mục"** (danh sách nhóm việc cố định, thứ tự = thứ tự xếp; cột Nhóm việc của tab chính là ô chọn từ danh sách này) và tab **"Việc theo nhân viên"** do tool ghi (`staffTabRows` trong `_shared/rtask2.ts`, Apps Script action `sheet`): mỗi NV (staff không ẩn, theo bộ phận / Mã NV) các việc của mình, xếp nhóm việc → hằng ngày / tuần / tháng / 1 lần → giờ; chỉ ghi lại khi nội dung đổi (`RT_STAFF_TAB_SIG`). |
| D27 | **💬 Bot Telegram nhắc việc** (26/11/2026, chủ quản chọn): Edge Function `tgbot` (webhook, kiểm `X-Telegram-Bot-Api-Secret-Token` = `TGBOT_SECRET`). Chỉ nghe id Telegram trong `TGBOT_ADMINS` (nối bằng `/noi <mã 6 số>` — Admin bấm Cài đặt → Telegram → Bật bot), chat riêng. Tin nhắn → Gemini (JSON schema) → bản xem trước + nút ✅ Lưu / ❌ Huỷ (`tg_pending`, hết hạn 30 phút; tin tiếp theo trong 20 phút sửa bản nháp). Làm được: thêm / sửa / tắt / bật việc lặp lại (Apps Script **bản 6** `sheet_row` → `rtSync` ngay), giao việc 1 lần, 📢 thông báo (việc info, kèm chữ chạy tuỳ chọn), chữ chạy, xem danh sách. Ghi DB dưới tên tài khoản Admin (`TGBOT_EMAIL`) qua `_bot_job_assign` / `_bot_ticker_save` (đặt `request.jwt.claims` rồi gọi hàm QL sẵn có). `tg_chats` lưu nơi bot thấy — "Tìm nhóm" dùng khi getUpdates bị chặn do webhook. Migration 1180. |
| D27b | **Bot biết học** (26/11/2026): bảng `tg_memory` — `rule` (Admin dạy "nhớ: …", hoặc AI rút `lesson` khi Admin sửa bản nháp / sửa việc bot vừa làm; lưu khi bấm ✅) và `example` (tin nhắn → việc đã làm, mỗi lần ✅). Mỗi tin nhắn AI nhận: luật (ưu tiên trên mặc định), 15 ví dụ gần nhất, 25 lần giao việc gần nhất của Admin trong app (thói quen), việc bot vừa làm (trong 1 giờ). Lệnh: "các luật đã nhớ", "quên luật số N". Bản xem trước: thêm trùng tên việc → tự chuyển sửa dòng đó; Mã NV nhận tên → đổi sang mã (không khớp thì hỏi lại); Nhóm việc phải có trong tab Hạng mục. Tool → Cài đặt → Telegram: 🧠 Bot đã học (thêm / xoá luật, 15 lần nhắn gần nhất). Migration 1190. |
| D28 | **Ảnh chụp màn hình: nhận đúng kiểu iPhone + AI tự duyệt** (26/11/2026, chủ quản gửi mẫu ảnh chụp màn hình iPhone có viền / thanh trạng thái cạnh phải, khổ ~1,5): máy NV — PNG nhận luôn, ngưỡng khổ hạ 1,55 → 1,4. Mục 📱 shot_check còn mở: Trợ lý (`notify/agent.ts` 1b, tối đa 4 mục / lượt) gửi ảnh Drive cho AI (`_shared/shotai.ts`) kèm hiểu biết `SHOT_AI_HINTS` (cài đặt, mặc định trong code) → đúng ảnh chụp màn hình thì tự duyệt (status done, note 🤖 AI), không thì ghi nhận xét AI vào mục rồi mới báo QL. |
| D29 | **Giao diện mới, ưu tiên điện thoại** (29/11/2026, chủ quản duyệt mẫu 1 Xanh MWG): `index.html` nạp thêm `css/moi.css` (lớp đè app.css: token màu, thẻ bo lớn không viền, nút ≥ 42px, ô nhập nền nhạt, tab con cuộn ngang, hộp thoại trượt từ dưới trên điện thoại; 5 mẫu màu `:root[data-theme]` — đang dùng `data-theme="mwg"` trên thẻ html) và `js/moi.js` (trang trí sau khi app vẽ, không đổi chức năng): Hôm nay — việc lên ngay dưới thẻ tóm tắt, Doanh thu / Thi đua / Xếp hạng / Lịch ca thành thẻ gọn (nhớ trạng thái mở ở localStorage `moi-fold`); thanh dưới NV = Hôm nay · Việc (Hôm nay chỉ phần việc) · Xếp hạng · Lịch ca (Hôm nay chỉ lịch ca) · Thêm, QL giữ mục cũ thu gọn; nút nổi 📷 Nộp việc (việc todo gần hạn nhất đang mở nộp, `openSubmit`); đầu trang điện thoại = logo + tên trang + ảnh đại diện (các nút khác vào menu ảnh); bảng ≤ 10 cột (trừ `.jb-grid`, `.tg-sched`) thành thẻ dọc (`td[data-label]`). `moi.html` (bản thử cũ) chuyển về `./`. |
| D30 | **🏆 Trợ Lý top 1** (29/11/2026, chủ quản chốt): mỗi NV 1 bản tổng kết lúc `TOP1_TIME` (22:00) — `_shared/top1.ts`: số liệu ghép từ dữ liệu thật (việc hôm nay đúng hạn / trễ / sót + ảnh, ca hôm nay / mai, báo cáo ngày `daily_results`, sao hôm nay `daily_results.star_change` + `star_adjustments`, tổng sao + hạng trong bộ phận `staff_stars`, thẻ BI cá nhân `bi_files` staff_card: % target, thi đua, 3 môn thấp nhất; việc ngày mai = việc đã giao + việc lặp lại dự kiến theo quy tắc trang tính × lịch ca / lịch vệ sinh ngày mai); AI (Gemini) chỉ viết "⭐ Đánh giá" + "🎯 Ưu tiên ngày mai" (giọng động viên, ≤ 110 chữ). Lưu `top1_reports` (RLS `can_see_staff`), gửi thông báo đẩy → trang 🏆 Trợ Lý top 1 (`pages/top1.js`, ☰ Thêm). Chạy trong lượt notify (`jobs.ts top1Auto`): mỗi lượt tối đa `TOP1_BATCH` NV; xong hết → bản tổng hợp cho QL / Admin (thông báo đẩy + Telegram `ADV_PRIVATE_CHAT_IDS`), đánh dấu `TOP1_DIGEST`. QL: xem cả đội theo ngày, 🔄 soạn lại (advisor mode `top1`, không gửi thông báo). Migration 1200. |
| D31 | **Ca cả nhóm cho NV + chức năng nhanh** (29/11/2026, chủ quản yêu cầu): RPC `shift_team(from, to)` trả tên + ca (NV đọc được tên người khác qua hàm này; ẩn ca riêng tư theo `SHIFT_PRIVATE_POS` của bộ phận trong file ca và NV thuộc bộ phận Quản lý / Trưởng ca; QL thấy hết, có cờ private). Dùng ở 👥 Ca cả nhóm (`team-shift.js`) và mục 🗓️ Lịch ca của NV (`moi.js` hiện ca cả nhóm theo ngày ngay trong trang). ▦ Tất cả chức năng chuyển lên ngay dưới việc, mở sẵn lưới 4 cột. Trợ Lý top 1: bản soạn thử trước `TOP1_TIME` không chặn bản chính; AI tối đa 3000 token. Migration 1210. |
| D32 | **Dời lịch phải QL duyệt + đúng vai trò** (29/11/2026, chủ quản chốt): `rs_move` — QL dời ngay; NV tạo yêu cầu `agent_items` kind `rs_move` (key `rsmove:<rs_id>`) → 📥 Duyệt (✅ Đồng ý dời / ❌ Từ chối) → `agent_decide` gọi `_rs_do_move`; roadshow ghi `moved_from` / `moved_at` / `moved_by` → lịch hiện "↔" / "↔ dời từ …", đang chờ hiện ⏳. Dời hạn việc: việc mới mang "↔ " ở tên, việc cũ ghi "↔ Dời hạn sang …". Trợ lý (`agent.ts` 1c): yêu cầu rs_move / req_delay / req_excuse mới → thông báo ngay trưởng ca / QL. NV xem được yêu cầu của mình (policy agent_items). Chú thích tự hiện (`help.js`): mục chung NV / QL tách bản QL (cờ true) và bản NV. Hướng dẫn: nội dung NV chỉ nói việc NV làm (bỏ nhắc Giao việc / 📥 Duyệt / Lịch PG của QL). Migration 1220. |
| D33 | **Roadshow không trùng + hạn sau giờ vào ca + Roadshow / tờ rơi thành thẻ việc + AI Thống kê** (29/11/2026, chủ quản chốt): Roadshow cả siêu thị mỗi lượt cách ≥ `RS_GAP_MIN` (45) phút (`_rs_conflict`), khung giờ bước 15 phút; chặn ở đăng ký, QL đăng ký 1 người, NV xin dời và lúc QL duyệt dời (lỗi ghi rõ ai chạy giờ nào); QL xếp nhóm cùng 1 giờ vẫn được; trang Roadshow khoá khung trùng ("— trùng Tên HH:MM"). `rt_generate`: hạn ≥ `RT_MIN_AFTER_START` (60) phút sau đầu khối ca liền chứa giờ hạn của NV (`_rt_block_start`; việc cả ca giữ nhóm theo giờ gốc). `jobs.src`: trigger `roadshow_job_sync` (thẻ "Roadshow HH:MM", hạn = giờ chạy + `RS_REPORT_AFTER_MIN`, tự xong khi đủ 3 ảnh) và `flyer_assign_job_sync` / `flyer_task_job_sync` ("Phát tờ rơi: tuyến", tự xong khi báo cáo); hạng mục Roadshow / Tờ rơi; `job_submit` chặn nộp thẻ src (nộp ở CV); bấm thẻ → mở CV đúng tab; Hôm nay bỏ nhắc cũ cv:rs / cv:flyer. Thống kê: bảng Hạng mục × nhân viên (bấm ô xem việc) + 🤖 Hỏi AI (`_shared/statsai.ts`, advisor mode `stats_ask`: AI → bộ lọc JSON → máy chủ đếm → AI trả lời theo số đếm; `js/jobs-statsai.js`). Migration 1230. |
| D34 | **🚀 Sắp ca lên HRM 1 nút + dấu trang ⚡** (29/11/2026, chủ quản chốt): 🤖 Xếp ca (bản đã duyệt) → nút 🚀 Sắp ca lên HRM → `hrm_token_create` (mã 40 hex, 12 giờ, bảng `hrm_tokens`) → mở `newinsite…/office/phan-ca-ngay#toolca=<mã>`; QL bấm dấu trang "⚡ Nhập ca tool" (tải `v2/hrm-nhapca.js`) → Edge Function `hrm` (mode plan → `_hrm_plan`: chỉ NV bộ phận `XEPCA_CFG.count_pos`) → chọn siêu thị qua angular ui-select, từng ngày: chuyển ngày bằng Ngày sau / trước + Xem, chờ bảng vẽ xong, bấm ô khác lịch (bỏ ô `td.disabled`), đọc lại (thử lại 1 lần) → sai thì dừng không lưu → Cập nhật, chờ "Cập nhật phân ca thành công"; xong mode done → `_hrm_done` (đánh dấu hrm_at, `shift_plans.hrm_result`). Trang tuần "Quản lý phân ca" không nhập tự động được (React, Cập nhật khoá), lấy dữ liệu từ Phân ca ngày. Migration 1240. |
| D35 | **Xếp ca không dư người + rule dạng danh sách** (29/11/2026, chủ quản: "Ca 3 dư người, rule chỉ sửa được"): `lib-xepca.js` thêm `XEPCA_CFG.max_over` (dư tối đa mỗi ca, mặc định 0) và `over_level` (chat 700 / vua 250 / mem 30 điểm mỗi người-giờ dư vượt mức; chặt > khối ưu tiên 300, < thiếu người 1000). AI đọc rule hiểu thêm max_over / over_level. ⚙️ Rule xếp ca: danh sách `rule_items` [{t, on}] (☑ bật/tắt, sửa, ✕, ＋ Thêm) → AI đọc lại rule đang bật → Áp dụng; khung thứ tự ưu tiên; bảng số người dư tô cam. Thử: 6 NV, cần [2,3,2,3,3,2], ưu tiên 1-3 / 4-6 → ô dư 9 → 0, ô thiếu 9 → 10. |
| D36 | **Công bằng ngày làm sáng + ca gãy** (29/11/2026, chủ quản): ngày "sáng" = khối ca không có Ca 5 / Ca 6 (xong trước 18h), "tối" = có Ca 5 hoặc 6, "ca gãy / đúp" = khối 4 ca khác 1-2-3-4. `lib-xepca.js` (`isMorning`, `isDouble`, `W_FAIR`): `XEPCA_CFG.fair_morning` (mặc định bật) phạt phương sai số ngày sáng giữa NV; `fair_double` (mặc định bật) phạt mạnh khi chênh số ngày ca gãy > 1. `report()` thêm `per[].morning / evening / double` và `fair.morningGap / doubleGap`; bảng xếp ca hiện ☀️ / 🌙 / ✂️ dưới cột Giờ và dòng ⚖️ trong banner; ⚙️ Rule có 2 ô Bật / Tắt; AI đọc rule (`tasks/xepca-rules.ts`) hiểu 2 cờ. Thử 6 NV: chênh ngày sáng 5 → 0. Lưu ý: giờ tối đa / ngày 9h thì không có khối 4 ca nào (1234 = 10.5h), luật ca gãy chỉ có tác dụng khi tăng giờ tối đa. |
| D37 | **Xếp ca học theo lịch cũ + OFF có điều kiện BCNB / top** (29/11/2026, chủ quản gửi 3 tuần mẫu mỗi shop): `lib-xepca-learn.js` (parseCaSheet / weeksFromShifts / learnProfile) học tần suất khối ca của NV được đếm theo T2–T6 / T7 / CN (kể cả ca gãy 245, 1256, ngày 4–6 ca), số người thường có mặt mỗi ca (trung vị), giờ / OFF / ngày sáng trung bình → `XEPCA_CFG.stores[].learned` (không có tên NV; migration 1250 đặt sẵn hồ sơ 3 tuần mẫu). `lib-xepca.js` `W_LEARN`: khi `use_learned` bật, khối đã học được thêm vào tập khối (bỏ khối cấm / ít ca hơn tối thiểu), chi phí ln(khối phổ biến nhất / khối này), giờ tối đa / tối thiểu và OFF tối thiểu thành mềm (rule chỉ để hạn chế), khởi đầu bốc khối theo tần suất. Thử 3 tuần mẫu: không học thiếu 17–20 ô, có học đủ người, ~56h/NV như thực tế. Trang 🤖 Xếp ca có thẻ 📚 (học lại từ lịch ca trong tool 6 tuần / từ file Excel, dùng số người học được, bật / tắt) và gợi ý ＋ rule. **OFF**: NV tick "📝 Đã gửi BCNB xin OFF" (`busy.bcnb`, `busy_bcnb`); tool tự xếp OFF khi BCNB + top `off_top` (933: 2, 10341: 3) thi đua (score_board.total) HOẶC doanh thu trong NV siêu thị, kỳ lũy kế tháng HOẶC T2–T5 tuần hiện tại; chưa top → thẻ 🛌 Xin OFF cho QL ✅ / ⛔ (`busy_off_decide`, `busy.off_ok`); chưa BCNB → không xếp OFF. Đổi loại đăng ký thì trigger xoá BCNB / duyệt cũ. |
| D38 | **Sửa bot Telegram tạo việc** (29/11/2026): AI ghi mã NV vào "Ai nhận" ("Người cụ thể (204201, 189769, 3)") nên báo "chưa ghi Mã NV" → `tgbot` tách mã sang cột Mã NV, prompt rõ hơn; `rtask2.parseRow2` cũng nhận mã trong ngoặc. AI đôi khi trả chữ dài vô nghĩa bỏ trống người nhận / hạn (việc 1 lần) → `propertyOrdering`, tên việc ≤ 120 ký tự, tự thử lại 1 lần nhiệt độ 0.5. Chế độ Admin `dry` (chạy thử không gửi / không lưu) và `resend` (dựng lại bản nháp đang chờ theo code mới, gửi lại kèm ✅ Lưu). Đã chạy thử: việc lặp lại đích danh, việc 1 lần, thông báo, tắt việc. |
| D39 | **Biết chắc việc đã tới tay NV** (29/11/2026, chủ quản: "giao việc xong mà bị lỗi thì không ai làm"): `job_receipts` (trigger khi giao tay: có batch, không phải việc lặp lại / src) → `RECEIPT_AFTER_MIN` (20) phút sau `_shared/receipt.ts` `receiptAuto` gửi **người giao** bảng từng NV: ✅ đã làm / 👍 đã nhận / 👀 đã xem / 📲 tới máy / 🔕 chưa bật thông báo / ⚪ chưa thấy + "nên nhắc trực tiếp" (giao qua bot → Telegram; trên app → thông báo đẩy cho QL đó). `jobs.ack_req / ack_at`: ô "👍 Bắt buộc NV bấm Đã nhận việc" khi giao (`job_ack_require`), bot việc 1 lần mặc định bật (`_bot_job_assign2`); NV bấm 👍 trong hộp việc (`job_receive`), thẻ việc nhắc "bấm Đã nhận việc"; 📲 theo dõi hiện cả đợt + x/y đã nhận. `rtErrAlert`: dòng việc lặp lại lỗi → báo Admin (Telegram bot + đẩy chủ quản) khi danh sách lỗi đổi (`RT_ERR_SIG`); bot báo ngay nếu dòng vừa ghi bị lỗi. `rtZeroAlert`: việc lặp lại tới giờ hạn + 15 phút mà 0 người nhận → báo Admin kèm lý do, 1 lần / việc / ngày (`RT_ZERO_SENT`). |
| D40 | **🤖 Trợ lý AI** (29/11/2026, chủ quản chọn): trang `pages/ai.js` (#ai, ☰ Thêm) gom mọi AI — QL: danh sách AI + bật / tắt (chủ quản, setting `*_ON`), 📊 tổng kết, 🚩 bất thường 7 ngày; NV chỉ thấy Trợ Lý top 1 + hỏi cách dùng. **📸 Kiểm tra ảnh** (`_shared/photoai.ts`, chạy trong cron 10 phút của `advisor`): máy NV tính dHash 64 bit + ngày chụp EXIF (`jobs-common.js` → `photos[].h / .t`), máy chủ so 60 ngày (lệch ≤ `PHOTO_DUP_DIST` 4 bit = trùng, chụp trước khi nộp > 36 giờ = cũ) — 0 đồng; AI xem ảnh có đúng việc chỉ lấy mẫu `PHOTO_AI_RATE` 30% việc quan trọng (giao tay / có trừ sao / nhóm Hình ảnh, Hàng hóa, Vệ sinh; bỏ việc chụp màn hình), tối đa `PHOTO_AI_DAILY` 15 việc / ngày, ≤ 2 ảnh nhỏ / việc. Có vấn đề → `ai_findings` + 📥 Duyệt `photo_flag` (✅ Ảnh đạt / ↩️ Bắt nộp lại, `agent_decide` thêm nhánh). **🚩 Canh bất thường** `fraudDigest` `FRAUD_TIME` 22:30: thêm nộp dồn (≥ 5 việc / 10 phút), gửi chủ quản (Telegram bot) + QL (đẩy). **📊 Tổng kết** `_shared/review.ts`: tuần CN `REVIEW_WEEK_TIME` 21:00, tháng ngày cuối `REVIEW_MONTH_TIME` 17:00, hoặc bấm (advisor mode `review`); số tính sẵn (score_board kỳ này + kỳ trước, việc đúng hạn / trễ / bỏ lỡ, bất thường, thi đua siêu thị) → AI viết + nội dung họp → `advisor_reports` kind week / month. Sửa kèm: nộp lỗi giữa chừng giữ lại ảnh đã tải. | **30/11: tạm ẩn gắn cờ ảnh** — setting PHOTO_FLAG_ON (false = photoTick bỏ qua, cờ photo_flag đang mở bị ẩn ở Duyệt / bản tin / số chờ duyệt); bật lại ở thẻ 📸.
| D41 | **🎯 Vòng cam kết T2 – T5** (29/11/2026, chủ quản chốt): data = ảnh BI thẻ NV (`bi_files` staff_card, % từng môn). QL chọn **môn trọng tâm** tháng (`PUSH_FOCUS` { "YYYY-MM": [môn] }); môn yếu = % < tiến độ chuẩn (ngày số liệu ÷ số ngày tháng). Trang `pages/commit.js` (#commit): QL 🚀 Mở vòng (tick NV, tool tick sẵn NV có môn yếu) → `commit_round_open` + báo NV (advisor mode `commit_push`); 📋 Theo dõi (cam kết, hành động + trạng thái thẻ việc, báo cáo, Đạt / Chưa đạt, xem trước bản gửi QL `commit_preview`). NV: cam kết trước `COMMIT_DEADLINE_HM` 9:00 (% tới kỳ sau, số, hành động tự đưa: 📚 học / ⏰ tăng ca / 🎬 video có ô link / 🏃 RS / ✍️ khác, mỗi cái có hạn) → `commit_save` tạo thẻ việc từng hành động (không src) + 1 thẻ "🎯 Báo cáo kết quả cam kết" (src `commit:r<vòng>:<NV>`, mở trang Cam kết) đúng 9:00 kỳ sau; `commit_report`. `_shared/commit.ts` (cron advisor): nhắc 30 / 10 phút trước hạn, quá hạn → status none (vẫn cam kết bù, ghi trễ), `COMMIT_SUMMARY_HM` 11:30 tổng hợp → Telegram nhóm QL (`AGENT_CHAT_IDS`, trống thì Admin) + đẩy QL, kỳ sau chấm Đạt / Chưa đạt theo ảnh BI mới (≥ % cam kết). Chưa cộng / trừ sao. Thẻ 🎯 trên Hôm nay (`commit-card.js`). Kỳ: T2 → T5, T5 → T2. | **30/11: môn trọng tâm riêng từng siêu thị** — PUSH_FOCUS { tháng: { TGD: [...], AAR: [...] } } (dạng cũ [môn] = chung, bấm sửa là tách), siêu thị của NV = kênh thẻ BI (hoặc bộ phận); Mở vòng 1 lần cho cả 2 siêu thị, mỗi NV theo môn siêu thị mình; việc nhắc QL chọn môn tới khi mọi siêu thị (BI_STORES) có môn. **Trang Cam kết nằm trong 🏅 Xếp hạng** (tab 🎯 Cam kết, #commit vẫn mở được).
| D42 | **📋 Giao việc cho QL — 3 nhóm + 📊 Theo dõi** (30/11/2026, chủ quản chốt): `pages/jobs.js` gom tab thành 📊 Theo dõi (Tổng quan · Theo hạng mục · Theo nhân viên · Kết quả báo cáo · Bảng hôm nay · Thống kê chi tiết) · ➕ Giao việc (Giao 1 lần · Việc lặp lại · Chữ chạy) · ⚙️ Thiết lập (Hạng mục & điểm · Lịch ca · Xếp ca · Cài đặt). `v2/js/jobs-track.js`: % hoàn thành = đã nộp / việc tới hạn (bỏ việc miễn, việc thông báo); **điểm việc** `JOB_SCORE` (hàng ngày 1 · tuần 3 · tháng 5 · phát sinh 2; trễ × 0.5, bỏ lỡ × 0; chỉ hiển thị, chưa cộng xếp hạng); loại việc tự nhận từ mẫu lặp lại (days daily / ≥ 5 ngày = ngày, còn lại = tuần, giao tay = phát sinh), chỉnh từng mẫu `JOB_FREQ`. Migration 1310: gộp hạng mục trùng hoa thường, `_rt_save_templates` tìm hạng mục không phân biệt hoa thường. **30/11b: ↔ việc dời lịch** — xState (jobs-common): việc được miễn có ghi chú dời = moved (↔ Dời lịch), miễn khác = excused; không tính đã nộp / %, đếm riêng ở Theo dõi, Bảng hôm nay, Thống kê chi tiết (cột ↔ Dời, drill moved). Migration 1320: _agent_clone gắn src moved:<id gốc> / late:<id gốc> + giữ 	emplate_id; gắn lại 10 việc dời + 5 nộp bù cũ. **30/11c: 🚫 báo cáo sai** — jobs.rejects / rejected_at / reject_note (trigger _job_reject_count: done → todo với ghi chú 'QL yêu cầu nộp lại…'; 📥 Duyệt từ chối ảnh + RPC job_reject nút 🚫 ở Kết quả báo cáo / Theo nhân viên, báo NV qua thông báo đẩy); điểm JOB_SCORE.wrong −0.5 (không đạt, trừ 50% điểm việc, kể cả nộp lại); cột 🚫 Sai ở Theo dõi + Thống kê chi tiết (drill wrong), lọc Kết quả báo cáo. |
| D43 | **🏁 Agent Nhắc Nhở Thi Đua** (30/11/2026, chủ quản chốt): tab 🏅 Xếp hạng → 🏁 Agent (pages/race.js, #race) · Edge dvisor mode 
ace {from,to} (NV chỉ thấy mình) + preview bản tin · lõi _shared/race.ts: 
aceAnalyze so đầu kỳ (ảnh thẻ BI mới nhất ≤ từ ngày) → cuối kỳ (≤ đến ngày) từng NV All In One (
ank_pool) × từng môn: % đầu/cuối, tăng, /ngày, cần /ngày, trạng thái ✅ đạt / 🟢 kịp tiến độ / 🟠 chậm / 🔴 đứng yên / ⚪ chưa có số (gồm nodata_programs), ⭐ môn trọng tâm PUSH_FOCUS; cam kết trong kỳ (commitments: đã cam kết / chưa / Đạt / Chưa); hành động cam kết (jobs trong commitments.job_ids): đã nộp ảnh / quá hạn / xong mà thiếu ảnh; thi đua siêu thị đầu → cuối kỳ (store_contest). 
aceTick (cron advisor): từ RACE_DATA_HM 09:00 việc QL 
ace:<ngày>:<QL> úp ảnh BI NV chưa có số / số cũ > RACE_STALE_DAYS (tự xong khi đủ) · RACE_NV_TIME 20:00 thông báo từng NV (môn chậm + hành động chưa nộp ảnh) · RACE_TIME 21:00 Telegram QL (
aceText, lưu advisor_reports kind race). Kỳ mặc định = từ vòng cam kết gần nhất. Không dùng AI. Migration 1310: **mọi hành động cam kết bắt nộp ≥ 1 ảnh báo cáo LINE** (_commit_job proof photo, thẻ đang mở cũng đổi). |
| D44 | **🗂️ Công việc của QL** (01/12/2026, chủ quản yêu cầu): trang `pages/qlwork.js` (#qlwork, ☰ Thêm, chỉ QL). 🔗 Link quan trọng (`ql_links`: nhóm, tên, link, ghi chú, thứ tự; tìm nhanh, copy, ↑ sắp xếp; dán 1 đường link trên trang = mở form thêm) · 📎 Ảnh & file: dán Ctrl+V / chạm giữ → Dán / kéo thả / chọn file (ảnh > 400KB nén 2400px), ≤ 10MB → Edge `tasks` mode `ql_upload` → Google Drive `QL_WORK_PATH` (mặc định "Tool Báo Cáo / Công việc", tự tạo thư mục) + `ql_files`; xoá = `ql_delete` (thùng rác Drive). Danh sách link tự ghi thành "Link công việc.html" cùng thư mục (`ql_links_sync`: tải bản mới, bỏ bản cũ; `QL_LINKS_FILE`, `QL_WORK_FOLDER`). RLS: chỉ `is_manager()`. **D44b 📌 Triển khai công việc** (01/12): bảng ql_posts (tiêu đề, nguyên văn, ảnh Drive, prio 1 Gấp / 2 Quan trọng / 3 Thường, sort, done); dán chữ dài trên trang → mở khung thêm; ảnh dán / kéo thả / chọn → ql_upload; kéo thả ⠿ hoặc ↑ ↓, bấm mức ưu tiên để đổi; 📋 copy để gửi; Edge 	asks mode ql_posts_sync → 'Triển khai công việc.html' trong thư mục Drive. Link có thêm ↓. **D44c 📲 #quantrong** (01/12): tin nhắn bot Telegram có #quantrong → qlAddFromText (_shared/qlpost.ts): bài ql_posts 🔴 Gấp, 
emind, hạn đọc từ chữ (parseDeadline: dd/mm[/yyyy], 'ngày D tháng M', hôm nay / (sáng…) mai / thứ X, giờ gần ngày, mặc định 17:00), trả lời kèm nút ✅ Xong (callback qd:<id> → qlDone); cron advisor qlRemindTick giờ QL_REMIND_TIMES (08:00 mọi việc chưa xong, 15:00 việc hạn hôm nay / mai / quá hạn) → Telegram chủ quản (nút ✅ từng việc) + thông báo đẩy QL; trang Công việc hiện ⏰ hạn + 🔔, sửa hạn / bật nhắc trong khung sửa. **Việc lặp lại tự sửa** (rtask2 ixes): thiếu Siêu thị → TGDĐ + Topzone, Lặp lại / Mở nộp / Quá hạn / Cách xác nhận / Giờ diễn ra chưa hiểu → mặc định an toàn, tick không có mục → 1 mục 'Đã làm xong', thiếu giờ hạn → 21:00, Hết ca + Ca áp dụng → tự chỉnh; vẫn giao, 'Tool hiểu' ghi '⚠️ Tool tự sửa: …', 
tErrAlert báo cả dòng tự sửa. |
| D41b | **Việc nhắc QL cho vòng cam kết** (29/11/2026): `commit.ts` `qlJobs` (cron advisor) — T2, T5 từ 6:00 tạo cho mỗi QL (memberships owner / manager có mã NV) việc "📊 Úp ảnh BI thẻ NV" hạn 8:00 (src `bi:<ngày>:<NV>`), tự xong khi có `bi_files` staff_card đọc trong ngày; mỗi ngày từ 7:00 "⭐ Chọn môn trọng tâm" hạn 12:00 (src `focus:<ngày>:<NV>`, việc hôm trước tự đóng) tới khi `PUSH_FOCUS` tháng có môn — 2 ngày cuối tháng nhắc cho tháng sau (trang Cam kết lưu đúng tháng đó). Bấm thẻ → mở Siêu thị / Cam kết. Quá hạn được nhắc 15 phút / lần như việc thường. |
| D45 | **🔎 Tìm kiếm toàn tool** (01/12/2026, chủ quản chốt: chỉ dữ liệu trong DB, không AI): nút 🔎 đầu trang + phím `/` / Ctrl+K → `v2/js/search.js` hiểu câu gõ (ngày: hôm nay / mai / thứ 2–CN / tuần này–sau–trước / tháng này–trước / dd/mm[-dd/mm]; người: tên, mã, PG / Topzone / TGDĐ, "tôi"; chủ đề: lịch ca, bận / OFF, việc / chưa nộp, trễ / bỏ lỡ / báo cáo sai / làm tốt / kém, biên bản, thi đua; chỉ tên NV → thẻ NV) → RPC `search_q(kind, from, to, staff[])` (security definer, phân quyền máy chủ: QL / chủ sở hữu tất cả; NV: lịch ca + lịch bận đồng nghiệp, việc + điểm của mình (cả đội khi `EMPLOYEE_SEE_LEADERBOARD`), không thấy thông tin chủ sở hữu, ca riêng tư, biên bản). Không nhận ra chủ đề → NV / chức năng (FEATURES cho QL) / môn thi đua khớp chữ. **D45b (01/12): tìm mọi thứ trong DB** — search_all(words, from, to, staff[], src[]) (migration 1360, unaccent + _fold / _sm / _snip): công việc, việc lặp lại, Việc QL giao (tasks), thông báo, môn thi đua, tờ rơi, khu vệ sinh, roadshow, đăng ký vệ sinh, lịch PG, TikTok, báo cáo ngày, đề xuất / thưởng / điều chỉnh sao, cam kết, top 1, doanh thu BI; QL thêm biên bản, quỹ, link / file QL, Cố vấn, chờ duyệt — NV chỉ của mình. Hiểu câu: 'ngày 8 tháng 12', 'tháng 12', 'từ ngày 1 đến ngày 5', hạng mục + trạng thái việc, tên NV chỉ khi viết hoa / đủ 2 chữ (bỏ cụm 'nhân viên', 'quản lý'…), dòng 'Tool hiểu: …'; chữ còn lại → tìm trên mọi bảng; ngày tới → việc lặp lại sẽ tự giao. |
| D46 | **📥 Dán nhanh · 💵 Quỹ nhập nhanh · gộp CV vào Giao việc** (01/12/2026, chủ quản chốt): `v2/js/quick.js` `smartParse` (không AI) tách Tiêu đề · Thông tin quan trọng · Số tiền (`parseMoney`: 35k, 1tr2, 1.200.000đ) · Phân loại (danh mục quỹ theo từ khoá / hạng mục việc) · Deadline (`parseDeadline`) + NV được nhắc tên → gợi ý nơi đưa (💵 Quỹ / 📌 Việc quan trọng QL / 📌 Triển khai / ⚡ Giao việc 1 lần), mở đúng form điền sẵn (sessionStorage `qlwork-prefill` / `jobs-prefill`). Nút đầu trang 📥 (QL) + 💵 (mọi người, `fund_save`); ô 📥 trong ⚡ Giao 1 lần, khung Triển khai tự điền hạn. Quỹ: NV ghi thẳng, sửa / xoá trong 5 phút (migration 1390). Trang CV bỏ khỏi menu: QL dùng 📋 Giao việc → 🗂️ CV (`cv.renderTab`), ô ở 🏠 Hôm nay của QL mở thẳng đó; NV vẫn mở CV từ ô Hôm nay. |
| D47 | **🧹 Lịch vệ sinh tự vận hành** (01/12/2026, chủ quản chốt): `_shared/cleanauto.ts` (cron advisor): vòng = NV TGDĐ + Topzone + PG (trừ QL); `CLEAN_AUTO_HM` 09:00 — ngày trống trong 2 ngày tới → việc "🧹 Đăng ký lịch vệ sinh" (src `clreg:<ngày>:<NV>:<id cleaning lớn nhất>`) cho người ít nhất tháng (nợ bù tính −1), nhiều người cùng ít nhất → mỗi người 1 ngày trống khác nhau (14 ngày tới), ưu tiên có ca, chỉ ít nhất / ít nhất + 1 (chênh ≤ 2); đăng ký mới → việc tự xong (`cleanSync`). Trễ = nộp ảnh sau ngày / không nộp (từ `CLEAN_LATE_FROM`) → `cleaning.late_at`, 📥 Duyệt `clean_late` (✅ Bắt bù / 🆓 Miễn bù → việc bù excused) + việc "🧹 Vệ sinh bù" (`clmake:`). Ngày 1 & 16 `CLEAN_SUM_HM` 08:00 → Telegram chủ quản + thông báo QL tổng kết nửa tháng (`cleanSummary`). advisor mode `clean_now` / `clean_preview`. |
| D48 | **⭐ Bot sao + thưởng nóng mới** (01/12): 🎁 Bán thêm có ⚡ chọn nhanh (HOT_PICKS, dựng từ lịch sử tháng 11) · trần 1000⭐ (HOT_MAX, trigger _hot_cap) · thưởng nóng môn target thấp theo bậc % target tháng siêu thị trong 1 ngày (HOT_TIERS 30→600 · 40→800 · ≥50→1000), luật x lần target ngày tạm dừng (HOT_DAY_RULE) · bot quét 10 phút/lần → Telegram + thông báo QL duyệt · 22:30 (STARBOT_HM) gửi sao kiếm / trừ từng NV + gợi ý phân bổ sao môn quan trọng · thưởng hạng chỉ chốt khi hết tháng; 01/12 xoá sao cũ, cộng thưởng hạng T11 chốt cuối tháng; chuỗi tính lại từ 01/12 (staff.reset_date = 30/11, báo cáo 01/12 tính lại) | Báo cáo / 📥 Duyệt / Telegram | `pages/report.js`, `_shared/starbot.ts`, `advisor` (star_preview, hot_now) | `_hot_check`, `_hot_scan`, `check_hot_bonus`, `rank_reward_close`, mig 1410 |
| D49 | **Môn thi đua tháng 12** (02/12): TGDĐ 11 môn / Topzone 8 môn theo danh sách T12, môn cũ không còn → ẩn; target tạm = siêu thị T11 × 120% (môn gộp cộng lại, vay + thẻ × 15tr, BH NCC = BH Tổng, Avapos chờ ảnh), chia đều NV (monthly_targets T12); môn trọng tâm Cam kết T12 đổi theo môn mới. Úp ảnh thi đua T12 → cập nhật lại | Môn & sao / Báo cáo | n/a | mig 1420 |
| D50 | **🔔 Hộp thông báo** (02/12): chuông trên thanh đầu + chấm đỏ số chưa đọc; xem lại thông báo của mình 30 ngày theo ngày, lọc Chưa đọc / Việc / Nhắc / Quản lý, bấm = xem đủ nội dung + Mở đúng trang, ✓ Đọc hết; bấm thông báo trên điện thoại → tool mở lại đúng thông báo (?nid=) | Thanh đầu 🔔 | `js/notif.js`, `sw.js`, `_shared/webpush.ts` | `push_log.body/url/read_at`, `notif_read`, mig 1430 |
| D51 | **PG giao việc theo giờ đăng ký riêng** (02/12): rt_generate xét lịch PG (pg_schedule.ranges) thay khung ca All In One — việc theo giờ chỉ giao khi giờ hạn trong khung PG; việc 'trước hết ca' = giờ ra ca PG; hạn tối thiểu sau giờ vào tính từ giờ vào PG; việc giờ cố định cho mọi người (< 22:00) dời vào trong giờ làm PG; thông báo Vào ca theo giờ PG · D51b: shifts.ranges (trigger từ pg_schedule) → Hôm nay / Giao việc / Lịch ca / Tìm kiếm hiện "PG · 13:00–21:00" thay vì quy ra ca | Giao việc | `notify/jobs.ts` | `_rt_on`, `_pg_fit`, `_pg_end`, `_pg_start`, `rt_generate`, mig 1440 |
| D52 | **📦 Thống kê PG** (02/12): Lịch sử báo cáo có khung Báo cáo PG — doanh thu (triệu), số lượng, bán kèm, theo ngày / tuần / tháng, từng PG; dòng PG 'Theo ca' hiện SL · DT thay 0/0, Chi tiết = số + bán kèm + lũy kế tháng. Doanh thu PG thống nhất nghìn đồng (PG_REV_UNIT, trigger _pg_norm tự đổi số đồng) | Lịch sử báo cáo | `pages/history.js`, `pages/report-pg.js` | `pg_reports`, mig 1450 |
| D53 | **📊 Cập nhật số hôm nay** (02/12): thẻ ở Hôm nay + Siêu thị (QL) → hộp chọn / kéo thả / dán ảnh BI, lưu thẳng Drive thư mục 00 + AI đọc, D54: chia 4 mục Doanh thu / Thi đua / Nhân viên / Khác, mỗi mục nhiều ảnh, AI chỉ đọc đúng loại đã chọn (biAsk); úp nhầm mục tool tự nhận lại; nút 📁 Mở thư mục Drive, xem hôm nay đã có loại ảnh nào; bấm việc '📊 Úp ảnh BI' mở luôn hộp này. Sửa lỗi việc có src (đăng ký vệ sinh, úp BI, dời lịch, nộp bù) bị đưa nhầm sang Tờ rơi / không nộp được | Hôm nay, Siêu thị | `js/bi-quick.js`, `js/bi.js` (uploadBi), `bi` mode folder | `job_submit`, `BI_FOLDER`, mig 1470 |
| D55 | **Tăng tốc** (02/12): 61 chính sách đọc RLS kiểm tra quyền 1 lần mỗi truy vấn (staff_stars 1,3s → 0,05s) — **bảng mới phải viết policy dạng (select is_manager()) …, không gọi can_see_staff(cột)**; trang tải khi mở (lazy trong app.js, rankhub), modulepreload file lõi, gom tải lại danh sách NV ≤ 1 lần / 10 giây, quay lại màn hình < 30 giây không tải lại | Toàn tool | `js/app.js`, `js/store.js`, `pages/rankhub.js`, `index.html` | mig 1480 |
| D56 | **💤 Tài khoản không hoạt động** (02/12): mỗi sáng 09:00 (INACTIVE_HM) báo Admin tài khoản im ≥ 5 ngày (INACTIVE_DAYS) qua Telegram + thông báo, nút Ẩn / Xoá (hỏi lại) / Giữ 30 ngày; thẻ ở đầu trang Quản lý (chỉ Admin). Xoá chỉ xoá đăng nhập, giữ báo cáo / sao; không đụng Admin; tài khoản vừa dùng lại thì từ chối | Quản lý, Telegram | `js/inactive.js`, `_shared/inactive.ts`, `tgbot` (iah/iad/iak) | `seen_ping`, `inactive_accounts`, `account_act`, `account_seen`, mig 1490 |
| D57 | **Mở tool nhanh** (03/12): sw.js lưu code theo bản app.js?v=N (PHẢI tăng số bản khi sửa js/css), mở tool tải song song (loadStart, modulepreload thư viện + trang Hôm nay), chuông chỉ hỏi số chưa đọc mỗi phút, Hôm nay chỉ tải ảnh BI 35 ngày, avatar + phông chữ tải sau | Toàn tool | `sw.js`, `js/store.js`, `js/app.js`, `index.html` | n/a |
| D58 | **Đọc ảnh BI hết lượt AI** (03/12): AI miễn phí 20 lượt / ngày / model (làm mới 15:00) → chia model: ảnh BI 3.8 → 3-flash → 3.6 → lite; việc hàng loạt (top 1, soi ảnh) chỉ dùng lite; nhớ model hết lượt (AI_EMPTY); giữ chỗ khi đang đọc (không đọc trùng với lượt tự động), không ghi lỗi đè lên số đúng, ảnh trùng không tạo file mới (_sha), đọc lại sau 20 phút | Cập nhật số | `_shared/common.ts`, `_shared/bi.ts` | n/a |
| D59 | **Số BI đúng từ gốc** (03/12): target môn + % siêu thị lấy từ ảnh BC Thi đua, đổi target thì chia đều lại cho NV (_contest_sync); tên môn BI → tên trong tool (BI_ALIAS); môn target < 0,05 hoặc % > 2000 bị bỏ; thẻ NV đọc thiếu thì đọc lại bằng AI khác, không ghi; đếm đủ số chương trình; số tự khớp phép tính không bị giữ oan; kênh NV theo bộ phận; ảnh thi đua trước 09:30 = số hết hôm trước | Cập nhật số | `_shared/bi.ts` | `_contest_sync`, `BI_ALIAS`, mig 1500 |
| D60 | **NV chưa có số** (03/12): target doanh thu tháng trống → tự lấy MT trên thẻ BI; tên môn trên thẻ đổi sang tên trong tool ngay khi đọc; môn thẻ ghi 'chưa có số liệu' tính 0% ở Agent Thi Đua | Xếp hạng, Agent | `_shared/bi.ts`, `_shared/race.ts` | mig 1510 |
| D14 | **🤖 Trợ lý vận hành + 📥 Duyệt** (23/11/2026, không dùng AI chấm ảnh — chủ quản chọn): `notify/agent.ts` chạy mỗi lượt 5 phút: (1) việc quá hạn `AGENT_ESC_MIN` (30) phút hoặc đã nhắc `AGENT_ESC_NAGS` (3) lần mà NV không bấm mở → thông báo đẩy trưởng ca đang trong ca (shifts.pos "Trưởng Ca") + QL bộ phận (không có → chủ quản), `jobs.escalated_at`, đưa vào hộp duyệt (cho nộp bù / ghi trễ; NV nộp rồi thì tự đóng); (2) hết mỗi khung ca: việc của khung đó còn chưa nộp → báo trưởng ca / QL; (3) 15 phút 1 lần canh: chưa có lịch ca ngày mai (`AGENT_SHIFT_CHECK` 20:00, báo gấp), ảnh BI lỗi / chưa có (`AGENT_BI_CHECK` 09:30), lỗi đọc trang tính (báo gấp), NV có việc chưa bật thông báo, lịch ca trùng bận 7 ngày, số BI kẹt; (4) khung giờ `AGENT_TIMES` (12:00 · 17:00 · 21:30): tin tổng hợp hộp duyệt qua Telegram (mục `agent`, nơi nhận `AGENT_CHAT_IDS` hoặc như các tin khác) + thông báo đẩy Giám đốc / QL; CN khung cuối kèm phân tích tuần (ai / việc / giờ hay trễ + gợi ý). NV: hộp nộp việc có "🙋 Xin dời hạn / xin miễn" (`agent_request`). Trang **📥 Duyệt** (QL): Chờ duyệt / Cần biết / Đã xử lý; `agent_decide`: cho nộp bù (tạo việc "Nộp bù: …", việc cũ → bỏ lỡ, ghi trễ), đồng ý dời (tạo việc hạn mới, việc cũ `excused`), cho miễn (`excused`), ghi trễ, từ chối; kết quả báo NV bằng thông báo đẩy. Chủ quản chỉnh cài đặt ngay trên trang | 📥 Duyệt · Hôm nay (NV) · Telegram | `notify/agent.ts`, `notify/jobs.ts` (gọi agentTick), `notify/index.ts` (mục agent), `pages/duyet.js`, `js/jobs-common.js` (xin dời / miễn) | `agent_items`, `agent_request`, `agent_decide`, `_agent_clone`, `jobs.excused`, `jobs.escalated_at`, cài đặt `AGENT_*` · 01/12: mục "cần biết" ghi rõ từng người (họ tên · mã · bộ phận) + việc gì / bài nào chưa đọc / ảnh BI nào, bỏ tài khoản Test, mục đã xử lý tự đóng, cập nhật danh sách mỗi 15 phút |
| D61 | **🆓 QL miễn việc** (03/12, chủ quản chốt): QL miễn được MỌI việc chưa xong / bỏ lỡ, kể cả việc tool tự tạo — không tính trễ / bỏ lỡ, hoàn sao đã trừ, việc cả ca miễn cả ca, mục ⏰ trễ trong Duyệt tự đóng. Ở: hộp quản lý việc (🆓 Miễn, tuỳ chọn cả lần giao) · 📥 Duyệt → ⏰ Việc trễ (🆓 Miễn) · bấm thẻ 📊 Úp ảnh BI ở Hôm nay (QL: xem NV còn thiếu thẻ + 📤 Tải ảnh / 🆓 Miễn). Việc Agent Thi Đua ghi tên NV thiếu thẻ ngay ở tên việc | Hôm nay · Giao việc · 📥 Duyệt | `js/jobs-common.js` (excuseJob, openSubmit, openManage), `pages/duyet.js`, `_shared/race.ts` | `job_excuse`, `_job_excuse`, `agent_decide` (excuse), mig 1560 |
| D62 | **➗ Chia target thi đua** (03/12, chủ quản chốt): target NV mỗi môn = target siêu thị ÷ số cố định (TGDĐ 3, Topzone 4), không theo số người; đọc ảnh thi đua làm target siêu thị đổi thì tự chia lại | Xếp hạng, Báo cáo ngày | cài đặt `CONTEST_SPLIT` | `_contest_split`, `_contest_sync`, mig 1570 |
| D63 | **🔎 Sửa đọc số BI** (04/12): % môn trên thẻ NV tính theo target BI giao (siêu thị ÷ TGDĐ 4, Topzone 5), khác target tool giao; môn "chưa có số" = 0%; ảnh doanh thu trong ngày (target ngày, 1–2 siêu thị) hiện thẻ ⏱️ Trong ngày, không lẫn lũy kế tháng; ảnh thi đua không ghi ngày lấy theo giờ chụp, thiếu cột TARGET → giữ lại / đọc lại; dòng tổng siêu thị không chia cho NV; QL có bảng kiểm số đến hôm qua (doanh thu, thi đua, thẻ NV thiếu, ảnh lỗi) | Hôm nay, Siêu thị | cài đặt `CONTEST_BI_SPLIT` | `_shared/bi.ts`, `bi.js`, `bi-quick.js`, mig 1580 |
| D64 | **0️⃣ Môn chưa bán = 0% cũng bị cảnh báo** (04/12, chủ quản): môn thẻ BI ghi "Chưa có số liệu" tính 0% → ô đỏ + phải cam kết, chấm kết quả kỳ sau, thẻ chỉ tiêu NV hiện ⚠️ Chưa bán; QL thấy NV chưa có thẻ BI | 🎯 Cam kết, Hôm nay | — | `ui.js` (cardProgs), `pages/commit.js`, `bi.js`, `staff-insight.js`, `_shared/commit.ts`, `top1.ts`, `advisor.ts` |
| D65 | **🗓️ Hạn đăng ký bận / OFF: 22:00 thứ 5** (04/12, chủ quản): áp dụng từ thứ 5 ngày 10/12 cho tuần 14–20/12; sau hạn NV không tự đăng ký, QL đăng ký hộ; nhắc việc + tin Telegram chuyển sang thứ 5 | CV → Lịch bận | cài đặt `BUSY_THU_FROM`, `BUSY_DEADLINE_HM` | `busy_deadline`, `todo_list`, `cv-busy.js`, `cv.js`, `notify`, mig 1590 |
| D66 | **🗑️ Xoá / sửa vòng cam kết** (04/12, chủ quản): xoá cả vòng / 1 NV / 1 môn (gỡ thẻ việc chưa xong, hoàn sao đã trừ); sửa ngày, hạn cam kết, giờ báo cáo, mục tiêu môn; hỏi xác nhận trước khi mở vòng, cảnh báo khi hạn đã qua | 🎯 Cam kết → 📋 Theo dõi | — | `commit_delete`, `commit_round_edit`, `commit_target`, `pages/commit.js`, mig 1600 |
| D67 | **Sửa lỗi trang Của tôi** (04/12): vài NV mở Xếp hạng → Của tôi bị báo items.filter is not a function do nhật ký nạp target cũ lưu items là số môn; nhật ký giờ đọc được cả 2 dạng, hiển thị thêm dòng sửa số từ ảnh BI | Xếp hạng → Của tôi | — | `pages/me.js` |
| D68 | **Cam kết chỉ giữ môn trọng tâm** (04/12): mở lại vòng cùng ngày tự gỡ dòng chưa cam kết của môn đã bỏ khỏi trọng tâm; bỏ môn khi vòng đang chạy thì hỏi gỡ; 📋 Theo dõi cảnh báo + nút 🧹 gỡ | 🎯 Cam kết | — | `pages/commit.js`, `commit_delete` |
| D69 | **Giao diện nhân viên mới "Ca của tôi"** (04/12, chủ quản chốt bố cục D): thanh dưới Ca · Doanh thu · ➕ Làm nhanh · Thi đua · Hạng; trang Ca: việc tiếp theo + nộp ngay, hôm nay cần bán, doanh thu / thi đua / hạng & cam kết, lịch ca, mục khác; Doanh thu & Thi đua có Của tôi / Siêu thị, vạch tiến độ chuẩn, cam kết ngay trên môn; quản lý giữ giao diện cũ | 🏠 · 💰 · 🏁 (NV) | — | `pages/emp.js`, `app.js` (`empTabbar`), `moi.js`, `moi.css` |
| D70 | **Cam kết bám sát hằng ngày** (04/12): NV tự chọn hành động, giờ làm phải trong kỳ cam kết; số BI thẻ NV (QL úp) đạt % cam kết → tự hoàn tất + đóng thẻ việc, báo NV + QL; thẻ cam kết ở Ca của tôi hiện đang có / mục tiêu / còn thiếu / mỗi ngày; nhắc 8:15 sáng (`COMMIT_DAILY_HM`) | 🎯 Cam kết, 🏠 Ca của tôi | `commitments.cur_pct, base, achieved_at` | `commit-card.js`, `pages/commit.js`, `_shared/commit.ts`, migration 1610 |
| D71 | **Khoá sửa cam kết sau 30 phút** (04/12): NV tự sửa trong 30 phút đầu (`COMMIT_EDIT_MIN`); sau đó gửi yêu cầu sửa kèm lý do → QL duyệt / từ chối ở đầu trang 🎯 Cam kết, báo đẩy hai chiều | 🎯 Cam kết | `commitments.req*` | `commit_request`, `commit_request_decide`, `pages/commit.js`, migration 1620 |
| D72 | **Xem như = đúng quyền + 5 giao diện** (04/12): chủ quản xem như NV / QL gửi header `x-view-as`, máy chủ hạ quyền cho truy vấn REST / RPC (edge function không hạ; chỉ tài khoản owner được hạ, không bao giờ nâng). Giao diện Xanh MWG / TGDĐ / Topzone / Tết / Giáng Sinh (chọn riêng từng máy; owner đặt mặc định cửa hàng `UI_THEME`); thẻ đầu trang NV mới, icon SVG thanh dưới | menu tài khoản → 🎨 Đổi giao diện | `settings.UI_THEME` | `app_member()` (migration 1630), `viewas.js`, `theme.js`, `icons.js`, `css/theme.css` |
| D73 | **Hiệu ứng động theo giao diện** (04/12): Tết hoa đào / mai / lì xì + pháo hoa, Giáng Sinh tuyết, TGDĐ sao vàng, Topzone ánh kim, MWG bong bóng, vệt sáng thẻ đầu trang; không chặn bấm, không vào ảnh 📸, tắt theo máy hoặc khi bật Giảm chuyển động | 🎨 Đổi giao diện | `localStorage thidua-v2-fx` | `js/fx.js`, `css/theme.css` |
| D74 | **Giao diện Quản lý / Chủ quản “Bàn điều hành”** (04/12, chủ quản chọn mẫu 1): màn đầu = 3 số nóng (quá hạn / chờ duyệt / việc xong), doanh thu TGDĐ + Topzone, thi đua môn yếu, Cần xử lý ngay (nhắc, duyệt sửa cam kết), Việc của tôi, công cụ ghim; menu gọn + nút ＋ Tạo; trang ▦ Tất cả; ô tìm mở thẳng công cụ (Ctrl K) | 🏠 Điều hành · ▦ Tất cả | `js/pages/home.js`, `js/pages/all.js`, `js/tools.js`, `css/mgr.css` · ghim / dùng gần đây lưu `localStorage thidua-v2-pins`, `thidua-v2-recent` |
| D75 | **Mục tiêu chung siêu thị trên 100%** (04/12): mặc định 120%, chủ quản đổi được (cả doanh thu, riêng từng môn). Giữ target và % BI; Đạt / điểm / sao / xếp hạng vẫn mốc 100%. Đích cần bán, còn thiếu, cần/ngày, cảnh báo chậm và vòng cam kết tính theo đích | ⚙️ Cài đặt · 🏠 Điều hành (Đổi) · 🔎 “muc tieu” | `js/goal.js` · cài đặt `STORE_GOAL` {pct, rev, items} |
| D76 | **Sửa ca / đổi ca** (04/12): PG tự sửa lịch tuần sau tới 22:00 Chủ nhật; sau hạn (kể cả tuần đang chạy) ngày đổi gửi QL duyệt. NV đổi ca / thấy ca sai: nhập ca đúng → 📥 Duyệt (agent_items kind shift_fix); QL duyệt mới đổi, ngày đã sửa ghi ↔, đang chờ ghi ⏳. QL tự sửa ca mình thì đổi ngay. File ca đọc lại còn ghi ca cũ thì giữ ca đã duyệt (shift_overrides), file đổi ca khác thì theo file. Nhắc PG chưa điền chuyển sang T7, CN. | Ca của tôi → ✏️ Ca chưa đúng · ➕ Sửa ca · 📥 Duyệt | `js/shift-fix.js` · `js/pg-week.js` · RPC `shift_fix` · migration `20261115001640` |
| D77 | **📅 Cam kết theo ngày** (05/12): tab mặc định cho QL — chọn ngày, đếm / lọc NV ✅ Xong (xong hết việc đến hạn) · 🟡 Gần xong (xong ≥ 50%, hoặc còn môn chưa cam kết) · 🔴 Chưa xong · ⚪ Chưa cam kết; bảng cả tuần NV × ngày; chi tiết từng việc + mục tiêu % (🟡 đạt ≥ 80% mức cam kết). Chỉ đọc dữ liệu, không đổi SQL | 🎯 Cam kết → 📅 Theo ngày | — | `commit-day.js`, `commit-status.js`, `pages/commit.js` |
| D78 | **📆 Vòng cam kết vắt tháng chấm theo tháng mới** (05/12, chủ quản chọn): môn trọng tâm, mục tiêu mặc định (tiến độ chuẩn tới ngày báo cáo) và kết quả đều theo tháng của ngày báo cáo; trước đây mục tiêu 100% tháng cũ nhưng chấm bằng số tháng mới. Nhắc chọn môn tháng sau từ 4 ngày cuối tháng. Dòng cam kết vắt tháng lưu `pct_now` = 0 (tháng mới tính từ 0); % đang có / tự hoàn tất lấy BI tháng mới; mục tiêu vẫn nhân mục tiêu siêu thị (D75) | 🎯 Cam kết | — | `pages/commit.js`, `commit-status.js`, `_shared/commit.ts` |
| D89 | **⏰ Chọn giờ khi mở vòng + hành động cam kết ở lại tới khi báo cáo / miễn** (07/12, chủ quản): 🚀 Mở vòng có ô ⏰ Hạn cam kết (giờ, ngày cam kết) và 📨 Giờ báo cáo kết quả (ngày báo cáo), mặc định `COMMIT_DEADLINE_HM`; mỗi môn bắt buộc ≥ 1 hành động (đã chặn ở máy chủ `_commit_check`, form NV ghi rõ). Thẻ việc hành động của cam kết còn mở (chưa báo cáo, chưa đạt) KHÔNG còn tự thành “bỏ lỡ” / trừ sao sau `JOB_MISS_HOURS` (`job_tick`): hiện quá hạn ở Hôm nay + khối “⏳ Hành động cam kết chưa xong” (kể cả vòng cũ) cho tới khi NV nộp, NV báo cáo kết quả môn (`commit_report` đóng hành động còn dở, ghi trễ, không trừ sao), QL 🆓 Miễn, hoặc BI đạt cam kết (`_commit_achieve`). Cam kết đã báo cáo / hoàn tất trước đây không đổi | 🎯 Cam kết → 🚀 Mở vòng | — | `commit_round_open` (thêm `p_deadline`, `p_report`), `job_tick`, `commit_report`, `pages/commit.js`, `commit-card.js`, mig 1830 Thẻ **🎯 Báo cáo kết quả cam kết** (kind bao) cũng bắt nộp ≥ 1 ảnh: NV báo kết quả trên LINE nhóm doanh thu → chụp màn hình nộp mới hoàn tất (commit_report không còn tự đóng thẻ này; BI đạt hết thì _commit_achieve tự đóng). 🎯 Cam kết → 📋 Theo dõi: ô **Sắp theo** (Từng NV / Tự động hoàn tất → Chưa làm → Đã làm), môn đã báo cáo có nút **📨 Xem báo cáo** (commit.js trackTab). |
| D90 | **Thi đua siêu thị: bấm 1 môn → xem NV nào bán** (07/12): map từ thẻ BI từng NV (programs name+pct; nodata_programs = chưa bán), khớp tên môn bỏ tiền tố "T11 -" / dấu; hiện hạng NV, % môn của NV, ✅ đạt / 🟢 sát nút / 🟠 đang bán / ⚪ chưa bán | Siêu thị | `pages/store.js` (progWho) | Hàm mới `staff_board` (thẻ BI rút gọn từng NV, mọi thành viên gọi được) · **👥 Chi tiết NV** (🏅 Xếp hạng, mọi người xem): 🧮 ma trận NV × môn, 📅 phiếu 1 NV theo ngày (`staff_sheet`: daily_results + việc), 🎯 cam kết + hành động (`commit_board`) — `pages/staff-track.js`, khớp tên môn `prog-match.js`; mig 1840 |
| D91 | **Thôi nhắc trễ khi NV đã cam kết** (07/12): thông báo "⏰ còn X phút" và "⚠️ Bạn chưa cam kết" chỉ gửi NV chưa cam kết / cập nhật môn nào trong vòng; nội dung nêu đúng môn còn thiếu | Cam kết | `_shared/commit.ts` (commitTick) | không đổi SQL |
| D92 | **Thống kê đơn giản theo NV ở 📋 Theo dõi** (07/12): mỗi NV 1 khung: môn cam kết / về số / chưa về · hành động đã làm (tên) / còn thiếu cái nào (bỏ lỡ, quá hạn, chưa làm) | Cam kết | `pages/commit.js` (trackTab sumOf) | không đổi SQL |
| D93 | **Lịch học KTSP ĐT-PK T12/2026 → chữ chạy** (07/12): từ sheet đăng ký lớp Trung Bộ (siêu thị 933 · 6 NV: Lớp 1 thứ 3 08/12 08h30–12h00 Nhân, Trang, Hùng; Lớp 3 thứ 4 09/12 08h30–12h00 Trâm, Thy, Dinh) | Chữ chạy | bảng `tickers` | mig 1850 (dữ liệu) |
| D94 | **V3 trang Quản lý dùng chung giao diện v2** (07/12): v3 nạp theme.css + mgr.css + CSS mới của v2, áp 🎨 giao diện cửa hàng (Tết, Giáng Sinh, TGDĐ, Topzone, MWG) và có nút 🎨 Đổi giao diện; menu máy tính của QL chỉ còn Tổng quan · Nhắc việc · CV Quản Lý · Doanh thu · Giao việc · Duyệt, còn lại vào ☰ Thêm; Tổng quan 2 cột khi màn ≥ 1000px; bỏ thanh "Bản thử nghiệm"; nút tài khoản → 📱 Mở trang nhân viên | V3 | `v3/index.html`, `v3/js/app.js`, `v3/super.css` | không đổi SQL |
| D95 | **Gom trang QL bước 1: 🏠 Hôm nay** (08/12): v3 trang đầu của QL gộp Tổng quan + Nhắc việc + Chờ duyệt: 4 số (DT tháng BI, môn thi đua BI, DT hôm nay NV tự báo = số tạm, việc QL quá hạn) · 📥 Chờ bạn duyệt tách theo loại · 📋 Việc cần làm gộp Kế hoạch QL + Giao việc NV, việc giao NV cùng tên + giờ gộp 1 dòng (x/y người xong, còn ai, copy nhắc cả nhóm), việc đã xong thu gọn cuối · lối tắt. Mục Nhắc việc bỏ khỏi menu (đường dẫn #qlday vẫn mở được). Kế hoạch gom 4 mục: Hôm nay · Số liệu · Nhân viên · Việc & Kế hoạch + Thêm | V3 | `v3/js/pages/qlhome.js`, `qlday.js`, `v3/js/app.js`, `v3/super.css` | không đổi SQL |
| D96 | **Gộp v3 vào v2 — chỉ còn 1 link /baocao/v2/** (08/12): QL / chủ quản mở v2 thấy đủ chức năng (bỏ mặc định giao diện NV ở `viewas.js`); 🏠 Hôm nay của QL = trang D95 (`v3/js/pages/qlhome.js`, công cụ ghim lấy từ ▦ Tất cả); các trang QL của v3 (Nhắc việc, CV Quản Lý, Doanh thu QL, Điều hành chi tiết, Hiệu quả công việc, Fanpage) mở từ ▦ Tất cả / 🔎; Khảo sát thực tế thêm vào ▦ Tất cả; Bảng điều hành cũ = `#board0`; v2 nạp `v3/super.css`; mở /v3/ tự chuyển sang /v2/ cùng trang (`?v3=1` để mở bản cũ) | Chung | `v2/js/app.js`, `viewas.js`, `tools.js`, `v2/index.html`, `v3/index.html` | không đổi SQL |
| D97 | **🏠 Hôm nay QL: mục tiêu ngày + tab CV Quản lý** (08/12): ngay dưới 4 số chính có khung 💰 Doanh thu cần mỗi ngày để về {mục tiêu, mặc định 120%} cho TGDĐ, Topzone và tổng 2 siêu thị (cần/ngày so với đang bán TB, đỏ khi vượt 115%), và khung 🏁 Thi đua mỗi siêu thị: cần thêm bao nhiêu môn để quá nửa số môn dự kiến ≥ 100%, liệt kê các môn gần 100% nhất cần chạy tập trung (cần/ngày) + 2 môn dự phòng; nguồn số liệu BI. Thanh menu QL thêm tab 🗂️ CV Quản lý (cả máy tính và điện thoại) | QL | `v3/js/pages/qlhome.js`, `v3/super.css`, `v2/js/app.js` | không đổi SQL |
| D98 | **⏰ Việc trễ chưa nộp: tự báo lần 2 → tự lập biên bản** (08/12): mục "Việc trễ chưa nộp" trong 📥 Duyệt được Trợ lý tự xử lý sau ≤ 5 phút: tạo việc "🔔 Lần 2: …" hạn +2 giờ (LATE2_HOURS; quá 21:30 thì 10:00 sáng hôm sau), NV nhận thông báo, ghi rõ "không làm được thì 🙋 Xin miễn và ghi rõ lý do"; việc cũ ghi bỏ lỡ. Lần 2 quá hạn mà không có đơn xin miễn / dời → ghi bỏ lỡ + biên bản "Không thực hiện đúng cam kết lần 2" (trừ VIOLATION_POINTS) + mục 🔵 Cần biết "📄 Biên bản tự động" cho QL (xoá biên bản nếu NV có lý do). Tắt bằng setting LATE2_AUTO=false. Cùng ngày: 🚩 mục tiêu siêu thị đổi 120% → **113%** (STORE_GOAL) cho cả 2 shop — mục tiêu ngày, cần/ngày của NV, vòng cam kết tự tính theo 113% | QL | `v2/js/pages/duyet.js`, migration `20261115001860_v2_late_round2.sql` (cron `thidua-late2` 5 phút) | có SQL |
| D99 | **Gộp CV Quản lý + Kế hoạch triển khai thành 1 tab 🗂️ CV Quản lý** (08/12): 2 trang dùng chung bảng `mplan_item` nên bị trùng. Nay chỉ còn 1 trang (`#plan`, `#qlcv` mở cùng trang): ⚡ Cần làm (có ô thêm nhanh, gõ "17h mai" tự điền hạn) · 🗂️ Theo nhóm · 📅 Lịch · 📌 Ghi chú (= Thông tin) · 📎 Tài liệu (link / file Drive của QL, ＋ Việc) · 📥 Nhập từ file · 📤 Báo cáo sếp · 🔔 Calendar. Menu QL bỏ tab "Kế hoạch" riêng; trang v3 `qlcv.js` không còn dùng | QL | `v2/js/pages/plan.js`, `v2/js/app.js`, `tools.js`, `v3/js/pages/qlhome.js` | không đổi SQL |
| D100 | **📋 Việc & Kế hoạch — bước 2 sắp xếp menu QL** (08/12): 1 tab gom 3 phần: 🗂️ Việc của QL (CV Quản lý / kế hoạch triển khai, D99) · 👥 Việc nhân viên (Giao việc, theo dõi, CV, lịch ca, thiết lập) · 📈 Hiệu quả (đúng hạn / trễ / bỏ lỡ). Nhớ phần mở lần trước; #plan, #qlcv, #jobs, #performance mở đúng phần. Menu QL máy tính: Hôm nay · Việc & Kế hoạch · Duyệt · Số liệu · Xếp hạng · Tất cả; điện thoại: Hôm nay · Việc · ＋ · Duyệt · Số liệu · Tất cả | QL | `v2/js/pages/work.js` (mới), `v2/js/app.js`, `v3/super.css` | không đổi SQL |
| D101 | **📊 Số liệu — bước 3: BI là nguồn số chính thức** (08/12): tab Số liệu của QL gồm 2 phần: 📊 BI chính thức (trang Thi đua siêu thị: doanh thu + thi đua tháng theo ảnh BI, úp ảnh, lịch sử) · 👥 NV tự báo (số tạm từng ngày theo siêu thị: ai chưa báo, báo cuối ngày + điều chỉnh, so với BI ngày, cảnh báo lệch > 10%). Trang "Doanh thu (QL)" trùng → mở phần BI; #store, #qlrev, #selfrev mở đúng phần. NV vẫn thấy trang Siêu thị như cũ | QL | `v2/js/pages/hub.js` (khung chung, work.js dùng lại), `selfrev.js` (mới), `v2/js/app.js`, `tools.js` | không đổi SQL |
| D102 | **📷 Úp ảnh việc — dự phòng khi Google Drive lỗi** (08/12): Apps Script báo "Limit Exceeded: Drive" từ 13:54 → mọi ảnh NV nộp bị từ chối. Giờ job_upload lỗi Drive thì lưu ảnh vào Supabase Storage (bucket thidua-v2/jobs/<mã NV>/<ngày>/…, link ký 1 năm, id "sb:…"), NV vẫn nộp được; ảnh hiện đúng ở Giao việc / Duyệt, AI kiểm ảnh đọc được. | supabase/functions/tasks/index.ts (sbUpload), _shared/photoai.ts, _shared/shotai.ts, v2/js/jobs-common.js (thumb), v2/js/pages/duyet.js |
| D103 | **🎯 Đích tháng 130% + % chỉ tiêu ngày** (08/12): STORE_GOAL.pct = 130 (cả 2 shop, mục tiêu ngày + NV tự tính lại). Thẻ "Doanh thu cần mỗi ngày" trang chủ QL hiện thêm: mỗi ngày cần bao nhiêu % chỉ tiêu ngày (target tháng / số ngày tháng) để về đích, tốc độ TB và hôm nay cũng quy ra %. 08/12 lần 2: huỷ 7 biên bản tự động oan do lỗi Drive (đã ghi score_log). | v3/js/pages/qlhome.js · settings STORE_GOAL |
| D104 | **📥 Tải về & dọn ảnh** (08/12): Giao việc → 📊 Theo dõi → 📥 Tải về & dọn ảnh. Chọn Ngày / Tuần / Tháng → 📥 Tải Excel (mỗi dòng 1 việc NV đã nộp, link bấm mở từng ảnh / thư mục Drive NV / link báo cáo, lọc được). 🗑️ Xoá ảnh (chỉ chủ quản): tự tải Excel trước rồi xoá ảnh (Drive → thùng rác 30 ngày, ảnh dự phòng Supabase xoá hẳn), dữ liệu việc giữ nguyên; jobs.photos_purged_at / photos_purged_n, nPhotos vẫn đếm ảnh đã xoá; audit_log JOB_PHOTO_PURGE. | v2/js/jobs-export.js · tasks job_purge · migration 1870 |
| D107 | **Hết lỗi "Apps Script còn bản cũ" khi nộp ảnh** (08/12): lúc Google báo hết hạn mức, hỏi phiên bản script nhận trang lỗi → tool tưởng bản cũ và chặn NV nộp. Nay driveVersion() lỗi mạng / trang lỗi → dùng bản đã biết (chưa biết thì coi bản mới); job_upload mọi lỗi Drive (kể cả nghi bản cũ) đều lưu tạm Supabase, NV không bao giờ bị chặn. | _shared/drive.ts · tasks jobUpload |
| D106 | **Ảnh dự phòng Supabase tự về Drive** (08/12): chủ quản chốt ảnh NV lưu Google Drive (dohung712), Supabase chỉ dự phòng lúc Drive lỗi. Chỉ chạy ban đêm 22:30–06:30 (SB_BACK_FROM / SB_BACK_TO; hạn mức ghi Drive của Apps Script để dành ban ngày cho NV), mỗi lượt tick chuyển tối đa 8 ảnh "sb:" lên đúng thư mục Drive NV / hạng mục, thay link trong jobs.photos, xoá khỏi bucket; Drive còn lỗi → nghỉ 30 phút (SB_BACK_PAUSE). Kho dự phòng ≥ SB_ALERT_MB (500) → 🔵 Cần biết "💾 Kho ảnh dự phòng…" (1 lần / tuần). Tắt: SB_BACK_ON=false. | _shared/sbback.ts · notify/jobs.ts · migration 1880 (sb_photo_jobs, sb_bucket_bytes — chỉ service_role) |
| D105 | **Kho ảnh riêng (Gmail khác)** (08/12): Drive chính đầy → ảnh NV nộp việc lưu sang Drive của Gmail khác qua Apps Script thứ 2 (cùng file drive-upload.gs). Khoá DRIVE_PHOTO_URL / DRIVE_PHOTO_SECRET (GitHub Secrets → set-private). Chưa đặt → dùng Drive chính như cũ. BI / lịch ca / Sheet / kế hoạch vẫn ở Drive chính; ảnh cũ ở chỗ cũ, link vẫn mở; 🗑️ Xoá ảnh xoá ở cả 2 kho. | _shared/drive.ts drive(…, "photo") · tasks jobUpload / job_purge · supabase-deploy.yml |
| D108 | **🚫 Tự bỏ môn khỏi danh sách trọng tâm** (10/12, chủ quản): mỗi siêu thị tự bỏ **top 2 môn dự kiến cao nhất** + **môn lũy kế hiện tại > 90%** (số BI thi đua siêu thị tháng này, `contestRows`). Chip môn bị bỏ gạch mờ, không bấm được, dòng 🚫 ghi lý do; không vào bảng % NV, không vào vòng cam kết khi Mở vòng. Môn QL đã chọn vẫn lưu trong `PUSH_FOCUS`, hết thoả điều kiện thì tự quay lại; vòng đang chạy không đụng. Chọn môn cho tháng sau (vòng vắt tháng) chưa có số → không bỏ | 🎯 Cam kết → 🚀 Mở vòng | — | `pages/commit.js` (focusSkip, skipOf, effFocus) |
| D109 | **📏 % cam kết tối thiểu = tiến độ về 100%** (10/12, chủ quản): NV không được cam kết thấp hơn tiến độ để môn về 100% tới hết ngày trước ngày báo cáo = ngày ÷ số ngày trong tháng, làm tròn lên (VD vòng 10/12 báo cáo 14/12 → 13/31 → 42%). Form NV ghi "tối thiểu X%", gợi ý đỏ + chặn khi thấp hơn; mức điền sẵn = max(tiến độ theo mục tiêu siêu thị, sàn). Máy chủ chặn ở `_commit_check` (cả `commit_save`, `commit_request`, QL duyệt yêu cầu). Vòng vắt tháng (báo cáo ngày 1) không đặt sàn | 🎯 Cam kết (NV) | `_commit_min`, `_commit_check`, mig 1890 | `pages/commit.js` (minPct, hintOf, commitForm) |
| D110 | **📸 Agent Số liệu trực tiếp** (10/12, chủ quản): thẻ ở 🏠 Hôm nay (QL) và 📊 Số liệu → 📊 BI chính thức (thay thẻ 📊 Cập nhật số hôm nay, giữ đủ chức năng cũ: ảnh hôm nay theo loại, 📤 Úp ảnh, ✅ bảng kiểm). QL úp ảnh BI (Doanh thu · Thi đua · Thẻ NV) bất cứ lúc nào → AI (Gemini, đường B16) đọc ngay → **bản tin nhanh** tính sẵn từ số BI (KHÔNG tốn thêm lượt AI): ⏱️ trong ngày (ảnh TARGET NGÀY) · 💰 lũy kế tháng (còn thiếu, cần / ngày, để về đích %) · 🏁 thi đua toàn siêu thị (môn gần đạt cần đẩy, môn yếu nhất). 📋 Chép bản tin gửi nhóm · 📥 Đọc ảnh trong Drive · 🔄 Làm mới. Tự cập nhật khi bảng `bi_files` đổi (realtime + vòng 90 giây, kể cả ảnh tool tự đọc từ Drive / máy khác); báo ⚠️ số cũ khi ảnh mới nhất > 3 giờ trong giờ bán; dòng 🩺 lượt AI từ 15:00 (bảng `ai_usage`) + số mô hình hết lượt (`AI_EMPTY`). Sửa luôn lỗi đơn vị: số BI tính bằng **triệu đồng** (4 số chính ở Hôm nay trước đó hiện "3824" không đơn vị, nay "3,82 tỷ"). Chỉ đọc số, không ghi dữ liệu mới; không có cột / hàm SQL mới | 🏠 Hôm nay (QL), 📊 Số liệu, 🤖 Trợ lý AI (thẻ 📸) | — | `js/bi-live.js` (thẻ), `js/bi-brief.js` (bản tin, thuần tính toán), `js/bi-quick.js` (hộp úp ảnh, `openBiQuick({onSent})`), `v3/js/pages/qlhome.js`, `pages/store.js`, `pages/ai.js` · kiểm thử `supabase/tests/bi_brief_test.mjs`, `supabase/tests/ui/run18.mjs` |
| D111 | **🩺 Sức khoẻ AI** (10/12): mỗi lần gọi Gemini ghi 1 dòng vào `ai_usage` (việc `use`, mô hình, ok, mã lỗi, ms; giữ 30 ngày, chỉ QL đọc) → 🤖 Trợ lý AI → thẻ 🩺 Sức khoẻ AI: số lượt chạy / lỗi từng mô hình từ 15:00 (giờ Google làm mới hạn mức), mô hình hết lượt + giờ làm mới, tổng theo việc (đọc ảnh BI, thẻ NV, việc hàng loạt, hỏi đáp). Gốc rễ AI "kém": khoá Gemini bản miễn phí ~20 lượt / mô hình / ngày dùng chung cho mọi AI — số liệu này để quyết định có nâng khoá trả phí không | 🤖 Trợ lý AI | mig 1900 (`ai_usage`, cron `ai-usage-expiry`) | `pages/ai.js` (loadHealth), `functions/_shared/common.ts` (logAi) |
| D112 | **🔕 Bớt tin Telegram nhắc việc sắp tới hạn** (10/12): cài đặt `JOBDUE_TG_MODE` = `"over"` → tin Telegram `jobdue` chỉ báo việc QUÁ HẠN (bỏ tin "sắp tới hạn"); `"all"` (mặc định) giữ như cũ. Đang đặt `"over"`. Bản tin 12:00 / 17:00 / 21:30 (`AGENT_TIMES`) không đổi | Telegram QL | — | `functions/notify/index.ts` (`dueSoon`) |
| D113 | **🧠 AI hỏi đáp thấy Kế hoạch của QL** (10/12): 🤖 Trợ lý (`assistant`) và 🧠 Cố vấn (`advisor`) nhận thêm `ke_hoach_quan_ly` (việc chưa xong từ hôm kia → 7 ngày tới, người phụ trách, siêu thị, hạn, tình trạng, nguồn; tối đa 80 việc) nên trả lời được "hôm nay còn việc gì trong Kế hoạch" | 🤖 Trợ lý, 🧠 Cố vấn | — | `functions/_shared/mplan.ts` (`planSnapshot`), `functions/assistant/index.ts`, `functions/_shared/advisor.ts` |
| D114 | **🤖 Cam kết: tool tự chấm theo BI, bỏ thẻ 🎯 Báo cáo kết quả** (17/12, chủ quản chọn sau khi thấy thẻ 🎯 bị lỡ 27/36 trong 14 ngày): `commit_save` không tạo thẻ "🎯 Báo cáo kết quả cam kết" nữa; thẻ 🎯 đang mở + "🔔 Lần 2" của chúng tự đóng (miễn, không trừ sao, mục Việc trễ đóng theo). Edge advisor `commitEval`: có ảnh BI thẻ NV số tới hết ngày trước kỳ báo cáo → `_commit_autograde` (service_role) ghi % + Đạt / Chưa đạt, dòng đã cam kết → "đã báo cáo" (report_text "🤖 Tool tự chấm theo BI…"), hành động còn dở → bỏ lỡ không trừ sao; quá 3 ngày vẫn thiếu ảnh → chấm theo số BI gần nhất (`cur_pct`). Mỗi NV 1 thông báo kết quả (đạt x/y môn), chấm xong cả vòng → QL 1 thông báo (đạt x/y, ai chưa đạt mấy môn). NV vẫn tự ghi giải thích được (không bắt buộc) | 🎯 Cam kết | `pages/commit.js`, `commit-card.js`, `_shared/commit.ts` (`commitEval`, `evalPush`) | `commit_save`, `_commit_autograde`, mig 1910, test `commit_test.sql` |
| D115 | **🔕 Nhắc gọn cho NV + ☀️🌙 tin tóm tắt QL + 🔔 Nên nhắc ai** (17/12, chủ quản: NV nhận quá nhiều nhắc — 7 ngày trước ~22 thông báo / NV / ngày, ~10% được bấm mở): `NOTIFY_LEAN` (mặc định bật; ⚙️ Cài đặt Giao việc) → việc lặp lại không báo "📌 việc mới" (tin 🕑 Vào ca đã liệt kê; việc giao sát hạn vẫn được nhắc "sắp tới hạn"), nhắc trước hạn 1 lần `JOB_REMIND_LEAN_MIN` (30) phút, bỏ "còn 5 phút", NV đã tự nộp đúng hạn việc lặp lại đó ≥ 3 lần / 7 ngày không lần nào trễ / bỏ lỡ thì không nhắc trước (`habitOk`), quá hạn báo 1 lần + nhắc lại đúng 1 lần → Trợ lý báo trưởng ca / QL sau `AGENT_ESC_MIN`. Tắt = như cũ (`JOB_REMIND_BEFORE_MIN`, near, nag 15 phút). Trợ lý mục 5: `QL_BRIEF_AM` (08:30) / `QL_BRIEF_PM` (21:45), tắt `QL_BRIEF_ON=false` → 1 thông báo cho QL / chủ quản: việc hôm nay, hôm qua đúng hạn / trễ / bỏ lỡ (ai), cam kết vòng đang chạy 🟢🟡🔴 (cùng ngưỡng bảng cam kết), top 3 "🔔 Nên nhắc". `_remind_rank` (service_role, không AI): điểm = 3×quá hạn chưa nộp + 2×việc bỏ lỡ từ hôm qua (Lần 1/Lần 2 tính 1, Lần 2 đã nộp thì không tính) + 1×nộp trễ hôm nay + 2×môn chưa cam kết + 2×môn 🔴 còn xa; bỏ QL / NV ẩn. `remind_suggest` = bản cho QL (`_job_mgr`, `can_see_staff`) | 📋 Giao việc → ⚙️ Cài đặt · thông báo QL | `notify/jobs.ts` (`jobMaintenance`, `habitOk`), `notify/agent.ts` (`qlBrief`, `commitColors`), `pages/jobs.js` (cfg) | `_remind_rank`, `remind_suggest`, mig 1920, test `remind_test.sql` |
| D116 | **🔔 Nên nhắc ai + 📊 Bảng việc NV (ảnh gửi LINE)** (17/12, chủ quản: khó nhìn nhanh ai xong / chưa): thẻ ở 🏠 Hôm nay của QL (nạp riêng bằng `import()` + `.catch`) đọc `remind_suggest` → mỗi NV: điểm + lý do (⚠️ quá hạn, ❌ bỏ lỡ, 🎯 chưa cam kết, 🔴 cam kết còn xa, ⏰ nộp trễ), nút 🔔 Nhắc (push `mode:"send"`, kèm job_ids, tiêu đề "🔔 QL nhắc bạn") và 🔔 Nhắc tất cả. 📊 Bảng việc NV: hàng = NV (đỏ nhiều lên đầu), cột = hạng mục việc hôm nay, ô = đã nộp / tổng — 🔴 có bỏ lỡ / quá hạn · 🟡 có nộp trễ · 🟢 xong hết · trắng còn việc chưa tới hạn; hàng Cả nhóm; 📸 Ảnh gửi LINE / 📋 Chép ảnh (`bindShot`, chung với bảng cam kết). Mig 1930: lý do "quá hạn" ghi tên việc trùng 1 lần, 2 vòng cam kết cùng ngày lấy vòng tạo sau | 🏠 Hôm nay (QL) | `job-board.js` (`remindCard`, `boardHtml`, `openBoard`), `v3/js/pages/qlhome.js`, `commit-table.js` (`bindShot`) | `remind_suggest`, `_remind_rank` (mig 1930), test `remind_test.sql` |
| D117 | **🗓️ Ca làm việc — 1 tab cho QL** (17/12, chủ quản chốt 7 câu): menu chính QL có 🗓️ Ca làm việc (hub `ca`, `v2/js/app.js` CA_SEGS) gồm 📅 Lịch bận / OFF (`#busy`, `cv.js` renderTab "busy") · 🗓️ Lịch ca (`#lichca`, `jobs.js` shiftTab) · 🤖 Xếp ca & sửa ca (`#xepca`, `jobs-xepca.js` xepTab); bỏ Lịch ca / Xếp ca / Lịch bận khỏi Giao việc. NV vẫn đăng ký bận + xem ca ở 🏠 Hôm nay như cũ. Sửa ô sau khi tool xếp (cả tuần đã duyệt) = bản nháp, ô ✏️ viền cam = khác lịch NV đang thấy; **NV chỉ thấy sau khi QL bấm 🚀 Lưu & chạy ca lên HRM** (lưu file Drive + `shift_import` + `xepca_approve` rồi mở HRM bằng `hrm_token_create`). File Drive / HRM nạp sau bản tool → bảng xếp ca theo file (file đè hết). Tự nạp file chỉ sáng T6/T7/CN trước 9h (`shiftAutoWindow`), file tuần cũ → "Tuần cũ" (Apps Script bản 7 `move`). Rule bận / OFF giữ nguyên (22:00 thứ 5; BCNB + top 2 TGDĐ / top 3 Topzone) | 🗓️ Ca làm việc | `v2/js/app.js`, `pages/jobs.js`, `pages/jobs-xepca.js`, `notify/jobs.ts` (shiftAuto, shiftAll) | settings `SHIFT_AUTO_DAYS` [5,6,0], `SHIFT_AUTO_BEFORE` "09:00", `SHIFT_OLD_DIR` "Tuần cũ", `SHIFT_FILE_TO` |
| D119 | **Rule ca mới** (18/12, chủ quản sửa): đăng ký **Bận phải chọn ca** (`busy_set` báo lỗi nếu không chọn; OFF = cả ngày); **mỗi siêu thị (bộ phận NV) mỗi ngày tối đa `BUSY_MAX_STORE` (2) NV bận + OFF**, cả T2–CN (thay `BUSY_MAX_WEEKDAY`; QL đăng ký hộ không giới hạn); hạn đăng ký tuần sau **12:00 thứ 5** (`BUSY_DEADLINE_HM`). Bộ xếp ca (`XEPCA_CFG`): `avoid` ["1-2","3-6"] hạn chế (W.avoid, không giảm khi học lịch cũ) · `gap_ok` cho ca gãy (mọi tổ hợp ca, trừ điểm W.gap — chỉ dùng khi cần) · `off_registered_only` không đăng ký OFF hợp lệ thì luôn đi làm (dư vẫn để dư, báo ➕) · `no_short` tuyệt đối đủ người (trọng số 1e6/giờ) · khối học được vượt giờ tối đa W_LEARN.rule 2500. Giờ công: tổng tuần chia đều (ít ngày làm → giờ/ngày cao hơn) | 🗓️ Ca làm việc → 📅 Lịch bận / 🤖 Xếp ca | `pages/cv-busy.js`, `pages/cv.js`, `lib-xepca.js`, `pages/jobs-xepca.js` | `busy_set` (migration 1950), settings `BUSY_MAX_STORE`, `BUSY_DEADLINE_HM`, `XEPCA_CFG` |
| D79 | **📣 Truyền thông / kế hoạch MTK theo cụm dân cư** (05/12): mỗi nhân sự 1 khu vực (QL giao); ghi phát tờ rơi / chạy loa / truyền thông MXH / treo phướn; nộp tờ rơi bắt buộc khung giờ + số tờ thực phát (kết quả tuỳ chọn); NV ghi kết quả tuần, QL đánh giá điểm tốt / cần cải thiện; QL copy bảng đúng mẫu 18 cột (chỉ dữ liệu hoặc cả tiêu đề), xem thiếu thông tin + copy tin nhắc; xem theo tuần / tháng. NV chỉ thấy phần của mình | 📋 Giao việc → 🗂️ CV → 📣 Truyền thông · NV: 🏠 → ▦ Tất cả chức năng · `v2/js/pages/cv-mtk.js`, `v2/js/lib-mtk.js`, migration `20261115001650_v2_mtk.sql` |
| D80 | **🗺️ Truyền thông khớp file kế hoạch** (05/12): QL lưu danh sách cụm dân cư theo thứ tự mẫu; bảng MTK mỗi cụm đúng 1 dòng (nhiều hoạt động xuống dòng trong ô, loại không làm ghi "-", việc ngày sau ghi "(kế hoạch)") → dán thẳng ô A5; NV khảo sát từng tuyến đường của cụm mình (11 cột như file), QL xem / sửa / copy vào sheet khảo sát. Tên cụm là dữ liệu, không ghi trong mã | 📋 Giao việc → 🗂️ CV → 📣 Truyền thông · migration `20261115001700_v2_mtk_map.sql` |
| D81 | **🎯 Kế hoạch triển khai** (05/12, chỉ quản lý): bảng việc có hạn (1 lần / hằng ngày / theo thứ), ⚡ Cần làm · theo nhóm · lịch · 📌 thông tin quan trọng · 📤 báo cáo (8 ô 4 yếu tố dán vào sheet vùng, tin Zalo, bảng Excel); nhắc quản lý bằng thông báo đẩy + Telegram chủ quản (MPLAN_REMIND_TIMES 07:45/14:00/20:00, trước hạn 2 giờ, khi quá hạn). Nội dung kế hoạch là dữ liệu, không ghi trong mã | 🎯 Kế hoạch · `v2/js/pages/plan.js`, `v2/js/lib-plan.js`, `_shared/mplan.ts` · migration `20261115001710_v2_mplan.sql` |
| D82 | **📥 Nhập việc + 🔔 Google Calendar** (05/12, chỉ quản lý): dán tin nhắn / ảnh hoặc úp Excel, Word, PowerPoint, PDF → AI đọc ra việc + deadline (hết lượt AI thì đọc nhanh theo ngày giờ) → xem trước, tạo, báo ngay quản lý. Google Calendar: link thêm từng việc; Apps Script (cài 1 lần, mã đọc riêng đổi được) đồng bộ lịch, mời Gmail thêm, bản tin sáng + báo việc mới | 🎯 Kế hoạch · `v2/js/pages/plan-in.js`, `v2/js/lib-planin.js`, `_shared/mplanai.ts` · migration `20261115001720_v2_mplan_cal.sql` |
| D83 | **📝 Khảo sát thực tế** (06/12): NV mở khu mình, 📝 Nhập số đếm từng tuyến (cột vuông, cột đèn, phướn, nghề, ngày lương, thu nhập), lưu xong tự sang tuyến kế; 🏢 công ty / trường / quán ghi đại diện 1 lần cho cả cụm; 1 người kiêm thêm cụm; QL 📥 Tải file Excel đúng mẫu (mỗi cụm 1 sheet, tuyến chưa đếm tô vàng) | 📋 Giao việc → 🗂️ CV → 📣 Truyền thông · `pages/cv-mtk.js`, `lib-mtk.js`, `lib-mtk-xlsx.js` · `mtk_field_save`, `mtk_zone_info_save`, `mtk_extra_save` · migration `20261115001750_v2_mtk_field.sql` |
| D84 | **🗺️ Trang khảo sát riêng** `v2/khaosat.html` (06/12): trạng thái từng tuyến (⚪ số cũ / 🟢 NV cập nhật / 🟠 trả lại / ✅ duyệt), mục còn thiếu của NV; QL 🔔 giao việc + nhắc (thẻ `jobs.src = mtk:<mã>`, tự xong khi đủ), cảnh báo bất thường, ✅ duyệt / ↩ trả lại, 📥 Excel có cột Nguồn số liệu. Tab Truyền thông chỉ còn nút mở trang | `khaosat.html`, `js/khaosat.js`, `js/pages/ks.js`, `js/lib-ks.js` · `mtk_remind`, `mtk_ok`, `mtk_return` · migration `20261115001760_v2_mtk_check.sql` |
| D85 | **Khảo sát: đủ tuyến + chợ / KCN** (06/12): mỗi khu có mục 🧭 Đã đủ tuyến chưa (✅ / ➕ bổ sung nhiều tuyến / QL ↩ trả lại); rà thêm chợ, khu công nghiệp / cụm công ty, điểm đông người; việc nhắc chỉ xong khi đủ cả ba; Excel thêm sheet Xác nhận khu vực. Dữ liệu: bổ sung lên 216 tuyến (mỗi NV 23–25) | `js/pages/ks.js`, `js/lib-ks.js`, `js/lib-mtk-xlsx.js` · bảng `mtk_zone_check`, `mtk_roads_confirm` · migration `20261115001770_v2_mtk_full.sql` |
| D86 | **Địa điểm của khu theo từng nơi** (06/12): công ty (tên, địa chỉ, nhân sự, ngày lương, thu nhập), trường, quán lưu ở `mtk_zone_check.items`; trang khảo sát hiện sẵn, NV sửa / thêm / xoá từng nơi rồi xác nhận; lưu xong tự ghép lại chữ 11 cột cho Excel / Copy | `js/pages/ks.js` · `mtk_zone_items_save` · migration `20261115001780_v2_mtk_items.sql` |
| D87 | **Nạp 285 tuyến từ file nội bộ** (06/12): thay 216 tuyến ước lượng bằng sheet FULL của "C933 - Tài nguyên T12 (data đầy đủ - nội bộ)" (bỏ 68 đoạn ngắn); giữ công ty / trường / quán của khu; từ chối chạy nếu đã có NV sửa | migration `20261115001790_v2_mtk_file_noibo.sql` |
| D88 | **Bản đồ + thứ tự đi khảo sát** (06/12): mỗi tuyến có `seq` (thứ tự đi gần nhất, nearest-neighbor + 2-opt) và `geo` {c, p, u} trong mtk_survey; nút 📍 Mở map tuyến dùng link Map đi bộ (cột R file nội bộ T12); 78 link ghi địa chỉ bị Google hiểu sai đã đổi sang toạ độ đầu-cuối từ OpenStreetMap; 🗺️ Bản đồ khu (Leaflet + OSM, tải khi bấm) | Khảo sát | `v2/js/pages/ks.js` | mig 1800, 1810, 1820 |
| D14b | **📥 Duyệt = nơi duy nhất + 🛠️ bộ canh** (23/11/2026): trang Duyệt có thêm 🔥 thưởng nóng, 🎁 thưởng bán thêm, ✏️ sửa báo cáo sau giờ chốt (duyệt ngay tại chỗ bằng `review_hot_bonus` / `review_proposal` / `review_change`; trang Quản lý → Duyệt vẫn còn); số đỏ chờ duyệt chuyển từ menu Quản lý sang 📥 Duyệt (`S.pending.agent`); tin hộp duyệt Telegram kèm các mục này. Mỗi lượt `notify` chạy xong ghi nhịp tim `system_health` (lỗi từng phần → mục "🛠️ Lỗi chạy tự động" trong Cần biết); thanh 🟢/🟡/🔴 đầu trang Duyệt. `_watchdog()` (pg_cron `thidua-watchdog` 10 phút, chạy trong CSDL, gửi Telegram thẳng qua pg_net): quá 30 phút không có nhịp → báo "TOOL NGỪNG CHẠY" (nhắc lại mỗi 2 giờ, ban đêm không rung), chạy lại → báo "đã chạy lại" | 📥 Duyệt | `pages/duyet.js`, `app.js` (badge), `store.js` (loadPending), `notify/index.ts` (heartbeat), `notify/agent.ts` | `system_health`, `_watchdog`, cron `thidua-watchdog` |
| D15 | **🧠 Cố vấn AI cho Giám đốc** (23/11/2026): Edge Function `advisor` + `_shared/advisor.ts`, 3 Agent dùng AI chữ (Gemini, không ảnh): **📊 Thi đua** (số BI doanh thu kênh, `store_contest`, thẻ BI từng NV → tổng quan, rủi ro + cần bù bao nhiêu/ngày, điểm sáng, NV kéo / cần hỗ trợ, 3 việc làm ngay; tự viết `ADV_BIZ_TIMES` 10:00 · 21:00, thông báo đẩy Giám đốc / QL + Telegram như Trợ lý); **💚 Sức khoẻ nhân sự** (14 ngày: việc đúng hạn / trễ / bỏ lỡ, đã xem việc, thông báo nhận / mở / gạt, ca làm: ngày, giờ, ngày liền, ca tối, 7 ngày tới, đăng ký bận; BI tháng này vs tháng trước; sao → phong độ tốt / cần quan tâm / rủi ro + gợi ý 1-1; `ADV_PEOPLE_DOW` thứ 2 `ADV_PEOPLE_TIME` 09:00; Telegram chỉ `ADV_PRIVATE_CHAT_IDS`); **💬 Hỏi đáp** (câu hỏi bằng lời, dữ liệu: thi đua + nhân sự + việc hôm nay + hộp duyệt + 2 báo cáo gần nhất). Số tính sẵn bằng code, AI chỉ viết nhận định. pg_cron `thidua-advisor` 10 phút (chạy nền `EdgeRuntime.waitUntil`). Trang **🧠 Cố vấn** (QL, thanh dưới điện thoại thay "Báo cáo" cho QL): đọc bản mới nhất, "🔄 Phân tích ngay", các bản trước, cài đặt (chủ quản) | 🧠 Cố vấn | `advisor/index.ts`, `_shared/advisor.ts`, `pages/advisor.js` | `advisor_reports`, cài đặt `ADV_*`, cron `thidua-advisor` |
| D16 | **📖 Hướng dẫn sống** (24/11/2026): nguồn duy nhất `v2/guide.json` (thẻ chức năng theo vai trò nv / ql / gd, `news` Có gì mới, `onboard` bài nhập môn, `qlday` lịch làm việc mẫu QL) — **mỗi lần đổi chức năng phải sửa file này** (CLAUDE.md bước 6). Trang **📖 Hướng dẫn** (☰ Thêm, mọi vai trò): 📖 thẻ + tìm · 🆕 Có gì mới · ✅ Nhập môn (tự tick: bật thông báo `pushState`, mở trang, nộp việc `jobs.done_by`, duyệt `agent_items.decided_by` / `hot_bonuses.reviewed_by`, hỏi AI; còn lại "Tôi đã làm") · 💬 Hỏi (Edge Function `advisor` mode `howto`, mọi thành viên, AI trả lời theo guide.json đúng vai trò) · QL: 📋 Lịch QL, 👥 Theo dõi (`guide_overview`). Mở tool → hộp 🆕 Có gì mới (mục 21 ngày, đúng vai trò) hiện lại tới khi bấm Đã hiểu; Hôm nay có dòng "✅ Nhập môn x/6". Trợ lý (09:00+): quá 2 ngày chưa đọc / 3 ngày chưa xong nhập môn → mục Cần biết 📖 trong 📥 Duyệt. Trang công khai `v2/huongdan.html` (không cần đăng nhập, gửi link Zalo) đọc cùng guide.json | 📖 Hướng dẫn · huongdan.html | `guide.json`, `js/guide-track.js`, `pages/guide.js`, `huongdan.html`, `advisor` (howto), `notify/agent.ts` | `guide_progress`, `guide_ack`, `guide_overview` |
| D16b | **🔒 Hướng dẫn chỉ xem khi đăng nhập, theo vai trò** (24/11/2026, chủ quản yêu cầu): bỏ `v2/guide.json` và `v2/huongdan.html` khỏi kho mã công khai. Nội dung ở bảng `guide_content` (không policy đọc), chủ quản nạp bằng `guide_set` (📖 Hướng dẫn → ⚙️ Nội dung, chọn file guide.json — bản gốc giữ ngoài kho mã, Dropbox `Topzone 2027\huong-dan`); mọi người đọc qua `guide_get` = chỉ thẻ / tin của vai trò mình và vai trò thấp hơn (hạng nv 1 < ql 2 < gd 3, `_guide_rank`), bài nhập môn QL + lịch QL chỉ từ hạng QL. Trang Hướng dẫn: chip chọn vai trò ≤ của mình. AI `howto` và Trợ lý đọc `guide_content` | 📖 Hướng dẫn | `pages/guide.js`, `js/guide-track.js`, `advisor` (howto), `notify/agent.ts` | `guide_content`, `guide_get`, `guide_set`, `_guide_rank` |
| D17 | **🤖 Xếp ca tự động** (23/11/2026, chủ quản chốt): 🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca (D117; `v2/js/pages/jobs-xepca.js`, bộ xếp thuần JS `v2/js/lib-xepca.js`, test `node supabase/tests/xepca_test.mjs`). Ưu tiên **1 OFF > 2 lịch bận** (bảng `busy`, cứng; bận chưa ghi ca = cả ngày) **> 3 rule QL** (`XEPCA_CFG`: `max_day_h`, `min_off`, `count_pos` = bộ phận được đếm số người — mặc định chỉ "All In One", `pairs` cặp trái ca = hạn chế làm chung giờ, `stores[]` {code, name, dept, `need` {isodow: [6 số người Ca 1–6]}}, `pos` chỉnh bộ phận NV), trọng số `W` trong lib (OFF tối thiểu > thiếu người > cặp > chia đều giờ). Mỗi ngày 1 khối ca liền ≤ max_day_h; nhiều lần thử + leo đồi + đổi chéo. Bảng `shift_plans` (store, week, draft/approved, grid, rows, stats, file, hrm_at) qua `xepca_save` / `xepca_approve` / `xepca_hrm_done` / `xepca_cfg_save` (QL). Nút 🚀 Lưu & chạy ca lên HRM (D117, thay ✅ Duyệt): SheetJS dựng .xlsx cùng dạng "CA LÀM VIỆC.xlsx" → `tasks` mode `shift_put` lưu vào `SHIFT_DRIVE_PATH` → `shift_import` (NV thấy ngay, đối chiếu bận). Sau duyệt trợ lý Claude (máy chủ quản, Chrome) nhập ca vào HRM "Phân ca ngày" rồi gọi `xepca_hrm_done`. |
| D17c | **📝 Rule xếp ca bằng chữ** (24/11/2026, chủ quản yêu cầu): ⚙️ Rule xếp ca có ô chữ (`XEPCA_CFG.text_rules`) → 🤖 AI đọc rule (`tasks` mode `xepca_rules`, `tasks/xepca-rules.ts`, Gemini chữ, schema cố định) trả bản xem trước: thông số mới + `rule_notes` (AI hiểu từng rule) + rule chưa làm được → ✅ Áp dụng = `xepca_cfg_save`. Thông số mới trong lib: `min_slots` (mặc định 2 = không ngày 1 ca), `prefer` (khối ưu tiên "1-3"/"4-6", phạt `W.pref` khi dùng khối khác), `forbid` (khối cấm), `parsePat`; báo cáo thêm `fewSlots`, `nonPref`. Nút 🔁 Xếp lại dùng seed ngẫu nhiên → mỗi lần 1 lịch khác. |
| D15b | **Lịch QL chốt 24/11 → giờ Cố vấn** : 📊 thi đua `ADV_BIZ_TIMES` 07:30 (chờ ảnh BI đọc xong: chưa có ảnh hôm nay / vừa đọc < 6 phút → đợi, tối đa 25 phút) · 📋 **công việc trong ngày** `ADV_DAY_TIME` 21:00 (`daySnapshot`: việc còn sót / thiếu, nộp trễ, theo người, hộp duyệt; Telegram như thi đua) · 💚 nhân sự thứ 2 08:00. Lịch phân ca theo tuần (cập nhật trước 20:00 CN) | 🧠 Cố vấn | `_shared/advisor.ts`, `advisor/index.ts`, `pages/advisor.js` | `advisor_reports.kind` thêm `day`, cài đặt `ADV_DAY_TIME` |

### E. Telegram
| Mã | Chức năng | Trên web | File | Ghi chú · 02/12: ĐÚNG HẠN = nộp đủ ảnh + xác nhận trong ngày vệ sinh; TRỄ = qua hôm sau chưa có ảnh → nhắn Telegram + thông báo QL ngay, NV phải đăng ký bổ sung 2 ngày (2 việc "Vệ sinh bù 1/2, 2/2"), QL Miễn bù huỷ cả 2 |
|---|---|---|---|---|
| E1 | Bật/tắt + giờ + tần suất từng đầu mục (daily, weekly, revenue, score, tiktok, clean, busy, rs, service): Hằng ngày / Hằng tuần (1 thứ) / Chọn thứ (`dows`) / Ngày hạn T3-T6 (tiktok). QL chỉnh được lịch; token, nơi nhận, bật chung chỉ chủ quản | Quản lý → Telegram | `pages/admin.js` (telegram), `supabase/functions/notify/index.ts` (`items`, `tick`) | `save_notify_items` (setting `NOTIFY_ITEMS`); pg_cron `thidua-notify` gọi 5 phút/lần, chống gửi trùng bằng `notify_log` |
| E3 | **💵 Quỹ thu chi qua Telegram** (đầu mục `fund`, mặc định **bật, thứ 2 09:00**; QL đổi tần suất / thứ / giờ ở bảng lịch như mọi đầu mục): kỳ báo cáo = **từ ngày sau lần gửi quỹ trước** (tự động hoặc gửi tay) đến ngày gửi, lần đầu 7 ngày; khoản ngày cũ mới nhập sau lần gửi trước kèm nhãn "⤴ ghi bổ sung". Nội dung: tổng thu, tổng chi, chênh lệch, **số dư** (tính ở máy chủ), chi tiết từng khoản (ngày, danh mục, tên, số tiền, người, ghi chú), chi theo danh mục, tổng tháng. Gửi dày (< 7 ngày) mà không có khoản nào thì bỏ qua. QL chọn **khoảng ngày bất kỳ**: Telegram → Xem trước & gửi ngay (đầu mục Quỹ hiện ô "Từ ngày") hoặc CV → 💵 Quỹ → **📤 Báo cáo Telegram** (7 ngày / từ đầu tháng / từ lần gửi trước → xem trước → gửi) | Quản lý → Telegram · CV → 💵 Quỹ | `functions/notify/index.ts` (ITEMS.fund, compose opt.from), `functions/notify/summary2.ts` (fundMsg), `pages/admin.js` (telegram: tgFrom), `pages/cv-fund.js` (teleReport) | `fund_summary` (chỉ service_role), `fund_tx`, `notify_log` |
| E2 | Nội dung tin | n/a | `functions/notify/summary.ts`, `summary2.ts` | `current_streaks` |
| E4 | **📋 Báo cáo công việc theo hạng mục** (D12): `jobday` (mặc định bật, hằng ngày 21:45: từng hạng mục — ai đã nộp + số ảnh, trễ, ai chưa nộp + hạn, bỏ lỡ) và `jobweek` (mặc định bật, thứ 2 09:05: gửi CN = tuần này, ngày khác = tuần trước; từng hạng mục: số việc, % đúng hạn, ảnh, từng NV x/y; đúng hạn 100%, cần nhắc). Hạng mục bỏ tick Telegram thì không đưa vào | Quản lý → Telegram | `functions/notify/jobs.ts` (jobDayMsg, jobWeekMsg, weekRange, loadJobs), `notify/index.ts` (ITEMS, compose) | `jobs`, `job_types.tg` |
| E4b | **⏰ Nhắc công việc qua Telegram** (`jobdue`, mặc định bật): ngay khi việc chưa nộp ảnh **sắp tới hạn** (trước `JOB_REMIND_BEFORE_MIN` phút) hoặc **vừa quá hạn** → 1 tin nhóm liệt kê NV + việc + giờ hạn (cùng lúc với thông báo đẩy, mỗi việc 1 lần). Tin `jobday` có dòng **⏰ Trễ hôm nay** và `jobweek` có dòng **⏰ Số lần trễ trong tuần** theo từng NV (nộp trễ + bỏ lỡ + quá hạn chưa nộp) | Quản lý → Telegram | `notify/jobs.ts` (jobDueMsg, lateSummary), `notify/index.ts` (tick) | `jobs.reminded_at`, `jobs.overdue_at` |

### F. Quản lý / cài đặt
| Mã | Chức năng | Trên web | File | Hàm / bảng SQL |
|---|---|---|---|---|
| F1 | Nhân sự (thêm, ẩn, bộ phận, môn riêng) | Quản lý → Nhân sự | `pages/admin.js` (staff) | `staff`, `set_staff_total` |
| F1b | **👥 Nhân sự 360°**: cột Báo cáo tháng (số ngày, OFF, ✅ hôm nay / ⚠️ quá 1 ngày chưa báo cáo), Nộp trễ, Vi phạm, Tài khoản (có membership đang bật), dòng đỏ = âm sao; bấm tên → **hồ sơ**: tổng sao, điểm & hạng tháng, báo cáo, nộp trễ · vi phạm, danh sách vi phạm tháng, bận/OFF 7 ngày tới, nút mở Trang cá nhân / Báo cáo / Biên bản (chọn sẵn NV qua localStorage `thidua-v2-me-staff`, `thidua-v2-staff`, `thidua-v2-vio-who`) | Quản lý → Nhân sự | `pages/admin.js` (staff, profile), `pages/me.js`, `pages/cv-vio.js` | `staff_overview`, `score_board`, `violations`, `busy` |
| F2 | Môn & sao thưởng/phạt, **Nhân sao X2/X3** (chỉ môn đánh dấu). **Lọc theo kênh** (Chung / PG / TGDĐ / Topzone), trạng thái bật/tắt, tên; Bật/Tắt tất cả đang hiện (nhớ bộ lọc, lưu vẫn lưu mọi môn). Nhãn **📅 Môn tháng** (ô Target/ngày khoá, hiện "NV báo cáo: x/ngày" = target tháng ÷ ngày làm × 200%) và **Ngoài môn tháng — NV không báo cáo**; lọc theo 2 nhãn này | Quản lý → Môn & sao | `pages/admin.js` (items) | `items.is_x2`, `items.is_x3`, `_compute_report` |
| F2q | **⚡ Chỉnh nhanh môn & sao theo bộ phận** (mặc định khi mở Môn & sao): mỗi môn 1 dòng, mỗi bộ phận 1 cột: **+** sao thưởng, **−** sao phạt, công tắc **Bật/Tắt**; sửa là tự lưu (gom 0,7 giây). Ô "theo Chung" (chữ nghiêng) = đang dùng dòng Chung, sửa sẽ tạo mức riêng; ↺ bỏ mức riêng. "Chưa áp dụng" = bộ phận chưa có môn, bật để thêm (chép từ dòng gốc). Bật hết / Tắt hết từng cột (không tự thêm môn chưa áp dụng). Sao phạt 0 = không trừ sao (B1). **Quản lý** dùng được cho bộ phận trong `memberships.stores`; chủ quản thêm cột Chung + chuyển sang **📋 Bảng chi tiết** (F2) | Quản lý → Môn & sao | `pages/admin.js` (itemsQuick, viewSwitch) | `items_quick_save` (ghi `audit_log` ITEMS_QUICK), `items` |
| F2c | **Gợi ý sao theo kết quả siêu thị**: dán báo cáo (Tổng / %Đạt) → nhóm 🎯 Tập trung 5đ · 🌱 Target thấp 3đ · ⚡ Gần về số (dự kiến 70–100%) 2đ · môn khác 1đ · ✅ Đã về số lũy kế 0 sao, không trừ; 1đ = +100/−50 (sửa được) → Áp dụng / Copy gửi nhóm | Quản lý → Môn & sao (khung đầu) | `pages/admin-suggest.js` | `apply_star_suggestions`, `items.focus/low_target/store_target/store_pct`, setting `STAR_POINTS` |
| F2b | **Thưởng & trừ sao**: ngưỡng X2/X3, ngày bắt đầu trừ, tăng ca, hệ số lũy tiến + bảng xem trước | Quản lý → Cài đặt (thẻ đầu tiên) | `js/star-rules.js` (dayOutcome, starCardHtml), `pages/admin.js` | settings `STREAK_*`, `PEN_*`, `DOUBLE_/TRIPLE_BONUS_RATE` |
| F3 | Target/sao riêng từng NV (chỉ còn tác dụng với sao khi NV đã được giao môn tháng) | Quản lý → Target NV | `pages/admin.js` (targets) | `staff_targets` |
| F4 | Ẩn trang/chức năng theo vai trò. **`cv.nav`** (mặc định ẩn với NV từ migration 0940): tab CV không hiện trên menu / thanh dưới của NV; NV mở từng chức năng CV từ 🏠 Hôm nay (CV chỉ hiện 1 tab + “← Hôm nay”). QL bật lại ở Giao việc → ⚙️ Cài đặt hoặc ở đây | Cài đặt → Ẩn trang | `pages/admin.js` (FEATURES), `js/store.js` (isHidden), `js/app.js` (PAGES.nav / tab), `pages/cv.js` (focus) | setting `HIDE` |
| F5 | Ngưỡng chuỗi/phạt, giờ chốt, trọng số điểm, quy tắc riêng từng môn, khoá AI | Quản lý → Cài đặt | `pages/admin.js` (settings) | `settings`, `private_settings` |
| F6 | Nhật ký thao tác | Quản lý → Nhật ký | `pages/admin.js` (audit) | `audit_log` |

### G. Khác
| Mã | Chức năng | Trên web | File |
|---|---|---|---|
| G1 | Trợ lý AI (Gemini) | Trợ lý | `pages/assistant.js`, `functions/assistant/index.ts` (cần `GEMINI_API_KEY` ở Cài đặt) |
| G2 | Trang luật | Rule | `pages/rules.js` |
| G3 | Giao diện chung, menu, tabbar mobile. **Điện thoại** (≤ 640px): dải tab con (`.subtabs`, `.seg`) cuộn ngang 1 hàng, tab đang chọn tự vào giữa (`centerTab`); lịch tháng (`monthGrid`) thành **danh sách theo ngày**, tháng hiện tại ẩn các tuần đã qua (nút "↑ Xem các tuần trước"); tiêu đề app không xuống dòng; chip / nút nhỏ cao ≥ 36px | n/a | `v2/index.html`, `v2/css/app.css`, `js/ui.js` (monthGrid, centerTab), `js/app.js` |
| G5 | **Gọn tool (23/11/2026, chủ quản chọn)**: menu chính = 🏠 Hôm nay · 📝 Báo cáo · 📋 Giao việc (QL) · 🏅 Xếp hạng · 🏢 Siêu thị · ⚙️ Quản lý (QL); phần còn lại (CV, Báo cáo đã nộp, Trợ lý, Rule) trong **☰ Thêm** (máy tính cũng có nút Thêm). **🏅 Xếp hạng gộp 3 trang** thành 3 tab Điểm (C10) · Sao (B8) · Của tôi (C11) (`pages/rankhub.js`; địa chỉ cũ #score / #ranking / #me mở đúng tab; tab bị Ẩn trang thì không hiện). **Bỏ CV → Việc + CV → Thống kê** (giao việc dùng D12; dữ liệu cũ giữ). **Bỏ nhập lũy kế tay thứ 2** (C12: dải nhắc, nút Cập nhật lũy kế ở Của tôi, nhắc trong Báo cáo / Hôm nay, tin Telegram `cum`) — bật lại: cài đặt `CUM_MANUAL` = true; QL vẫn nhập hộ ở Điểm & DT → Lũy kế tuần. **Siêu thị**: khung dán văn bản thu xuống cuối trang (✍️ Nhập tay, chỉ khi chưa có ảnh BI). Lịch sử thành nút **🕒 Báo cáo đã nộp** trong trang Báo cáo. Migration 0980: NV ẩn Trợ lý, Rule; bỏ 🏢 Siêu thị khỏi danh sách ẩn (để mục Doanh thu / Thi đua của Hôm nay hiện cho NV) | Menu, ☰ Thêm | `js/app.js` (PAGES: more, alias, group, ok), `js/simplify.js` (CV_DROPPED, keepTodo, cumManual), `pages/rankhub.js` | `HIDE`, `CUM_MANUAL`, `NOTIFY_ITEMS` |
| G4 | **Sắp xếp mọi bảng**: bấm tiêu đề cột → giảm/tăng (số, ngày, chữ tiếng Việt), nhớ khi bảng vẽ lại; bỏ qua bảng/cột có class `nosort`. Xếp hạng điểm trên điện thoại có ô chọn sắp xếp | Mọi trang | `js/ui.js` (enableAutoSort), `pages/score.js` | n/a |

---

## 3. Luật tính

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

## 4. Cài đặt (bảng `settings`)
`JOB_MISS_HOURS JOB_REMIND_BEFORE_MIN JOB_REMIND_LEAN_MIN NOTIFY_LEAN QL_BRIEF_ON QL_BRIEF_AM QL_BRIEF_PM JOB_DRIVE_PATH SHIFT_DRIVE_PATH SHIFT_SLOTS SHIFT_LAST PG_DEPTS PG_ADDONS TASK_HIDE_GRACE_DAYS TASK_AUTO_HIDE_DAYS FUND_CATEGORIES FUND_PARTNERS FUND_IMPORTED_AT HELP_DELAY_S DAILY_TARGET_PCT DAILY_TARGET_MIN STAR_POINTS SCORE_SEE_ALL TRIPLE_BONUS_RATE STORE_NAME CUTOFF_TIME STREAK_OVERTIME STREAK_PENALTY_STAR PEN_T2_MIN PEN_T3_MIN PEN_T4_MIN PEN_M1..M4 LATE_STEP DOUBLE_BONUS_RATE AUTO_STREAK_ENABLED EMPLOYEE_SEE_LEADERBOARD ITEM_RULES HIDE W_REVENUE W_CONTEST W_SERVICE VIOLATION_POINTS VIOLATION_TYPES RATING_DEDUCT REVENUE_UNIT DAYS_OFF TIKTOK_* RS_MIN_KM RS_MIN_MIN BUSY_MAX_WEEKDAY NOTIFY_ENABLED NOTIFY_CHAT_IDS NOTIFY_ITEMS JOBDUE_TG_MODE`
Khoá bí mật (bảng `private_settings`, không đọc được từ web): `TELEGRAM_BOT_TOKEN GEMINI_API_KEY CRON_SECRET PUSH_VAPID_JWK DRIVE_UPLOAD_URL DRIVE_UPLOAD_SECRET`

---

## 5. Kỹ thuật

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
- Không sửa file migration đã áp. Thêm file mới `supabase/migrations/2026111500XXXX_v2_<tên>.sql` (số lớn hơn) với `create or replace`. Bản mới nhất là bản đang chạy (tra mục 8).
- Đổi tham số hàm thì `drop function` bản cũ trước.
- Hàm dùng `security definer set search_path = ''`, nên mọi tên bảng phải có `public.`.
- **Không chạy lại `migrate_legacy`.** Dữ liệu thật đang ở v2.

**Kiểm tra trước khi push**: `bash supabase/tests/check.sh` (≈1 phút), thêm `--ui` để kiểm thử giao diện. Script dựng lại DB, chạy đối chiếu luật cũ (diffs=0), RLS/modules/scoring rồi kiểm tra cú pháp JS.

---

## 6. Checklist kiểm tra (tick khi đã xem trên web thật)
- [ ] A1 NV đăng nhập bằng mã NV, đổi mật khẩu lần đầu
- [ ] B1/B2 NV có môn thi đua tháng thì báo cáo đúng số môn và đúng target ngày
- [ ] B3 Nộp báo cáo: sao cộng/trừ đúng, chuỗi đúng
- [ ] B4 Ô doanh thu QĐ bắt buộc, lưu được và cộng vào lũy kế (C5)
- [ ] B4b Gửi báo cáo xong bấm "Lưu / gửi ảnh" → mở Zalo/Line (điện thoại) hoặc tải ảnh
- [ ] B4c Báo cáo dễ nhập trên điện thoại 6.5–6.9"
- [ ] F2c Dán kết quả siêu thị → tick Tập trung / Target thấp → Áp dụng → sao môn đổi đúng
- [ ] B12 NV bán vượt môn target thấp → popup hoa, quản lý duyệt → +2.000⭐
- [ ] F2b Đổi luật trừ sao trong Cài đặt, bảng xem trước khớp kết quả báo cáo
- [ ] C1 Dán báo cáo target tháng: số NV, môn, target đúng
- [ ] C6 Nhập phục vụ tuần, người cao nhất được đủ 20
- [ ] C7 Ghi vi phạm thì tổng điểm −2
- [ ] C10 Bảng xếp hạng tuần/tháng hợp lý
- [ ] D1–D4 Các mục CV mở được, lưu được
- [ ] E1 Telegram gửi đúng giờ từng đầu mục
- [ ] F4 Ẩn trang cho NV có tác dụng

## 7. Việc còn mở
- Chưa tạo `GEMINI_API_KEY` (Trợ lý AI chưa chạy).
- Module "Nội dung" bản cũ (4 ghi chú) chưa chuyển sang v2.

---

## 8. Chỉ mục hàm / bảng SQL → file migration mới nhất
Tạo lại bằng `node supabase/scripts/fn-index.mjs` (tên file rút gọn: `000720_x.sql` = `20261115000720_v2_x.sql`).

| Tên | Loại | File:dòng (bản mới nhất) |
|---|---|---|
| `_account_act` | function | 001490_inactive_accounts.sql:63 |
| `_agent_clone` | function | 001320_jobs_moved.sql:5 |
| `_bi_apply` | function | 000990_bi_auto_apply.sql:9 |
| `_bi_propose` | function | 000990_bi_auto_apply.sql:46 |
| `_bot_as` | function | 001180_tgbot.sql:20 |
| `_bot_job_assign` | function | 001180_tgbot.sql:26 |
| `_bot_job_assign2` | function | 001260_job_receipt.sql:62 |
| `_bot_ticker_save` | function | 001180_tgbot.sql:29 |
| `_busy_reset_off` | function | 001250_off_bcnb.sql:13 |
| `_busy_thu` | function | 001590_busy_thursday.sql:12 |
| `_commit_achieve` | function | 001610_commit_track.sql:81 |
| `_commit_autograde` | function | 001910_commit_autograde.sql:46 |
| `_commit_check` | function | 001890_commit_min.sql:9 |
| `_commit_edit_min` | function | 001620_commit_lock.sql:8 |
| `_commit_job` | function | 001830_commit_open_time.sql:67 |
| `_commit_min` | function | 001890_commit_min.sql:4 |
| `_commit_next` | function | 001280_commit.sql:50 |
| `_compute_report` | function | 000730_x3_scoreboard.sql:71 |
| `_contest_split` | function | 001570_contest_split.sql:7 |
| `_contest_sync` | function | 001570_contest_split.sql:36 |
| `_cum_tool` | function | 000820_cumulative.sql:62 |
| `_cum_window` | function | 000820_cumulative.sql:46 |
| `_daily_target` | function | 000750_daily_target_x2.sql:8 |
| `_ensure_contest_items` | function | 000720_report_items_from_contest.sql:59 |
| `_fl_assign_sync` | function | 001230_rs_gap_jobs.sql:178 |
| `_fl_job_sync_one` | function | 001730_flyer_even.sql:100 |
| `_fl_task_sync` | function | 001230_rs_gap_jobs.sql:184 |
| `_flyer_mgr` | function | 000880_flyer.sql:87 |
| `_fold` | function | 001360_search_all.sql:11 |
| `_guide_rank` | function | 001070_guide_private.sql:15 |
| `_hm_min` | function | 001120_pg_week.sql:25 |
| `_hot_cap` | function | 001410_star_bot.sql:30 |
| `_hot_check` | function | 001410_star_bot.sql:47 |
| `_hot_scan` | function | 001410_star_bot.sql:96 |
| `_hrm_done` | function | 001240_hrm_bookmarklet.sql:51 |
| `_hrm_plan` | function | 001240_hrm_bookmarklet.sql:32 |
| `_inactive_due` | function | 001490_inactive_accounts.sql:53 |
| `_inactive_list` | function | 001490_inactive_accounts.sql:27 |
| `_is_pg` | function | 000910_pg_reports.sql:35 |
| `_item_measure` | function | 000820_cumulative.sql:38 |
| `_item_no_pen` | function | 000890_items_quick_violation_docs.sql:51 |
| `_item_streak` | function | 000200_logic.sql:24 |
| `_job_excuse` | function | 001560_job_excuse.sql:6 |
| `_job_mgr` | function | 000940_jobs.sql:118 |
| `_job_receipt_new` | function | 001260_job_receipt.sql:24 |
| `_job_reject_count` | function | 001330_job_wrong.sql:9 |
| `_job_star` | function | 000940_jobs.sql:140 |
| `_jobs_lock_shift` | function | 001160_rt_v2.sql:13 |
| `_keep_one_owner` | function | 000830_manager_owner.sql:8 |
| `_late_auto` | function | 001860_late_round2.sql:7 |
| `_manager_scope` | function | 000200_logic.sql:271 |
| `_member_for_staff` | function | 000600_modules.sql:125 |
| `_memberships_guard` | function | 001110_admin_roles.sql:35 |
| `_mins_txt` | function | 000940_jobs.sql:132 |
| `_mtk_job_sync` | function | 001770_mtk_full.sql:50 |
| `_mtk_job_text` | function | 001770_mtk_full.sql:42 |
| `_mtk_mine` | function | 001750_mtk_field.sql:16 |
| `_mtk_missing` | function | 001770_mtk_full.sql:31 |
| `_mtk_ok_reset` | function | 001760_mtk_check.sql:16 |
| `_pg_cum` | function | 000910_pg_reports.sql:43 |
| `_pg_day_ranges` | function | 001640_shift_fix.sql:40 |
| `_pg_deadline` | function | 001640_shift_fix.sql:35 |
| `_pg_end` | function | 001440_pg_hours.sql:33 |
| `_pg_fit` | function | 001440_pg_hours.sql:45 |
| `_pg_norm` | function | 001450_pg_unit.sql:6 |
| `_pg_ranges` | function | 001440_pg_hours.sql:11 |
| `_pg_start` | function | 001440_pg_hours.sql:37 |
| `_pg_to_shift` | function | 001460_shift_ranges.sql:13 |
| `_remind_rank` | function | 001930_remind_rank_dedupe.sql:3 |
| `_require_member` | function | 000200_logic.sql:189 |
| `_rs_conflict` | function | 001230_rs_gap_jobs.sql:16 |
| `_rs_do_move` | function | 001230_rs_gap_jobs.sql:60 |
| `_rs_gap_err` | function | 001230_rs_gap_jobs.sql:23 |
| `_rs_job_sync` | function | 001230_rs_gap_jobs.sql:122 |
| `_rt_block_start` | function | 001230_rs_gap_jobs.sql:108 |
| `_rt_on` | function | 001440_pg_hours.sql:17 |
| `_rt_save_templates` | function | 001310_jobs_ql.sql:17 |
| `_rt_slot_at` | function | 001010_recurring.sql:71 |
| `_rt_slot_hm` | function | 001010_recurring.sql:66 |
| `_rt_store` | function | 001010_recurring.sql:60 |
| `_shift_apply` | function | 001640_shift_fix.sql:67 |
| `_shift_change` | function | 001640_shift_fix.sql:111 |
| `_shift_conflicts` | function | 001000_shift_busy.sql:27 |
| `_shift_keep_fix` | function | 001640_shift_fix.sql:20 |
| `_shift_private` | function | 001000_shift_busy.sql:16 |
| `_shift_ranges` | function | 001460_shift_ranges.sql:5 |
| `_shift_save` | function | 001000_shift_busy.sql:51 |
| `_shift_txt` | function | 001640_shift_fix.sql:59 |
| `_sm` | function | 001360_search_all.sql:14 |
| `_snip` | function | 001360_search_all.sql:19 |
| `_staff_items` | function | 000890_items_quick_violation_docs.sql:7 |
| `_store_contest_set` | function | 000950_bi.sql:41 |
| `_task_hide_after` | function | 000790_tasks_notes_autohide.sql:12 |
| `_task_period` | function | 000780_tasks.sql:35 |
| `_vn_ts` | function | 000940_jobs.sql:127 |
| `_watchdog` | function | 001040_watchdog.sql:20 |
| `_work_days` | function | 000720_report_items_from_contest.sql:9 |
| `account_act` | function | 001490_inactive_accounts.sql:87 |
| `add_violation` | function | 000890_items_quick_violation_docs.sql:140 |
| `adjust_revenue` | function | 000700_scoring.sql:229 |
| `adjust_stars` | function | 000700_scoring.sql:157 |
| `agent_decide` | function | 001640_shift_fix.sql:218 |
| `agent_request` | function | 001030_agent.sql:69 |
| `app_member` | function | 001630_view_as.sql:4 |
| `apply_star_suggestions` | function | 000740_star_suggest_hot.sql:57 |
| `avatar_set` | function | 001140_avatars.sql:17 |
| `bi_forget` | function | 000950_bi.sql:61 |
| `bi_review` | function | 000990_bi_auto_apply.sql:68 |
| `busy_bcnb` | function | 001250_off_bcnb.sql:23 |
| `busy_deadline` | function | 001590_busy_thursday.sql:5 |
| `busy_delete` | function | 000600_modules.sql:262 |
| `busy_off_decide` | function | 001250_off_bcnb.sql:38 |
| `busy_register` | function | 000840_report_todo_media.sql:47 |
| `busy_set` | function | 001950_busy_rules_v2.sql:11 |
| `can_see_staff` | function | 001110_admin_roles.sql:17 |
| `can_see_task` | function | 000790_tasks_notes_autohide.sql:22 |
| `check_hot_bonus` | function | 001410_star_bot.sql:88 |
| `claim_admin` | function | 001110_admin_roles.sql:60 |
| `clean_delete` | function | 000600_modules.sql:232 |
| `clean_reassign` | function | 000810_zone_staff_map.sql:26 |
| `clean_register` | function | 000600_modules.sql:206 |
| `clean_report` | function | 000600_modules.sql:218 |
| `commit_board` | function | 001840_staff_board.sql:55 |
| `commit_delete` | function | 001600_commit_edit.sql:3 |
| `commit_report` | function | 001830_commit_open_time.sql:87 |
| `commit_request` | function | 001620_commit_lock.sql:72 |
| `commit_request_decide` | function | 001620_commit_lock.sql:90 |
| `commit_round_edit` | function | 001600_commit_edit.sql:35 |
| `commit_round_open` | function | 001830_commit_open_time.sql:8 |
| `commit_save` | function | 001910_commit_autograde.sql:8 |
| `commit_target` | function | 001610_commit_track.sql:101 |
| `cum_form` | function | 000820_cumulative.sql:70 |
| `cum_submit` | function | 000820_cumulative.sql:91 |
| `cum_unlock` | function | 000820_cumulative.sql:133 |
| `current_streaks` | function | 000400_notify.sql:6 |
| `delete_rating` | function | 000700_scoring.sql:297 |
| `delete_report_day` | function | 000200_logic.sql:284 |
| `delete_result` | function | 000200_logic.sql:296 |
| `delete_revenue_adjust` | function | 000700_scoring.sql:241 |
| `delete_violation` | function | 000890_items_quick_violation_docs.sql:162 |
| `flyer_board` | function | 001730_flyer_even.sql:157 |
| `flyer_campaign_delete` | function | 000880_flyer.sql:256 |
| `flyer_detail_save` | function | 001650_mtk.sql:157 |
| `flyer_generate` | function | 001740_flyer_noshare.sql:8 |
| `flyer_report` | function | 000880_flyer.sql:269 |
| `flyer_report_clear` | function | 000880_flyer.sql:282 |
| `flyer_route_delete` | function | 000880_flyer.sql:137 |
| `flyer_route_save` | function | 000880_flyer.sql:117 |
| `flyer_task_assign` | function | 000880_flyer.sql:212 |
| `flyer_task_update` | function | 001730_flyer_even.sql:133 |
| `flyer_todo` | function | 001730_flyer_even.sql:178 |
| `fund_delete` | function | 001390_fund_5min.sql:33 |
| `fund_log` | function | 000770_fund.sql:79 |
| `fund_save` | function | 001390_fund_5min.sql:3 |
| `fund_summary` | function | 000920_fund_notify.sql:3 |
| `guide_ack` | function | 001060_guide.sql:20 |
| `guide_get` | function | 001070_guide_private.sql:18 |
| `guide_overview` | function | 001060_guide.sql:35 |
| `guide_set` | function | 001070_guide_private.sql:37 |
| `hook_before_user_created` | function | 000880_security_hardening.sql:7 |
| `hrm_token_create` | function | 001240_hrm_bookmarklet.sql:18 |
| `import_month_targets` | function | 000720_report_items_from_contest.sql:274 |
| `inactive_accounts` | function | 001490_inactive_accounts.sql:44 |
| `is_admin` | function | 001110_admin_roles.sql:11 |
| `is_after_cutoff` | function | 000100_core.sql:175 |
| `is_manager` | function | 000100_core.sql:146 |
| `is_member` | function | 000100_core.sql:148 |
| `is_owner` | function | 000100_core.sql:144 |
| `items_quick_save` | function | 000890_items_quick_violation_docs.sql:93 |
| `job_ack_require` | function | 001260_job_receipt.sql:38 |
| `job_assign` | function | 001150_info_ticker_rs.sql:10 |
| `job_delete` | function | 000940_jobs.sql:264 |
| `job_excuse` | function | 001560_job_excuse.sql:26 |
| `job_receive` | function | 001260_job_receipt.sql:49 |
| `job_reject` | function | 001330_job_wrong.sql:28 |
| `job_reopen` | function | 000940_jobs.sql:285 |
| `job_seen` | function | 001020_push_track.sql:35 |
| `job_shot_flag` | function | 001100_shot_check.sql:5 |
| `job_submit` | function | 001230_rs_gap_jobs.sql:314 |
| `job_tick` | function | 001830_commit_open_time.sql:49 |
| `job_type_delete` | function | 000940_jobs.sql:170 |
| `job_type_save` | function | 000940_jobs.sql:150 |
| `job_update` | function | 000940_jobs.sql:226 |
| `leaderboard` | function | 000200_logic.sql:368 |
| `legacy_date` | function | 000300_migrate.sql:8 |
| `legacy_hm` | function | 000610_update_logic.sql:6 |
| `legacy_num` | function | 000300_migrate.sql:21 |
| `legacy_text` | function | 000300_migrate.sql:32 |
| `migrate_check` | function | 000610_update_logic.sql:441 |
| `migrate_legacy` | function | 000610_update_logic.sql:221 |
| `migrate_legacy_all` | function | 000700_scoring.sql:420 |
| `mtk_area_save` | function | 001650_mtk.sql:69 |
| `mtk_board` | function | 001650_mtk.sql:45 |
| `mtk_eval_save` | function | 001650_mtk.sql:144 |
| `mtk_extra_save` | function | 001750_mtk_field.sql:136 |
| `mtk_field_save` | function | 001760_mtk_check.sql:92 |
| `mtk_log_delete` | function | 001650_mtk.sql:117 |
| `mtk_log_save` | function | 001650_mtk.sql:90 |
| `mtk_map` | function | 001800_mtk_route.sql:15 |
| `mtk_ok` | function | 001760_mtk_check.sql:127 |
| `mtk_remind` | function | 001770_mtk_full.sql:75 |
| `mtk_result_save` | function | 001650_mtk.sql:131 |
| `mtk_return` | function | 001770_mtk_full.sql:156 |
| `mtk_roads_confirm` | function | 001770_mtk_full.sql:130 |
| `mtk_survey_delete` | function | 001750_mtk_field.sql:89 |
| `mtk_survey_save` | function | 001750_mtk_field.sql:67 |
| `mtk_zone_info_save` | function | 001770_mtk_full.sql:102 |
| `mtk_zone_items_save` | function | 001780_mtk_items.sql:5 |
| `mtk_zones_save` | function | 001750_mtk_field.sql:40 |
| `notif_read` | function | 001430_notif_inbox.sql:10 |
| `pg_report_form` | function | 000910_pg_reports.sql:59 |
| `pg_report_save` | function | 000910_pg_reports.sql:79 |
| `pg_week_save` | function | 001640_shift_fix.sql:180 |
| `popup_drop` | function | 001940_popup_items.sql:40 |
| `popup_put` | function | 001940_popup_items.sql:20 |
| `preview_daily_report` | function | 000200_logic.sql:198 |
| `private_setting_status` | function | 000780_tasks.sql:153 |
| `push_overview` | function | 000940_jobs.sql:421 |
| `push_status` | function | 000940_jobs.sql:411 |
| `push_subscribe` | function | 000940_jobs.sql:391 |
| `push_unsubscribe` | function | 000940_jobs.sql:403 |
| `rank_pool` | function | 001300_rank_aio.sql:7 |
| `rank_reward_close` | function | 001410_star_bot.sql:111 |
| `rank_reward_preview` | function | 000870_rank_reward.sql:23 |
| `remind_suggest` | function | 001920_remind_rank.sql:59 |
| `report_form` | function | 000900_report_month_staff_overview.sql:5 |
| `reset_stars` | function | 000700_scoring.sql:175 |
| `reset_streak` | function | 000200_logic.sql:308 |
| `reset_streaks` | function | 000700_scoring.sql:192 |
| `review_change` | function | 000200_logic.sql:251 |
| `review_hot_bonus` | function | 000740_star_suggest_hot.sql:146 |
| `review_proposal` | function | 000200_logic.sql:318 |
| `rs_assign` | function | 001230_rs_gap_jobs.sql:43 |
| `rs_delete` | function | 000600_modules.sql:322 |
| `rs_move` | function | 001230_rs_gap_jobs.sql:79 |
| `rs_register` | function | 001230_rs_gap_jobs.sql:28 |
| `rs_report` | function | 001150_info_ticker_rs.sql:59 |
| `rs_valid_time` | function | 001230_rs_gap_jobs.sql:10 |
| `rt_generate` | function | 001440_pg_hours.sql:59 |
| `save_media` | function | 000840_report_todo_media.sql:26 |
| `save_monthly_target` | function | 000720_report_items_from_contest.sql:75 |
| `save_notify_items` | function | 000800_clean_zones_notify.sql:97 |
| `save_rating` | function | 000700_scoring.sql:273 |
| `save_revenue` | function | 000700_scoring.sql:208 |
| `save_store_contest` | function | 000200_logic.sql:346 |
| `sb_bucket_bytes` | function | 001880_sb_photo_back.sql:9 |
| `sb_photo_jobs` | function | 001880_sb_photo_back.sql:3 |
| `score_board` | function | 000970_today_sections.sql:6 |
| `search_all` | function | 001360_search_all.sql:28 |
| `search_q` | function | 001350_search.sql:7 |
| `seen_ping` | function | 001490_inactive_accounts.sql:19 |
| `set_item_measure` | function | 000820_cumulative.sql:149 |
| `set_private_setting` | function | 000780_tasks.sql:143 |
| `set_staff_total` | function | 000700_scoring.sql:141 |
| `setting_num` | function | 000100_core.sql:160 |
| `setting_text` | function | 000100_core.sql:170 |
| `shift_conflicts` | function | 001000_shift_busy.sql:41 |
| `shift_fix` | function | 001640_shift_fix.sql:150 |
| `shift_import` | function | 000940_jobs.sql:382 |
| `shift_team` | function | 001210_shift_team.sql:4 |
| `staff_board` | function | 001840_staff_board.sql:5 |
| `staff_overview` | function | 000900_report_month_staff_overview.sql:33 |
| `staff_sheet` | function | 001840_staff_board.sql:36 |
| `staff_total` | function | 000700_scoring.sql:120 |
| `submit_daily_report` | function | 000200_logic.sql:225 |
| `super_fanpage_claim` | function | 001500_super351.sql:16 |
| `task_ack` | function | 000780_tasks.sql:120 |
| `task_save` | function | 000790_tasks_notes_autohide.sql:35 |
| `task_set_status` | function | 000780_tasks.sql:99 |
| `ticker_delete` | function | 001150_info_ticker_rs.sql:129 |
| `ticker_save` | function | 001150_info_ticker_rs.sql:110 |
| `tiktok_due_dates` | function | 000600_modules.sql:136 |
| `tiktok_manage` | function | 000600_modules.sql:189 |
| `tiktok_submit` | function | 000760_tiktok_early.sql:10 |
| `todo_list` | function | 000840_report_todo_media.sql:71 |
| `v3_line_claim_command` | function | 20261115001550_v3_line_command_guard.sql:8 |
| `v3_line_digest_people` | function | 20261115001520_v3_line_digest.sql:58 |
| `v3_line_digest_sample` | function | 20261115001520_v3_line_digest.sql:39 |
| `v3_line_group_event` | function | 20261115001540_v3_line_group_picker.sql:12 |
| `v3_line_record` | function | 20261115001520_v3_line_digest.sql:15 |
| `v3_tool_open` | function | 20261115001510_v3_tool_catalog.sql:31 |
| `v3_tool_set` | function | 20261115001510_v3_tool_catalog.sql:44 |
| `v3_tools_list` | function | 20261115001510_v3_tool_catalog.sql:18 |
| `vn_hm` | function | 000600_modules.sql:122 |
| `vn_now` | function | 000100_core.sql:7 |
| `vn_today` | function | 000100_core.sql:9 |
| `xepca_approve` | function | 001090_xepca.sql:72 |
| `xepca_cfg_save` | function | 001090_xepca.sql:42 |
| `xepca_hrm_done` | function | 001090_xepca.sql:85 |
| `xepca_save` | function | 001090_xepca.sql:56 |
| `zone_check` | function | 000800_clean_zones_notify.sql:78 |
| `zone_delete` | function | 000800_clean_zones_notify.sql:67 |
| `zone_save` | function | 000800_clean_zones_notify.sql:45 |
| `account_seen` | table | 001490_inactive_accounts.sql:7 |
| `advisor_reports` | table | 001050_advisor.sql:4 |
| `agent_items` | table | 001030_agent.sql:11 |
| `ai_findings` | table | 001270_ai_hub.sql:14 |
| `ai_usage` | table | 001900_ai_usage.sql:3 |
| `bi_files` | table | 000950_bi.sql:10 |
| `bi_proposals` | table | 000960_bi_approve.sql:4 |
| `busy` | table | 000600_modules.sql:47 |
| `clean_zone_checks` | table | 000800_clean_zones_notify.sql:16 |
| `clean_zones` | table | 000800_clean_zones_notify.sql:5 |
| `cleaning` | table | 000600_modules.sql:33 |
| `commit_rounds` | table | 001280_commit.sql:9 |
| `commitments` | table | 001280_commit.sql:20 |
| `daily_results` | table | 000100_core.sql:40 |
| `extra_proposals` | table | 000100_core.sql:58 |
| `flyer_assign` | table | 000880_flyer.sql:38 |
| `flyer_campaigns` | table | 000880_flyer.sql:16 |
| `flyer_routes` | table | 000880_flyer.sql:4 |
| `flyer_tasks` | table | 000880_flyer.sql:26 |
| `fund_tx` | table | 000770_fund.sql:5 |
| `guide_content` | table | 001070_guide_private.sql:5 |
| `guide_progress` | table | 001060_guide.sql:4 |
| `hot_bonuses` | table | 000740_star_suggest_hot.sql:91 |
| `hrm_tokens` | table | 001240_hrm_bookmarklet.sql:5 |
| `item_adjustments` | table | 000820_cumulative.sql:19 |
| `item_measures` | table | 000820_cumulative.sql:7 |
| `items` | table | 000100_core.sql:26 |
| `job_folders` | table | 000940_jobs.sql:68 |
| `job_nudges` | table | 001010_recurring.sql:40 |
| `job_receipts` | table | 001260_job_receipt.sql:9 |
| `job_templates` | table | 001010_recurring.sql:22 |
| `job_types` | table | 000940_jobs.sql:22 |
| `jobs` | table | 000940_jobs.sql:35 |
| `locked_dates` | table | 000100_core.sql:86 |
| `media_reports` | table | 000840_report_todo_media.sql:7 |
| `monthly_targets` | table | 000700_scoring.sql:32 |
| `mplan_cfg` | table | 001720_mplan_cal.sql:2 |
| `mplan_done` | table | 001710_mplan.sql:31 |
| `mplan_item` | table | 001710_mplan.sql:3 |
| `mplan_sent` | table | 001710_mplan.sql:47 |
| `mplan_vtb` | table | 001710_mplan.sql:39 |
| `mtk_area` | table | 001650_mtk.sql:3 |
| `mtk_area_extra` | table | 001750_mtk_field.sql:5 |
| `mtk_cfg` | table | 001760_mtk_check.sql:11 |
| `mtk_log` | table | 001650_mtk.sql:9 |
| `mtk_survey` | table | 001700_mtk_map.sql:7 |
| `mtk_week` | table | 001650_mtk.sql:23 |
| `mtk_zone` | table | 001700_mtk_map.sql:3 |
| `mtk_zone_check` | table | 001770_mtk_full.sql:2 |
| `notify_log` | table | 000100_core.sql:114 |
| `pg_reports` | table | 000910_pg_reports.sql:13 |
| `pg_schedule` | table | 001120_pg_week.sql:8 |
| `popup_items` | table | 001940_popup_items.sql:4 |
| `private_settings` | table | 000100_core.sql:80 |
| `push_log` | table | 001020_push_track.sql:8 |
| `push_subs` | table | 000940_jobs.sql:86 |
| `ql_files` | table | 001340_ql_work.sql:17 |
| `ql_links` | table | 001340_ql_work.sql:6 |
| `ql_posts` | table | 001370_ql_posts.sql:6 |
| `rank_rewards` | table | 000870_rank_reward.sql:8 |
| `ratings` | table | 000700_scoring.sql:42 |
| `revenue_entries` | table | 000700_scoring.sql:18 |
| `roadshow` | table | 000600_modules.sql:59 |
| `score_log` | table | 000700_scoring.sql:70 |
| `settings` | table | 000100_core.sql:72 |
| `shift_overrides` | table | 001640_shift_fix.sql:7 |
| `shift_plans` | table | 001090_xepca.sql:6 |
| `shifts` | table | 000940_jobs.sql:75 |
| `staff` | table | 000100_core.sql:13 |
| `staff_avatars` | table | 001140_avatars.sql:4 |
| `staff_targets` | table | 000600_modules.sql:6 |
| `star_adjustments` | table | 000700_scoring.sql:7 |
| `store_contest` | table | 000100_core.sql:92 |
| `store_contest_snapshots` | table | 000100_core.sql:107 |
| `super_fanpage_ai` | table | 001500_super351.sql:2 |
| `system_health` | table | 001040_watchdog.sql:5 |
| `task_acks` | table | 000780_tasks.sql:25 |
| `tasks` | table | 000780_tasks.sql:6 |
| `tg_chats` | table | 001180_tgbot.sql:5 |
| `tg_memory` | table | 001190_tgbot_memory.sql:4 |
| `tg_pending` | table | 001180_tgbot.sql:11 |
| `tickers` | table | 001150_info_ticker_rs.sql:92 |
| `tiktok_submissions` | table | 000600_modules.sql:17 |
| `top1_reports` | table | 001200_top1.sql:5 |
| `v3_line_command_guard` | table | 20261115001550_v3_line_command_guard.sql:1 |
| `v3_line_group_candidates` | table | 20261115001540_v3_line_group_picker.sql:1 |
| `v3_line_messages` | table | 20261115001520_v3_line_digest.sql:1 |
| `v3_tool_catalog` | table | 20261115001510_v3_tool_catalog.sql:1 |
| `violations` | table | 000700_scoring.sql:57 |
| `staff_stars` | view | 000700_scoring.sql:129 |

## 9. Mẫu yêu cầu sửa (nhanh và ít token nhất)
```
Sửa <mã>: <hiện tại đang thế nào> → <muốn thế nào>
Ví dụ: <số liệu/ảnh chụp nếu có>
```
- Mỗi lần gửi **1 nhóm việc liên quan**. Nhiều việc nhỏ cùng mục thì gom vào 1 tin, việc khác hẳn nhau thì mở **cuộc trò chuyện mới**: phiên ngắn đọc ít ngữ cảnh hơn nên rẻ và nhanh hơn.
- Ghi rõ mã (B3, C10…) để Claude mở đúng file, khỏi dò cả tool.
- Lỗi trên web: chụp màn hình + nói đang đăng nhập vai trò nào, trang nào.
- Đổi con số (trọng số, ngưỡng, giờ chốt…) thì tự vào **Quản lý → Cài đặt**, không cần sửa code.
