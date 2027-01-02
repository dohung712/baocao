// Quản lý → 🏠 Tổng quan: việc cần làm ngay, lịch quản lý (ngày / tuần / tháng), tìm chức năng, tuỳ chỉnh nhanh
import { $, esc, fmt, vnToday, addDays, weekStart, dmy, dm } from "../ui.js";
import { sb, S, rpc, rankFilter, isOwner, visibleStaff, setting } from "../store.js";
import { isAdmin } from "../roles.js";

// go: { tab, sub, focus } = tab trong Quản lý · { page } = trang khác
export const FEATURES = [
  { c: "D186", t: "Vệ sinh: mỗi bạn đăng ký 1 ngày tới 11/01, chưa đăng ký thì chưa dùng được chức năng khác · 21:00 mà ngày mai chưa ai trực thì tool tự xếp 1 bạn, không để trống lịch", w: "CV → Vệ sinh", k: "lich ve sinh dang ky 1 ngay khong trong tu xep", go: { page: "cv", cv: "clean" } },
  { c: "D185", t: "Đăng ký roadshow tự mở mỗi thứ 7 từ 08:00 cho tuần sau, tới hết tuần 22/02 đến 28/02, hạn 22:00 cùng ngày · bot gửi link vào nhóm LINE khi mở · chưa có lịch ca thì chờ, tới 20:00 vẫn mở", w: "Truyền thông → Roadshow", k: "dang ky roadshow tu mo thu 7 hang tuan line", go: { page: "media" } },
  { c: "D184", t: "Đăng ký chạy roadshow cá nhân tuần 04/01 đến 10/01: mỗi ngày 3 lượt khác giờ, mỗi bạn 2 đến 3 ngày, hạn 22:00 ngày 02/01 · chưa đăng ký thì chưa dùng được chức năng khác · quản lý xem ai còn thiếu, đăng ký hộ, đổi lịch", w: "Truyền thông → Roadshow", k: "dang ky roadshow tuan lich chay rs ca nhan 3 luot", go: { page: "media" } },
  { c: "D183", t: "Công cụ hiện sẵn ở đầu trang Hôm nay, khỏi mở menu: quản lý tự chọn tối đa 11 cái, nhân viên có 7 cái hay dùng và nút Tất cả · 12 công cụ cất từ 19/12 đã hiện lại", w: "Hôm nay → Công cụ → Chọn công cụ", k: "cong cu dau trang ghim tat ca hien lai tiktok roadshow khao sat fanpage tro ly ai", go: { page: "today" } },
  { c: "D177", t: "Mục tiêu ngày của siêu thị và từng nhân viên theo đích tháng: đang trên đích thì giữ mức thấp nhất mỗi ngày, dưới đích thì chia phần còn thiếu, tối đa 200% target ngày · cam kết sáng bằng đúng mục tiêu ngày", w: "Hôm nay, thẻ Hôm nay cần bán; Sức khỏe", k: "muc tieu ngay hom nay can ban cam ket doanh thu dich min", go: { tab: "settings" } },
  { c: "D176", t: "Đặt số môn thi đua phải đạt theo tháng cho từng siêu thị, cùng chỗ với đích % của tháng", w: "Sức khỏe, phần MỤC TIÊU; đổi số ở nút Mục tiêu siêu thị", k: "muc tieu so mon thi dua dich thang target", go: { tab: "settings" } },
  { c: "D175", t: "Tin tự động vào nhóm LINE: ảnh tổng kết ngày, tổng kết tuần, nhắc đăng ký bận, 5 ảnh sáng · bật tắt từng loại tin LINE và Telegram ở một chỗ", w: "Quản lý → Telegram & LINE", k: "line nhóm tự động tin nhắn telegram tắt bớt tổng kết ngày tuần ảnh sáng", go: { tab: "telegram" } },
  { c: "D165", t: "Doanh thu theo tháng: doanh thu và target từng tháng của TGDĐ 933 và Topzone 10341, biểu đồ so với target và so với năm trước · thêm tháng mới, sửa số ngay trong tool · chỉ quản lý xem được", w: "Sức khỏe, phần Doanh thu → Doanh thu theo tháng", k: "doanh thu tháng target năm cùng kỳ biểu đồ so sánh 933 10341", go: { page: "months" } },
  { c: "D158", t: "Sức khỏe, phần Theo dõi: chọn 7, 10, 15 ngày hoặc từ đầu tháng, so với kỳ trước · nhắc theo từng môn, nhắc xong biết bạn đó đã ra số chưa · bấm tên môn hay tên nhân viên ở đâu cũng ra đủ chỉ số · tải ảnh từng phần hoặc tất cả", w: "Sức khỏe, phần Theo dõi", k: "theo dõi 7 ngày 10 ngày 15 ngày đầu tháng nhắc môn thi đua tải ảnh sức khỏe", go: { page: "health" } },
  { c: "D157", t: "Báo cáo cuối ngày làm lại: mỗi nhân viên 1 thẻ 8 ô (doanh thu, cam kết, dự kiến tháng, môn, việc, tìm khách, Google, sao) · môn từ 3 ngày chưa về số tô đỏ, nhân viên phải giải trình · ảnh gửi LINE gọn, tổng quan ở trên, chi tiết ở dưới", w: "Nhân viên → Báo cáo ngày · Hôm nay, nút Báo cáo cuối ngày của từng nhân viên", k: "báo cáo cuối ngày tổng quan từng nhân viên môn đỏ giải trình tìm khách ảnh line", go: { page: "dayrep" } },
  { c: "D156", t: "Duyệt khách đánh giá Google ngay trong Telegram: tin tối có nút Duyệt / Không, hoặc nhắn bot /duyet lúc nào cũng được", w: "Telegram riêng của quản lý, bot nhắc việc", k: "duyệt đánh giá google telegram bot nút duyet", go: { tab: "telegram" } },
  { c: "D155", t: "Báo cáo cuối ngày có ô ghi tên khách đánh giá Google, mỗi dòng 1 tên, khách quét mã chung cũng ghi được · tin Telegram tối dời sang 22:30 để đủ tên khách báo cuối ngày", w: "Báo cáo ca ngày, ô Khách đánh giá Google hôm nay", k: "đánh giá google báo cáo cuối ngày tên khách mã chung", go: { page: "report" } },
  { c: "D153", t: "Nhân viên chưa đăng ký lịch vệ sinh thì hiện cảnh báo và tạm khoá chức năng khác, chọn ngày trực là dùng lại được ngay · ảnh vệ sinh nộp ở thẻ việc hay ở Lịch vệ sinh đều được ghi nhận, không còn báo trễ nhầm", w: "Nhân viên: tự hiện khi mở tool · Quản lý: CV, Vệ sinh", k: "ve sinh dang ky lich khoa canh bao anh truc", go: { page: "cv" } },
  { c: "D152", t: "📱 Gõ lưng iPhone gửi số BI: đang mở DMXWork, gõ lưng máy là ảnh tự vào tool, có thông báo số vừa đọc · số Thi đua chụp giữa ngày ghi rõ giờ, không bị coi là số hết ngày · ảnh bảng Realtime hoặc bị cắt không đè số lũy kế", w: "Hôm nay → Úp ảnh BI → Gõ lưng iPhone", k: "iphone gõ lưng phím tắt chụp màn hình bi dmxwork realtime doanh thu thi đua", go: { page: "today" } },
  { c: "D151", t: "Sức khỏe có phần 7 ngày: mỗi bạn đạt mức min mấy ngày, môn nào có số, vượt số, trống mấy ngày, đã cam kết mấy lần; bấm Nhắc để gửi thông báo · Mốc thứ 2 đổi tên thành MỤC TIÊU · môn trống lâu nhất lên đầu cam kết sáng, danh sách gửi Telegram mỗi sáng", w: "Sức khỏe → 7 ngày", k: "chuỗi 7 ngày doanh thu thi đua trống môn chưa ra số nhắc cam kết mốc thứ 2 mục tiêu", go: { page: "health" } },
  { c: "D150", t: "Đánh giá Google: mỗi tối 22:30 gửi Telegram riêng cho bạn số khách nhân viên báo, số thật trên map, ai viết gì; tên nhân viên báo được đối chiếu sẵn với map", w: "Quản lý, Telegram, mục Đánh giá Google Topzone (đổi giờ, xem trước, gửi thử)", k: "đánh giá google telegram báo cáo tối map nội dung", go: { tab: "telegram" } },
  { c: "D149", t: "Nhân viên mở tool là thấy việc: 4 ô Đang trễ, Cần làm, Đã xong, Sắp tới · việc nộp trễ và bỏ lỡ 7 ngày qua hiện ngay, việc nợ nhiều ngày không còn bị ẩn · tool để qua đêm hoặc rớt mạng tự lấy lại việc mới · tab Việc hôm nay có số việc còn lại · dòng việc đang trễ của quản lý luôn hiện", w: "Nhân viên: tab Việc hôm nay · Quản lý: Hôm nay, dòng việc đang trễ", k: "nhân viên không thấy việc trễ lỗi tải mất mạng qua đêm việc hôm nay nợ", go: { page: "today" } },
  { c: "D148", t: "Tiếng Anh: nhân viên học trước được ghi nhận, tối đa 3 bài một ngày, kể cả ngày OFF · tới ngày làm việc tool tự tính bài đã học trước, khỏi học lại · Theo dõi hiện bạn nào đã học trước mấy bài", w: "Tab Tiếng Anh → Theo dõi", k: "tiếng anh học trước ghi nhận tiến độ 0/30", go: { page: "english" } },
  { c: "D147", t: "Tiếng Anh: máy nghe đúng giọng nhân viên trên iPhone · tool có bộ nghe riêng chạy ngay trên điện thoại, tự dừng khi đọc hết câu, chỗ ồn vẫn chấm được, không gửi tiếng nói đi đâu · lần đầu tải 8,7 MB · Theo dõi báo máy bạn nào micro chưa nghe được và vì sao", w: "Tab Tiếng Anh → Tự học, Theo dõi", k: "tiếng anh micro giọng nói iphone không nghe được đọc đúng báo sai", go: { page: "english" } },
  { c: "D146", t: "Tiếng Anh: quản lý học và thử được, có lưu điểm và tiến độ riêng · không có hạn, không tính quên, không khoá đăng ký bận, học mấy bài một ngày cũng được", w: "Tab Tiếng Anh → Tự học", k: "tiếng anh quản lý tự học test thử không phạt", go: { page: "english" } },
  { c: "D144", t: "Tiếng Anh: biết nhân viên có nắm bài không · đầu mỗi bài tool hỏi lại 5 câu cũ, chỉ hiện tiếng Việt, nhân viên tự nói (nhớ thì 3 rồi 7 ngày sau hỏi lại, quên thì mai hỏi lại) · lưu điểm nói, từ đọc sai và điểm làm lần đầu · kiểm tra miệng mỗi tuần: 5 tình huống, bạn đóng vai khách rồi bấm Đạt hoặc Chưa đạt", w: "Tab Tiếng Anh → Theo dõi", k: "tiếng anh ôn câu cũ nhớ nói đúng phát âm kiểm tra miệng nắm bài topzone", go: { page: "english" } },
  { c: "D143", t: "In Pop Up có thêm Tự gõ: chọn mẫu theo ngành hàng, gõ thẳng tên và giá lên popup rồi in, không cần quản lý nạp giá trước · dán được nhiều dòng từ Excel", w: "Nút ＋ đầu trang → Mục khác → In Pop Up · nhân viên: Hôm nay → Mục khác", k: "in popup tự gõ mẫu trống gõ tay chủ động in giá máy lạnh tủ lạnh laptop phụ kiện", go: { page: "inpopup" } },
  { c: "D142", t: "Đánh giá Google: nhân viên TGDĐ cùng tham gia, mỗi bạn có mã QR riêng như Topzone", w: "Hôm nay, thẻ Đánh giá Google Topzone", k: "đánh giá google tgdđ thế giới di động mã qr riêng", go: { page: "today" } },
  { c: "D141", t: "Tab Tiếng Anh riêng trên thanh chính của quản lý (trước đây nằm trong Tất cả công cụ) · nhân viên Topzone có màn Tiến độ: đã học mấy bài, đúng bao nhiêu %, đúng hạn mấy lần, tổng thời gian, 30 ô bài và điểm từng bài; tab hiện số bài phải học · Xem như nhân viên thì học thử được, tool không ghi kết quả", w: "Tab Tiếng Anh → Theo dõi · nhân viên: tab Tiếng Anh → Tiến độ", k: "tiếng anh tiến độ kết quả điểm từng bài học bù theo dõi topzone tab", go: { page: "english" } },
  { c: "D118", t: "In Pop Up: in popup giá cho Thế Giới Di Động và Điện Máy Xanh, 6 kiểu popup (gạch giá, giảm tiền, giảm %, trả chậm 0%…), khổ A4 tới A8, máy in A4 hoặc máy in nhiệt · quản lý nạp giá chung, nhân viên quét mã rồi in", w: "Nút ＋ đầu trang → Mục khác → In Pop Up · nhân viên: Hôm nay → Mục khác", k: "in popup pop up giá tem bảng giá quét mã máy in nhiệt a4 a5 a6 a7 a8 gạch giá trả chậm", go: { page: "inpopup" } },
  { c: "D139", t: "Tiếng Anh cho Topzone: 30 bài giao tiếp (tư vấn, sản phẩm Apple, bảo hành và khuyến mãi, thanh toán, còn hàng và đặt cọc), mỗi ngày làm việc 1 bài, xong trước 23:00 · nghe, nói thử có chấm, đóng vai với khách, 8 câu hỏi · quên lần 1 học bù, lần 2 khoá đăng ký bận 1 tuần, lần 3 khoá 2 tuần, lần 4 vào Duyệt để cho OFF ca · có Tra câu nhanh khi đang đứng với khách", w: "Tab Tiếng Anh · nhân viên Topzone có tab Tiếng Anh ở thanh dưới", k: "tiếng anh học giao tiếp khách nước ngoài topzone lộ trình 30 ngày tra câu bảo hành hoàn thuế", go: { page: "english" } },
  { c: "D138", t: "Đánh giá Google: mỗi nhân viên 1 mã QR riêng, khách quét là máy tự đếm; duyệt từng đánh giá nhân viên khai với map; thấy bao nhiêu đánh giá chưa rõ của ai; in thẻ mã riêng", w: "Hôm nay, thẻ Đánh giá Google Topzone", k: "đánh giá google mã qr riêng duyệt đối chiếu in thẻ kiểm soát nhân viên khai", go: { page: "today" } },
  { c: "D137", t: "Đánh giá Google Topzone: tiến độ tới 1000 đánh giá, cần bao nhiêu mỗi ngày, ai đã mời bao nhiêu khách, chia khách cũ cho nhân viên nhắn Zalo, ảnh thứ 6 trong bộ ảnh sáng", w: "Hôm nay, thẻ Đánh giá Google Topzone", k: "đánh giá google map review sao mời khách mã qr khách cũ zalo 1000", go: { page: "today" } },
  { c: "D136", t: "Mục Việc trễ: ai đang trễ chưa nộp (tính cả hôm trước), đã bỏ lỡ, nộp trễ 7 ngày gần nhất, nhắc từng bạn · Hôm nay có dòng việc đang trễ, bảng gửi LINE thêm việc chưa nộp từ hôm trước · nhân viên mở tool là thấy việc hôm nay ngay đầu trang", w: "Việc → Việc nhân viên → Theo dõi → Việc trễ · dòng đỏ đầu trang Hôm nay", k: "việc trễ quá hạn chưa nộp bỏ lỡ nhân viên không thấy việc nhắc", go: { page: "jobs" } },
  { c: "D135", t: "Máy chủ tự gửi 5 ảnh sáng vào Telegram (doanh thu, thi đua TGDĐ, thi đua Topzone, nhân viên và xếp hạng, mốc thứ 2): đủ số BI hôm qua thì gửi ngay, trễ nhất 09:30 gửi phần đang có, ghi rõ thiếu gì và đủ thì gửi lại 1 lần · không cần máy ở siêu thị", w: "Quản lý → Telegram, dòng 5 ảnh sáng (bật / tắt, giờ sớm nhất, Gửi ngay)", k: "telegram gửi 5 ảnh mỗi sáng tự động doanh thu thi đua xếp hạng mốc thứ 2", go: { tab: "telegram" } },
  { c: "D134", t: "Nút Tải 5 ảnh: bấm 1 lần là tải đủ ảnh doanh thu, thi đua TGDĐ, thi đua Topzone, nhân viên và xếp hạng, mốc thứ 2 về máy đang dùng, không cần chờ máy ở siêu thị tự xuất", w: "Sức khỏe, góc trên bên phải", k: "tải xuất 5 ảnh về máy hình doanh thu thi đua xếp hạng mốc thứ 2 download", go: { page: "health" } },
  { c: "D133", t: "Đọc ảnh BI nhanh hơn: 4 ảnh cùng lúc, ảnh Antigravity đọc sẵn nhận hết một lượt, AI treo thì chuyển mô hình khác, ảnh lỗi đọc lại sau ít phút", w: "Tự chạy mỗi 5 phút, từ 6h tới 23h", k: "đọc ảnh bi nhanh song song gemini antigravity doanh thu thi đua", go: { page: "health" } },
  { c: "D132", t: "Mốc thứ 2: mỗi siêu thị còn thiếu bao nhiêu môn và doanh thu để sáng thứ 2 đạt mốc (nửa số môn + 1, doanh thu dự kiến theo đích tháng), tool chọn môn dễ đạt nhất và bạn đổi được, phần thiếu chia cho từng bạn theo ca và sức bán rồi cộng vào cam kết sáng · đủ số BI thì tự xuất 5 ảnh vào thư mục Doanh Thu Hàng Ngày trên Dropbox", w: "Sức khỏe, phần Mốc thứ 2", k: "mốc thứ 2 mục tiêu tuần chủ nhật sức bán xuất ảnh dropbox doanh thu hàng ngày", go: { page: "health" } },
  { c: "D131", t: "Siêu thị dự kiến dưới đích: NV đăng ký bận / OFF phải chờ quản lý duyệt mới thành công (bạn nào cá nhân đạt đích thì đăng ký bình thường) · cam kết đầu ca phải nhận trong 30 phút, có ảnh gửi LINE, chưa nhận thì chưa hoàn tất được việc khác; trễ lần 1 nhắc, lần 2 trừ 100 sao, lần 3 khoá đăng ký tuần tiếp theo · báo cáo cuối ngày kèm % hoàn thành và hành động đã làm · NV tự sửa ca đúng, không cần duyệt (đổi thành OFF vẫn duyệt)", w: "Hôm nay → mục chờ bạn duyệt; Nhân viên → Cam kết", k: "duyệt off bận bottom cam kết đầu ca trễ trừ sao khoá line ảnh hành động tự sửa ca", go: { page: "duyet" } },
  { c: "D130", t: "Bấm tên nhân viên xem đủ mọi số trong 1 trang: doanh thu, từng môn thi đua, so trung bình nhóm, cam kết, việc, ca, điểm tháng · Thi đua siêu thị đổi sang thanh màu từng môn", w: "Sức khỏe, bấm tên bất kỳ", k: "chi tiết nhân viên đầy đủ phân tích thi đua siêu thị thanh màu môn", go: { page: "health" } },
  { c: "D129", t: "Sức khỏe dễ nhìn: 2 ô siêu thị tô màu, bục Top 3, khung Bottom 3, bảng đủ mọi bạn chia 3 nhóm · xanh = vượt trội, vàng = trung bình, đỏ = cảnh báo", w: "Sức khỏe", k: "màu xanh vàng đỏ top bottom bảng nhân viên sức khỏe", go: { page: "health" } },
  { c: "D128", t: "Sức khỏe: doanh thu, thi đua và bảng xếp hạng gom vào 1 trang, mỗi phần có cả siêu thị và từng nhân viên · xếp hạng Top / Bottom theo % doanh thu dự kiến và theo số môn dự kiến từ 100% / tổng số môn", w: "Sức khỏe", k: "sức khỏe doanh thu nhân viên siêu thị thi đua xếp hạng top bottom", go: { page: "health" } },
  { c: "D127", t: "Ảnh BI thả vào thư mục Dropbox, máy tính tự đọc bằng Antigravity rồi đưa số lên tool; máy tắt thì úp ảnh trên tool, Gemini đọc như cũ · ảnh thi đua đọc ra 0 môn có nút Đọc lại, không làm mất số cũ · mỗi sáng 1 bản tin Gmail khi đủ ảnh BI, trễ nhất 09:30, thiếu ảnh nào ghi rõ", w: "Quản lý → Telegram", k: "ảnh bi dropbox antigravity gmail bản tin sáng email", go: { tab: "telegram" } },
  { c: "D126", t: "Cam kết hằng ngày: mỗi sáng tool đề xuất số cần bán và 2–3 môn cho từng bạn theo mức min (đang vượt nhịp thì +5%), bạn bấm nhận hoặc tăng, BI hôm sau tự chấm · trang Hôm nay của NV mới: số của tôi, cam kết, số siêu thị, việc trong ca gập gọn · NV chỉ nhận 3 tin mỗi ca, việc quá hạn mới báo riêng", w: "Nhân viên → Cam kết", k: "cam kết hằng ngày đề xuất nhận tăng tự chấm thông báo 3 tin trang nhân viên", go: { page: "commit" } },
  { c: "D125", t: "Mức min từng nhân viên: đặt 1 mức chung cho cả tháng và mức riêng từng bạn (để trống = 115% target BI), gõ tới đâu thấy ngay số cần bán mỗi ngày tới đó · đặt trước được cho tháng sau", w: "Nhân viên → Mức min", k: "mức min tối thiểu nhân viên từng tháng 115 target riêng", go: { page: "minset" } },
  { c: "D124", t: "Trang Hôm nay mới của QL: mỗi siêu thị hôm nay cần bán bao nhiêu để về đích, môn Giữ trên 100% / Kéo lên 100%, NV dưới mức min 115%, nhắc việc và việc trong ngày · menu còn 5 tab, công cụ khác ở nút + đầu trang · đích đặt riêng từng tháng (12/2026 = 115%, sau đó 130%) · công cụ ít dùng được cất, bật lại ở Tất cả công cụ → Đang cất", w: "Hôm nay · Thi đua → Môn cần chạy · + → Tất cả công cụ", k: "hôm nay cần bán về đích môn cần chạy giữ kéo lên min nhân viên 5 tab đang cất mục tiêu tháng", go: { page: "today" } },
  { c: "D123", t: "Việc 🧽 Vệ sinh cuối ngày cho ca cuối mỗi siêu thị: tick rõ 4 mục (quét lau sàn, đổ rác, dọn quầy, hàng chuyển kho gọn) + ảnh báo cáo LINE, 1 người nộp là xong cả ca · hạn 22:00, nộp trễ −200⭐ lần đầu trong tháng, mỗi lần sau thêm −50⭐ · qua ngày không ai nộp → trừ cả ca", w: "📋 Giao việc → Việc lặp lại (sheet: Gộp vào = Vệ sinh cuối ngày, Trừ sao khi trễ = 200 +50)", k: "vệ sinh cuối ngày quét sàn đổ rác dọn quầy chuyển kho trừ sao tăng dần trễ 22h", go: { page: "jobs" } },
  { c: "D122", t: "Gom việc NV thành thẻ: 🌅 Đầu ca · 📣 Truyền thông · 🌙 Cuối ca · 🎯 Thi đua · 🧹 Vệ sinh tuần — tick dòng, dòng chung 1 người làm là xong cả ca, hàng hóa chọn Không phát sinh / Có + ảnh · bỏ Tác phong, Tủ LED, thẻ lần 2 · thông báo gom 1 tin / ca · Cuối ca ca tối nằm trong 📝 Báo cáo · 22:00 ảnh tổng kết mỗi siêu thị (thẻ việc, cam kết, xếp hạng) gửi Telegram + NV xem ở trang Ca", w: "📋 Giao việc → Việc lặp lại (cột Gộp vào trong sheet) · 🏠 Hôm nay → 🖼️ Tổng kết", k: "gộp việc thẻ đầu ca cuối ca truyền thông thi đua vệ sinh tick dòng chung không phát sinh ảnh tổng kết 22h xếp hạng cam kết line", go: { page: "jobs" } },
  { c: "D121", t: "Xếp ca: 1 ngày OFF tính như 1 ngày sáng (OFF 2 ngày → chỉ cần 1 ngày sáng) · tool xếp lại nguyên từng ngày để ra kiểu đẹp 2 sáng + 2 tối + 1 gãy, ít ngày đúp hơn", w: "🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca → 🔁 Xếp lại", k: "off tính ngày sáng chia đều xếp lại ngày đẹp ít đúp", go: { page: "xepca" } },
  { c: "D120", t: "Xếp ca đều hơn: 4 loại ngày ☀️ sáng / 🌙 tối / 🔁 dài / ✂️ gãy chia đều các NV (chênh ≤ 1) · hạn chế 2 ngày liền cùng loại và tối 22h → Ca 1 hôm sau (ô viền cam) · giờ tuần chênh ≤ 4h · NV thích sáng / tối tự học, QL sửa được · bảng 📊 Thống kê từng NV", w: "🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca (bảng 📊 dưới lịch, ⚙️ Rule xếp ca)", k: "xếp ca đều sáng tối đúp dài gãy liên tiếp ca 1 22h giờ tuần thích sáng tối thống kê nv", go: { page: "xepca" } },
  { c: "D119", t: "Rule ca mới: đăng ký bận phải chọn ca · mỗi siêu thị tối đa 2 NV bận / OFF mỗi ngày · hạn 12:00 thứ 5 · xếp ca tuyệt đối đủ người, không tự xếp OFF khi NV không đăng ký, hạn chế 12 / 3456, được ca gãy khi cần", w: "🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca → ⚙️ Rule xếp ca", k: "rule ca bận chọn ca tối đa 2 người off hạn 12h thứ 5 ca gãy đủ người hạn chế 12 3456", go: { page: "xepca" } },
  { c: "D117", t: "🗓️ Ca làm việc: 1 tab cho QL gồm Lịch bận / OFF · Lịch ca · Xếp ca & sửa ca. Sửa ô sau khi tool xếp (✏️ = NV chưa thấy) rồi bấm 🚀 Lưu & chạy ca lên HRM — NV thấy lịch mới sau bước này. File Drive tự nạp sáng T6–CN trước 9h, file tuần cũ vào thư mục \"Tuần cũ\"", w: "Menu 🗓️ Ca làm việc", k: "ca làm việc lịch ca xếp ca sửa ca hrm lịch bận off phân ca tuần cũ drive", go: { page: "ca" } },
  { c: "D116", t: "🔔 Nên nhắc ai: tool xếp NV cần nhắc theo số thật (quá hạn, bỏ lỡ, nộp trễ, cam kết chưa làm / còn xa) + nút 🔔 Nhắc / Nhắc tất cả · 📊 Bảng việc NV hôm nay (NV × hạng mục, 🟢🟡🔴) chụp 📸 gửi LINE", w: "🏠 Hôm nay → 🔔 Nên nhắc ai → 📊 Bảng việc NV", k: "nên nhắc ai nhắc nhân viên ai chưa xong việc bảng việc ảnh line xong chưa xong quá hạn bỏ lỡ", go: { page: "today" } },
  { c: "D115", t: "🔕 Nhắc gọn cho NV (bớt thông báo thừa: việc lặp lại không báo việc mới, nhắc trước hạn 1 lần, NV quen đúng hạn thì không nhắc, quá hạn nhắc lại 1 lần rồi báo QL) + ☀️🌙 tin tóm tắt sáng / cuối ngày cho QL kèm 🔔 nên nhắc ai", w: "📋 Giao việc → ⚙️ Cài đặt → 🔕 Nhắc gọn / ☀️🌙 Tin tóm tắt", k: "nhắc gọn bớt thông báo nhiều quá spam nhắc việc thông minh tóm tắt sáng cuối ngày cuối ca nên nhắc ai quản lý", go: { page: "jobs" } },
  { c: "D110", t: "📸 Agent Số liệu trực tiếp: úp ảnh BI (Doanh thu · Thi đua · Thẻ NV) bất cứ lúc nào trong ngày → AI đọc ngay → bản tin nhanh (trong ngày, lũy kế tháng, môn cần đẩy), tự cập nhật khi có ảnh mới, chép gửi nhóm, đồng hồ lượt AI miễn phí", w: "🏠 Hôm nay → 📸 Agent Số liệu trực tiếp · 📊 Số liệu → 📊 BI chính thức", k: "agent số liệu trực tiếp úp ảnh bi doanh thu thi đua realtime trong ngày bản tin nhanh chép gửi nhóm lượt ai gemini", go: { page: "today" } },
  { c: "D81", t: "🎯 Kế hoạch triển khai (chỉ quản lý): gộp các file triển khai thành 1 bảng việc có hạn, nhắc quản lý liên tục, 4 yếu tố báo cáo vùng và copy báo cáo gửi sếp", w: "🎯 Kế hoạch", k: "kế hoạch triển khai deadline hạn công việc quản lý nhắc việc báo cáo sếp vùng 4 yếu tố phần cứng tài nguyên cơ hội tuyển dụng 12/12 noel", go: { page: "plan" } },
  { c: "D82", t: "📥 Dán / úp file triển khai, tool tự đọc deadline, tạo việc và nhắc quản lý qua Google Calendar + Gmail nhận thêm", w: "🎯 Kế hoạch → 📥 Nhập việc", k: "nhập việc dán úp file excel word pdf ảnh ai đọc deadline google calendar lịch gmail nhắc thêm", go: { page: "plan" } },
  { c: "D77", t: "📅 Cam kết theo ngày: NV nào xong / gần xong / chưa xong / chưa cam kết, bảng cả tuần, từng việc đến hạn + mục tiêu %", w: "🏅 Xếp hạng → 🎯 Cam kết → 📅 Theo ngày", k: "cam kết theo ngày kiểm tra thực hiện xong chưa xong gần xong tiến độ nhân viên tuần", go: { page: "commit" } },
  { c: "D86", t: "🏢 Khảo sát: địa điểm của khu hiện sẵn (tên, địa chỉ, nhân sự, ngày lương, thu nhập), NV rà và sửa từng nơi", w: "Trang khảo sát (khaosat.html) → mỗi khu → Công ty · KCN · Chợ · Trường · Quán → Kiểm tra & xác nhận", k: "công ty trường quán địa điểm địa chỉ nhân sự thu nhập khảo sát rà", go: { page: "cv", cv: "mtk" } },
  { c: "D85", t: "🧭 Khảo sát: xác nhận đã đủ tuyến đường (thiếu thì NV bổ sung), rà chợ / khu công nghiệp / điểm đông người", w: "Trang khảo sát (khaosat.html) → mỗi khu: Đã đủ tuyến đường chưa, Công ty · KCN · Chợ", k: "đủ tuyến đường bổ sung chợ khu công nghiệp công ty khảo sát xác nhận", go: { page: "cv", cv: "mtk" } },
  { c: "D84", t: "🗺️ Trang khảo sát riêng: phân biệt số cũ / NV cập nhật, giao việc + nhắc người còn thiếu, duyệt / trả lại, tải Excel", w: "📋 Giao việc → 🗂️ CV → 📣 Truyền thông → Mở trang khảo sát (khaosat.html)", k: "khảo sát link riêng nhắc nhở nhân viên cập nhật còn thiếu kiểm tra duyệt trả lại số cũ số mới", go: { page: "cv", cv: "mtk" } },
  { c: "D90", t: "👥 Chi tiết NV (cả siêu thị xem): ma trận NV × môn thi đua, phiếu 1 NV theo ngày, cam kết + hành động · bấm 1 môn ở Thi đua siêu thị để biết ai bán", w: "🏅 Xếp hạng → 👥 Chi tiết NV · 🏢 Siêu thị → bấm môn", k: "chi tiết nhân viên ma trận môn thi đua ai bán phiếu theo ngày cam kết hành động theo dõi", go: { page: "nvtrack" } },
  { c: "D83", t: "📝 Khảo sát thực tế: NV nhập số đếm cột đèn / phướn từng tuyến trên điện thoại, công ty / trường / quán ghi đại diện cả khu · QL tải file Excel đúng mẫu", w: "📋 Giao việc → 🗂️ CV → 📣 Truyền thông", k: "khảo sát thực tế đếm cột đèn phướn nhập điện thoại tải file excel tài nguyên siêu thị", go: { page: "cv", cv: "mtk" } },
  { c: "D80", t: "🗺️ Truyền thông khớp file kế hoạch: danh sách cụm dân cư theo thứ tự mẫu, mỗi cụm 1 dòng, khảo sát từng tuyến đường (11 cột) và copy vào sheet khảo sát", w: "📋 Giao việc → 🗂️ CV → 📣 Truyền thông", k: "khảo sát khu vực tuyến đường cột đèn phướn công ty ngày lương trường học quán ăn cụm dân cư file kế hoạch", go: { page: "cv", cv: "mtk" } },
  { c: "D168", t: "Truyền thông chia 5 tab nhỏ: Tổng quan, MXH, Roadshow, Livestream, Tờ rơi; mỗi tab có 7 ngày gần nhất và việc cũ đã gộp", w: "Tab Truyền thông → tab nhỏ ở đầu trang", k: "tab nhỏ truyền thông mxh roadshow livestream tờ rơi gộp việc cũ tiktok 7 ngày", go: { page: "media" } },
  { c: "D167", t: "📣 Truyền thông hằng ngày: MXH, roadshow, livestream báo cáo bằng ảnh, nợ báo cáo thì chưa dùng chức năng khác, cảnh báo, tự báo cáo bảng Vùng", w: "Tab Truyền thông", k: "truyền thông mxh roadshow livestream ảnh báo cáo vùng nợ báo cáo 16h", go: { page: "media" } },
  { c: "D79", t: "📣 Truyền thông: mỗi NV 1 khu vực, ghi phát tờ rơi / chạy loa / MXH / treo phướn, NV ghi kết quả, QL đánh giá · copy bảng Kế hoạch MTK theo cụm dân cư dán vào mẫu", w: "📋 Giao việc → 🗂️ CV → 📣 Truyền thông", k: "truyền thông mtk marketing cụm dân cư khu vực tờ rơi chạy loa mạng xã hội treo phướn báo cáo sếp copy excel", go: { page: "cv", cv: "mtk" } },
  { c: "D43", t: "🏁 Agent Nhắc Nhở Thi Đua: so đầu kỳ → cuối kỳ từng NV / từng môn, đánh giá cam kết, hành động đã báo cáo LINE + nộp ảnh chưa, NV chưa có số", w: "🏅 Xếp hạng → 🏁 Agent", k: "agent thi đua so sánh kỳ tăng trưởng môn cam kết hành động line báo cáo chưa có số nhắc", go: { page: "race" } },
  { c: "D61", t: "🆓 Miễn việc cho NV (cả việc tool tự tạo như 📊 Úp ảnh BI): không tính trễ / bỏ lỡ, hoàn sao đã trừ", w: "Bấm vào việc → 🆓 Miễn · 📥 Duyệt → ⏰ Việc trễ → 🆓 Miễn", k: "miễn việc huỷ việc xoá trễ hạn quá hạn bỏ lỡ không tính trễ agent thi đua ảnh bi", go: { page: "duyet" } },
  { c: "D12", t: "Giao việc cho NV (theo ca / chọn người / cả bộ phận, hạn giờ, ảnh / checklist, sao trừ khi trễ / bỏ lỡ)", w: "📋 Giao việc → ➕ Giao việc → ⚡ Giao 1 lần", k: "giao việc phân công nhiệm vụ hạn deadline ảnh minh chứng checklist", go: { page: "jobs" } },
  { c: "D44", t: "🗂️ Công việc của QL: lưu link quan trọng (nhóm, tìm nhanh) + dán / kéo thả ảnh, file — tất cả lên Google Drive thư mục Tool Báo Cáo / Công việc", w: "☰ Thêm → 🗂️ Công việc", k: "công việc link quan trọng dán ảnh file drive thư mục lưu trữ tài liệu", go: { page: "qlwork" } },
  { c: "D46", t: "📥 Dán nhanh: dán tin nhắn / triển khai / khoản chi → tool tách Tiêu đề, Thông tin quan trọng, Số tiền, Phân loại, Deadline và đưa vào Quỹ / Việc quan trọng QL / Triển khai / Giao việc 1 lần · 💵 Quỹ nhập nhanh trên đầu trang", w: "Nút 📥 và 💵 trên đầu trang · ô 📥 trong ⚡ Giao 1 lần", k: "dán nhanh nhận diện tự động tiêu đề số tiền phân loại deadline quỹ nhập nhanh copy paste", go: { page: "jobs" } },
  { c: "D45", t: "🔎 Tìm kiếm toàn tool: gõ câu thường ngày (lịch PG tuần này, ai bận thứ 7, ai làm tốt / hay trễ, việc chưa nộp, biên bản…) — phân quyền theo vai trò", w: "Nút 🔎 trên đầu trang (phím /)", k: "tìm kiếm search tra cứu lịch ca bận off trễ bỏ lỡ báo cáo sai làm tốt biên bản thi đua", go: { page: "today" } },
  { c: "D42", t: "Theo dõi công việc theo hạng mục: % hoàn thành, điểm việc (hàng ngày / tuần / tháng / phát sinh), từng NV, kết quả báo cáo (ảnh + ghi chú)", w: "📋 Giao việc → 📊 Theo dõi", k: "theo dõi hạng mục phần trăm hoàn thành điểm việc kết quả báo cáo ảnh nhân viên tổng quan", go: { page: "jobs" } },
  { c: "D12", t: "Bảng việc hôm nay: ai đã nộp, quá hạn, nhắc NV qua thông báo điện thoại", w: "📋 Giao việc → 📊 Theo dõi → Bảng hôm nay", k: "bảng việc hôm nay quá hạn nhắc thông báo đẩy điện thoại", go: { page: "jobs" } },
  { c: "D12", t: "Thống kê công việc theo NV × ngày × hạng mục, số ảnh, xem ảnh từng NV, thư mục Drive", w: "📋 Giao việc → 📊 Theo dõi → Thống kê chi tiết", k: "thống kê công việc ảnh drive thư mục nhân viên hạng mục", go: { page: "jobs" } },
  { c: "D12", t: "Lịch ca: đọc file tool sắp ca trong Drive (tự động 30 phút) hoặc chọn file Excel", w: "📋 Giao việc → ⚙️ Thiết lập → 🗓️ Lịch ca", k: "lịch ca phân ca ca làm việc excel sắp ca", go: { page: "jobs" } },
  { c: "D17", t: "Xếp ca tự động theo OFF, lịch bận và rule QL; duyệt → file Drive + lịch ca", w: "📋 Giao việc → ⚙️ Thiết lập → 🤖 Xếp ca", k: "xếp ca tự động phân ca rule số người trái ca off bận", go: { page: "jobs" } },
  { c: "B1", t: "Xem / nhắc ai chưa báo cáo hôm nay", w: "Báo cáo (dải “Chưa báo cáo”)", k: "báo cáo nhắc chưa nộp", go: { page: "report" } },
  { c: "B3", t: "Nộp hộ / sửa báo cáo cho nhân viên", w: "Báo cáo → chọn nhân viên", k: "nộp hộ sửa báo cáo", go: { page: "report" } },
  { c: "B5", t: "Duyệt thưởng nóng, bán thêm, yêu cầu sửa", w: "Quản lý → Duyệt", k: "duyệt thưởng nóng bán thêm sửa", go: { tab: "approve" } },
  { c: "B7", t: "Khoá sổ ngày (không cho sửa)", w: "Quản lý → Khoá sổ", k: "khoá sổ chốt", go: { tab: "lock" } },
  { c: "B9", t: "Xem lịch sử báo cáo", w: "Lịch sử", k: "lịch sử báo cáo", go: { page: "history" } },
  { c: "C1", t: "Dán báo cáo target tháng (đầu tháng)", w: "Điểm & DT → Target tháng", k: "target tháng dán đầu tháng", go: { tab: "score", sub: "targets" }, owner: true },
  { c: "C2", t: "Giao môn / sửa target từng nhân viên", w: "Điểm & DT → Target tháng → Giao môn", k: "giao môn target nhân viên số ngày làm", go: { tab: "score", sub: "targets" } },
  { c: "C5", t: "Doanh thu QĐ lũy kế, điều chỉnh", w: "Điểm & DT → Doanh thu", k: "doanh thu dt lũy kế điều chỉnh", go: { tab: "score", sub: "revenue" } },
  { c: "C6", t: "Nhập đánh giá phục vụ (5★…1★, khiếu nại)", w: "Điểm & DT → Phục vụ", k: "phục vụ đánh giá sao khách khiếu nại", go: { tab: "score", sub: "service" } },
  { c: "C7", t: "Ghi lỗi vi phạm (−2 điểm/lỗi)", w: "Điểm & DT → Vi phạm", k: "vi phạm lỗi trừ điểm", go: { tab: "score", sub: "violations" } },
  { c: "C8", t: "Cộng / trừ sao, reset sao, reset chuỗi", w: "Điểm & DT → Sao & reset", k: "cộng sao trừ sao reset chuỗi thưởng", go: { tab: "score", sub: "stars" } },
  { c: "C9", t: "Lịch sử điều chỉnh", w: "Điểm & DT → Lịch sử", k: "lịch sử điều chỉnh log", go: { tab: "score", sub: "log" } },
  { c: "C10", t: "Bảng xếp hạng điểm (copy gửi nhóm)", w: "Xếp hạng", k: "xếp hạng điểm bxh copy", go: { page: "score" } },
  { c: "C11", t: "Xem số liệu của 1 nhân viên", w: "Của tôi → chọn nhân viên", k: "cá nhân nhân viên chi tiết", go: { page: "me" } },
  { c: "F2c", t: "Dán kết quả siêu thị → gợi ý sao từng môn", w: "Môn & sao → khung Gợi ý", k: "gợi ý sao kết quả siêu thị tập trung target thấp gần về số push", go: { tab: "items", focus: "#sgBox" }, owner: true },
  { c: "E3", t: "Báo cáo quỹ thu chi qua Telegram (lịch tự động / chọn khoảng ngày)", w: "Quản lý → Telegram (đầu mục Quỹ) · CV → 💵 Quỹ → 📤 Báo cáo Telegram", k: "quỹ thu chi telegram báo cáo tuần số dư chi tiêu", go: { page: "cv", cv: "fund" } },
  { c: "B15", t: "Báo cáo PG: số lượng, doanh thu, bán kèm, lũy kế (PG không tính sao)", w: "Báo cáo → chọn NV PG · Tổng quan → 📦 PG tháng · Cài đặt → món bán kèm PG", k: "pg báo cáo số lượng doanh thu bán kèm vas bảo hiểm psdp tai nghe sim lũy kế", go: { page: "report" } },
  { c: "H1b", t: "Tổng quan tháng: báo cáo hôm nay, DT so target từng bộ phận, vi phạm, âm sao, dẫn đầu / cần hỗ trợ", w: "Quản lý → 🏠 Tổng quan (khung đầu)", k: "tổng quan kpi doanh thu tiến độ bộ phận dẫn đầu cần hỗ trợ âm sao dashboard", go: { tab: "home", focus: ".hm-kpi" } },
  { c: "F1b", t: "Hồ sơ 360° nhân viên: báo cáo, nộp trễ, vi phạm, tài khoản, lịch OFF", w: "Quản lý → Nhân sự → bấm tên", k: "hồ sơ nhân viên 360 nhân sự báo cáo nộp trễ vi phạm tài khoản âm sao", go: { tab: "staff" } },
  { c: "D161", t: "Tiếng Anh: nhân viên TGDĐ học tự nguyện, không bắt buộc, không tính quên", w: "Tab Tiếng Anh → Theo dõi → Học tự nguyện", k: "tiếng anh tgdđ thế giới di động tự nguyện không bắt buộc", go: { page: "english" } },
  { c: "D160", t: "Báo rõ lý do từng bạn không đăng ký bận được", w: "CV → Lịch bận", k: "không đăng ký bận được lý do khoá 0 sao trễ cam kết tiếng anh đủ người", go: { page: "cv", cv: "busy" } },
  { c: "D159", t: "Sao tự động: agent xếp nhóm môn ngày 1 và thứ 2, đổi bằng cách nhắn", w: "Sao và luật · bot Telegram: sao …", k: "sao tự động nhóm môn chủ lực gần về số quan tâm thưởng phạt trừ sao luật không báo cáo bận", go: { page: "stars" } },
  { c: "F2q", t: "Chỉnh nhanh +/− sao, Bật/Tắt môn từng bộ phận", w: "Quản lý → Môn & sao → ⚡ Chỉnh nhanh", k: "chỉnh nhanh sao thưởng phạt bật tắt môn bộ phận không trừ sao", go: { tab: "items" } },
  { c: "F2", t: "Danh mục môn, target, X2/X3 (thêm/xoá môn)", w: "Quản lý → Môn & sao → 📋 Bảng chi tiết", k: "môn sao thưởng phạt x2 x3 thêm xoá target", go: { tab: "items" }, owner: true },
  { c: "F2b", t: "Luật trừ sao (ngày bắt đầu trừ, tăng ca, hệ số)", w: "Cài đặt → Thưởng & trừ sao", k: "trừ sao chuỗi tăng ca hệ số lũy tiến", go: { tab: "settings", focus: "#starCard" }, owner: true },
  { c: "C3", t: "Target báo cáo ngày (200%, tối thiểu 0,5)", w: "Cài đặt → Cài đặt chung", k: "target ngày 200% tối thiểu", go: { tab: "settings", focus: "#genCard" }, owner: true },
  { c: "F4", admin: true, t: "Ẩn trang / chức năng với nhân viên", w: "Cài đặt → Ẩn trang", k: "ẩn trang chức năng nhân viên", go: { tab: "settings", focus: "#hideCard" }, owner: true },
  { c: "F5", t: "Trọng số điểm, giờ chốt, phạt trễ, TikTok…", w: "Cài đặt → Cài đặt chung", k: "trọng số giờ chốt trễ tiktok roadshow", go: { tab: "settings", focus: "#genCard" }, owner: true },
  { c: "F1c", t: "Khoá / Mở lại nhân viên: khoá riêng công việc, số liệu, ca, thông báo; tạm khoá đăng nhập; nghỉ việc", w: "Quản lý → Nhân sự → nút Khoá", k: "khoá khóa mở lại tài khoản nhân viên nghỉ việc tạm khoá đăng nhập công việc số liệu data", go: { tab: "staff" }, owner: true },
  { c: "F1", t: "Thêm / ẩn nhân viên, đổi bộ phận", w: "Quản lý → Nhân sự", k: "nhân viên thêm ẩn bộ phận", go: { tab: "staff" } },
  { c: "A2", t: "Cấp / đặt lại mật khẩu nhân viên", w: "Quản lý → Tài khoản NV", k: "mật khẩu tài khoản đăng nhập", go: { tab: "accounts" }, owner: true },
  { c: "A3", admin: true, t: "Phân quyền quản lý, đặt mật khẩu cho quản lý", w: "Quản lý → Phân quyền", k: "phân quyền quản lý email mật khẩu trưởng ca", go: { tab: "members" }, owner: true },
  { c: "E1", t: "Telegram: bật/tắt, giờ + ngày gửi từng mục (hằng ngày / tuần / chọn thứ)", w: "Quản lý → Telegram", k: "telegram tin nhắn tóm tắt lịch gửi giờ gửi thứ", go: { tab: "telegram" } },
  { c: "D1", t: "TikTok, vệ sinh, lịch bận, roadshow", w: "CV", k: "tiktok vệ sinh lịch bận roadshow cv", go: { page: "cv" } },
  { c: "D10", t: "Úp biên bản vi phạm (ảnh lưu Drive), xem số lần vi phạm", w: "📋 Giao việc → 🗂️ CV → 📄 Biên bản", k: "biên bản vi phạm lỗi ảnh drive số lần kỷ luật", go: { page: "cv", cv: "vio" } },
  { c: "D8", t: "Khu vực vệ sinh: người phụ trách + tiêu chí, NV báo xong", w: "CV → 🧹 Vệ sinh → Khu vực vệ sinh", k: "khu vực vệ sinh tiêu chí phụ trách tủ phone đồng hồ kho", go: { page: "cv", cv: "clean" } },
  { c: "D9", t: "Nhắc NV theo lịch đăng ký vệ sinh (trên tool + Telegram sáng)", w: "Tự động · giờ Telegram ở Quản lý → Telegram", k: "nhắc việc nhắc vệ sinh lịch đăng ký trực", go: { tab: "telegram" } },
  { c: "C12", t: "Cập nhật lũy kế tuần (thứ 2 / mở khoá), loại tính từng môn", w: "Quản lý → Điểm & DT → 📈 Lũy kế tuần", k: "lũy kế cập nhật thứ 2 mở khoá số lượng doanh thu thực quy đổi loại môn", go: { tab: "score", sub: "cum" } },
  { c: "D11", t: "Phát tờ rơi: nhập số tờ → tự chia tuyến, ngày, nhân sự (NV + PG); NV nộp ảnh album; Telegram báo đúng giờ hạn", w: "📋 Giao việc → 🗂️ CV → 📄 Tờ rơi", k: "tờ rơi phát tuyến đường chợ bản đồ đợt phát album room", go: { page: "cv", cv: "flyer" } },
  { c: "D166", t: "Tờ rơi theo khu: kế hoạch từ file Cơ hội, chia người từng đoạn đường, khách hàng từ tờ rơi, hiệu quả từng khu, in tem mã khu", w: "📋 Giao việc → 🗂️ CV → 📄 Tờ rơi", k: "tờ rơi khu khách hàng mới tham khảo hẹn ghé hiệu quả tem mã qr kế hoạch cơ hội", go: { page: "cv", cv: "flyer" } },
  { c: "C13", t: "Thưởng sao theo hạng tháng, xếp riêng TGDĐ / Topzone (4000-3500-3000-2500-2000)", w: "Quản lý → Điểm & DT → 🏆 Thưởng hạng", k: "thưởng hạng top 5 xếp hạng tháng sao 4000 3500 3000 2500 2000 chốt", go: { tab: "score", sub: "rank" } },
  { c: "B14", t: "Việc cần làm trong báo cáo cuối ngày (TikTok, vệ sinh, roadshow, CV, thứ 2, bận T5…)", w: "Báo cáo (tự động)", k: "việc cần làm nhắc nhân viên báo cáo cuối ngày tiktok vệ sinh roadshow", go: { page: "report" } },
  { c: "B13", t: "Báo cáo truyền thông ngày (tổng tháng từng NV)", w: "Quản lý → Điểm & DT → 📣 Truyền thông", k: "truyền thông line báo cáo truyền thông", go: { tab: "score", sub: "media" } },
  { c: "D3b", t: "Khoá đăng ký bận/OFF sau 22h thứ 5", w: "CV → Lịch bận · Cài đặt BUSY_DEADLINE_HM", k: "đăng ký bận off hạn 22h thứ 5 khoá", go: { page: "cv", cv: "busy" } },
  { c: "D6", t: "Quỹ thu chi (thêm, sửa, xoá, thống kê, CSV)", w: "📋 Giao việc → 🗂️ CV → 💵 Quỹ · nút 💵 trên đầu trang", k: "quỹ thu chi tiền số dư chi phí", go: { page: "cv", cv: "fund" } },
  { c: "F6", t: "Nhật ký thao tác", w: "Quản lý → Nhật ký", k: "nhật ký audit", go: { tab: "audit" }, owner: true },
  { c: "G2", t: "Luật đang áp dụng (cho nhân viên xem)", w: "Rule", k: "rule luật quy tắc", go: { page: "rules" } },
];

