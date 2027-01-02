# Bảng tra chức năng (tự tạo bằng `node docs/tool-index.mjs`, đừng sửa tay)

Web: https://dohung712.github.io/baocao/v2/ · `js/` = `v2/js/`, `pages/` = `v2/js/pages/`
Lấy đúng 1 mã, không đọc cả file: `grep -n "^| D11 |" docs/tool/*.md` · Hàm SQL: `grep "\`tên_hàm\`" docs/sql-index.md`
Chưa biết mã: `grep -i "từ khoá" TOOL.md`. Luật tính, cài đặt, kỹ thuật: `docs/luat-cai-dat.md`.

## docs/tool/ai-telegram.md: Trợ lý AI, Cố vấn, Duyệt, thông báo, Telegram
D175 · 💬 Tin tự động vào nhóm LINE, bớt tin Telegram · _shared/line.ts, _shared/linejob.ts
D12c · 🔔 Thông báo đẩy · sw.js, js/push.js
D27 · 💬 Bot Telegram nhắc việc
D27b · Bot biết học
D38 · Sửa bot Telegram tạo việc
D40 · 🤖 Trợ lý AI · pages/ai.js, _shared/photoai.ts
D44 · 🗂️ Công việc của QL · pages/qlwork.js, c.html
D50 · 🔔 Hộp thông báo · js/notif.js, sw.js
D14 · 🤖 Trợ lý vận hành + 📥 Duyệt · notify/agent.ts, notify/jobs.ts
D112 · 🔕 Bớt tin Telegram nhắc việc sắp tới hạn · functions/notify/index.ts
D113 · 🧠 AI hỏi đáp thấy Kế hoạch của QL · functions/_shared/mplan.ts, functions/assistant/index.ts
D115 · 🔕 Nhắc gọn cho NV + ☀️🌙 tin tóm tắt QL + 🔔 Nên nhắc ai · notify/jobs.ts, notify/agent.ts
D14b · 📥 Duyệt = nơi duy nhất + 🛠️ bộ canh · pages/duyet.js, app.js
D15 · 🧠 Cố vấn AI cho Giám đốc · _shared/advisor.ts, advisor/index.ts
D15b · Lịch QL chốt 24/11 → giờ Cố vấn · _shared/advisor.ts, advisor/index.ts
E1 · Bật/tắt + giờ + tần suất từng đầu mục · pages/admin.js, supabase/functions/notify/index.ts
E3 · 💵 Quỹ thu chi qua Telegram · functions/notify/index.ts, functions/notify/summary2.ts
E2 · Nội dung tin · functions/notify/summary.ts, summary2.ts
E4 · 📋 Báo cáo công việc theo hạng mục · functions/notify/jobs.ts, notify/index.ts
E4b · ⏰ Nhắc công việc qua Telegram · notify/jobs.ts, notify/index.ts

## docs/tool/bao-cao.md: Báo cáo ngày, sao, số liệu BI (nhóm B)
B1 · Form báo cáo ngày · pages/report.js
B2 · Danh sách môn của NV
B15 · 📦 Báo cáo PG · pages/report-pg.js, pages/report.js
B3 · Tính sao · pages/report.js
B4 · Ô doanh thu QĐ trong ca, bắt buộc · pages/report.js
B4b · Xuất ảnh báo cáo · js/report-image.js, pages/report.js
B4c · Giao diện điện thoại 6.1–6.9"
B13 · 📣 Báo cáo truyền thông ngày · pages/report.js, pages/admin-score.js
B14 · 📌 Việc cần làm & lịch sắp tới · pages/report.js, js/report-image.js
B12 · Thưởng nóng · pages/report.js, pages/admin.js
B5 · Bán thêm ngoài thi đua · pages/report.js, pages/admin.js
B6 · Sửa / xoá báo cáo đã nộp, yêu cầu sửa và duyệt · pages/history.js, pages/admin.js
B7 · Khoá sổ ngày · pages/admin.js
B8 · BXH sao · pages/ranking.js, store.js
B9 · Lịch sử báo cáo · pages/history.js
B10 · Thi đua siêu thị · pages/store.js
B16 · Số liệu BI từ ảnh chụp · common.ts, js/bi.js
B16b · Duyệt số BI của NV trước khi nối vào bảng điểm · js/bi-approve.js, pages/store.js
B16c · Tự cập nhật số BI của NV (bỏ bước duyệt, 23/11/2026) · js/bi.js, js/bi-approve.js
B16d · Phân tích từng NV theo thẻ BI · js/staff-insight.js, js/bi.js
D157 · 📝 Báo cáo cuối ngày: tổng quan từng NV · lib-day.js, day-note.js

