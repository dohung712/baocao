// D132 (19/12/2026) Mốc thứ 2: mỗi sáng thứ 2 mở BI phải đạt 2 mục tiêu (chủ quản chốt)
//   1. Thi đua: số môn dự kiến từ 100% ≥ nửa số môn làm tròn lên + 1 (12 môn cần 7, 7 môn cần 5); D176: tháng nào chủ quản đặt số môn riêng thì theo số đó
//   2. Doanh thu: dự kiến cả tháng (tính theo số đã bán tới hết chủ nhật) ≥ đích của tháng (12/2026: 115%, từ 2027: 130%)
// Chỉ tính toán. File này có 2 bản GIỐNG HỆT nhau: v2/js/week-lib.js (trang web) và supabase/functions/_shared/week-lib.js (máy chủ).
//   Sửa thì sửa cả 2, bài thử supabase/tests/week_test.mjs so hai bản.
const STORE_TOTAL = /^(topzone|tgdđ|tgdd|thế giới di động)$/i;
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const dayNo = (d) => Number(String(d || "").slice(8, 10)) || 0;
const daysIn = (d) => new Date(Date.UTC(Number(String(d).slice(0, 4)), Number(String(d).slice(5, 7)), 0)).getUTCDate();
const addD = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const median = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

export const needMon = (n) => (n ? Math.min(n, Math.ceil(n / 2) + 1) : 0);
// D176 số môn phải đạt chủ quản đặt cho 1 tháng: STORE_GOAL.months["2027-01"].mon = { TGD: 15, AAR: 8 }; chưa đặt thì null
export const monGoal = (g, ym, ch) => { const x = num(g?.months?.[ym]?.mon?.[ch]); return x !== null && Number.isInteger(x) && x >= 1 && x <= 99 ? x : null; };
// Chủ nhật của tuần này; tuần vắt qua tháng sau thì dừng ở ngày cuối tháng (BI tính lại từ đầu khi sang tháng)
export function weekEnd(today) {
  const dow = new Date(today + "T00:00:00Z").getUTCDay(), sun = addD(today, dow ? 7 - dow : 0);
  return sun.slice(0, 7) === today.slice(0, 7) ? sun : today.slice(0, 8) + String(daysIn(today)).padStart(2, "0");
}
// BI chia cho số ngày có phần lẻ theo giờ chụp (ảnh 07:16 ngày 18 là 17,47) → sáng thứ 2 cũng sẽ có phần lẻ đó, phải tính dư ra
const frac = (els, d) => { const m = median(els.filter((x) => x >= d && x <= d + 1)); return m === null ? 0 : m - d; };

// rev = { actual, target, forecast (số tiền, không bắt buộc) } · trả null khi chưa có số của tháng này
export function weekRev(rev, through, today, goal) {
  const a = num(rev?.actual), t = num(rev?.target), d = dayNo(through);
  if (a === null || !t || !d || String(through).slice(0, 7) !== today.slice(0, 7)) return null;
  const tot = daysIn(today), end = weekEnd(today), f = num(rev.forecast), off = frac(a > 0 && f > 0 ? [(a * tot) / f] : [], d);
  const days = Math.max(1, dayNo(end) - d), left = dayNo(end) - dayNo(today) + 1, at = Math.min(tot, dayNo(end) + off);
  const to = (t * goal * at) / 100 / tot, gap = Math.max(0, to - a), pace = a / d;
  return { goal, end, days, left, to, gap, per: gap / days, pace, fc: ((f ?? (a * tot) / (d + off)) * 100) / t, next: ((a + pace * days) * tot * 100) / at / t, ok: gap <= 0 };
}

// rows = bảng thi đua 1 siêu thị { name, type, actual, target, forecast } · picks = tên môn quản lý đã chọn (null = tool tự chọn) · goal = số môn phải đạt (monGoal, null = nửa số môn + 1)
//   Mỗi môn: need = còn phải bán tới hết chủ nhật để sáng thứ 2 dự kiến ≥ 100% · per = mỗi ngày · hold = đang trên 100%, bán để khỏi rớt
export function weekCon(rows, through, today, picks = null, goal = null) {
  const d = dayNo(through), l = (rows || []).filter((r) => num(r.target) > 0 && !STORE_TOTAL.test(String(r.name || "").normalize("NFC").trim()));
  if (!l.length || !d || String(through).slice(0, 7) !== today.slice(0, 7)) return null;
  const tot = daysIn(today), end = weekEnd(today), off = frac(l.map((r) => { const a = num(r.actual), f = num(r.forecast); return a > 0 && f > 20 ? (((a * 100) / num(r.target)) * tot) / f : -1; }), d);
  const days = Math.max(1, dayNo(end) - d), left = dayNo(end) - dayNo(today) + 1, at = Math.min(tot, dayNo(end) + off);
  const all = l.map((r) => {
    const sl = r.type === "SỐ LƯỢNG", a = num(r.actual) || 0, t = num(r.target), raw = Math.max(0, (t * at) / tot - a), need = sl ? Math.ceil(raw - 1e-9) : raw;
    return { name: r.name, sl, actual: a, target: t, fc: num(r.forecast) ?? (((a * 100) / t) * tot) / (d + off), need, per: need / days, hard: raw / t };
  }).sort((x, y) => x.hard - y.hard || y.fc - x.fc);
  const want = goal ? Math.min(all.length, goal) : needMon(all.length), has = new Set(all.map((x) => x.name)), mine = (picks || []).filter((n) => has.has(n)), on = new Set(mine.length ? mine : all.slice(0, want).map((x) => x.name));
  for (const x of all) { x.on = on.has(x.name); x.hold = x.fc >= 100 && x.need > 0; }
  const now = all.filter((x) => x.fc >= 100).length;
  return { total: all.length, want, now, miss: Math.max(0, want - now), end, days, left, all, pick: all.filter((x) => x.on), auto: !mine.length, ok: all.filter((x) => !x.need).length >= want };
}

