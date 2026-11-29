// D37 📚 Xếp ca học theo lịch cũ (29/11/2026, chủ quản: "học cách phân ca các ca trong tháng rồi, rule chỉ để hạn chế").
// Học từ: file "CA LAM VIEC…xlsx" (bố cục HRM: hàng 1 "T2 (09/11)" × 6 cột, hàng 2 Bộ phận | User | Họ tên | Tổng | Ca 1…6)
// và / hoặc lịch ca đã lưu trong tool (bảng shifts). Kết quả (không có tên NV) lưu ở XEPCA_CFG.stores[].learned:
//   pats: { wd | sat | sun: { "456": số lần, "1256": … } } — khối ca NV được đếm (All In One) hay làm, theo T2–T6 / T7 / CN
//   need: { "1".."7": [6 số] } — số người được đếm thường có mặt mỗi ca (trung vị các tuần)
//   weeks, at, src, avg_h (giờ / NV / tuần), off_rate (ngày OFF / NV / tuần), morning (ngày sáng / NV / tuần)
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
const DT = (isodow) => (isodow === 6 ? "sat" : isodow === 7 ? "sun" : "wd");
const isoDow = (d) => { const x = new Date(d + "T00:00:00Z").getUTCDay(); return x === 0 ? 7 : x; };
const H = [1.5, 3, 3, 3, 3, 1];

// "T2 (09/11)" → "2026-11-09" (năm gần hôm nay nhất)
function headDate(s, today) {
  const m = String(s || "").match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/); if (!m) return "";
  const t = new Date((today || new Date().toISOString().slice(0, 10)) + "T00:00:00Z").getTime();
  const pad = (n) => String(n).padStart(2, "0");
  const cands = m[3] ? [Number(m[3])] : [-1, 0, 1].map((k) => new Date(t).getUTCFullYear() + k);
  return cands.map((y) => `${y}-${pad(m[2])}-${pad(m[1])}`).sort((a, b) => Math.abs(Date.parse(a) - t) - Math.abs(Date.parse(b) - t))[0];
}

// Mảng 2 chiều của 1 sheet → { days: [7 ngày ISO], rows: [{ pos, id, name, days: [[ca…] × 7] }] } (sai bố cục → null)
export function parseCaSheet(aoa, today) {
  const hi = aoa.findIndex((r) => r && norm(r[0]) === "bo phan" && /user/i.test(String(r[1] || "")));
  if (hi < 1) return null;
  const h1 = aoa[hi - 1] || [], days = [];
  for (let j = 0; j < 7; j++) { const d = headDate(h1[4 + j * 6], today); if (!d) return null; days.push(d); }
  const rows = [];
  for (const r of aoa.slice(hi + 1)) {
    if (!r || !r[1]) continue;
    rows.push({ pos: String(r[0] || ""), id: String(r[1]).replace(/\.0$/, ""), name: String(r[2] || ""),
      days: days.map((_, j) => [1, 2, 3, 4, 5, 6].filter((x) => Number(r[4 + j * 6 + x - 1]) > 0)) });
  }
  return rows.length ? { days, rows } : null;
}

// Lịch ca trong tool (shifts: staff_id, d, slots, pos) → các tuần cùng dạng parseCaSheet
export function weeksFromShifts(list, weekStartFn) {
  const by = new Map();
  for (const s of list || []) {
    const wk = weekStartFn(s.d), w = by.get(wk) || { days: [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(Date.parse(wk + "T00:00:00Z") + i * 864e5).toISOString().slice(0, 10)), rows: new Map() };
    by.set(wk, w);
    const r = w.rows.get(s.staff_id) || { pos: s.pos || "", id: String(s.staff_id), name: "", days: w.days.map(() => []) };
    w.rows.set(s.staff_id, r);
    const j = w.days.indexOf(s.d); if (j >= 0) r.days[j] = [...(s.slots || [])].map(Number).sort((a, b) => a - b);
    if (s.pos && !r.pos) r.pos = s.pos;
  }
  return [...by.values()].map((w) => ({ days: w.days, rows: [...w.rows.values()] }));
}

// Học từ các tuần (chỉ NV có bộ phận thuộc countPos). Tuần trùng ngày bắt đầu → lấy bản đầu tiên (file ưu tiên).
export function learnProfile(weeks, countPos = ["All In One"], src = "") {
  const seen = new Set(), use = [];
  for (const w of weeks || []) { if (!w?.days?.length || seen.has(w.days[0])) continue; seen.add(w.days[0]); use.push(w); }
  const counted = (p) => { const n = norm(p); return (countPos || []).some((k) => k && n.includes(norm(k))); };
  const pats = { wd: {}, sat: {}, sun: {} }, cov = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  let nStaffWeeks = 0, hSum = 0, offSum = 0, mSum = 0;
  for (const w of use) {
    const rows = w.rows.filter((r) => counted(r.pos));
    if (!rows.length) continue;
    // Tuần trống (chưa xếp) → bỏ
    if (!rows.some((r) => r.days.some((d) => d.length))) continue;
    w.days.forEach((d, j) => {
      const dt = DT(isoDow(d)), cnt = [0, 0, 0, 0, 0, 0];
      for (const r of rows) { const p = r.days[j] || []; const k = p.join("") || "OFF"; pats[dt][k] = (pats[dt][k] || 0) + 1; for (const x of p) cnt[x - 1]++; }
      cov[isoDow(d)].push(cnt);
    });
    for (const r of rows) { nStaffWeeks++; for (const p of r.days) { if (!p.length) { offSum++; continue; } hSum += p.reduce((t, x) => t + H[x - 1], 0); if (!p.some((x) => x >= 5)) mSum++; } }
  }
  if (!nStaffWeeks) return null;
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
  const need = {}; for (let d = 1; d <= 7; d++) need[d] = [0, 1, 2, 3, 4, 5].map((x) => med(cov[d].map((c) => c[x])));
  const r1 = (x) => Math.round(x * 10) / 10;
  return { at: new Date().toISOString(), src: String(src).slice(0, 200), weeks: [...seen].filter((d) => use.some((w) => w.days[0] === d)).sort(),
    pats, need, avg_h: r1(hSum / nStaffWeeks), off_rate: r1(offSum / nStaffWeeks), morning: r1(mSum / nStaffWeeks) };
}

// Mô tả ngắn cho QL: khối hay dùng nhất theo loại ngày
export function learnSummary(L) {
  if (!L?.pats) return "";
  const top = (o, n = 4) => Object.entries(o || {}).filter(([k]) => k !== "OFF").sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} (${v})`).join(", ") || "—";
  return `T2–T6: ${top(L.pats.wd)} · T7: ${top(L.pats.sat, 3)} · CN: ${top(L.pats.sun, 3)}`;
}