## docs/tool/cam-ket.md: Cam kết, vòng cam kết, trọng tâm
D30 · 🏆 Trợ Lý top 1 · _shared/top1.ts, pages/top1.js
D41 · 🎯 Vòng cam kết T2 – T5 · pages/commit.js, _shared/commit.ts
D43 · 🏁 Agent Nhắc Nhở Thi Đua · pages/race.js, _shared/race.ts
D41b · Việc nhắc QL cho vòng cam kết · commit.ts
D66 · 🗑️ Xoá / sửa vòng cam kết · pages/commit.js
D68 · Cam kết chỉ giữ môn trọng tâm · pages/commit.js
D70 · Cam kết bám sát hằng ngày · commit-card.js, pages/commit.js
D71 · Khoá sửa cam kết sau 30 phút · pages/commit.js
D77 · 📅 Cam kết theo ngày · commit-day.js, commit-status.js
D78 · 📆 Vòng cam kết vắt tháng chấm theo tháng mới · pages/commit.js, commit-status.js
D89 · ⏰ Chọn giờ khi mở vòng + hành động cam kết ở lại tới khi bá… · pages/commit.js, commit-card.js
D91 · Thôi nhắc trễ khi NV đã cam kết · _shared/commit.ts
D108 · 🚫 Tự bỏ môn khỏi danh sách trọng tâm · pages/commit.js
D109 · 📏 % cam kết tối thiểu = tiến độ về 100% · pages/commit.js
D114 · 🤖 Cam kết: tool tự chấm theo BI, bỏ thẻ 🎯 Báo cáo kết quả · pages/commit.js, commit-card.js
D126 · Trang NV mới + cam kết hằng ngày + 3 tin mỗi ca · emp.js, hn.js
D125 · 🎚️ Mức min từng NV · minset.js, goal.js

## docs/tool/chung.md: Hôm nay, đăng nhập, cài đặt, giao diện chung
H0 · 🏠 Hôm nay · pages/today.js, js/jobs-common.js
H1 · 🏠 Hôm nay sắp theo 4 mục, làm cho điện thoại · pages/today.js, js/score-detail.js
H1b · 📊 Tổng quan tháng · pages/admin-home.js
H1 · 🏠 Tổng quan · pages/admin-home.js
H2 · Gợi ý tự hiện · js/help.js
A1 · Đăng nhập bằng mã NV / email, bắt đổi mật khẩu lần đầu · js/app.js, js/store.js
A2 · Tạo / đặt lại mật khẩu tài khoản NV · pages/admin.js
A3 · Phân quyền · pages/admin.js
F1 · Nhân sự · pages/admin.js
F1b · 👥 Nhân sự 360° · pages/admin.js, pages/me.js
F2 · Môn & sao thưởng/phạt, Nhân sao X2/X3 · pages/admin.js
F2q · ⚡ Chỉnh nhanh môn & sao theo bộ phận · pages/admin.js
F2c · Gợi ý sao theo kết quả siêu thị · pages/admin-suggest.js
F2b · Thưởng & trừ sao · js/star-rules.js, pages/admin.js
F3 · Target/sao riêng từng NV · pages/admin.js
F4 · Ẩn trang/chức năng theo vai trò. cv.nav · pages/admin.js, js/store.js
F5 · Ngưỡng chuỗi/phạt, giờ chốt, trọng số điểm, quy tắc riêng t… · pages/admin.js
F6 · Nhật ký thao tác · pages/admin.js
G1 · Trợ lý AI · pages/assistant.js, functions/assistant/index.ts
G2 · Trang luật · pages/rules.js
G3 · Giao diện chung, menu, tabbar mobile. Điện thoại · v2/index.html, js/ui.js
G5 · Gọn tool (23/11/2026, chủ quản chọn) · pages/rankhub.js, js/app.js
G4 · Sắp xếp mọi bảng · js/ui.js, pages/score.js

