// D165 (26/12/2026, chủ quản) Tính số doanh thu / target theo tháng. Chỉ phép tính, không gọi mạng, KHÔNG chứa số thật (thử: months_test.mjs).
//   Dòng số: { m: "2026-09", s: "TGD" | "AAR", t: target (null = tháng cũ không có target), a: doanh thu (null = chưa có), to: null = đủ tháng | ngày tính tới }
export const ALL = "ALL", STORES = ["TGD", "AAR"];
const sum = (l, f) => l.reduce((x, r) => x + f(r), 0);

export const years = (rows) => [...new Set(rows.map((r) => r.m.slice(0, 4)))].sort().reverse();
const nb = (v) => (v === null || v === undefined ? null : Number(v));
export function at(rows, c, m) {
  if (c !== ALL) { const r = rows.find((x) => x.m === m && x.s === c); return r ? { t: nb(r.t), a: nb(r.a), to: r.to || null } : null; }
  const l = STORES.map((s) => at(rows, s, m)); if (l.some((x) => !x)) return null;
  return { t: l.some((x) => x.t === null) ? null : sum(l, (x) => x.t), a: l.some((x) => x.a === null) ? null : sum(l, (x) => x.a), to: l.map((x) => x.to).filter(Boolean).sort()[0] || null };
}
const full = (x) => !!x && x.a !== null && !x.to;
// 12 tháng của 1 năm: pct = % target, prev = doanh thu cùng tháng năm trước, yoy = % tăng / giảm (chỉ khi cả 2 tháng đủ số)
export const series = (rows, c, year) => Array.from({ length: 12 }, (_, i) => {
  const mm = String(i + 1).padStart(2, "0"), x = at(rows, c, `${year}-${mm}`), p = at(rows, c, `${year - 1}-${mm}`), prev = full(p) ? p.a : null;
  return { i, m: `${year}-${mm}`, t: x?.t ?? null, a: x?.a ?? null, to: x?.to ?? null, pct: x && x.a !== null && x.t !== null ? (x.a * 100) / x.t : null, prev, yoy: full(x) && prev ? (x.a * 100) / prev - 100 : null };
});
// Cộng cả năm: chỉ lấy tháng đủ số, tháng đang chạy để riêng cho khỏi lệch.
//   n, a = mọi tháng đủ số · tn, t, pct, hit = chỉ những tháng có target (tháng không target không kéo lệch %)
export function total(l) {
  const f = l.filter((x) => x.a !== null && !x.to), g = f.filter((x) => x.t !== null), y = f.filter((x) => x.prev), t = sum(g, (x) => x.t), a = sum(f, (x) => x.a), p = sum(y, (x) => x.prev);
  return { n: f.length, tn: g.length, t, a, pct: t ? (sum(g, (x) => x.a) * 100) / t : null, yn: y.length, yoy: p ? (sum(y, (x) => x.a) * 100) / p - 100 : null, hit: g.filter((x) => x.a >= x.t).length };
}
// Mức cao nhất của trục: số tròn 1 / 2 / 2,5 / 5 × 10ⁿ, chia 2 nấc
export function axis(max) {
  if (!(max > 0)) return [0, 1];
  const raw = max / 2, p = 10 ** Math.floor(Math.log10(raw)), k = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * p >= raw - 1e-9) * p;
  return [0, k, k * 2];
}
// "12.345" "12345" "12345,5" "1234.5" → số; trống → null; sai → NaN
export function parse(v) {
  const s = String(v ?? "").replace(/\s|tr$/g, ""); if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  return /^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(",", ".")) : NaN;
}
// Tháng nên nhập tiếp: tháng đã qua mà chưa đủ số, hết thì tháng này
export function nextMonth(rows, cur) {
  const old = [...new Set(rows.filter((r) => r.m < cur && (r.a === null || r.to)).map((r) => r.m))].sort();
  return old[0] || cur;
}

