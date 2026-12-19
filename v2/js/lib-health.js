// D128 (19/12/2026) Trang Sức khỏe: tính số từng nhân viên và xếp hạng Top / Bottom.
// Chỉ tính toán, KHÔNG dùng giao diện → kiểm thử riêng được (supabase/tests/health_test.mjs).
import { groupMon, daysIn } from "./lib-mon.js";

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const key = (s) => String(s || "").trim().toLowerCase();

// Môn thi đua trên thẻ BI: môn có số + môn "Chưa có số liệu" (0%).
// Có ảnh AI đọc dư mục "Chưa có số liệu" (19 môn không thuộc chỉ tiêu) → chỉ lấy đủ số môn ghi trên thẻ (contest_total).
export function cardItems(programs, nodata, total) {
  const l = (programs || []).filter((p) => p?.name && num(p.pct) !== null).map((p) => ({ name: p.name, pct: num(p.pct) })), has = new Set(l.map((p) => key(p.name)));
  const none = [...new Set((nodata || []).filter((x) => x && !has.has(key(x))))], t = num(total);
  return [...l, ...none.slice(0, t === null ? none.length : Math.max(0, t - l.length)).map((name) => ({ name, pct: 0 }))];
}

// r = 1 dòng của staff_board() → số doanh thu + thi đua của 1 bạn. % môn trên thẻ là % ĐÃ ĐẠT, quy ra dự kiến cuối tháng.
export function person(r, today) {
  const through = r.through, s = r.s || {}, el = num(r.el) || Number(String(through || "").slice(8, 10)) || 0, tot = num(r.tot) || (through ? daysIn(through) : 0);
  const a = num(s.revenue_qd) || 0, t = num(s.revenue_target), fc = t && el ? (((a * 100) / t) * tot) / el : null;
  const g = groupMon(cardItems(r.programs, r.nodata, s.contest_total).map((x) => ({ name: x.name, actual: x.pct, target: 100, forecast: null })), through, today);
  const all = [...g.all].sort((x, y) => y.fc - x.fc);
  return { id: String(r.staff_id), name: r.name || String(r.staff_id), dept: r.dept || "", through, a, t, el, tot, left: Math.max(1, tot - el), fc,
    ok: g.ok, total: g.total, items: all, near: all.find((x) => x.fc < 100) || null,
    avg: all.length ? all.reduce((x, y) => x + Math.min(100, y.fc), 0) / all.length : 0 };
}

// Doanh thu: theo % dự kiến · Thi đua: theo tỷ lệ môn dự kiến từ 100% (số môn của 2 siêu thị khác nhau), bằng nhau thì ai gần đủ hơn đứng trên
export function rank(list, by) {
  return by === "rev" ? list.filter((x) => x.fc !== null).sort((a, b) => b.fc - a.fc)
    : list.filter((x) => x.total).sort((a, b) => b.ok / b.total - a.ok / a.total || b.avg - a.avg);
}
// Top và Bottom mỗi bên tối đa 3 bạn, không ai nằm ở cả 2 bên
export function split(sorted, max = 3) {
  const l = sorted.map((x, i) => ({ ...x, pos: i + 1 })), k = Math.min(max, Math.floor(l.length / 2));
  return { top: l.slice(0, k), mid: l.slice(k, l.length - k), low: l.slice(l.length - k), n: l.length };
}
