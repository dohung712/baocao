// Gợi ý tự hiện: rê chuột lên một mục đủ lâu (mặc định 15 giây, cài đặt HELP_DELAY_S) hoặc nhấn giữ 0,8 giây trên điện thoại
// → hiện bong bóng giải thích mục đó. Mỗi người tự tắt/bật được (lưu trên máy).
import { esc, toast } from "./ui.js";
import { setting, isManager } from "./store.js";

// [selector, tiêu đề, nội dung, chỉ quản lý?] — selector khớp phần tử gần nhất (closest)
const H = [
  ["#md .md-all", "Truyền thông hôm nay", "5 mục cần đủ mỗi ngày. Quá giờ vẫn nộp được và ghi trễ, nhưng người phụ trách phải nộp đủ mới dùng được chức năng khác. Roadshow chưa đủ 4 bạn thì bạn đi ca chưa chạy phải chọn lịch chạy bù; hôm làm dưới 7,6 tiếng chỉ chọn được giờ ngoài ca. Roadshow: chụp ảnh lúc đi, chạy xong nộp ảnh quãng đường, km, phút."],
  [".hn-goals", "Hôm nay cần bán", "Dự kiến từ đích trở lên: bằng đích tháng ÷ số ngày của tháng, không giảm thấp hơn. Dự kiến dưới đích: phần còn thiếu ÷ số ngày còn lại, tối đa 200% target ngày. Đích = target BI × mức % của tháng. Vạch đậm trên thanh = mức cần có tới hết ngày có số BI. Đổi đích: nút + đầu trang → Tất cả công cụ → Mục tiêu siêu thị.", true],
  [".hn-set", "Mức min của nhân viên", "Mức tối thiểu mỗi bạn phải đạt trong tháng, tính theo % target BI. Mức chung dùng cho người để trống; chưa đặt gì thì theo đích của siêu thị. Số bên cạnh ô = cần bán mỗi ngày theo mức đó. Chuyển sang tháng sau để đặt trước.", true],
  ['[data-k="mon"]', "Môn thi đua cần chạy", "Giữ: đang dự kiến từ 100% nhưng hôm nay không bán đủ số này thì sáng mai rớt dưới 100%. Kéo lên: dự kiến 70–99%, số bên phải là cần bán mỗi ngày để cuối tháng đủ 100%. Môn khác để sau.", true],
  ['[data-k="staff"]', "Nhân viên dưới mức min", "Mức min = đích của siêu thị khi bạn chưa đặt riêng. Xếp người thấp nhất trước, số bên phải là cần bán mỗi ngày để về min.", true],
  ["#cbBox", "🧽 Vệ sinh cuối ngày", "Ca cuối: tick rõ từng mục (quét lau sàn, đổ rác, dọn quầy, hàng chuyển kho gọn) rồi chụp ảnh đã báo cáo LINE, bấm 📤 Gửi. 1 bạn nộp là xong cho cả ca. Sau 22:00 người nộp bị trừ 200⭐ (lần sau trong tháng thêm 50⭐ mỗi lần); hết ngày không ai nộp thì cả ca bị trừ."],
  ["#qlShot", "🖼️ Ảnh tổng kết ngày", "22:00 mỗi ngày tool tự tạo 1 ảnh cho mỗi siêu thị (TGDĐ, Topzone; chỉ NV + PG): việc theo thẻ (Xong / Thiếu + dòng thiếu màu đỏ), tiến độ cam kết 3 màu, xếp hạng điểm thi đua tháng có lên / xuống so với hôm qua. Ảnh gửi Telegram cho QL; bấm 📤 để chia sẻ sang LINE. NV thấy ảnh siêu thị mình ở trang Ca."],
  ["#rpCombo", "🌙 Cuối ca trong báo cáo", "Ca cuối ngày: bước 1 của 📝 Báo cáo là checklist thẻ 🌙 Cuối ca (chấm công, nộp tiền giữ, 8NTTT, hàng hóa Không phát sinh / Có + ảnh). Bấm Gửi 1 lần là nộp cả checklist và báo cáo; ô 📣 truyền thông tự điền từ thẻ Truyền thông."],
  ["#xcFairK", "⚖️ Công bằng sáng / tối / đúp", "Tool chia đều số ngày ☀️ sáng, 🌙 tối, đúp (🔁 dài + ✂️ gãy) cho các NV, hạn chế 2 ngày liền cùng loại và tối 22h → Ca 1 hôm sau. Ô viền cam trên lịch = còn vi phạm (rê chuột xem lý do); xem bảng 📊 Thống kê từng NV dưới lịch.", true],
  ["#xpGo", "🚀 Lưu & chạy ca lên HRM", "Sửa ô xong (ô ✏️ viền cam = NV chưa thấy) thì bấm nút này: tool lưu file vào Drive, cập nhật lịch ca cho NV rồi mở HRM để nhập ca. Chưa bấm thì NV vẫn thấy lịch cũ.", true],
  ["#qlRemind", "🔔 Nên nhắc ai", "Tool tự xếp NV cần nhắc (quá hạn, bỏ lỡ, nộp trễ, cam kết chưa làm / còn xa). Bấm 🔔 Nhắc để gửi thông báo đúng lý do tới điện thoại NV. 📊 Bảng việc NV: ai xong / chưa xong từng hạng mục, bấm 📸 gửi ảnh vào LINE.", true],
  ["#cfLean", "🔕 Nhắc gọn", "Bật thì NV bớt thông báo thừa: việc lặp lại không báo việc mới, nhắc trước hạn 1 lần, ai quen làm đúng hạn thì không nhắc trước, quá hạn nhắc lại 1 lần rồi tool báo QL. Ô bên dưới: tin tóm tắt sáng / cuối ngày cho QL kèm 🔔 nên nhắc ai.", true],
["#cmDl", "⏰ Hạn cam kết", "Chọn giờ NV phải cam kết (trong ngày cam kết) và giờ báo cáo kết quả (ngày báo cáo) trước khi bấm Mở vòng. Mỗi môn NV bắt buộc chọn ít nhất 1 hành động; hành động chưa làm vẫn hiện cho tới khi NV báo cáo, bạn miễn, hoặc BI đạt cam kết.", true],
  ["[data-lv=phone]", "📱 Gõ lưng iPhone", "Cài 1 lần: đang mở số trong DMXWork, gõ vào lưng iPhone là ảnh tự gửi vào tool, có thông báo số vừa đọc. Bấm nút này để lấy mã và xem từng bước."],
  ["#lvCard", "📸 Agent Số liệu trực tiếp", "Chụp màn hình BI (Doanh thu, Thi đua, Thẻ NV) rồi bấm 📤 Úp ảnh: AI đọc ngay, bản tin bên dưới tự cập nhật. 📋 Chép bản tin để gửi nhóm. Bản miễn phí chỉ ~20 lượt AI / mô hình / ngày: hết lượt thì ảnh được đọc lại sau ~20 phút.", true],
  ["#stTabs", "👥 Chi tiết NV", "3 mẫu: ma trận NV × môn thi đua (ai bán môn nào), phiếu 1 NV theo ngày, cam kết + hành động. Cả siêu thị cùng xem.", true],
  ["#cdDate", "📅 Cam kết theo ngày", "Chọn ngày để xem NV nào đã xong, gần xong, chưa xong, chưa cam kết. Bấm ô trong bảng tuần để nhảy sang ngày đó, bấm nhãn trạng thái để lọc.", true],
["#rcGo", "🏁 Agent Thi Đua", "Chọn kỳ (từ ngày → đến ngày) rồi bấm Phân tích: so số đầu kỳ / cuối kỳ từng môn, cam kết và các hành động phải báo cáo trên LINE + nộp ảnh chụp màn hình vào thẻ việc."],
["[data-pics]", "Tải ảnh", "Nút đầu trang tải tất cả ảnh của hôm nay về máy bạn đang dùng: Doanh thu, Thi đua từng siêu thị, Nhân viên và xếp hạng, MỤC TIÊU, Đánh giá Google (nếu đang bật) và 3 ảnh Theo dõi. Nút Tải ảnh cạnh tên từng phần chỉ tải ảnh của phần đó. Ảnh Theo dõi lấy đúng số ngày bạn đang chọn. Lần đầu trình duyệt hỏi tải nhiều tệp thì bấm Cho phép. Trên iPhone chọn Lưu hình ảnh.", true],
[".mt", "Doanh thu theo tháng", "Cột = doanh thu quy đổi của tháng, vạch ngang = target. Cột xám = tháng cũ không có target nên không tính % đạt. Cột nhạt = tháng chưa hết, chưa xếp loại và không cộng vào số cả năm. Chạm 1 tháng để xem đủ số và mức tăng. Dự kiến = bán đều như từ đầu tháng. Ước target = doanh thu cùng kỳ × mức công ty hay giao ở các tháng cùng loại gần nhất, chỉ để chuẩn bị trước, target thật vẫn theo công ty giao. Bấm Nhập số để thêm tháng mới hoặc sửa số cũ. Nhân viên không xem được trang này.", true],
["#hl-rk", "Xếp hạng", "Xanh = vượt trội (từ mức min, mặc định theo đích siêu thị), vàng = trung bình (từ 100%), đỏ = cảnh báo (dưới 100%). Doanh thu: xếp theo % target dự kiến cuối tháng. Thi đua: số môn dự kiến từ 100% / tổng số môn trên thẻ BI; bằng nhau thì bạn gần đủ hơn đứng trên. Top và Bottom mỗi bên tối đa 3 bạn."],
["#hl-con", "Thi đua", "Giữ: đang dự kiến từ 100%, hôm nay không bán đủ là mai rớt. Kéo lên: dự kiến 70–99%. Số 5/12 = 5 môn dự kiến từ 100% trong 12 môn."],
[".dc", "Cam kết hôm nay", "Tool đề xuất số cần bán và môn cần đẩy theo mức min của bạn. Bấm + nếu làm được hơn, rồi bấm Nhận cam kết trong 30 phút đầu ca và gửi ảnh lên nhóm LINE. Chưa nhận thì chưa hoàn tất được việc khác. Đã nhận thì chỉ tăng được, không giảm. Cuối ngày báo cáo % hoàn thành và hành động đã làm. Doanh thu cam kết bằng mục tiêu ngày của bạn; môn gồm cả môn siêu thị cần để kịp MỤC TIÊU sáng thứ 2. Môn bạn chưa ra số lâu nhất được xếp lên đầu."],
["#hl-d7", "Theo dõi", "Chọn 7, 10, 15 ngày hoặc từ đầu tháng, không tính hôm nay. Doanh thu: ô xanh = ngày bán từ mức min trở lên. Thi đua: xanh đậm = vượt số (bán trong ngày từ mức min chia đều cả tháng), xanh nhạt = có số, hồng = không ra số, gạch ngang = OFF. Xem theo nhân viên hoặc theo môn. Bấm tên bạn hay tên môn để xem đủ chỉ số. Quản lý bấm Nhắc ở từng bạn hoặc từng môn; sau đó dòng của môn ghi rõ nhắc ngày nào, đã ra số chưa."],
  [".ev", "Việc hôm nay", "Chạm 4 ô để tới đúng phần: Đang trễ, Cần làm, Đã xong, Sắp tới. Chạm từng thẻ để nộp, thẻ có khoá thì ghi rõ giờ mở. Cuối khung là việc nộp trễ và bỏ lỡ 7 ngày qua. Muốn chắc là mới nhất thì chạm dòng Cập nhật ở góc phải."],
  [".en-job", "Tiếng Anh hôm nay", "Mỗi ngày làm việc 1 bài, khoảng 12 phút, xong trước 23:00. Học trước được, tối đa 3 bài một ngày, tới ngày khỏi học lại. Quên lần 1 học bù, lần 2 khoá đăng ký bận / OFF 1 tuần, lần 3 khoá 2 tuần, lần 4 quản lý xét cho OFF ca."],
  [".en-free", "Tự học, không bắt buộc", "Tool lưu điểm và tiến độ của bạn như nhân viên. Không có hạn 23:00, không tính quên, không khoá đăng ký bận. Học xong bài này là có ngay bài sau. Muốn thử bài khác thì vào Tiến độ, chạm vào số bài."],
  [".en-prog", "Tiến độ và kết quả", "Mỗi ô là 1 bài: xanh là xong đúng hạn, vàng là đã học bù, viền đỏ là còn nợ, viền xanh là bài hôm nay. Bên dưới là điểm, ngày học và số phút của từng bài. Học lại bài cũ thì tool giữ điểm cao nhất."],
  [".en-play [data-x=mic]", "Bấm rồi nói", "Máy hỏi dùng micro thì bấm Cho phép. Đợi chữ Đang nghe rồi đọc cả câu, đọc hết câu là máy tự dừng và chấm. Chỗ ồn mà máy chưa dừng thì chạm nút lần nữa. Máy chấm ngay trên điện thoại, không gửi tiếng nói đi đâu."],
  [".en-track", "Theo dõi Tiếng Anh", "Bấm tên để xem bạn đó nói đúng bao nhiêu, nhớ mấy câu cũ, câu nào còn yếu và từng ngày học. Bạn nào quên vì lý do chính đáng thì bấm Miễn, tool đếm lại cả tuần và mở khoá. Quên từ 4 lần trong tuần thì vào Duyệt chọn ngày cho OFF ca.", true],
  [".en-recall", "Ôn câu cũ", "Nhìn tiếng Việt rồi tự nói tiếng Anh. Nhớ thì 3 ngày sau hỏi lại, rồi 7 ngày. Quên thì mai hỏi lại. Chỗ ồn hoặc máy nghe sai thì xếp chữ thay, không bị tính là quên."],
  [".en-skill", "Nói và nhớ", "Nói đúng là số từ máy nhận ra, lấy lần tốt hơn trong 2 lần đọc đầu của mỗi câu. Máy nghe thành câu khác hẳn thì không chấm. Bấm Luyện để tập lại đúng các câu còn yếu."],
  [".en-wk", "Kiểm tra miệng mỗi tuần", "Bấm tên 1 bạn, tool đưa 5 tình huống trong các bài bạn đó đã học. Bạn đóng vai khách rồi bấm Đạt hoặc Chưa đạt. Câu chưa đạt tool hỏi lại bạn đó từ ngày mai.", true],
  ["#enQ", "Tra câu nhanh", "Đang đứng với khách thì gõ tiếng Việt không dấu cũng được, chạm câu tiếng Anh để máy đọc."],
  ['[data-k="greview"]', "Đánh giá Google Topzone", "Mỗi sáng mở map xem tổng số đánh giá rồi nhập vào đây. Cần mỗi ngày = còn thiếu ÷ số ngày còn lại, dự kiến tính theo nhịp 7 ngày gần nhất. Khách mở mã là máy đếm, mỗi máy khách tính 1 lần trong 30 ngày; mở mã chưa phải là đã đánh giá. Đã duyệt là đánh giá nhân viên khai và bạn đã tìm thấy đúng tên trên map. Số chưa rõ của ai = map tăng trừ số đã duyệt. Dùng để đối chiếu, không giao chỉ tiêu, không thưởng theo số đánh giá vì Google cấm. Duyệt nhanh trong Telegram: nhắn bot /duyet rồi bấm nút. 22:30 mỗi tối tool gửi Telegram riêng cho bạn, kèm nội dung từng đánh giá mới.", true],
  [".why", "Giải trình môn đỏ", "Môn từ 3 ngày báo cáo liền chưa về số thì tô đỏ. Bấm chọn lý do rồi ghi tiếp mai làm gì. Nhập đủ target hôm nay là môn đó hết đỏ. Môn không trừ sao thì không bắt buộc giải trình."],
  [".ld", "Tìm khách hàng hôm nay", "Ghi số khách đã gọi, nhắn, gặp và số khách hẹn tới hoặc đã chốt. Hôm nay không có thì ghi 0. Phần này hiện trong ảnh báo cáo và quản lý xem được."],
  [".dy", "Báo cáo ngày của 1 bạn", "Vạch xanh là tốt, vàng là trung bình, đỏ là cần để ý. Bạn có nhiều ô đỏ nhất đứng trước. Bấm Ảnh để lấy ảnh gửi LINE, Cả tháng để xem đủ số tháng này. Doanh thu ngày là số nhân viên tự báo.", true],
  [".gr-rep", "Khách đánh giá Google hôm nay", "Ghi tên khách đúng như hiện trên Google, mỗi dòng 1 tên. Khách quét mã riêng hay mã chung của siêu thị đều ghi được. Bấm Gửi báo cáo là tên được gửi cho quản lý duyệt. Hôm nay không có khách đánh giá thì bỏ trống."],
  ["#empGreview", "Đánh giá Google của bạn", "Khách quét mã riêng của bạn là máy tự đếm, không phải bấm ghi. Khách đăng xong thì ghi tên khách hiện trên Google để quản lý mở map duyệt. Khách cũ: bấm Mở Zalo, tool chép sẵn tin, dán gửi rồi quay lại bấm Đã nhắn. Mời mọi khách, không hứa quà, không xin 5 sao."],
  [".hn-late", "Việc đang trễ", "Việc nhân viên quá hạn mà chưa nộp, nợ mấy ngày cũng tính. Không ai trễ thì hiện số nộp trễ và bỏ lỡ 7 ngày qua. Bấm để xem từng bạn và nhắc.", true],
  [".lt", "Việc trễ", "Đang trễ: vẫn còn nộp được, bấm Nhắc để gửi thông báo. Đã bỏ lỡ: quá hạn quá lâu nên đã khoá, chạm vào việc để mở lại hoặc miễn.", true],
  [".td-hero", "🏠 Hôm nay", "Vòng tròn = số việc đã nộp / việc hôm nay. Ca làm lấy từ lịch ca của tool sắp ca. Chạm vào từng thẻ việc để chụp / chọn ảnh rồi nộp — ảnh lưu vào thư mục của bạn trên Google Drive."],
[".td-push", "🔔 Thông báo trên điện thoại", "Bật để nhận việc mới, nhắc trước hạn và báo quá hạn ngay trên màn hình khoá. iPhone: thêm tool ra màn hình chính trước (Chia sẻ → Thêm vào MH chính)."],
["#jTabs [data-t=assign]", "➕ Giao việc", "Chọn hạng mục, tên việc, người làm (theo ca, chọn người hoặc cả bộ phận), giờ hạn, kiểu minh chứng và số sao trừ khi trễ / bỏ lỡ. Có thể lặp mỗi ngày đến một ngày.", true],
["#jTabs [data-t=xep]", "🤖 Xếp ca tự động", "Chọn siêu thị + tuần, bấm 🤖 Xếp tự động: tôn trọng OFF → lịch bận NV đăng ký → rule QL (số người mỗi ca, cặp trái ca, giờ tối đa). Bấm ô để sửa, ✅ Duyệt để lưu file vào Drive và cập nhật lịch ca.", true],
["#jTabs [data-t=stats]", "📈 Thống kê công việc", "Theo NV, theo ngày, theo hạng mục: số việc, đã nộp, đúng hạn, trễ, bỏ lỡ, số ảnh. Bấm tên NV để xem từng việc và ảnh, 📁 mở thư mục ảnh của NV trên Drive.", true],
  // Menu trang
  ['[data-page="report"]', "📝 Báo cáo", "Nhập thực đạt từng môn và doanh thu QĐ mỗi ngày trước giờ chốt. Gửi xong có thể lưu ảnh để gửi Zalo/Line."],
  ['[data-page="plan"]', "🎯 Kế hoạch triển khai", "Bảng việc có hạn của quản lý: ⚡ Cần làm (quá hạn, hôm nay, 3 ngày tới), theo nhóm, theo lịch, 📌 thông tin quan trọng, 📤 báo cáo copy gửi sếp. Tool nhắc quản lý qua thông báo và Telegram (07:45 · 14:00 · 20:00, trước hạn 2 giờ và khi quá hạn). 📥 Nhập việc: dán tin nhắn hoặc úp file, tool đọc deadline và tạo việc. 🔔 Calendar: đồng bộ Google Calendar, thêm Gmail nhận nhắc.", true],
  ['[data-page="qlwork"]', "🗂️ Công việc", "Link quan trọng của QL + dán ảnh / file (Ctrl+V, kéo thả, chọn file). Tất cả tự lưu lên Google Drive thư mục Tool Báo Cáo / Công việc."],
  ['[data-page="cv"]', "🗂️ CV", "TikTok (hạn Thứ 3, Thứ 6), đăng ký vệ sinh, lịch bận/OFF, roadshow và thống kê."],
  ['[data-page="score"]', "🏅 Xếp hạng điểm", "Doanh thu 40% · Thi đua 40% · Phục vụ 20%, trừ 2 điểm mỗi lỗi. Bấm vào tên để xem điểm đến từ đâu."],
  ['[data-page="me"]', "👤 Của tôi", "Toàn bộ số liệu của bạn: sao, điểm, doanh thu, môn thi đua, phục vụ, vi phạm, lịch sử điều chỉnh."],
  ['[data-page="ranking"]', "🏆 BXH sao", "Xếp hạng theo tổng sao (thưởng/phạt từ báo cáo ngày, TikTok, thưởng nóng…)."],
  ['[data-page="history"]', "🕒 Lịch sử", "Xem lại các báo cáo đã nộp theo ngày và theo nhân viên."],
  ['[data-page="rules"]', "📖 Rule", "Luật đang áp dụng: giờ chốt, thưởng/trừ sao, X2/X3, thưởng nóng, CV. Tự cập nhật theo cài đặt."],
  ['[data-page="admin"]', "⚙️ Quản lý", "Bắt đầu ở tab 🏠 Tổng quan: việc cần làm, lịch quản lý và ô tìm chức năng.", true],
  // Báo cáo
  ["#rDate", "Ngày làm việc", "Chọn ngày cần báo cáo. Nộp cho ngày đã qua sau giờ chốt sẽ tính là nộp trễ."],
  ["input.actual", "Thực đạt", "Nhập số bán được hôm nay của môn này. Đạt ≥ 100% target là Về số, được sao thưởng."],
  [".c-meta", "Target · Chuỗi", "Target báo cáo ngày = 200% × target tháng ÷ số ngày làm (tối thiểu 0,5). Chuỗi = số ngày liền chưa về số."],
  [".choice", "Dùng sao / Tăng ca", "Chưa về số nhiều ngày liền: chọn trừ sao hoặc đăng ký tăng ca thay thế."],
  ["#revCard", "💰 Doanh thu QĐ (bắt buộc)", "Nhập doanh thu quy đổi trong ca, không bán được ghi 0. Cộng dồn vào lũy kế tháng để tính điểm DT."],
  ["#btnSend", "🚀 Gửi báo cáo", "Gửi khi đã nhập đủ các môn và doanh thu. Sau giờ chốt, sửa báo cáo cần quản lý duyệt."],
  ["#btnImg", "🖼️ Ảnh báo cáo", "Tạo ảnh báo cáo của ngày này để lưu hoặc gửi qua Zalo/Line."],
  ["#missing", "Chưa báo cáo hôm nay", "Bấm tên để mở nhanh báo cáo của nhân viên đó (nộp hộ hoặc nhắc).", true],
  // Việc
  ['#cvTabs [data-t="tasks"]', "📋 Việc", "Việc quản lý triển khai và việc được giao cho bạn. Đọc kỹ rồi bấm “Đã đọc & nắm rõ” hoặc “Hoàn thành”."],
  ["[data-ack]", "Đã đọc & nắm rõ", "Bấm sau khi đọc hết nội dung. Quản lý xem được thời gian bạn xác nhận."],
  ["[data-done]", "Hoàn thành", "Báo đã làm xong việc được giao, có thể ghi chú thêm."],
  ["#remind", "🔔 Nhắc việc", "Nhắc theo lịch bạn đã đăng ký: trực vệ sinh hôm nay (tới khi có đủ ảnh) và ngày mai, khu vực vệ sinh chưa báo xong. Bấm Mở để làm, ✕ để ẩn trong ngày."],
  ["#asSub [data-s=rank]", "🏆 Thưởng hạng", "Xếp hạng điểm tháng RIÊNG từng bộ phận, top 5 nhận 4000/3500/3000/2500/2000⭐. Xem đề xuất, bấm Chốt để cộng sao (mỗi NV một lần/tháng).", true],
  [".cum-form", "📈 Cập nhật lũy kế", "Nhập lũy kế THÁNG đến hết hôm qua lấy từ báo cáo công ty. Xem nhãn từng môn: 🔢 Số lượng (số máy/hồ sơ) · 💰 DT quy đổi · 💵 DT thực. Ô trống = giữ nguyên.", true],
  ["#fTele", "📤 Báo cáo quỹ qua Telegram", "Chọn khoảng ngày (7 ngày, từ đầu tháng, hoặc từ lần gửi trước) → xem trước → gửi chi tiết thu / chi và số dư vào nhóm Telegram. Lịch tự động chỉnh ở Quản lý → Telegram.", true],
  ["#pgChips", "📦 Bán kèm", "Bấm món đã bán kèm (VAS, Bảo hiểm, PSDP, Tai nghe, Sim…) để hiện ô nhập số lượng và doanh thu của món đó. Bấm lại hoặc ✕ để bỏ."],
  [".pg-cum", "📦 Lũy kế tháng", "Tool tự cộng: số đầu kỳ (nếu có) + các ngày đã báo cáo + số đang nhập hôm nay."],
  ["#pgCopy", "📋 Copy tin", "Copy tin báo cáo PG (hôm nay, lũy kế, bán kèm) để dán vào nhóm Zalo."],
  [".hm-kpi", "📊 Tổng quan tháng", "Báo cáo hôm nay, doanh thu QĐ so target tháng (vạch đứng = mức cần đạt tính đến hôm nay), vi phạm, nhân viên âm sao, top 3 dẫn đầu và 3 người cần hỗ trợ.", true],
  [".staff-tbl", "👥 Nhân sự 360°", "Số ngày đã báo cáo tháng này, nộp trễ, vi phạm, quyền vào tool. Dòng đỏ = âm sao, ⚠️ = quá 1 ngày chưa báo cáo. Bấm tên để xem hồ sơ và mở nhanh trang cá nhân / báo cáo / biên bản.", true],
  [".nopen-btn", "🛡️ Môn không trừ sao", "Bấm để mở hoặc thu gọn các môn không bị trừ sao. Có bán thì mở ra nhập; bỏ trống vẫn tính là 0."],
  [".cal-old", "Các tuần trước", "Trên điện thoại lịch hiện dạng danh sách từ tuần này. Bấm để xem lại các ngày đã qua trong tháng."],
  ["#itView", "⚡ Chỉnh nhanh / 📋 Bảng chi tiết", "Chỉnh nhanh: sửa +/− sao và Bật/Tắt từng môn theo bộ phận, tự lưu. Bảng chi tiết: thêm/xoá môn, target, X2/X3, thứ tự.", true],
  [".qtbl", "⚡ Môn & sao theo bộ phận", "Mỗi cột 1 bộ phận: + sao thưởng, − sao phạt, công tắc Bật/Tắt (tắt = môn không hiện trong báo cáo bộ phận đó). Sửa là tự lưu. Sao phạt 0 = không trừ sao. ↺ = bỏ mức riêng, dùng lại mức Chung.", true],
  [".nopen-sep", "🛡️ Môn không trừ sao", "Các môn này chưa về số cũng không bị trừ sao (sao phạt 0 hoặc quy tắc riêng). Vẫn nhập thực đạt để được cộng sao khi về số."],
  ["#cvTabs [data-t=flyer]", "📄 Tờ rơi", "Lịch phát tờ rơi: tuyến, bản đồ, số tờ, người cùng phát, hạn báo cáo. Phát xong tạo album trên nhóm, chụp màn hình album rồi bấm 📸 Báo cáo hoàn tất. Quản lý: 🗓️ Kế hoạch đọc file Cơ hội, ⚡ Tạo đợt theo khu hoặc theo tuyến, 📊 Kết quả từng khu.", true],
  ["#cvTabs [data-t=flyer]", "📄 Tờ rơi", "Lịch phát tờ rơi của bạn: tuyến, bản đồ, số tờ, người cùng phát, hạn báo cáo. Phát xong tạo album trên nhóm, chụp màn hình album rồi bấm 📸 Báo cáo hoàn tất."],
  ["#cvTabs [data-t=mtk]", "📣 Truyền thông", "Mỗi nhân sự 1 khu vực: giao khu vực ở bảng cuối trang. Bấm tên khu vực để bổ sung hoạt động, ghi hộ, ⭐ đánh giá tuần. 📋 Copy dữ liệu rồi dán vào ô A5 sheet HĐ truyền thông; Khảo sát: mở trang khảo sát & kiểm tra để nhắc, duyệt, tải Excel.", true],
  ["#cvTabs [data-t=mtk]", "📣 Truyền thông", "Khu vực bạn phụ trách. Phát tờ rơi, chạy loa, đăng mạng xã hội, treo phướn: bấm ➕ tương ứng để ghi lại. Khảo sát khu vực: bấm Mở trang khảo sát, xác nhận đủ tuyến (thiếu thì bổ sung), đếm cột, rà chợ / công ty / trường / quán. Cuối tuần ghi 📊 Kết quả đạt được."],
  ["#flGen", "⚡ Tạo đợt phát tờ rơi", "Nhập số tờ, ngày, giờ hạn. Theo khu: tick khu, chạm tên để chọn ai vào khu nào, mỗi người 1 đoạn đường riêng. Theo tuyến: tool chọn tuyến lâu chưa phát, bấm để đổi. Số tờ luôn chia đều. Xem trước rồi mới tạo.", true],
  ['#flTabs [data-k="cust"]', "👥 Khách hàng", "Gặp khách quan tâm thì ghi ở đây: khách mới hay cũ, tham khảo, hẹn ghé hay đã mua. Chỉ lưu số điện thoại khi khách đồng ý. Bạn chỉ thấy khách mình ghi."],
  ["#cvTabs [data-t=vio]", "📄 Biên bản", "Biên bản vi phạm kèm ảnh (lưu Google Drive). Mỗi biên bản = 1 lần vi phạm, trừ điểm xếp hạng. Nhân viên chỉ thấy số lần, thời gian và ảnh của mình."],
  ["#vbAdd", "+ Úp biên bản", "Chọn nhân viên, ngày giờ, loại lỗi, chụp hoặc chọn ảnh biên bản rồi Lưu. Ảnh tự tải lên Drive.", true],
  ["#mediaCard", "📣 Báo cáo truyền thông", "Chọn số lần truyền thông và số lần báo cáo Line truyền thông trong ngày (0, 1, 2, 3 hoặc gõ số khác). Có trong ảnh báo cáo."],
  ["#todoCard", "📌 Việc cần làm", "Việc còn thiếu và lịch sắp tới của bạn: TikTok, vệ sinh, roadshow, CV, thứ 2 cập nhật số + phục vụ, đăng ký bận trước 22h T5… Bấm vào để mở đúng chỗ."],
  [".zones-card", "🧽 Khu vực vệ sinh", "Khu vực, người phụ trách và tiêu chí của từng bộ phận. Khu vực của bạn có viền xanh: làm xong bấm ✅ Xong hôm nay. Quản lý bấm ✏️ để sửa, + Thêm để thêm.", true],
  [".zones-card", "🧽 Khu vực vệ sinh", "Khu vực, người phụ trách và tiêu chí của từng bộ phận. Khu vực của bạn có viền xanh: làm xong bấm ✅ Xong hôm nay."],
  [".tg-sched", "🗓️ Lịch gửi Telegram", "Mỗi đầu mục: tick Gửi, chọn Hằng ngày / Hằng tuần / Chọn thứ, đặt giờ rồi bấm 💾 Lưu lịch gửi. Quản lý chỉnh được.", true],
  ["#tkKind", "Loại việc", "Triển khai toàn NV (đọc & nắm rõ) · Giao việc NV (hoàn thành + ghi chú) · Việc QL có deadline · Link trang tính.", true],
  ["#tkAi", "✨ AI tóm tắt", "AI đọc nội dung dán vào + ảnh/PDF, đề xuất tiêu đề, ý chính, hạn chót. Sửa lại trước khi đăng.", true],
  ["#tkRemind", "Nhắc lại", "Sang tuần / tháng / 2 tháng mới, việc tự hiện lại để nhân viên xác nhận đọc lại.", true],
  ["#tkKeep", "📌 Lâu dài", "Quy định / quy trình áp dụng lâu dài: luôn hiện với nhân viên, không tự ẩn.", true],
  ["#tkHide", "Tự ẩn sau ngày", "Việc thời vụ tự ẩn với nhân viên sau ngày này (mặc định hạn chót + 3 ngày). Quản lý vẫn tìm lại được.", true],
  ["#tkWarn", "Cảnh báo lặp lại", "Tool/AI thấy việc có vẻ cần nhắc định kỳ hoặc là việc lâu dài — bấm nút để chọn đúng.", true],
  ["#tkQ", "Tìm việc", "Tìm trong mọi việc, kể cả việc đã tự ẩn và đã lưu trữ.", true],
  [".tk-prog", "Tiến độ", "Bấm để xem ai đã đọc / hoàn thành và lúc nào; nút “Copy lời nhắc” để nhắc người chưa làm.", true],
  // Quỹ
  ['#cvTabs [data-t="fund"]', "💵 Quỹ", "Thu chi của siêu thị: số dư, thêm khoản, lịch sử, thống kê theo danh mục và người."],
  [".fund-kpi", "Số dư quỹ", "Số dư = tổng thu − tổng chi từ trước tới nay. Hai ô bên cạnh là thu, chi của tháng đang xem."],
  ["#fForm", "Thêm khoản thu / chi", "Chọn Thu hoặc Chi, nhập tên, số tiền, ngày, danh mục, người. Người nhập được sửa/xoá trong 24 giờ, sau đó chỉ quản lý."],
  // Xếp hạng
  ["#scFull", "So tiến độ / So target cả tháng", "Tiến độ: target chia theo số ngày đã qua (giữa tháng). Cả tháng: so với target của cả tháng (chốt cuối tháng)."],
  [".hs-row[data-scd]", "Chi tiết điểm", "Bấm để xem điểm doanh thu, thi đua, phục vụ, vi phạm đến từ đâu."],
  // Quản lý: tab
  ['#aTabs [data-t="home"]', "🏠 Tổng quan", "Việc cần làm ngay, lịch quản lý ngày/tuần/tháng và ô tìm chức năng.", true],
  ['#aTabs [data-t="approve"]', "Duyệt", "Thưởng nóng, bán thêm ngoài thi đua, yêu cầu sửa báo cáo sau giờ chốt.", true],
  ['#aTabs [data-t="score"]', "Điểm & DT", "Target tháng, doanh thu lũy kế, phục vụ, vi phạm, cộng/trừ/reset sao, lịch sử điều chỉnh.", true],
  ['#aTabs [data-t="lock"]', "Khoá sổ", "Khoá ngày đã chốt để nhân viên không sửa được nữa.", true],
  ['#aTabs [data-t="staff"]', "Nhân sự", "Thêm nhân viên, đổi bộ phận. Nút Khoá: khoá riêng công việc, số liệu, ca, thông báo; tạm khoá đăng nhập; nghỉ việc. Bấm Mở lại để dùng tiếp (xoá sẽ mất lịch sử).", true],
  ['#aTabs [data-t="items"]', "Môn & sao", "Dán kết quả siêu thị để tool gợi ý sao; danh mục môn, sao thưởng/phạt, X2/X3.", true],
  ['#aTabs [data-t="targets"]', "Target NV", "Sao thưởng/phạt riêng cho từng nhân viên (target ngày đã theo môn thi đua tháng).", true],
  ['#aTabs [data-t="accounts"]', "Tài khoản NV", "Cấp tài khoản đăng nhập bằng mã NV, đặt lại mật khẩu.", true],
  ['#aTabs [data-t="settings"]', "Cài đặt", "Luật thưởng/trừ sao, target báo cáo ngày, trọng số điểm, giờ chốt, ẩn trang, khoá AI.", true],
  ['#aTabs [data-t="telegram"]', "Telegram & LINE", "Bật/tắt từng loại tin gửi vào nhóm LINE và Telegram, đổi giờ gửi.", true],
  ['#aTabs [data-t="members"]', "Phân quyền", "Thêm email quản lý, giới hạn bộ phận, bấm 🔑 Đặt mật khẩu để quản lý vào ngay bằng email + mật khẩu.", true],
  ["[data-pw]", "🔑 Đặt mật khẩu", "Đặt mật khẩu cho tài khoản email này; gửi cho người đó để đăng nhập bằng email + mật khẩu. Có thể bắt đổi ở lần đầu.", true],
  ['#aTabs [data-t="audit"]', "Nhật ký", "Ai đã làm gì, lúc nào.", true],
  ['#asSub [data-s="targets"]', "🎯 Target tháng", "Đầu tháng dán báo cáo target; hoặc bấm Giao môn từng người. Ghi số ngày làm việc để chia target ngày.", true],
  ['#asSub [data-s="revenue"]', "💰 Doanh thu", "Lũy kế DT QĐ từng người; điều chỉnh có ghi lý do và lịch sử.", true],
  ['#asSub [data-s="service"]', "🤝 Phục vụ", "Nhập lượt đánh giá 5★…1★ và khiếu nại theo tuần (Thứ 2) hoặc cuối tháng.", true],
  ['#asSub [data-s="violations"]', "⚠️ Vi phạm", "Ghi lỗi, mỗi lỗi trừ 2 điểm trên tổng điểm xếp hạng.", true],
  ['#asSub [data-s="stars"]', "⭐ Sao & reset", "Cộng/trừ sao hàng loạt, reset sao về mốc, reset chuỗi.", true],
  ['#asSub [data-s="log"]', "🧾 Lịch sử", "Mọi thay đổi target, doanh thu, sao, phục vụ, vi phạm.", true],
  // Quản lý: khung
  ["#imp", "📥 Dán báo cáo target tháng", "Dán nguyên báo cáo “TỔNG HỢP…”, chọn tháng, số ngày làm, bộ phận rồi Áp dụng.", true],
  ["#sgBox", "📊 Gợi ý sao theo kết quả siêu thị", "Dán kết quả hiện tại → tick Tập trung / Target thấp → tool gợi ý thưởng/phạt từng môn → Áp dụng hoặc Copy gửi nhóm.", true],
  [".sgF", "Tập trung", "Môn tập trung của tháng: 5 điểm (+500/−250 sao). Tick được lưu cả tháng.", true],
  [".sgL", "Target thấp", "Môn target thấp chạy đầu tháng: 3 điểm, và được xét thưởng nóng khi bán vượt.", true],
  [".bw-box", "Vì sao chưa đăng ký được", "Đỏ là lý do của riêng bạn, dòng đậm là cách mở lại. Luật chung nằm ngay dưới."],
  ["#stF", "Nhắn cho agent", "Gõ như nhắn tin: sao laptop chủ lực, sao loa 400 200, sao việc trễ 50, sao duyệt. Bot Telegram hiểu cùng các câu này.", true],
  ["#empStar", "Sao và luật", "Môn nào đang được nhiều sao, khi nào bị trừ. Bấm để xem đủ từng môn."],
  ["#starCard", "⭐ Thưởng & trừ sao", "Chỉnh ngưỡng X2/X3, ngày bắt đầu trừ sao, tăng ca, hệ số. Bảng xem trước cho thấy ngày 1–10 bị gì.", true],
  ["#hideCard", "🙈 Ẩn trang / chức năng", "Tick để ẩn trang hoặc chức năng với nhân viên / quản lý.", true],
  ["#genCard", "⚙️ Cài đặt chung", "Tên siêu thị, giờ chốt, target báo cáo ngày (%), trọng số điểm, phạt trễ, TikTok, roadshow, thời gian hiện gợi ý.", true],
  [".hm-card", "Việc cần làm", "Ô màu cam là việc chưa xong — bấm nút trong ô để mở đúng chỗ.", true],
  [".hm-plan", "Lịch quản lý", "Tick khi làm xong; tự làm mới mỗi ngày / tuần / tháng. Nút → mở thẳng chỗ làm.", true],
  ["#hmQ", "Tìm chức năng", "Gõ việc cần làm (VD: trừ sao, mật khẩu, phục vụ) rồi bấm kết quả để mở.", true],
  // Chung
  ["#live", "Trực tuyến", "Xanh = dữ liệu tự đồng bộ thời gian thực. Đỏ = mất kết nối, kiểm tra mạng."],
  ["#btnMe", "Tài khoản", "Đổi mật khẩu, bật/tắt gợi ý tự hiện, đăng xuất."],
];

