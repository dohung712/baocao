// 10/12/2026 📸 Agent Số liệu trực tiếp — BẢN TIN NHANH từ số BI (ảnh QL úp trong ngày).
// Chỉ tính toán từ kết quả loadBi(): KHÔNG gọi AI (không tốn lượt Gemini miễn phí), KHÔNG dùng giao diện → chạy được trong node để kiểm thử.
// Mọi số tiền của BI tính bằng TRIỆU đồng (895 = 895 triệu, 2929 = 2,93 tỷ).
import { revDay } from "./week-lib.js";
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const dm = (d) => (d ? `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}` : "");
const vn = (ms) => new Date(ms + 7 * 36e5).toISOString();   // giờ Việt Nam (đọc bằng .slice, không dùng múi giờ máy)
const hm = (iso) => (iso && Number.isFinite(Date.parse(iso)) ? vn(Date.parse(iso)).slice(11, 16) : "");
const CH = { TGD: "TGDĐ", AAR: "Topzone" };

// Tiền (triệu): ≥ 1000 → "x,xx tỷ", còn lại "N tr"
export function tr(v) {
  const x = num(v); if (x === null) return "—";
  if (Math.abs(x) >= 1000) return (x / 1000).toFixed(2).replace(".", ",") + " tỷ";
  return (Math.abs(x) >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10).replace(".", ",")) + " tr";
}
// Số lượng (môn thi đua tính theo số cái): không có đơn vị tiền
export function cnt(v) { const x = num(v); if (x === null) return "—"; return Math.abs(x) >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10).replace(".", ","); }
export const pc = (v) => (num(v) === null ? "—" : Math.round(Number(v)) + "%");
const money = (r, v) => (r.type === "SỐ LƯỢNG" ? cnt(v) : tr(v));