const PLAN = [
  { id: "day", icon: "☀️", t: "Hằng ngày", steps: [
    ["Sáng: dán kết quả siêu thị → áp dụng sao để đẩy môn yếu", "F2c"],
    ["Duyệt thưởng nóng / bán thêm / yêu cầu sửa", "B5"],
    ["Xem NV đã đọc việc triển khai, việc QL sắp tới hạn", "D7b"],
    ["Sau giờ chốt: nhắc người chưa báo cáo", "B1"]] },
  { id: "week", icon: "📅", t: "Thứ 2 hằng tuần", steps: [
    ["Kiểm tra miệng Tiếng Anh các bạn Topzone, 3 phút mỗi bạn", "D144"],
    ["Nhắc / kiểm tra NV cập nhật lũy kế DT + môn (đúng loại)", "C12"], ["Nhập phục vụ tuần trước", "C6"], ["Ghi vi phạm (nếu có)", "C7"], ["Copy bảng xếp hạng tuần gửi nhóm", "C10"], ["Cuối tháng: xem & chốt thưởng hạng (top 5 mỗi bộ phận)", "C13"]] },
  { id: "mstart", icon: "🚀", t: "Đầu tháng", steps: [
    ["Dán báo cáo target tháng (DT + môn thi đua)", "C1"], ["Tick môn Tập trung / Target thấp, áp dụng sao", "F2c"],
    ["Kiểm tra số ngày làm, giao môn riêng nếu cần", "C2"], ["Reset sao / chuỗi (nếu áp dụng kỳ mới)", "C8"]] },
  { id: "mend", icon: "🏁", t: "Cuối tháng", steps: [
    ["Kiểm tra / điều chỉnh doanh thu lũy kế", "C5"], ["Nhập phục vụ cả tháng", "C6"],
    ["Chốt bảng xếp hạng tháng (So target cả tháng → Copy)", "C10"], ["Khoá sổ các ngày đã chốt", "B7"]] },
];
const periodKey = (id) => { const t = vnToday(); return id === "day" ? t : id === "week" ? weekStart(t) : t.slice(0, 7) + id; };
const LS = "thidua-v2-plan";
const readTicks = () => { try { return JSON.parse(localStorage.getItem(LS) || "{}"); } catch { return {}; } };
const saveTicks = (o) => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch { /* bỏ qua */ } };
const feat = (c) => FEATURES.find((f) => f.c === c);
const allowed = (f) => f && (!f.owner || isOwner()) && (!f.admin || isAdmin());