const LS = "thidua-v2-help-off";
export const helpOn = () => { try { return localStorage.getItem(LS) !== "1"; } catch { return true; } };
export const setHelp = (on) => { try { on ? localStorage.removeItem(LS) : localStorage.setItem(LS, "1"); } catch { /* bỏ qua */ } };
const delayMs = () => Math.max(1, Number(setting("HELP_DELAY_S", 15)) || 15) * 1000;

const hoverNone = matchMedia("(hover: none)");
let hideTimer = null, bubble = null, timer = null, curEl = null, shownFor = null, pressTimer = null, suppressClick = false;
function match(target) {
  if (!(target instanceof Element)) return null;
  for (const [sel, t, d, mgr] of H) { if (mgr && !isManager()) continue; const el = target.closest(sel); if (el && el.offsetParent !== null) return { el, t, d }; }
  return null;
}
function hide() { bubble?.remove(); bubble = null; }
function show(m) {
  hide(); shownFor = m.el;
  bubble = document.createElement("div"); bubble.className = "help-bubble"; bubble.setAttribute("role", "tooltip");
  bubble.innerHTML = `<b>💡 ${esc(m.t)}</b><p>${esc(m.d)}</p><div class="help-act"><button type="button" data-h="ok">Đã hiểu</button><button type="button" data-h="off">Tắt gợi ý</button></div>`;
  document.body.appendChild(bubble);
  const r = m.el.getBoundingClientRect(), bw = bubble.offsetWidth, bh = bubble.offsetHeight;
  let top = r.bottom + 8, left = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), innerWidth - bw - 8);
  if (top + bh > innerHeight - 8) top = Math.max(8, r.top - bh - 8);
  bubble.style.top = top + "px"; bubble.style.left = left + "px";
  bubble.onclick = (e) => { const b = e.target.closest("[data-h]"); if (!b) return; if (b.dataset.h === "off") { setHelp(false); toast("Đã tắt gợi ý — bật lại ở nút tài khoản góc trên"); } hide(); };
}
export function initHelp() {
  document.addEventListener("mouseover", (e) => {
    if (e.target.closest?.(".help-bubble")) { clearTimeout(hideTimer); return; }
    if (!helpOn() || hoverNone.matches) return;
    const m = match(e.target);
    if (m?.el === curEl) { if (m && m.el === shownFor) clearTimeout(hideTimer); return; }
    clearTimeout(timer); curEl = m?.el || null;
    clearTimeout(hideTimer);
    if (bubble && shownFor !== curEl) hideTimer = setTimeout(hide, 600); // cho kịp rê vào bong bóng
    if (!m || m.el === shownFor) return;
    timer = setTimeout(() => { if (curEl === m.el && document.contains(m.el)) show(m); }, delayMs());
  });
  document.addEventListener("mousedown", (e) => { if (!e.target.closest?.(".help-bubble")) { clearTimeout(timer); hide(); } }, true);
  document.addEventListener("keydown", () => { clearTimeout(timer); hide(); }, true);
  // Điện thoại: nhấn giữ 0,8 giây (không áp dụng trong ô nhập)
  document.addEventListener("touchstart", (e) => {
    if (!e.target.closest?.(".help-bubble")) hide();
    if (!helpOn() || e.target.closest?.("input,textarea,select")) return;
    const m = match(e.target); if (!m) return;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { suppressClick = true; show(m); navigator.vibrate?.(15); }, 800);
  }, { passive: true });
  const cancel = () => clearTimeout(pressTimer);
  document.addEventListener("touchmove", cancel, { passive: true });
  document.addEventListener("touchend", cancel, { passive: true });
  document.addEventListener("click", (e) => { if (suppressClick) { suppressClick = false; if (!e.target.closest?.(".help-bubble")) { e.preventDefault(); e.stopPropagation(); } } }, true);
  document.addEventListener("contextmenu", (e) => { if (bubble && !e.target.closest?.("input,textarea")) e.preventDefault(); });
  addEventListener("scroll", () => { if (bubble && !hoverNone.matches) hide(); }, { passive: true });
}