// ---------- mức tăng, dự kiến, ước target (26/12/2026, chủ quản) ----------
const shift = (m, n) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const daysIn = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
const up = (a, b) => (a === null || a === undefined || !b ? null : (a * 100) / b - 100);
const med = (l) => { const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

// % tăng của 1 tháng: target so target, doanh thu so doanh thu (chỉ tháng đủ số). tm, am = so tháng trước · ty, ay = so cùng kỳ
export function grow(rows, c, m) {
  const x = at(rows, c, m), p = at(rows, c, shift(m, -1)), y = at(rows, c, shift(m, -12)), a = (v) => (full(v) ? v.a : null);
  return { tm: up(x?.t, p?.t), ty: up(x?.t, y?.t), am: up(a(x), a(p)), ay: up(a(x), a(y)) };
}
// Tháng đang chạy: bán đều như từ đầu tháng thì cuối tháng được bao nhiêu
export function forecast(rows, c, m) {
  const x = at(rows, c, m); if (!x || x.a === null || !x.to) return null;
  const y = at(rows, c, shift(m, -12)), a = (x.a / Number(x.to.slice(8))) * daysIn(m);
  return { m, to: x.to, a, pct: x.t ? (a * 100) / x.t : null, yoy: full(y) ? up(a, y.a) : null };
}
// Tăng so cùng kỳ theo quý; tháng đang chạy lấy số dự kiến (est). n = số tháng so được
export const quarters = (rows, c, year) => [0, 1, 2, 3].map((q) => {
  let a = 0, p = 0, n = 0, est = false, ta = 0, t = 0;
  for (let k = 1; k <= 3; k++) {
    const m = `${year}-${String(q * 3 + k).padStart(2, "0")}`, x = at(rows, c, m), y = at(rows, c, shift(m, -12)), f = forecast(rows, c, m), v = full(x) ? x.a : f ? f.a : null;
    if (v === null) continue; if (x.t) { t += x.t; ta += v; } if (full(y)) { a += v; p += y.a; n++; } if (f) est = true;
  }
  return { q: q + 1, n, est, yoy: n ? up(a, p) : null, pct: t ? (ta * 100) / t : null };
});

// Mùng 1 Tết. Tháng Tết = tháng có mùa mua sắm trước Tết (10 ngày trước mùng 1): Tết 06/02/2027 thì tính vào tháng 1
const TET = ["2023-01-22", "2024-02-10", "2025-01-29", "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08"];
const TETM = new Set(TET.map((d) => new Date(Date.parse(d + "T00:00:00Z") - 10 * 864e5).toISOString().slice(0, 7)));
export const kind = (m) => (TETM.has(m) ? "tet" : Number(m.slice(5, 7)) <= 3 ? "near" : "norm");   // Tết · quanh Tết (tháng 1–3 còn lại) · tháng thường
export const WIN = 6;
// Ước target tháng m = doanh thu cùng kỳ × hệ số giữa (trung vị) của các tháng cùng loại gần nhất.
//   Thử lại: đem chính cách này đoán các tháng đã qua. err = độ lệch trung bình · w = biên ±%, đủ rộng cho khoảng 8/10 lần thử (ít nhất 10%); chưa đủ 4 lần thử thì để 25%.
export function guess(rows, c, m) {
  if (c === ALL) { const l = STORES.map((s) => guess(rows, s, m)); return l.every(Boolean) ? { m, kind: l[0].kind, mid: sum(l, (x) => x.mid), lo: sum(l, (x) => x.lo), hi: sum(l, (x) => x.hi), n: Math.min(...l.map((x) => x.n)), err: null, tests: 0, weak: l.some((x) => x.weak) } : null; }
  const base = at(rows, c, shift(m, -12)); if (!full(base) || !base.a) return null;
  const k = kind(m), ks = [];
  for (const r of rows.filter((x) => x.s === c && x.m < m && kind(x.m) === k && nb(x.t)).sort((a, b) => (a.m < b.m ? -1 : 1))) { const y = at(rows, c, shift(r.m, -12)); if (full(y) && y.a) ks.push({ v: Number(r.t) / y.a, t: Number(r.t), b: y.a }); }
  if (ks.length < 2) return null;
  const coef = (l) => med(l.slice(-WIN).map((x) => x.v)), e = ks.map((x, i) => (i < 3 ? null : Math.abs((coef(ks.slice(0, i)) * x.b) / x.t - 1) * 100)).filter((x) => x !== null);
  const err = e.length >= 4 ? sum(e, (x) => x) / e.length : null, w = err === null ? 25 : Math.min(60, Math.max(10, [...e].sort((a, b) => a - b)[Math.ceil(e.length * 0.8) - 1])), mid = coef(ks) * base.a;
  return { m, kind: k, base: base.a, coef: coef(ks), mid, lo: mid * (1 - w / 100), hi: mid * (1 + w / 100), n: Math.min(WIN, ks.length), err, tests: e.length, weak: err === null || err > 25 };
}
export function nextTarget(rows) { const l = rows.filter((r) => nb(r.t)).map((r) => r.m).sort(); return l.length ? shift(l[l.length - 1], 1) : null; }