## docs/tool/cv-khac.md: TikTok, vệ sinh, roadshow, quỹ, biên bản
D1 · TikTok · pages/cv.js
D2 · Vệ sinh · pages/cv.js, js/photos.js
D9 · Nhắc việc NV theo lịch đăng ký · js/reminders.js, app.js
D8 · Khu vực vệ sinh theo bộ phận · pages/cv-zones.js
D4 · Roadshow · pages/cv.js
D186 · Vệ sinh: mỗi bạn 1 ngày tới 11/01, không để trống lịch · clean-gate.js, _shared/cleanauto.ts
D185 · Đăng ký roadshow tự mở mỗi thứ 7 · _shared/linejob.ts, notify/index.ts
D184 · 🏍️ Đăng ký roadshow cá nhân theo tuần · js/rs-week.js, pages/media.js
D170 · 🏷️ Lấy giá trước 9h, nhắc tới khi xong · _shared/pricejob.ts, _shared/line.ts
D169 · 🔒 Quá hạn 60 phút chưa báo cáo thì khoá chức năng khác · js/work-gate.js, _shared/cleanauto.ts
D168 · Truyền thông chia 5 tab nhỏ · cv-flyer.js, app.js
D167 · 📣 Truyền thông hằng ngày bằng ảnh · js/media-gate.js, pages/media.js
D10 · 📄 Biên bản vi phạm · pages/cv-vio.js, js/photos.js
D6 · Quỹ thu chi · pages/cv-fund.js
D33 · Roadshow không trùng + hạn sau giờ vào ca + Roadshow / tờ r… · _shared/statsai.ts, js/jobs-statsai.js
D47 · 🧹 Lịch vệ sinh tự vận hành · _shared/cleanauto.ts
D123 · 🧽 Vệ sinh cuối ngày · combo.js, _shared/rtask2.ts
D153 · 🧹 Vệ sinh: khoá khi chưa đăng ký, ảnh nộp đâu cũng ghi nhận · v2/js/clean-gate.js

## docs/tool/diem.md: Target tháng, xếp hạng điểm (nhóm C)
C1 · Dán báo cáo target tháng · js/lib-targets.js, pages/admin-score.js
C2 · Giao môn từng NV + số ngày làm việc + target DT · pages/admin-score.js
C3 · Target báo cáo ngày = DAILY_TARGET_PCT · js/star-rules.js
C4 · Môn target ngày < 1 thì không trừ sao chuỗi · pages/admin-score.js
C5 · Doanh thu QĐ lũy kế + điều chỉnh có lịch sử · pages/admin-score.js
C6 · Phục vụ · pages/admin-score.js, pages/me.js
C7 · Vi phạm · pages/admin-score.js
C8 · Cộng/trừ sao, reset sao, reset chuỗi · pages/admin-score.js
C9 · Lịch sử điều chỉnh · pages/admin-score.js
C10 · Bảng xếp hạng điểm · pages/score.js, js/score-detail.js
C12 · 📈 Cập nhật lũy kế tuần · js/cumulative.js, pages/admin-score.js
C13 · 🏆 Thưởng hạng tháng · pages/admin-score.js
C11 · Trang cá nhân · pages/me.js
D159 · Sao tự động · pages/stars.js, star-card.js
D160 · Vì sao chưa đăng ký bận được · js/busy-why.js, star-card.js