// 📊 Tổng quan tháng (H1b): hàng chỉ số + doanh thu từng bộ phận so target (vạch = tiến độ chuẩn hôm nay) + dẫn đầu / cần hỗ trợ.
// Số liệu lấy từ score_board (đã lọc phạm vi xem ở máy chủ: quản lý chỉ thấy doanh thu bộ phận mình).
function kpiHtml(t, staff, done, board, pgRows = []) {
  const vis = new Set(staff.map((s) => s.id)), rows = board.filter((r) => vis.has(r.staff_id));
  // 📦 PG (B15): tổng tháng (số đầu kỳ + các ngày) và số hôm nay của từng PG
  const pgDepts = setting("PG_DEPTS", ["PG"]) || ["PG"], pgStaff = staff.filter((s) => pgDepts.includes(s.dept));
  const pgSum = (id) => pgRows.filter((r) => r.staff_id === id).reduce((a, r) => ({ q: a.q + (Number(r.qty) || 0), r: a.r + (Number(r.revenue) || 0) }), { q: 0, r: 0 });
  const pgToday = (id) => pgRows.find((r) => r.staff_id === id && r.kind === "day" && r.report_date === t);
  const pgHtml = pgStaff.length ? `<div class="kpg"><h3>📦 PG tháng ${t.slice(5, 7)}</h3><div class="tbl-wrap"><table class="nosort"><thead><tr><th>PG</th><th class="num">SL tháng</th><th class="num">DT tháng</th><th>Hôm nay</th></tr></thead><tbody>
    ${pgStaff.map((s) => { const m = pgSum(s.id), d = pgToday(s.id);
      return `<tr><td><b>${esc(s.name)}</b></td><td class="num">${fmt(m.q, 2)}</td><td class="num">${fmt(m.r, 2)}</td><td class="small">${d ? `✅ SL ${fmt(d.qty, 2)} · DT ${fmt(d.revenue, 2)}` : '<span class="neg">⚠️ chưa báo cáo</span>'}</td></tr>`; }).join("")}
    </tbody></table></div></div>` : "";
  const dim = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0)).getUTCDate(), pace = Math.min(1, Number(t.slice(8, 10)) / dim);
  const unit = setting("REVENUE_UNIT", "");
  const n = staff.length, repPct = n ? Math.round(done.size / n * 100) : 0;
  // Doanh thu: score_board chia target theo số ngày đã qua (so tiến độ) → nhân lại để ra target cả tháng
  const depts = new Map();
  for (const r of rows) {
    if (r.revenue == null || r.revenue_target == null || !(Number(r.revenue_target) > 0)) continue;
    const d = depts.get(r.dept || "Khác") || { rev: 0, tg: 0 };
    d.rev += Number(r.revenue) || 0; d.tg += Number(r.revenue_target) / pace; depts.set(r.dept || "Khác", d);
  }
  const all = [...depts.values()].reduce((a, d) => ({ rev: a.rev + d.rev, tg: a.tg + d.tg }), { rev: 0, tg: 0 });
  const state = (pct) => { const gap = Math.round((pct - pace) * 100);
    return gap >= 0 ? { cls: "good", txt: `✅ Đạt tiến độ (+${gap}%)` } : gap >= -15 ? { cls: "warn", txt: `⚠️ Chậm ${-gap}% so tiến độ` } : { cls: "bad", txt: `🔴 Chậm ${-gap}% so tiến độ` }; };
  const vio = rows.reduce((a, r) => a + (Number(r.violations) || 0), 0), vioPts = rows.reduce((a, r) => a + (Number(r.violation_points) || 0), 0);
  const neg = staff.filter((s) => Number(s.total_star) < 0);
  const ranked = rows.filter((r) => r.total != null).sort((a, b) => Number(b.total) - Number(a.total));
  const top = ranked.slice(0, 3), bottom = ranked.slice(Math.max(3, ranked.length - 3)).reverse();   // không trùng người với Dẫn đầu
  const allPct = all.tg ? all.rev / all.tg : null, allSt = allPct != null ? state(allPct) : null;
  const tile = (label, value, sub, extra = "") => `<div class="kpi-tile"><small>${label}</small><b>${value}</b>${extra}${sub ? `<span class="tiny muted">${sub}</span>` : ""}</div>`;
  const meter = (pct, cls) => `<span class="kmeter ${cls}"><i style="width:${Math.max(0, Math.min(100, pct * 100)).toFixed(1)}%"></i><em style="left:${(pace * 100).toFixed(1)}%" title="Tiến độ chuẩn hôm nay ${Math.round(pace * 100)}%"></em></span>`;
  const person = (r) => `<li><span class="kr-n">${r.rank ?? ""}</span><span class="grow"><b>${esc(r.name)}</b> <span class="tiny muted">${esc(r.dept || "")}</span></span><b>${fmt(r.total, 1)}</b></li>`;
  return `<div class="card hm-kpi" style="margin-bottom:14px"><div class="card-h"><h2>📊 Tổng quan tháng ${t.slice(5, 7)}/${t.slice(0, 4)}</h2><span class="small muted">đến ${dm(t)} · tiến độ chuẩn ${Math.round(pace * 100)}%</span></div>
    <div class="kpi-row">
      ${tile("Đã báo cáo hôm nay", `${done.size}/${n}`, done.size >= n ? "✅ đủ cả" : `còn ${n - done.size} người · ${repPct}%`, `<span class="kmeter ${done.size >= n ? "good" : "info"} flat"><i style="width:${repPct}%"></i></span>`)}
      ${allPct != null ? tile(`Doanh thu QĐ tháng${unit ? ` (${esc(unit)})` : ""}`, `${Math.round(allPct * 100)}%`, `${fmt(all.rev, 1)} / ${fmt(all.tg, 1)} · ${allSt.txt}`) : tile("Doanh thu QĐ tháng", "—", "chưa có target doanh thu")}
      ${tile("Vi phạm tháng", fmt(vio), vio ? `−${fmt(vioPts, 1)} điểm xếp hạng` : "✅ chưa có lỗi")}
      ${tile("Nhân viên âm sao", fmt(neg.length), neg.length ? neg.slice(0, 3).map((s) => `${esc(s.name)} (${fmt(s.total_star)}⭐)`).join(", ") : "✅ không có")}
    </div>
    ${depts.size ? `<div class="kdepts">${[...depts].sort((a, b) => a[0].localeCompare(b[0], "vi")).map(([name, d]) => { const pct = d.tg ? d.rev / d.tg : 0, s = state(pct);
      return `<div class="kdept" title="${esc(name)}: ${fmt(d.rev, 1)} / ${fmt(d.tg, 1)} ${esc(unit)} · tiến độ chuẩn ${Math.round(pace * 100)}%"><span class="kd-name">${esc(name)}</span>${meter(pct, s.cls)}<span class="kd-fig"><b>${Math.round(pct * 100)}%</b> <span class="tiny muted">${fmt(d.rev, 1)}/${fmt(d.tg, 1)}</span></span><span class="kd-st tiny ${s.cls}">${s.txt}</span></div>`; }).join("")}
      <p class="tiny muted" style="margin:4px 0 0">Thanh = doanh thu QĐ lũy kế / target tháng của bộ phận · vạch đứng = mức cần đạt tính đến hôm nay.</p></div>` : ""}
    ${ranked.length ? `<div class="krank"><div><h3>🏆 Dẫn đầu</h3><ol>${top.map(person).join("")}</ol></div>${bottom.length ? `<div><h3>🆘 Cần hỗ trợ</h3><ol>${bottom.map(person).join("")}</ol></div>` : ""}
      <button class="btn small ghost" data-go="C10" type="button">Xem bảng xếp hạng →</button></div>` : ""}
    ${pgHtml}
  </div>`;
}

