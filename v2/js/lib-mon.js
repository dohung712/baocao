// D124 (19/12/2026) 🏁 Môn thi đua hôm nay cần chạy — chia 3 nhóm (chủ quản chốt):
//   giu  Giữ     : đang dự kiến ≥ 100% nhưng từ giờ tới hết hôm nay không bán thêm thì mai rớt dưới 100% → số tối thiểu phải bán
//   keo  Kéo lên : dự kiến 70–99% → cần bán mỗi ngày bao nhiêu để cuối tháng đủ 100%
//   sau  Để sau  : chac = không bán hôm nay mai vẫn ≥ 100% · xa = dự kiến dưới 70%
// Chỉ tính toán, KHÔNG dùng giao diện → kiểm thử riêng được, dùng lại cho bản tin.
export const PULL_MIN = 70;
// Dòng "Topzone" / "TGDĐ" trên ảnh BI là TỔNG siêu thị, không phải môn thi đua
const STORE_TOTAL = /^(topzone|tgdđ|tgdd|thế giới di động)$/i;
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const dayNo = (d) => Number(String(d || "").slice(8, 10)) || null;
export const daysIn = (d) => new Date(Date.UTC(Number(String(d).slice(0, 4)), Number(String(d).slice(5, 7)), 0)).getUTCDate();

// BI tính dự kiến = % đạt × số ngày của tháng / "số ngày đã qua" — số ngày này có phần lẻ theo giờ chụp (ảnh 07:16 ngày 18 → 17,47).
// Suy ngược từ chính các dòng trên ảnh để % ngày mai tool tính khớp với % BI sẽ hiện sáng mai.
export function elapsed(rows, through, tot) {
  const d = dayNo(through), l = rows.map((r) => {
    const a = num(r.actual), t = num(r.target), f = num(r.forecast);
    return a > 0 && t > 0 && f > 20 ? (((a * 100) / t) * tot) / f : null;
  }).filter((x) => x !== null && x >= d && x <= d + 1).sort((a, b) => a - b);
  return l.length ? l[Math.floor(l.length / 2)] : d;
}

/**
 * @param rows    dòng thi đua của 1 siêu thị { name, type, actual, target, forecast }
 * @param through số tới hết ngày nào (YYYY-MM-DD)
 * @param today   hôm nay (YYYY-MM-DD), cùng tháng với through
 * @returns { giu, keo, chac, xa, all, ok, total, through } — mỗi môn: { name, qty, actual, target, fc, zero, need, per, g }
 *   fc = dự kiến hiện tại · zero = dự kiến sáng mai nếu không bán thêm · need = cần thêm tới hết hôm nay để mai ≥ 100% · per = cần mỗi ngày để cuối tháng đủ 100%
 */
export function groupMon(rows, through, today) {
  const list = (rows || []).filter((r) => num(r.target) > 0 && !STORE_TOTAL.test(String(r.name || "").normalize("NFC").trim()));
  const out = { giu: [], keo: [], chac: [], xa: [], all: [], ok: 0, total: list.length, through };
  if (!list.length || !dayNo(through)) return out;
  const tot = daysIn(through), d = dayNo(through), el = elapsed(list, through, tot);
  const ahead = Math.max(1, dayNo(today) - d), next = Math.min(tot, el + ahead), left = Math.max(1, tot - d);
  for (const r of list) {
    const qty = r.type === "SỐ LƯỢNG", a = num(r.actual) || 0, t = num(r.target), up = (v) => (qty ? Math.ceil(v - 1e-9) : Math.round(v * 10) / 10);
    const fc = num(r.forecast) ?? (((a * 100) / t) * tot) / el, zero = (((a * 100) / t) * tot) / next;
    const x = { name: r.name, qty, actual: a, target: t, fc, zero, need: up(Math.max(0, (t * next) / tot - a)), per: up(Math.max(0, (t - a) / left)) };
    x.g = a >= t || (fc >= 100 && zero >= 100) ? "chac" : fc >= 100 ? "giu" : fc >= PULL_MIN ? "keo" : "xa";
    if (fc >= 100) out.ok++;
    out[x.g].push(x); out.all.push(x);
  }
  out.giu.sort((a, b) => a.fc - b.fc); out.keo.sort((a, b) => b.fc - a.fc); out.xa.sort((a, b) => b.fc - a.fc); out.chac.sort((a, b) => a.fc - b.fc);
  return out;
}