## docs/tool/giao-dien.md: Giao diện, menu, quyền, hướng dẫn, tài khoản
D18 · Phân cấp quyền + bảo mật + chụp trang + đổi giao diện · js/guard.js, js/snap.js
D19 · 📸 chụp từng mục / chụp báo cáo + 🗓️ lịch làm việc PG · js/snap.js, js/pg-week.js
D20 · 🙈 Ẩn chức năng kiểu mới · js/hidemode.js, js/store.js
D21 · 🙂 Avatar NV + tiêu đề mục đậm hơn · js/avatar.js
D29 · Giao diện mới, ưu tiên điện thoại · index.html, js/moi.js
D45 · 🔎 Tìm kiếm toàn tool · v2/js/search.js
D55 · Tăng tốc · app.js, js/app.js
D56 · 💤 Tài khoản không hoạt động · js/inactive.js, _shared/inactive.ts
D57 · Mở tool nhanh · sw.js, app.js
D67 · Sửa lỗi trang Của tôi · pages/me.js
D69 · Giao diện nhân viên mới "Ca của tôi" · pages/emp.js, app.js
D72 · Xem như = đúng quyền + 5 giao diện · viewas.js, theme.js
D73 · Hiệu ứng động theo giao diện · js/fx.js
D74 · Giao diện Quản lý / Chủ quản “Bàn điều hành” · js/pages/home.js, js/pages/all.js
D93 · Lịch học KTSP ĐT-PK T12/2026 → chữ chạy
D94 · V3 trang Quản lý dùng chung giao diện v2 · v3/index.html, v3/js/app.js
D95 · Gom trang QL bước 1: 🏠 Hôm nay · v3/js/pages/qlhome.js, qlday.js
D96 · Gộp v3 vào v2 — chỉ còn 1 link /baocao/v2/ · viewas.js, v3/js/pages/qlhome.js
D97 · 🏠 Hôm nay QL: mục tiêu ngày + tab CV Quản lý · v3/js/pages/qlhome.js, v2/js/app.js
D124 · Trang Hôm nay QL theo 20/80 + menu 5 tab · rankhub.js, qlday.js
D154 · 🔒 Khoá / Mở lại nhân viên · js/staff-lock.js
D16 · 📖 Hướng dẫn sống · v2/huongdan.html, huongdan.html
D16b · 🔒 Hướng dẫn chỉ xem khi đăng nhập, theo vai trò · v2/huongdan.html, pages/guide.js
D163 · Các tab số liệu theo giao diện Sức khỏe · app.js, feed.js
D183 · Bảng công cụ ở đầu trang

## docs/tool/lich-ca.md: Lịch ca, xếp ca, bận / OFF, đổi ca
D3b · Khoá đăng ký bận/OFF · pages/cv.js
D3 · Lịch bận/OFF + kiểm tra HRM · pages/cv.js, js/lib-hrm.js
D12b · 🗓️ Lịch ca · pages/jobs.js, js/lib-shift.js
D12d · Lịch ca ↔ Lịch bận (23/11/2026, theo bảng HRM thực tế) · js/lib-shift.js, _shared/shift.ts
D31 · Ca cả nhóm cho NV + chức năng nhanh · team-shift.js, moi.js
D32 · Dời lịch phải QL duyệt + đúng vai trò · agent.ts, help.js
D34 · 🚀 Sắp ca lên HRM 1 nút + dấu trang ⚡ · v2/hrm-nhapca.js
D35 · Xếp ca không dư người + rule dạng danh sách · lib-xepca.js
D36 · Công bằng ngày làm sáng + ca gãy · lib-xepca.js, tasks/xepca-rules.ts
D37 · Xếp ca học theo lịch cũ + OFF có điều kiện BCNB / top · lib-xepca-learn.js, lib-xepca.js
D65 · 🗓️ Hạn đăng ký bận / OFF: 22:00 thứ 5 · cv-busy.js, cv.js
D76 · Sửa ca / đổi ca · js/shift-fix.js, js/pg-week.js
D117 · 🗓️ Ca làm việc — 1 tab cho QL · v2/js/app.js, cv.js
D119 · Rule ca mới · pages/cv-busy.js, pages/cv.js
D120 · Xếp ca đều theo loại ngày · lib-xepca.js, pages/jobs-xepca.js
D121 · Xếp ca: OFF = ngày sáng + xếp lại nguyên ngày · lib-xepca.js, pages/jobs-xepca.js
D131 · Duyệt bận / OFF khi siêu thị dưới đích + cam kết đầu ca bắt… · js/commit-image.js, report.js
D171 · Xếp ca: không quay lại chỉ để làm Ca 6 · lib-xepca.js
D172 · Xếp ca: không làm lẻ Ca 1 rồi nghỉ
D173 · Rule xếp ca chốt qua 8 câu hỏi
D174 · ⚡ Nhập ca HRM tự kiểm tra, tự chạy tiếp · v2/hrm-nhapca.js
D17 · 🤖 Xếp ca tự động · v2/js/pages/jobs-xepca.js, v2/js/lib-xepca.js
D17c · 📝 Rule xếp ca bằng chữ · tasks/xepca-rules.ts