// Số phút kể từ lúc tool đọc ảnh mới nhất (null nếu chưa có ảnh nào)
export function ageMinutes(iso, now = Date.now()) {
  const t = Date.parse(iso || ""); if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((now - t) / 60000));
}
export function ageText(min) {
  if (min === null || min === undefined) return "";
  if (min < 1) return "vừa xong";
  if (min < 60) return `${min} phút trước`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} giờ ${min % 60 ? (min % 60) + " phút " : ""}trước` : `${Math.floor(h / 24)} ngày trước`;
}

/**
 * @param bi   kết quả loadBi(hôm nay)
 * @param now  mốc "bây giờ" (ms hoặc Date) — mặc định lúc gọi
 * @param opt  { goal: % mục tiêu doanh thu của siêu thị (mặc định 100), store: tên siêu thị }
 * @returns { text, lines, empty, updatedAt, ageMin, stale, has:{day,month,contest} }
 */
export function briefParts(bi, now = Date.now(), opt = {}) {
  const t = typeof now === "number" ? now : +now;
  const today = vn(t).slice(0, 10), clock = vn(t).slice(11, 16);
  const goal = num(opt.goal) || 100;
  const T = bi?.total || null;
  const rows = (bi?.contestRows || []).filter((r) => r.branch === "TỔNG" && num(r.target) > 0);
  const day = bi?.day && bi.day.date === today ? bi.day : null;
  const dayList = day ? ["TGD", "AAR"].filter((c) => day.stores?.[c]).map((c) => ({ name: CH[c], ...day.stores[c] })) : [];
  const has = { day: dayList.length > 0, month: !!T, contest: rows.length > 0 };
  // mốc cập nhật = ảnh đọc xong gần nhất (ảnh trong ngày chỉ có giờ BI chụp nên lấy giờ chụp)
  const stamps = [bi?.revAt, bi?.contestAt, bi?.cardAt, ...dayList.map((x) => x.at)].filter((x) => Number.isFinite(Date.parse(x || "")));
  const updatedAt = stamps.length ? stamps.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)) : null;
  const ageMin = ageMinutes(updatedAt, t);
  const lines = [];
  if (!has.day && !has.month && !has.contest) {
    return { text: `📊 SỐ LIỆU BI ${dm(today)} ${clock}\nChưa có số BI của tháng này — úp ảnh Doanh thu / Thi đua để tool đọc ngay.`, lines: [], empty: true, updatedAt, ageMin, stale: true, has };
  }
  lines.push(`📊 SỐ LIỆU BI ${dm(today)} ${clock}${updatedAt ? ` · tool đọc ảnh lúc ${hm(updatedAt)}` : ""}`);

  // ⏱️ Trong ngày (ảnh "TARGET NGÀY")
  if (dayList.length) {
    const sum = (k) => (dayList.every((x) => num(x[k]) !== null) ? dayList.reduce((a, x) => a + num(x[k]), 0) : null);
    const all = dayList.length > 1 ? [...dayList, { name: "Tổng", dt_qd: sum("dt_qd"), target_day: sum("target_day") }] : dayList;
    const at = dayList.map((x) => x.at).filter(Boolean).sort().pop();
    lines.push(`⏱️ Trong ngày ${dm(today)}${at ? ` (BI chụp ${hm(at)})` : ""}: ` + all.map((x) => {
      const a = num(x.dt_qd), tg = num(x.target_day);
      return `${x.name} ${tr(a)}${tg ? ` / ${tr(tg)} (${pc((a * 100) / tg)})` : ""}`;
    }).join(" · "));
  } else {
    lines.push(`⏱️ Trong ngày: chưa có ảnh "Doanh thu theo ngày" (TARGET NGÀY) hôm nay`);
  }

  // 💰 Lũy kế tháng
  if (T) {
    const through = bi.through ? ` (tới hết ${dm(bi.through)}${T.el && T.tot ? `, ngày ${T.el}/${T.tot}` : ""})` : "";
    lines.push(`💰 Lũy kế tháng${through}: ${tr(T.actual)}${T.target ? ` / ${tr(T.target)} = ${pc(T.pct)}` : ""}${T.fcPct !== null && T.fcPct !== undefined ? ` · dự kiến ${pc(T.fcPct)}` : ""}`);
    if (T.target && T.gap) {
      const aim = (T.target * goal) / 100, need = Math.max(0, aim - T.actual), per = revDay(T, goal)?.need ?? 0;   // D177
      const pace = T.pace !== null && T.pace !== undefined ? ` · đang bán ${tr(T.pace)}/ngày` : "";
      const days = T.left ? ` (còn ${T.left} ngày)` : "", up = goal !== 100;   // D162: có đích riêng thì chỉ nói còn thiếu và cần / ngày theo đích
      lines.push(up ? `   Để về ${goal}%: ${need ? `còn thiếu ${tr(need)}` : "đã đủ cả tháng"} → cần ${tr(per)}/ngày${days}${pace}` : `   Còn thiếu ${tr(T.gap)} → cần ${tr(T.perDay)}/ngày${days}${pace}`);
    } else if (T.target) lines.push(`   ✅ Đã đạt chỉ tiêu tháng`);
    // thứ tự cố định TGDĐ → Topzone (không phụ thuộc ảnh nào vừa đọc xong)
    const order = ["TGD", "AAR", ...Object.keys(bi.rev || {}).filter((c) => c !== "TGD" && c !== "AAR")];
    const per = order.filter((c) => bi.rev?.[c]?.target).map((c) => { const x = bi.rev[c]; return `${CH[c] || c} ${tr(x.actual)} / ${tr(x.target)} (${pc(x.pct)}${x.fcPct !== null && x.fcPct !== undefined ? ` · dự kiến ${pc(x.fcPct)}` : ""})`; });
    if (per.length > 1) lines.push("   " + per.join(" · "));
  }

  // 🏁 Thi đua toàn siêu thị
  if (rows.length) {
    const ok = rows.filter((r) => num(r.forecast) !== null && Number(r.forecast) >= 100).length, done = rows.filter((r) => Number(r.rate_month) >= 100).length;
    const live = bi?.contest ? Object.values(bi.contest).map((r) => r.live).filter(Boolean).sort().pop() : null;
    const thr = bi?.contest ? Object.values(bi.contest).map((r) => r.data_through).filter(Boolean).sort().pop() : null;
    lines.push(`🏁 Thi đua toàn siêu thị${live ? ` (lúc ${hm(live)})` : thr ? ` (tới hết ${dm(thr)})` : ""}: ${ok}/${rows.length} môn dự kiến ≥ 100%${done ? ` · đã đạt ${done}` : ""}`);
    const near = rows.filter((r) => num(r.forecast) !== null && Number(r.forecast) >= 70 && Number(r.forecast) < 100).sort((a, b) => b.forecast - a.forecast).slice(0, 4);
    const weak = rows.filter((r) => num(r.forecast) !== null && Number(r.forecast) < 70).sort((a, b) => a.forecast - b.forecast).slice(0, 2);
    const left = (r) => Math.max(0, Number(r.target) - Number(r.actual));
    if (near.length) lines.push(`   🔥 Gần đạt, nên đẩy: ` + near.map((r) => `${r.name} (dự kiến ${pc(r.forecast)}, còn ${money(r, left(r))})`).join(" · "));
    if (weak.length) lines.push(`   ⚠️ Yếu nhất: ` + weak.map((r) => `${r.name} (dự kiến ${pc(r.forecast)})`).join(" · "));
  } else lines.push(`🏁 Thi đua: chưa có ảnh BC Thi đua`);

  if (bi?.held?.length) lines.push(`🔎 ${bi.held.length} ảnh số nghi sai đang giữ lại — xem rồi bấm ✅ Số đúng (chưa tính vào số trên)`);
  // số cũ: trong giờ bán hàng mà ảnh mới nhất đã quá 3 giờ
  const hourNow = Number(clock.slice(0, 2)), stale = ageMin === null || (ageMin > 180 && hourNow >= 8 && hourNow < 22);
  return { text: lines.join("\n"), lines, empty: false, updatedAt, ageMin, stale, has };
}