export async function home(body, nav) {
  const t = vnToday(), month = t.slice(0, 8) + "01", lastWs = addDays(weekStart(t), -7), staff = visibleStaff();
  let pgRows = [];
  body.innerHTML = `<div class="empty">Đang tải…</div>`;
  const [rep, tg, rat, board] = await Promise.all([
    sb.from("daily_results").select("staff_id").eq("report_date", t),
    sb.from("monthly_targets").select("staff_id,revenue_target,items").eq("month", month),
    sb.from("ratings").select("staff_id").lte("period_start", addDays(lastWs, 6)).gte("period_end", lastWs),
    rpc("score_board", { p_from: month, p_to: t, p_full: false }).then(rankFilter).catch(() => []),
    sb.from("pg_reports").select("staff_id,kind,report_date,qty,revenue").gte("report_date", month).lte("report_date", t),
  ]).then((r) => { pgRows = r[4]?.data || []; return r; });
  if (!body.isConnected) return;
  const done = new Set((rep.data || []).map((r) => r.staff_id)), miss = staff.filter((s) => !done.has(s.id));
  const tgm = new Map((tg.data || []).map((r) => [r.staff_id, r])), noTarget = staff.filter((s) => !tgm.get(s.id)?.items?.length || tgm.get(s.id)?.revenue_target == null);
  const rated = new Set((rat.data || []).map((r) => r.staff_id)), noRate = staff.filter((s) => !rated.has(s.id));
  const lastPaste = S.items.map((i) => i.store_pct_at).filter(Boolean).sort().pop() || null;
  const pasteAge = lastPaste ? Math.round((new Date(t) - new Date(lastPaste)) / 864e5) : null;
  const pend = (S.pending.proposals || 0) + (S.pending.changes || 0) + (S.pending.hot || 0);
  const tele = setting("NOTIFY_ENABLED", false) === true;
  const card = (ok, icon, title, val, sub, c, label = "Mở") => `<div class="hm-card ${ok ? "ok" : "todo"}"><div class="hm-ic">${icon}</div><div class="hm-tx"><small>${title}</small><b>${val}</b>${sub ? `<span class="tiny muted">${sub}</span>` : ""}</div>${allowed(feat(c)) ? `<button class="btn small" data-go="${c}" type="button">${label}</button>` : ""}</div>`;
  const ticks = readTicks();
  body.innerHTML = `${kpiHtml(t, staff, done, board || [], pgRows)}
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h2>⚡ Việc cần làm ngay</h2><span class="small muted">${dmy(t)}</span></div>
      <div class="hm-grid">
        ${card(!pend, "📥", "Chờ duyệt", pend ? `${pend} mục` : "Không có", pend ? `thưởng nóng ${S.pending.hot || 0} · bán thêm ${S.pending.proposals || 0} · sửa ${S.pending.changes || 0}` : "", "B5", "Duyệt")}
        ${card(!miss.length, "📝", "Chưa báo cáo hôm nay", `${miss.length}/${staff.length}`, miss.slice(0, 4).map((s) => esc(s.name)).join(", ") + (miss.length > 4 ? "…" : ""), "B1", "Xem")}
        ${card(!noTarget.length, "🎯", "Target tháng " + t.slice(5, 7), noTarget.length ? `${noTarget.length} NV thiếu` : "Đủ", noTarget.length ? "thiếu target DT hoặc chưa giao môn" : "", noTarget.length && isOwner() ? "C1" : "C2", noTarget.length ? "Khai báo" : "Xem")}
        ${isOwner() ? card(pasteAge !== null && pasteAge <= 2, "📊", "Kết quả siêu thị dán lần cuối", lastPaste ? dm(lastPaste) : "Chưa dán", pasteAge > 2 ? `đã ${pasteAge} ngày — nên cập nhật sao` : "", "F2c", "Dán") : ""}
        ${card(!noRate.length, "🤝", `Phục vụ tuần ${dm(lastWs)}–${dm(addDays(lastWs, 6))}`, noRate.length ? `${noRate.length} NV chưa có` : "Đã nhập", "", "C6", "Nhập")}
        ${card(tele, "📣", "Telegram", tele ? "Đang bật" : "Đang tắt", "", "E1", "Cài")}
      </div></div>

    <div class="card" style="margin-bottom:14px"><div class="card-h"><h2>🗓️ Lịch quản lý</h2><span class="small muted">Tick khi làm xong · tự làm mới theo ngày/tuần/tháng</span></div>
      <div class="hm-plan">${PLAN.map((p) => { const key = periodKey(p.id), tk = ticks[key] || [], steps = p.steps.filter(([, c]) => allowed(feat(c)));
        return `<div class="hm-col"><h3>${p.icon} ${p.t} <span class="pill ${tk.length >= steps.length ? "ok" : "mute"}">${Math.min(tk.length, steps.length)}/${steps.length}</span></h3>
          ${steps.map(([s, c], i) => `<div class="hm-step"><label class="inline"><input type="checkbox" data-tick="${key}" value="${i}" ${tk.includes(i) ? "checked" : ""}> <span>${esc(s)}</span></label><button class="btn small ghost" data-go="${c}" type="button">→</button></div>`).join("")}</div>`; }).join("")}</div></div>

    <div class="card" style="margin-bottom:14px"><div class="card-h"><h2>🔎 Tìm chức năng</h2></div>
      <input id="hmQ" placeholder="Gõ việc cần làm, VD: trừ sao, mật khẩu, phục vụ, target, ẩn trang…" autocomplete="off">
      <div class="hm-list" id="hmList"></div>
      <p class="tiny muted" style="margin:8px 0 0">Mã (B5, C6…) trùng với file TOOL.md trong repo — nhờ sửa thì gửi “Sửa &lt;mã&gt;: …”.</p></div>

    ${isOwner() ? `<div class="card"><div class="card-h"><h2>🛠️ Tuỳ chỉnh nhanh</h2></div><div class="chips">
      ${["F2b", "F2c", "C3", "F5", "F4", "E1", "A2"].map((c) => `<button class="chip" data-go="${c}" type="button">${esc(feat(c).t)}</button>`).join("")}</div></div>` : ""}`;
  const list = (q) => {
    const words = q.toLowerCase().normalize("NFC").split(/\s+/).filter(Boolean);
    const rows = FEATURES.filter(allowed).filter((f) => !words.length || words.every((w) => (f.t + " " + f.k + " " + f.w + " " + f.c).toLowerCase().includes(w)));
    $("#hmList").innerHTML = rows.map((f) => `<button class="hm-item" data-go="${f.c}" type="button"><span class="pill mute">${f.c}</span><span class="grow"><b>${esc(f.t)}</b><span class="tiny muted">${esc(f.w)}</span></span><span>→</span></button>`).join("") || `<p class="muted small">Không thấy — thử từ khác.</p>`;
  };
  list("");
  $("#hmQ").oninput = (e) => list(e.target.value);
  body.onclick = (e) => {
    const g = e.target.closest("[data-go]"); if (g) { const f = feat(g.dataset.go); if (f) nav(f.go); return; }
  };
  body.onchange = (e) => {
    const cb = e.target.closest("[data-tick]"); if (!cb) return;
    const o = readTicks(), k = cb.dataset.tick, v = Number(cb.value), arr = new Set(o[k] || []);
    cb.checked ? arr.add(v) : arr.delete(v); o[k] = [...arr];
    for (const key of Object.keys(o)) if (!PLAN.some((p) => periodKey(p.id) === key)) delete o[key]; // dọn kỳ cũ
    saveTicks(o); home(body, nav);
  };
}