## docs/tool/popup-google.md: In Popup, Đánh giá Google
D118 · 🏷️ In Popup giá TGDĐ / ĐMX · v2/inpopup.html, emp.js
D150 · Đánh giá Google: tin Telegram mỗi tối cho quản lý · _shared/greview-tg.ts
D140 · 🏷️ In Popup: 6 kiểu popup
D142 · Đánh giá Google: thêm nhân viên TGDĐ
D143 · 🏷️ In Pop Up: ✍️ Tự gõ · v2/inpopup.html
D138 · Đánh giá Google: chỉ dùng số kiểm được · g/index.html, greview-print.js
D137 · Đánh giá Google Topzone · v2/js/greview.js
D156 · Duyệt khách đánh giá Google bằng nút Telegram · _shared/greview-tg.ts, tgbot/index.ts
D155 · Ghi tên khách đánh giá Google trong báo cáo cuối ngày · pages/report.js, greview.js

## docs/tool/so-lieu.md: Số liệu BI, thi đua, Sức khỏe, 5 ảnh
D48 · ⭐ Bot sao + thưởng nóng mới · pages/report.js, _shared/starbot.ts
D49 · Môn thi đua tháng 12
D52 · 📦 Thống kê PG · pages/history.js, pages/report-pg.js
D53 · 📊 Cập nhật số hôm nay · js/bi-quick.js, js/bi.js
D58 · Đọc ảnh BI hết lượt AI · _shared/common.ts, _shared/bi.ts
D59 · Số BI đúng từ gốc · _shared/bi.ts
D60 · NV chưa có số · _shared/bi.ts, _shared/race.ts
D62 · ➗ Chia target thi đua
D63 · 🔎 Sửa đọc số BI · _shared/bi.ts, bi.js
D64 · 0️⃣ Môn chưa bán = 0% cũng bị cảnh báo · ui.js, pages/commit.js
D162 · Còn thiếu và cần bán / ngày chỉ theo đích · js/bi.js, pages/today.js
D75 · Mục tiêu chung siêu thị trên 100% · js/goal.js
D90 · Thi đua siêu thị: bấm 1 môn → xem NV nào bán · pages/store.js, pages/staff-track.js
D101 · 📊 Số liệu — bước 3: BI là nguồn số chính thức · v2/js/pages/hub.js, work.js
D103 · 🎯 Đích tháng 130% + % chỉ tiêu ngày · v3/js/pages/qlhome.js
D110 · 📸 Agent Số liệu trực tiếp · js/bi-live.js, js/bi-brief.js
D111 · 🩺 Sức khoẻ AI · pages/ai.js, functions/_shared/common.ts
D127 · Antigravity đọc ảnh BI + bản tin Gmail sáng · _shared/biside.ts, _shared/morning.ts
D129 · Sức khỏe: giao diện số liệu mới · pages/health.js
D130 · Thi đua dạng thanh + trang đầy đủ của 1 nhân viên · js/mon-bars.js, js/staff-full.js
D176 · Số môn phải đạt đặt theo tháng · week-lib.js, goal.js
D177 · Mục tiêu ngày theo đích tháng · week-lib.js, goal.js
D132 · Mốc thứ 2 + tự xuất 5 ảnh vào Dropbox · week-lib.js, v2/js/week.js
D133 · Đọc ảnh BI nhanh hơn · biside.ts
D134 · Nút Tải 5 ảnh ở Sức khỏe · pages/health.js, v2/js/day-pics.js
D135 · 5 ảnh sáng tự gửi Telegram · _shared/pics-tg.ts
D152 · 📱 Gõ lưng iPhone gửi ảnh BI · v2/js/bi-phone.js, _shared/phone-lib.ts
D165 · Doanh thu theo tháng · v2/js/pages/months.js, v2/js/lib-months.js
D158 · Sức khỏe: phần 7 ngày thành Theo dõi · app.js, v2/js/streak.js
D151 · Sức khỏe: phần 7 ngày, đổi tên "Mốc thứ 2" thành MỤC TIÊU · v2/js/streak.js, v2/js/streak-lib.js
D128 · Sức khỏe: 1 trang cho Doanh thu + Thi đua + Xếp hạng · pages/health.js, emp.js

