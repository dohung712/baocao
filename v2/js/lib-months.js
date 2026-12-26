// D165 (26/12/2026, chủ quản) Tính số doanh thu / target theo tháng. Chỉ phép tính, không gọi mạng, KHÔNG chứa số thật (thử: months_test.mjs).
//   Dòng số: { m: "2026-09", s: "TGD" | "AAR", t: target, a: doanh thu (null = chưa có), to: null = đủ tháng | ngày tính tới }
export const ALL = "ALL", STORES = ["TGD", "AAR"];
const sum = (l, f) => l.reduce((x, r) => x + f(r), 0);

export const years = (rows) => [...new Set(rows.map((r) => r.m.slice(0, 4)))].sort().reverse();
export function at(rows, c, m) {
  if (c !== ALL) { const r = rows.find((x) => x.m === m && x.s === c); return r ? { t: Number(r.t), a: r.a === null || r.a === undefined ? null : Number(r.a), to: r.to || null } : null; }
  const l = STORES.map((s) => at(rows, s, m)); if (l.some((x) => !x)) return null;
  return { t: sum(l, (x) => x.t), a: l.some((x) => x.a === null) ? null : sum(l, (x) => x.a), to: l.map((x) => x.to).filter(Boolean).sort()[0] || null };
}
const full = (x) => !!x && x.a !== null && !x.to;
// 12 tháng của 1 năm: pct = % target, prev = doanh thu cùng tháng năm trước, yoy = % tăng / giảm (chỉ khi cả 2 tháng đủ số)
export const series = (rows, c, year) => Array.from({ length: 12 }, (_, i) => {
  const mm = String(i + 1).padStart(2, "0"), x = at(rows, c, `${year}-${mm}`), p = at(rows, c, `${year - 1}-${mm}`), prev = full(p) ? p.a : null;
  return { i, m: `${year}-${mm}`, t: x?.t ?? null, a: x?.a ?? null, to: x?.to ?? null, pct: x && x.a !== null ? (x.a * 100) / x.t : null, prev, yoy: full(x) && prev ? (x.a * 100) / prev - 100 : null };
});
// Cộng cả năm: chỉ lấy tháng đủ số, tháng đang chạy để riêng cho khỏi lệch
export function total(l) {
  const f = l.filter((x) => x.a !== null && !x.to), y = f.filter((x) => x.prev), t = sum(f, (x) => x.t), a = sum(f, (x) => x.a), p = sum(y, (x) => x.prev);
  return { n: f.length, t, a, pct: t ? (a * 100) / t : null, yn: y.length, yoy: p ? (sum(y, (x) => x.a) * 100) / p - 100 : null, hit: f.filter((x) => x.a >= x.t).length };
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
