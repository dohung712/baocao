// Trang Rule: quy tắc vận hành, hiển thị theo cài đặt hiện tại
import { esc, fmt, dm } from "../ui.js";
import { S, setting } from "../store.js";
import { readRules, ladderRows, multLabel, NO_OT } from "../star-rules.js";
import { starPoints } from "./admin-suggest.js";
import { autoCfg, autoOn, autoSoon, busyRulesHtml, levelTable, rulesHtml } from "../star-card.js";   // D159

export async function render(view) {
  const n = (k, d) => fmt(setting(k, d), 2);
  const late = Number(setting("LATE_STEP", 100));
  const items = [...S.items].filter((i) => i.active).sort((a, b) => a.sort - b.sort);
  const R = readRules(), SP = starPoints();
  view.innerHTML = `<div class="page-h"><div><h1>Quy tắc vận hành (Rule)</h1><p>Tự cập nhật theo cài đặt hiện tại của siêu thị</p></div></div>
  ${autoSoon() ? `<div class="hn st"><div class="st-2"><section class="hn-card"><div class="hn-h"><h2>Mức sao mỗi nhóm môn</h2>${autoOn() ? "" : `<span class="warn">Từ ${dm(autoCfg().from)}</span>`}</div>${levelTable(autoCfg())}</section><section class="hn-card"><div class="hn-h"><h2>Luật cộng và trừ sao</h2></div>${rulesHtml(autoCfg())}</section></div></div>` : ""}
  <div class="grid2 doc${autoOn() ? " st-off" : ""}">
    <div class="card"><h2>1. Nộp báo cáo & kỷ luật trễ</h2>
      <ul><li>Báo cáo ca ngày nộp trước <b>${esc(setting("CUTOFF_TIME", "22:20"))}</b>. Nộp cho ngày đã qua cũng tính là trễ.</li>
      <li>Phạt lũy tiến theo số lần trễ trong tháng: lần 1 <b class="neg">−${fmt(late)}⭐</b>, lần 2 <b class="neg">−${fmt(late * 2)}⭐</b>, lần 3 <b class="neg">−${fmt(late * 3)}⭐</b>… lần N: −N × ${fmt(late)}⭐.</li>
      <li>Sửa báo cáo đã nộp sau giờ chốt, hoặc ngày đã <b>khoá sổ</b>: gửi yêu cầu sửa kèm lý do, quản lý duyệt mới cập nhật.</li></ul></div>
    <div class="card" data-old><h2>2. Về số & thưởng sao</h2>
      <ul><li>Thực đạt ≥ target ngày → <b>Về số</b>, được sao thưởng của môn.</li>
      <li>Target báo cáo ngày = <b>${n("DAILY_TARGET_PCT", 200)}%</b> × (target thi đua tháng ÷ số ngày làm việc), làm tròn lên, tối thiểu <b>${n("DAILY_TARGET_MIN", 0.5)}</b>. Bảng xếp hạng thi đua vẫn tính theo target tháng.</li>
      <li>Môn đánh dấu <b>X2</b> đạt ≥ <b>${n("DOUBLE_BONUS_RATE", 150)}%</b> target → sao thưởng ×2. Môn <b>X3</b>: ≥ ${n("DOUBLE_BONUS_RATE", 150)}% → ×2, ≥ <b>${n("TRIPLE_BONUS_RATE", 200)}%</b> → ×3.</li>
      <li>Target, sao thưởng, sao phạt khai báo ở <b>Quản lý → Môn thi đua</b>; riêng từng nhân viên ở <b>Quản lý → Target NV</b>.</li>
      <li>Bán thêm ngoài danh mục: đề xuất sao khi nộp báo cáo, quản lý duyệt mới cộng.</li></ul></div>
    <div class="card" data-old><h2>3. Chuỗi chưa về số</h2>
      <ul><li>Đếm riêng từng nhân viên, từng môn: số ngày liên tiếp chưa về số (tính các ngày <b>trước</b> ngày đang báo cáo).</li>
      <li>Có 1 ngày về số → chuỗi về 0. Ngày không báo cáo (nghỉ/OFF): bỏ qua, chuỗi giữ nguyên.</li>
      <li>Chọn <b>Tăng ca</b>: không trừ sao, chuỗi giữ nguyên (không +1). Bị trừ sao: chuỗi vẫn +1. Quản lý có thể reset chuỗi.</li>
      <li>Bắt đầu trừ sao từ ngày chưa đạt thứ <b>${R.STREAK_PENALTY_STAR + 1}</b>${R.STREAK_OVERTIME >= NO_OT ? " (không dùng tăng ca)" : `; được tăng ca thay trừ sao từ ngày thứ <b>${R.STREAK_OVERTIME + 1}</b>`}. Không đủ sao để trừ → chuyển tăng ca.</li></ul></div>
    <div class="card" data-old><h2>4. Chưa đạt liên tiếp → trừ sao</h2>
      <p>Ví dụ môn có sao phạt <b>100⭐</b> (số sao trừ = sao phạt × hệ số):</p>
      <div class="tbl-wrap"><table><thead><tr><th>Chưa đạt liên tiếp</th><th>Kết quả</th></tr></thead><tbody>${ladderRows(R, 100, 10)}</tbody></table></div></div>
    <div class="card"><h2>5. ${autoOn() ? "Thưởng nóng" : "Sao theo kết quả siêu thị & thưởng nóng"}</h2>
      <p data-old>Quản lý cập nhật sao từng môn theo kết quả siêu thị (1 điểm = +${fmt(SP.bonus)} / −${fmt(SP.penalty)}⭐):</p>
      <ul><li data-old>🎯 Môn tập trung của tháng: <b>${fmt(SP.focus)} điểm</b> (+${fmt(SP.focus * SP.bonus)} / −${fmt(SP.focus * SP.penalty)}⭐)</li>
      <li data-old>🌱 Môn target thấp chạy đầu tháng: <b>${fmt(SP.low)} điểm</b> (+${fmt(SP.low * SP.bonus)} / −${fmt(SP.low * SP.penalty)}⭐)</li>
      <li data-old>⚡ Môn gần về số (dự kiến ${fmt(SP.near_min)}–100%): <b>${fmt(SP.near)} điểm</b> (+${fmt(SP.near * SP.bonus)} / −${fmt(SP.near * SP.penalty)}⭐)</li>
      <li data-old>✅ Môn siêu thị đã về số lũy kế: <b>0 sao</b>, không trừ sao. Môn khác: ${fmt(SP.other)} điểm.</li>
      <li>🔥 <b>Thưởng nóng</b> (tối đa ${fmt(setting("HOT_MAX", 1000))}⭐): môn target thấp, bán trong 1 ngày đạt ${(Array.isArray(setting("HOT_TIERS", null)) ? setting("HOT_TIERS", null) : [[30, 600], [40, 800], [50, 1000]]).map((t) => `${t[0]}% → ${fmt(t[1])}⭐`).join(" · ")} target tháng của siêu thị — quản lý duyệt.</li></ul>
      <p class="small muted" data-old>Sao hiện tại từng môn xem ở bảng “Danh mục môn hiện tại” bên dưới.</p></div>
    <div class="card"><h2>6. Công việc (CV)</h2>
      <ul><li><b>TikTok</b>: hạn Thứ 3 & Thứ 6, cần link TikTok + link Facebook cá nhân, link phải mới (không trùng của mình và người khác). Nộp <b>trước</b> ngày hạn <b class="pos">+${n("TIKTOK_REWARD", 100)}⭐</b>; nộp đúng ngày hạn không thưởng, không trừ; quá hạn chưa nộp trừ <b class="neg">−${n("TIKTOK_PENALTY", 300)}⭐/ngày</b> vào báo cáo cuối ngày.</li>
      <li><b>Vệ sinh</b>: mỗi ngày 1 người đăng ký, nộp đúng 3 ảnh.</li>
      <li><b>Lịch bận/OFF</b>: mỗi siêu thị tối đa ${n("BUSY_MAX_STORE", 2)} người bận / OFF mỗi ngày (cả T7, CN); bận phải chọn ca; hạn đăng ký tuần sau ${esc(String(setting("BUSY_DEADLINE_HM", "12:00")))} thứ 5. Siêu thị dự kiến dưới đích thì đăng ký phải chờ quản lý duyệt, trừ bạn có doanh thu cá nhân dự kiến đạt đích.</li>
      <li><b>Cam kết đầu ca</b>: nhận trong 30 phút đầu ca rồi gửi ảnh lên nhóm LINE; chưa nhận thì chưa hoàn tất được việc khác. Trễ trong tháng: lần 1 nhắc, lần 2 trừ 100 sao, từ lần 3 khoá đăng ký bận / OFF tuần tiếp theo. Cuối ngày báo cáo % hoàn thành và hành động đã làm.</li>
      <li><b>MỤC TIÊU</b>: sáng thứ 2 siêu thị phải có số môn dự kiến từ 100% bằng số môn quản lý đặt cho tháng (chưa đặt thì nửa số môn cộng 1) và doanh thu dự kiến đạt đích tháng. Môn còn thiếu chia theo ca và sức bán của từng bạn, đưa vào cam kết mỗi sáng; bạn tự chỉnh sức bán được, không dưới mức min.</li>
      <li><b>Mục tiêu ngày</b> (siêu thị và từng bạn): dự kiến từ đích tháng trở lên thì bằng target × đích ÷ số ngày của tháng, không giảm thấp hơn. Dự kiến dưới đích thì lấy phần còn thiếu chia cho số ngày còn lại, tối đa 200% target ngày.</li>
      <li><b>Roadshow</b>: khung sáng 6h–10h30, chiều 15h–18h; mỗi lượt ≥ ${n("RS_MIN_KM", 5)} km, ≥ ${n("RS_MIN_MIN", 30)} phút, 3–6 ảnh.</li>
      <li>Đã đăng ký thì nhân viên không tự xoá được, chỉ quản lý xoá. Riêng lịch bận tự bỏ được trước hạn.</li></ul></div>
  </div>
  <div class="card st" style="margin-top:14px;display:block"><h2>7. Khi nào không đăng ký bận được</h2>${busyRulesHtml()}</div>
  <div class="card doc" style="margin-top:14px" ${autoOn() ? "hidden" : ""}><h2>Danh mục môn hiện tại</h2>
    <div class="tbl-wrap"><table><thead><tr><th>Áp dụng</th><th>Môn</th><th class="num">Target/ngày</th><th class="num">Thưởng</th><th class="num">Phạt</th><th>Nhân sao</th></tr></thead><tbody>
    ${items.map((i) => `<tr><td>${esc(i.store)}</td><td>${esc(i.name)}</td><td class="num">${fmt(i.target, 2)}</td><td class="num pos">+${fmt(i.bonus_star)}</td><td class="num neg">−${fmt(i.penalty_star)}</td><td>${multLabel(i)}${i.focus ? " 🎯" : ""}${i.low_target ? " 🌱" : ""}</td></tr>`).join("") || `<tr><td colspan="6" class="empty">Chưa có môn</td></tr>`}</tbody></table></div></div>`;
}