## docs/tool/tieng-anh.md: Tiếng Anh Topzone
D161 · Tiếng Anh: nhân viên TGDĐ học tự nguyện · pages/english.js
D148 · Tiếng Anh: học trước được ghi nhận
D147 · Tiếng Anh: máy nghe đúng giọng nhân viên trên iPhone · js/nghe.js, js/nghe-worker.js
D146 · Tiếng Anh: quản lý học và thử, không tính quy định phạt · en-rule.js
D145 · Tiếng Anh: đọc đúng mà báo 0% · js/en-audio.js, lib-english.js
D144 · Tiếng Anh: nhớ câu, nói đúng, biết nhân viên có nắm bài · pages/english.js, lib-english.js
D141 · Tab Tiếng Anh riêng, NV xem tiến độ và kết quả · app.js, en-rule.js
D139 · Tiếng Anh cho Topzone · pages/english.js, js/en-lessons.js

## docs/tool/to-roi-khao-sat.md: Tờ rơi, truyền thông MTK, khảo sát
D11 · 📄 Phát tờ rơi · js/reminders.js, pages/cv-flyer.js
D79 · 📣 Truyền thông / kế hoạch MTK theo cụm dân cư · v2/js/pages/cv-mtk.js, v2/js/lib-mtk.js
D80 · 🗺️ Truyền thông khớp file kế hoạch
D81 · 🎯 Kế hoạch triển khai · v2/js/pages/plan.js, v2/js/lib-plan.js
D82 · 📥 Nhập việc + 🔔 Google Calendar · v2/js/pages/plan-in.js, v2/js/lib-planin.js
D83 · 📝 Khảo sát thực tế · pages/cv-mtk.js, lib-mtk.js
D84 · 🗺️ Trang khảo sát riêng · v2/khaosat.html, khaosat.html
D85 · Khảo sát: đủ tuyến + chợ / KCN · js/pages/ks.js, js/lib-ks.js
D86 · Địa điểm của khu theo từng nơi · js/pages/ks.js
D87 · Nạp 285 tuyến từ file nội bộ
D88 · Bản đồ + thứ tự đi khảo sát · v2/js/pages/ks.js
D166 · 📄 Tờ rơi theo khu + khách hàng + hiệu quả · pages/cv-flyer.js, pages/fl-common.js

