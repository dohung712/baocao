// D157 (25/12/2026) Báo cáo cuối ngày: gom số 1 ngày của 1 nhân viên (dòng của day_sum) thành 8 ô tổng quan + nhóm môn.
// Chỉ tính toán, KHÔNG dùng giao diện → dùng chung cho ảnh gửi LINE và trang QL, kiểm thử riêng được (supabase/tests/day_report_test.mjs).
export const RED_DAYS = 3;   // từ 3 ngày báo cáo liền chưa về số: tô đỏ + phải giải trình
export const WHY_MIN = 10;
export const REASONS = ["Khách không có nhu cầu", "Hết hàng", "Chưa tư vấn tới khách", "Giá cao hơn nơi khác", "Khách hẹn lại"];
const n0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const vn = (v, d = 1) => String(Math.round(v * 10 ** d) / 10 ** d).replace(".", ",");
export const tien = (v) => { const x = n0(v); return x >= 1000 ? vn(x / 1000, 2) + " tỷ" : vn(x) + " tr"; };   // số nhập là triệu đồng
export const sao = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(n0(v)).toLocaleString("vi-VN");
export const isRed = (i) => i.st !== "Về số" && n0(i.miss) >= RED_DAYS;

// Môn: đỏ (từ 3 ngày chưa về) · có bán · chưa bán
export function groups(x) {
  const l = x.items || [], red = l.filter(isRed).sort((a, b) => b.miss - a.miss), rest = l.filter((i) => !isRed(i)), sold = rest.filter((i) => i.st === "Về số" || n0(i.a) > 0);
  return { red, sold: sold.sort((a, b) => n0(b.pct) - n0(a.pct)), none: rest.filter((i) => !sold.includes(i)), ok: l.filter((i) => i.st === "Về số").length, total: l.length };
}
export const whyOf = (x, name) => (x.why || []).find((w) => w.n === name)?.t || "";
export function stars(x) {
  const s = (l) => l.reduce((a, i) => a + n0(i.star), 0), it = x.items || [], pen = s(x.pen || []);
  return { plus: s(it.filter((i) => i.star > 0)), minus: s(it.filter((i) => i.star < 0)), pen, day: s(it) + pen, total: n0(x.total) };
}
export const band = (p) => (p >= 100 ? "g" : p >= 70 ? "y" : "r");   // g xanh · y vàng · r đỏ
// p = số tháng từ thẻ BI (lib-health person) hoặc null · min = mức min tháng của bạn đó
export function tiles(x, p = null, min = 115) {
  const c = x.commit, rep = c?.rep, g = groups(x), s = stars(x), j = x.jobs || { n: 0 }, ld = x.leads, gg = x.gg, rev = x.rev ?? rep?.rev ?? null, plan = n0(c?.rev) || n0(c?.need);
  const out = [];
  out.push({ t: "Doanh thu ngày", v: rev === null ? "—" : tien(rev), s: plan ? `cam kết ${tien(plan)}` : "", k: rev === null || !plan ? "" : band((rev * 100) / plan) });
  out.push({ t: "Hoàn thành cam kết", v: rep ? `${rep.pct}%` : "—", s: rep ? "" : !c ? "chưa có đề xuất" : c.ok ? "chưa điền kết quả" : "chưa nhận cam kết", k: rep ? band(rep.pct) : c ? "r" : "" });
  const need = p && p.fc !== null ? Math.max(0, (p.t * min) / 100 - p.a) / p.left : 0;
  out.push({ t: "Dự kiến tháng", v: p && p.fc !== null ? `${Math.round(p.fc)}%` : "—", s: !p || p.fc === null ? "chưa có số BI" : need ? `cần ${tien(need)}/ngày` : `đã đủ min ${vn(min)}%`, k: !p || p.fc === null ? "" : p.fc >= min || !need ? "g" : p.fc >= 100 ? "y" : "r" });
  out.push({ t: "Môn về số", v: g.total ? `${g.ok}/${g.total}` : "—", s: g.red.length ? `${g.red.length} môn từ ${RED_DAYS} ngày chưa về` : "", k: g.red.length ? "r" : g.total ? (g.ok ? "g" : "y") : "" });
  out.push({ t: "Việc được giao", v: j.n ? `${j.done}/${j.n}` : "0", s: j.n ? [j.open + j.miss ? `${j.open + j.miss} chưa xong` : "", j.late ? `${j.late} trễ` : ""].filter(Boolean).join(", ") || "xong hết" : "không có việc", k: !j.n ? "" : j.miss || j.open ? "r" : j.late ? "y" : "g" });
  out.push({ t: "Khách đã liên hệ", v: ld ? String(n0(ld.n)) : "—", s: ld ? `${n0(ld.hen)} khách hẹn` : "chưa ghi", k: "" });
  out.push({ t: "Đánh giá Google", v: gg ? String(gg.ok + gg.wait) : "—", s: !gg ? "" : gg.wait ? `${gg.wait} chờ quản lý xem` : `${gg.hits} khách mở mã`, k: "" });   // Google cấm giao chỉ tiêu: chỉ ghi số, không chấm màu
  out.push({ t: "Sao hôm nay", v: x.at ? sao(s.day) : "—", s: `tổng ${s.total.toLocaleString("vi-VN")}`, k: x.at && s.day < 0 ? "r" : "" });
  return out;
}
// Ghi chú sao của 1 môn, đủ như bảng cũ
export const starNote = (i) => (i.st === "Về số" ? sao(i.star) : i.star ? sao(i.star) : i.comp === "TANG_CA" ? "tăng ca" : "0");
// Lời giải trình còn thiếu gì: "" là đủ
export function whyBad(t) { const s = String(t || "").trim(); return s.length < WHY_MIN ? "Ghi lý do và mai làm gì" : /mai$/i.test(s) ? "Ghi thêm mai làm gì" : ""; }