// D177 (02/01/2027, chủ quản chốt) MỤC TIÊU NGÀY, dùng chung cho siêu thị và từng nhân viên. goal = đích tháng (% target)
//   Dự kiến từ đích trở lên → mức thấp nhất = target × đích ÷ số ngày của tháng (đã về đích vẫn giữ mức này, không giảm)
//   Dự kiến dưới đích → (target × đích − đã bán) ÷ số ngày còn lại, tối đa 200% target ngày
//   p = { a đã bán, t target, el số ngày đã có số, tot số ngày của tháng, fc % dự kiến (không có thì tự tính) }
export const DAY_MAX = 200;
export function dayGoal(p, goal) {
  const t = num(p?.t) || 0, tot = num(p?.tot) || 0, a = num(p?.a) || 0, el = num(p?.el) || 0; if (!t || !tot) return null;
  const floor = (t * goal) / 100 / tot, cap = Math.max(floor, (t * DAY_MAX) / 100 / tot), gap = Math.max(0, (t * goal) / 100 - a), fc = num(p.fc) ?? (el ? (((a * 100) / t) * tot) / el : null);
  const over = fc !== null && fc >= goal, raw = gap / Math.max(1, tot - el);
  return { need: over ? floor : Math.min(cap, Math.max(floor, raw)), floor, cap, gap, over, capped: !over && raw > cap + 1e-9 };
}
// Khối doanh thu đã đọc từ BI { actual, target, el, tot, fcPct, parts }: cả siêu thị (parts) = cộng mục tiêu ngày của từng siêu thị
export function revDay(p, goal) {
  const g = dayGoal({ a: p?.actual, t: p?.target, el: p?.el, tot: p?.tot, fc: p?.fcPct }, goal), l = (p?.parts || []).map((x) => revDay(x, goal));
  return g && l.length && l.every(Boolean) ? { ...g, need: l.reduce((s, x) => s + x.need, 0), capped: l.some((x) => x.capped) } : g;
}

// Sức bán 1 ngày của 1 bạn (triệu): nhịp đang bán, không dưới mức min; bạn tự chỉnh thì lấy số đã chỉnh, cũng không dưới min
export function powerOf(p, min, own = null) {
  const t = num(p?.t) || 0, tot = num(p?.tot) || 0; if (!t || !tot) return null;
  const floor = (t * min) / 100 / tot, pace = num(p.el) ? (num(p.a) || 0) / p.el : 0, o = num(own);
  return { floor, auto: Math.max(floor, pace), power: o === null ? Math.max(floor, pace) : Math.max(floor, o), own: o !== null };
}
const DAY_H = 9;   // ngày chưa có lịch ca: coi như làm 1 ca thường
// Chia số còn thiếu của siêu thị theo giờ làm × sức bán. people = [{ id, power, hours: { "YYYY-MM-DD": giờ } }] (0 = nghỉ)
export function weekSplit(gap, people, today, end) {
  const days = []; for (let d = today; d <= end; d = addD(d, 1)) days.push(d);
  const h = (p, d) => num(p.hours?.[d]) ?? DAY_H, w = new Map(people.map((p) => [p.id, days.map((d) => (num(p.power) || 0) * h(p, d))]));
  const sum = [...w.values()].flat().reduce((a, b) => a + b, 0), td = [...w.values()].reduce((a, l) => a + l[0], 0);
  return { share: sum ? td / sum : 0, by: new Map(people.map((p) => { const l = w.get(p.id), s = l.reduce((a, b) => a + b, 0); return [p.id, { today: sum ? (gap * l[0]) / sum : 0, week: sum ? (gap * s) / sum : 0, days: days.filter((d) => h(p, d) > 0).length, w: l[0] }]; })) };
}
// Giao môn cho người đi làm hôm nay: mỗi bạn tối đa 3 môn, môn nào cũng có người bán, ưu tiên bạn đang bán môn đó tốt nhất
//   items = [{ name, sl, need }] (need đã quy về phần của hôm nay) · people = [{ id, w, pct: { môn: % } }] → Map id → [{ n, sl, q }]
export function weekAssign(items, people, max = 3) {
  const on = people.filter((p) => p.w > 0), out = new Map(on.map((p) => [p.id, []])), l = items.filter((x) => x.need > 0); if (!on.length || !l.length) return out;
  const cap = Math.max(max, Math.ceil(l.length / on.length)), each = Math.max(1, Math.floor((on.length * cap) / l.length));
  const room = (p) => cap - out.get(p.id).length;
  l.forEach((x) => {
    const q = x.sl ? Math.ceil(x.need - 1e-9) : x.need, k = Math.min(each, on.length, x.sl ? q : 99);
    const who = on.filter((p) => room(p) > 0).sort((a, b) => room(b) - room(a) || (num(b.pct?.[x.name]) || 0) - (num(a.pct?.[x.name]) || 0) || b.w - a.w).slice(0, k), sw = who.reduce((a, p) => a + p.w, 0);
    if (!who.length) return;
    if (!x.sl) return who.forEach((p) => out.get(p.id).push({ n: x.name, sl: false, q: (q * p.w) / sw }));
    const part = who.map((p) => ({ p, q: Math.max(1, Math.floor((q * p.w) / sw)), r: ((q * p.w) / sw) % 1 })); let rest = q - part.reduce((a, b) => a + b.q, 0);
    for (const y of [...part].sort((a, b) => b.r - a.r)) if (rest > 0) { y.q++; rest--; }
    part.forEach((y) => out.get(y.p.id).push({ n: x.name, sl: true, q: y.q }));
  });
  return out;
}