## docs/tool/viec-anh.md: Ảnh nộp việc, Drive, kho ảnh
D13d · Ảnh nghi không phải chụp màn hình → NV cam kết, QL kiểm tra · js/jobs-common.js, pages/duyet.js
D28 · Ảnh chụp màn hình: nhận đúng kiểu iPhone + AI tự duyệt · notify/agent.ts, _shared/shotai.ts
D102 · 📷 Úp ảnh việc — dự phòng khi Google Drive lỗi · supabase/functions/tasks/index.ts, _shared/photoai.ts
D104 · 📥 Tải về & dọn ảnh · v2/js/jobs-export.js
D107 · Hết lỗi "Apps Script còn bản cũ" khi nộp ảnh · _shared/drive.ts
D106 · Ảnh dự phòng Supabase tự về Drive · _shared/sbback.ts, notify/jobs.ts
D105 · Kho ảnh riêng (Gmail khác) · _shared/drive.ts

## docs/tool/viec.md: Giao việc, việc lặp, nhắc việc, thống kê việc
D7 · Việc · js/lib-office.js, supabase/functions/tasks/prompt.ts
D5 · Thống kê CV theo NV · pages/cv.js
D12 · 📋 Bảng việc — giao việc & nộp ảnh · pages/jobs.js, js/jobs-common.js
D13 · 🔁 Việc lặp lại từ trang tính · _shared/rtask.ts, notify/jobs.ts
D13b · 📲 Theo dõi thông báo · _shared/webpush.ts, notify/jobs.ts
D13c · Mẫu báo cáo NV dễ đọc · _shared/rtask.ts, js/jobs-common.js
D22 · Giao việc → báo ngay · push/index.ts, pages/jobs.js
D23 · Nhắc việc sắp theo giờ + việc thông báo + chữ chạy + Roadsh… · js/ticker.js, pages/today.js
D24 · 🔁 Việc lặp lại mẫu mới · _shared/rtask2.ts
D25 · 📈 Thống kê bấm số xem danh sách + 🔎 tìm nhanh + 🤖 AI nhận x… · js/jobs-drill.js
D26 · Hạng mục + tab Việc theo nhân viên · _shared/rtask2.ts
D39 · Biết chắc việc đã tới tay NV · _shared/receipt.ts
D42 · 📋 Giao việc cho QL — 3 nhóm + 📊 Theo dõi · pages/jobs.js, v2/js/jobs-track.js
D46 · 📥 Dán nhanh · 💵 Quỹ nhập nhanh · gộp CV vào Giao việc · v2/js/quick.js
D51 · PG giao việc theo giờ đăng ký riêng · notify/jobs.ts
D61 · 🆓 QL miễn việc · js/jobs-common.js, pages/duyet.js
D92 · Thống kê đơn giản theo NV ở 📋 Theo dõi · pages/commit.js
D98 · ⏰ Việc trễ chưa nộp: tự báo lần 2 → tự lập biên bản · v2/js/pages/duyet.js
D99 · Gộp CV Quản lý + Kế hoạch triển khai thành 1 tab 🗂️ CV Quản… · qlcv.js, v2/js/pages/plan.js
D100 · 📋 Việc & Kế hoạch — bước 2 sắp xếp menu QL · v2/js/pages/work.js, v2/js/app.js
D116 · 🔔 Nên nhắc ai + 📊 Bảng việc NV (ảnh gửi LINE) · job-board.js, v3/js/pages/qlhome.js
D122 · Gom việc NV thành thẻ + ảnh tổng kết 22:00 · rtask2.ts, combo.js
D136 · Việc hôm nay lên đầu trang NV + mục Việc trễ cho QL · pages/emp.js, v2/js/jobs-late.js
D149 · Sửa lỗi nhân viên không thấy việc, không thấy việc trễ · v2/js/emp-work.js, v2/js/feed.js
D178 · Truyền thông và live TikTok bắt buộc, ảnh sai không nộp được · rtask2.ts, race.ts
D179 · 4 nút hay dùng đầu trang Việc hôm nay của NV · pages/emp.js, icons.js
D180 · Mở tool nhanh hơn · index.html, pages/emp.js
D181 · Giao việc chỉ ghi khi có thay đổi
D182 · Mỗi việc chỉ ghi 1 lần mỗi lượt giao
