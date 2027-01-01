// D17 🤖 Xếp ca tự động — bộ xếp ca (thuần JS, không DOM; chạy được bằng node để kiểm thử).
// Thứ tự ưu tiên (người dùng chốt 23/11/2026):
//   1. Lịch OFF  → cứng: ngày OFF không xếp ca
//   2. Lịch bận  → cứng: không xếp ca trùng ca bận (bận chưa ghi ca = bận cả ngày)
//   3. Rule QL   → mềm theo trọng số: tối thiểu ngày OFF / tuần > đủ người mỗi ca (chỉ đếm bộ phận trong count_pos)
//                  > cặp NV "trái ca" (không làm chung giờ nếu có thể) > chia đều giờ công > ít ca thừa
// Mỗi ngày NV làm 1 khối ca liền mạch (VD Ca 1–3), min_day_h (mặc định 4) ≤ tổng giờ ≤ max_day_h. D119: gap_ok → được ca gãy (12+56…).

export const W = { short: 1000, off: 50000, pair: 80, over: 30, day: 15, bal: 25, pref: 300, avoid: 450, gap: 350 };
// D119 (18/12, chủ quản): no_short = tuyệt đối không thiếu người (nặng hơn mọi rule mềm) · avoid = khối hạn chế (VD 1-2, 3-6), nặng hơn khối không ưu tiên
// · gap_ok = cho ca gãy (khối không liền, VD 12+56) · off_registered_only = NV không đăng ký OFF hợp lệ thì không xếp OFF (dư người vẫn để dư)
const W_NOSHORT = 1e6;
// D171 (01/01, chủ quản): về rồi quay lại CHỈ để làm Ca 6 (1 giờ), VD 4+6, 1236 → không xếp. Nặng hơn mọi rule mềm,
// chỉ nhẹ hơn "tuyệt đối không thiếu người" (no_short): còn xuất hiện nghĩa là không còn ai khác đóng ca được.
const W_LONE6 = 50000;
export const isLone6 = (p) => { const a = (p || []).map(Number); return a.length > 1 && a.includes(6) && !a.includes(5); };
// D172: kiểu ngược lại — chỉ làm Ca 1 (1,5 giờ) rồi nghỉ Ca 2, lát sau mới vào lại (1+4, 1+3, 1456…) → cũng không xếp.
export const isLone1 = (p) => { const a = (p || []).map(Number); return a.length > 1 && a.includes(1) && !a.includes(2); };
// D35: dư người vượt mức cho phép (cfg.max_over) — "Chặt" nặng hơn luật khối ưu tiên (pref), vẫn nhẹ hơn thiếu người (short)
// D173 (01/01/2027, chủ quản chốt qua 8 câu hỏi): ít ngày dài / gãy là ưu tiên cao nhất trong các rule mềm
//   · dup: mỗi ngày dài / gãy · dupOther: ngày dài / gãy không phải kiểu "nghỉ giữa Ca 3" (1-2 + 4-5 / 4-5-6) khi dup_break bật
//   · short: ngày < short_h (7h) · offOut: giờ TB / ngày của NV có OFF nằm ngoài khoảng off_more so với NV không OFF
export const W_D173 = { dup: 500, dupOther: 250, short: 900, offOut: 700 };
export const OFF_MORE = [1, 3], SHORT_H = 7;
export const isBreak3 = (p) => { const k = (p || []).map(Number).sort((a, b) => a - b).join(""); return k === "1245" || k === "12456" || k === "245" || k === "2456"; };
export const shortH = (cfg) => (cfg?.short_h === undefined || cfg?.short_h === null || cfg?.short_h === "" ? SHORT_H : Math.max(0, Number(cfg.short_h) || 0));
// Nhóm "đi đủ" = NV có ít ngày OFF nhất tuần; NV OFF nhiều hơn so giờ TB mỗi ngày thay vì tổng giờ
const offGroups = (work) => { const mx = Math.max(0, ...work); return work.map((w) => w > 0 && w < mx); };
// Bù 4 tuần: hist [{ staff_id, d, slots }] (28 ngày trước tuần) → { id: { S, T, U } } = số ngày nhiều hơn (+) / ít hơn (−) trung bình nhóm.
// Ngày không có ca tính là OFF (= sáng). Nhóm có dữ liệu < 14 ngày, hoặc NV chưa có ca nào → bỏ qua.
export function carryOf(hist, ids) {
  const days = new Set((hist || []).map((h) => h.d)), m = {}, n = days.size;
  if (n < 14) return {};
  for (const h of hist) { const id = String(h.staff_id); if (!ids.map(String).includes(id)) continue; const c = kClass(kindOf(h.slots)); const o = (m[id] ||= { S: 0, T: 0, U: 0, w: 0 }); if (c !== "O") { o[c]++; o.w++; } }
  const a = Object.entries(m).filter(([, o]) => o.w > 0); if (a.length < 2) return {};
  for (const [, o] of a) o.S += n - o.w;
  const out = {}; for (const [id, o] of a) { out[id] = {}; for (const c of ["S", "T", "U"]) out[id][c] = Math.round((o[c] - a.reduce((t, [, x]) => t + x[c], 0) / a.length) * 10) / 10; }
  return out;
}
export const OVER_LEVEL = { chat: 700, vua: 250, mem: 30 };
// D36 công bằng (chủ quản 29/11): ngày "sáng" = khối ca không có Ca 5 / Ca 6 (xong trước 18h) · "tối" = có Ca 5 hoặc 6
// · ngày "ca gãy / đúp" = khối 4 ca khác 1-2-3-4. Số ngày sáng của các NV gần bằng nhau; số ngày ca gãy chênh tối đa 1.
export const isMorning = (p) => p.length > 0 && !p.some((x) => x >= 5);
export const isDouble = (p) => p.length === 4 && p.join("") !== "1234";
const W_FAIR = { morning: 150, double: 600, doubleVar: 40 };
// D120 (18/12, chủ quản duyệt): 4 loại ngày — S ☀️ sáng (liền, không Ca 5/6) · T 🌙 tối (liền, có Ca 5/6, không Ca 1/2)
// · D 🔁 dài (liền, có cả Ca 1/2 và Ca 5/6) · G ✂️ gãy (không liền) · O nghỉ. "Đúp" = D + G.
export const kindOf = (p) => {
  const a = [...(p || [])].map(Number).sort((x, y) => x - y);
  if (!a.length) return "O";
  if (a.some((x, t) => t && x !== a[t - 1] + 1)) return "G";
  const lo = a.some((x) => x <= 2), hi = a.some((x) => x >= 5);
  return hi ? (lo ? "D" : "T") : "S";
};
const kClass = (k) => (k === "D" || k === "G" ? "U" : k);   // so liên tiếp: dài & gãy cùng là "đúp"
//   fair: số ngày ☀️ (+ ngày OFF, D121) / 🌙 / đúp mỗi NV bằng nhau, lệch > 1 ngày bị phạt nặng · consec: 2 ngày liền cùng loại
//   · lateEarly: hôm trước làm tới 22h (Ca 6) → hôm sau Ca 1 · hourGap: chênh tổng giờ tuần > hour_gap (giờ)
//   · shortLong: ngày < 4.5h trong tuần có ngày ≥ 13h · nvPref: ngày trái loại NV thích (sáng / tối)
const W_K = { kind: 150, dupVar: 40, over1: 600, consec: 300, lateEarly: 200, hourGap: 300, shortLong: 250, nvPref: 80 };

// Sở thích sáng / tối tự học từ lịch cũ: rows [{ staff_id, slots }] → { id: "S" | "T" } (chỉ khi lệch rõ: ≥ 3 ngày và ≥ 1.4 lần)
export function learnPrefs(rows) {
  const c = {};
  for (const r of rows || []) { const k = kindOf(r.slots); if (k !== "S" && k !== "T") continue; const o = (c[String(r.staff_id)] ||= { S: 0, T: 0 }); o[k]++; }
  const out = {};
  for (const [id, o] of Object.entries(c)) { if (o.S - o.T >= 3 && o.S >= 1.4 * o.T) out[id] = "S"; else if (o.T - o.S >= 3 && o.T >= 1.4 * o.S) out[id] = "T"; }
  return out;
}
// Sở thích dùng khi xếp: QL chọn trong ⚙️ (nv_pref) > tự học; "none" = không ưu tiên
export const prefOf = (cfg, auto, id) => { const m = cfg?.nv_pref?.[String(id)]; return m === "S" || m === "T" ? m : m === "none" ? "" : (auto?.[String(id)] || ""); };
// D37 học theo lịch cũ (store.learned, lib-xepca-learn.js): khối ca hay dùng rẻ hơn, khối hiếm / chưa từng dùng đắt hơn (vẫn được dùng khi thiếu người).
// Bật học thì rule chỉ còn là "hạn chế": khối đã học vượt giờ tối đa / dưới giờ tối thiểu chỉ bị trừ điểm, OFF tối thiểu thành mềm.
const W_LEARN = { pat: 110, rule: 2500, off: 400, pref: 0.25 };   // D119: rule (quá giờ tối đa / dưới tối thiểu) nặng lên — khối đã học vượt 14h chỉ dùng khi không còn cách đủ người

// Khối ca "1-3" / "123" / [1,2,3] → [1,2,3] (liền mạch, 1..6); sai → null
export function parsePat(x) {
  let a = [];
  if (Array.isArray(x)) a = x.map(Number);
  else { const s = String(x || "").replace(/\s+/g, ""), m = s.match(/^(\d)[-–](\d)$/); a = m ? Array.from({ length: Number(m[2]) - Number(m[1]) + 1 }, (_, i) => Number(m[1]) + i) : s.split("").map(Number); }
  a = [...new Set(a)].filter((v) => v >= 1 && v <= 6).sort((p, q) => p - q);
  return a.length && a.every((v, i) => !i || v === a[i - 1] + 1) ? a : null;
}
const patKey = (p) => p.join("");   // off > thiếu cả ngày → luôn đủ ngày nghỉ tối thiểu

// Giờ từng ca từ cài đặt SHIFT_SLOTS ["07:30-09:00", …] → [1.5, 3, 3, 3, 3, 1]
export function slotHours(slots) {
  const def = [1.5, 3, 3, 3, 3, 1];
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const m = String((slots || [])[i] || "").match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
    if (!m) return def[i];
    const h = (Number(m[3]) * 60 + Number(m[4]) - Number(m[1]) * 60 - Number(m[2])) / 60;
    return h > 0 ? h : def[i];
  });
}

// Các khối ca liền mạch [a..b] có minH ≤ tổng giờ ≤ maxH, ≥ minSlots ca, không thuộc khối cấm (kèm khối rỗng = nghỉ)
export function patterns(hours, maxH, minH = 0, minSlots = 1, forbid = [], gap = false) {
  const out = [[]], ban = new Set(forbid.map(parsePat).filter(Boolean).map(patKey));
  if (gap) {   // D119: mọi tổ hợp ca (kể cả ca gãy), vẫn theo giờ tối thiểu / tối đa và số ca tối thiểu
    for (let m = 1; m < 64; m++) {
      const p = [1, 2, 3, 4, 5, 6].filter((x) => m & (1 << (x - 1))), h = p.reduce((t, x) => t + hours[x - 1], 0);
      if (h <= maxH + 1e-9 && h >= minH - 1e-9 && p.length >= minSlots && !ban.has(patKey(p))) out.push(p);
    }
    return out;
  }
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) {
    const p = []; let h = 0;
    for (let x = a; x <= b; x++) { p.push(x); h += hours[x - 1]; }
    if (h <= maxH + 1e-9 && h >= minH - 1e-9 && p.length >= minSlots && !ban.has(patKey(p))) out.push(p);
  }
  return out;
}

// Số người cần cho thứ isodow (1 = T2 … 7 = CN) → mảng 6 số
export function needOf(store, isodow) {
  const n = store?.need?.[String(isodow)];
  return [0, 1, 2, 3, 4, 5].map((i) => Math.max(0, Number(Array.isArray(n) ? n[i] : 0) || 0));
}

const isoDow = (d) => { const x = new Date(d + "T00:00:00Z").getUTCDay(); return x === 0 ? 7 : x; };

// Xếp ca 1 tuần cho 1 siêu thị.
//   days:   7 ngày "YYYY-MM-DD" (T2 → CN)
//   staff:  [{ id, name }] — chỉ NV được đếm (bộ phận trong count_pos)
//   busy:   [{ staff_id, busy_date, type: "OFF"|"BAN", shifts: [..] }]
//   cfg:    { max_day_h, min_off, pairs: [[id, id]] }, store: { need: { "1": [6 số], … } }
//   fixed:  { "<id>|<d>": [ca…] } — ô QL đã chốt tay, giữ nguyên
//   prev:   { "<id>": [ca…] } — ca ngày liền trước tuần (CN tuần trước) để tính "liên tiếp" / tối → Ca 1
//   carry:  carryOf(...) — lệch sáng / tối / đúp 4 tuần trước, tuần này bù lại (D173, cfg.carry4)
//   prefs:  { "<id>": "S" | "T" } — sở thích tự học (learnPrefs)
export function solve({ days, staff, busy, cfg, store, slots, fixed = {}, seed = 1, restarts = 24, prev = {}, prefs = {}, carry = {} }) {
  const hours = slotHours(slots), maxH = Number(cfg?.max_day_h) || 9, minOff = Math.max(0, Math.min(7, Number(cfg?.min_off ?? 1)));
  const minH = Math.min(maxH, Math.max(0, Number(cfg?.min_day_h ?? 4))), minSlots = Math.max(1, Math.min(6, Number(cfg?.min_slots ?? 2)));
  const gapOk = cfg?.gap_ok === true, offReg = cfg?.off_registered_only === true, wShort = cfg?.no_short === true ? W_NOSHORT : W.short;
  const avoidSet = new Set((cfg?.avoid || []).map(parsePat).filter(Boolean).map(patKey));
  const P = patterns(hours, maxH, minH, minSlots, cfg?.forbid || [], gapOk), PH = P.map((p) => p.reduce((s, x) => s + hours[x - 1], 0));
  // Khối ưu tiên (VD 1-3 / 4-6): ngày làm khối khác bị trừ điểm W.pref (vẫn dùng khi cần cho đủ người)
  const prefSet = new Set((cfg?.prefer || []).map(parsePat).filter(Boolean).map(patKey));
  const PP = () => P.map((p) => (p.length && prefSet.size && !prefSet.has(patKey(p)) ? W.pref : 0));
  const AV = () => P.map((p) => (p.length && avoidSet.has(patKey(p)) ? W.avoid : 0) + (p.some((x, t) => t && x !== p[t - 1] + 1) ? W.gap : 0) + (isLone6(p) ? W_LONE6 : 0) + (isLone1(p) ? W_LONE6 : 0));   // + ca gãy: chỉ dùng khi cần   // khối hạn chế: không giảm khi bật học lịch cũ
  const sh7 = shortH(cfg), dupBreak = cfg?.dup_break !== false, offFair = cfg?.off_fair !== false, useCarry = cfg?.carry4 !== false;
  const D3 = () => P.map((p) => { if (!p.length) return 0; const u = kClass(kindOf(p)) === "U";
    return (u ? W_D173.dup + (dupBreak && !isBreak3(p) ? W_D173.dupOther : 0) : 0) + (p.reduce((t, x) => t + hours[x - 1], 0) < sh7 - 1e-9 ? W_D173.short : 0); });
  let PPen = PP();
  const need = days.map((d) => needOf(store, isoDow(d)));
  const maxOver = Math.max(0, Math.min(5, Number(cfg?.max_over ?? 0) || 0)), wEx = OVER_LEVEL[cfg?.over_level] ?? OVER_LEVEL.chat;
  const hEx = wEx === OVER_LEVEL.chat && cfg?.no_short === true ? hours.map(() => 6) : hours;   // D173: mức Chặt: dư 1 người ở ca nào cũng nặng như nhau (kể cả Ca 1 / Ca 6) và nặng gấp đôi, không đổi dư người lấy ngày đẹp
  // D120: công bằng theo 4 loại ngày thay cho D36 (sáng / ca gãy 4 ca); tắt fair_kinds thì quay về D36
  const fairK = cfg?.fair_kinds !== false, fairM = !fairK && cfg?.fair_morning !== false, fairD = !fairK && cfg?.fair_double !== false;
  const noConsec = cfg?.no_consec !== false, lateEarly = cfg?.late_early !== false, shortLong = cfg?.short_long !== false;
  const hourGap = cfg?.hour_gap === undefined || cfg?.hour_gap === null || cfg?.hour_gap === "" ? 4 : Math.max(0, Number(cfg.hour_gap) || 0);
  const PM = () => P.map(isMorning), PD = () => P.map(isDouble);
  const L = cfg?.use_learned !== false && store?.learned?.pats ? store.learned : null;
  const RP = P.map(() => 0);
  if (L) {   // thêm khối NV thật sự hay làm (kể cả ca gãy như 2+45, 12+56), bỏ khối cấm / ít hơn số ca tối thiểu
    const ban = new Set((cfg?.forbid || []).map(parsePat).filter(Boolean).map(patKey)), have = new Set(P.map(patKey));
    for (const dt of ["wd", "sat", "sun"]) for (const k of Object.keys(L.pats[dt] || {})) {
      if (k === "OFF" || have.has(k) || !/^[1-6]+$/.test(k)) continue;
      const p = [...new Set(k.split("").map(Number))].sort((a, b) => a - b), kk = patKey(p);
      if (have.has(kk) || ban.has(kk) || p.length < minSlots) continue;
      const h = p.reduce((s, x) => s + hours[x - 1], 0);
      have.add(kk); P.push(p); PH.push(h); RP.push((h > maxH + 1e-9 ? W_LEARN.rule : 0) + (h < minH - 1e-9 ? W_LEARN.rule : 0));
    }
    PPen = PP().map((x) => x * W_LEARN.pref);
  }
  // Chi phí "lạ" của khối k vào ngày j theo lịch đã học: pat × ln(khối hay dùng nhất / khối k)
  const LC = L ? days.map((d) => { const o = L.pats[isoDow(d) === 6 ? "sat" : isoDow(d) === 7 ? "sun" : "wd"] || {};
    const sh = P.map((p) => ((o[patKey(p) || "OFF"] || 0) + 0.5)), mx = Math.max(...sh); return sh.map((x) => W_LEARN.pat * Math.log(mx / x)); }) : null;
  const wOff = L ? W_LEARN.off : W.off;
  const S = staff.length, D = days.length;
  const idx = new Map(staff.map((s, i) => [String(s.id), i]));
  const pairs = (cfg?.pairs || []).map(([a, b]) => [idx.get(String(a)), idx.get(String(b))]).filter(([a, b]) => a !== undefined && b !== undefined && a !== b);
  const bmap = new Map((busy || []).map((b) => [String(b.staff_id) + "|" + b.busy_date, b]));

  // Khối được phép cho từng ô (NV × ngày): ưu tiên 1 + 2 là ràng buộc cứng
  const allowed = [], locked = [];
  for (let i = 0; i < S; i++) {
    allowed.push([]); locked.push([]);
    for (let j = 0; j < D; j++) {
      const key = String(staff[i].id) + "|" + days[j];
      if (fixed[key]) {
        const f = [...fixed[key]].sort((a, b) => a - b);
        let k = P.findIndex((p) => p.length === f.length && p.every((x, t) => x === f[t]));
        if (k < 0) { P.push(f); PH.push(f.reduce((s, x) => s + hours[x - 1], 0)); RP.push(0); if (LC) for (const row of LC) row.push(0); PPen = PP().map((x) => x * (L ? W_LEARN.pref : 1)); k = P.length - 1; }
        allowed[i].push([k]); locked[i].push(true); continue;
      }
      const b = bmap.get(key);
      let ok = P.map((_, k) => k);
      if (b) {
        const sh = Array.isArray(b.shifts) ? b.shifts.map(Number) : [];
        ok = b.type === "OFF" || !sh.length ? [0] : ok.filter((k) => !P[k].some((x) => sh.includes(x)));
      }
      if (offReg && ok.length > 1) ok = ok.filter((k) => P[k].length > 0);   // D119: không đăng ký OFF → phải đi làm
      allowed[i].push(ok); locked[i].push(false);
    }
  }

  const d3 = D3(), AVP = AV().map((x, k) => x + d3[k]);
  const cr = staff.map((s) => { const c = useCarry ? carry?.[String(s.id)] : null, f = (v, m) => Math.max(-m, Math.min(m, Number(v) || 0)); return { S: f(c?.S, 1), T: f(c?.T, 1), U: f(c?.U, 1.5) }; });
  const PK = P.map(kindOf), PC = PK.map(kClass), P6 = P.map((p) => p.includes(6)), P1 = P.map((p) => p.includes(1));
  const pref = staff.map((s) => prefOf(cfg, prefs, s.id));
  const prevK = staff.map((s) => { const p = prev?.[String(s.id)] || []; return { c: kClass(kindOf(p)), six: p.map(Number).includes(6) }; });
  // Chi phí của cả lịch (đủ nhỏ để tính lại toàn bộ mỗi lần thử)
  function cost(g) {
    let c = 0;
    const tot = new Array(S).fill(0);
    for (let j = 0; j < D; j++) {
      const cnt = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < S; i++) { const k = g[i][j]; for (const x of P[k]) cnt[x - 1]++; tot[i] += PH[k]; if (k) c += W.day + PPen[k] + RP[k] + AVP[k]; if (LC) c += LC[j][k]; }
      for (let x = 0; x < 6; x++) { const d = need[j][x] - cnt[x]; if (d > 0) c += d * wShort * hours[x]; else if (d < 0) { const ex = -d; c += Math.min(ex, maxOver) * W.over * hours[x] + Math.max(0, ex - maxOver) * wEx * hEx[x]; } }
      for (const [a, b] of pairs) { const pa = P[g[a][j]]; for (const x of P[g[b][j]]) if (pa.includes(x)) c += W.pair * hours[x - 1]; }
    }
    for (let i = 0; i < S; i++) { let w = 0; for (let j = 0; j < D; j++) if (g[i][j]) w++; const ex = w - (D - minOff); if (ex > 0) c += ex * wOff; }
    if ((fairM || fairD) && S > 1) {   // D36 công bằng ngày sáng / ca gãy
      const pm = PM(), pd = PD(), m = new Array(S).fill(0), dd = new Array(S).fill(0);
      for (let i = 0; i < S; i++) for (let j = 0; j < D; j++) { const k = g[i][j]; if (pm[k]) m[i]++; if (pd[k]) dd[i]++; }
      if (fairM) { const mm = m.reduce((s, x) => s + x, 0) / S; for (const x of m) c += W_FAIR.morning * (x - mm) * (x - mm); }
      if (fairD) { const gap = Math.max(...dd) - Math.min(...dd); if (gap > 1) c += (gap - 1) * W_FAIR.double; const md = dd.reduce((s, x) => s + x, 0) / S; for (const x of dd) c += W_FAIR.doubleVar * (x - md) * (x - md); }
    }
    if (fairK && S > 1) {   // D120: ☀️ / 🌙 / đúp bằng nhau giữa các NV · D121: 1 ngày OFF tính như 1 ngày sáng (OFF 2 ngày → chỉ cần 1 ngày sáng)
      const n = staff.map(() => ({ S: 0, T: 0, U: 0 }));
      for (let i = 0; i < S; i++) for (let j = 0; j < D; j++) { const cl = PC[g[i][j]]; n[i][cl === "O" ? "S" : cl]++; }
      for (const cl of ["S", "T", "U"]) {
        // D173: phần chia đều cộng thêm lệch 4 tuần trước (giới hạn ±1 ngày, đúp ±1.5); trần "chênh > 1" của đúp cũng tính sau khi bù
        const mean = n.reduce((t, x) => t + x[cl], 0) / S, mc = cr.reduce((t, x) => t + x[cl], 0) / S, wv = cl === "U" ? (useCarry ? 120 : W_K.dupVar) : W_K.kind;
        n.forEach((x, i) => { const raw = x[cl] - mean, adj = raw + cr[i][cl] - mc, dev = Math.abs(cl === "U" ? adj : raw); c += wv * adj * adj + (dev > 1 ? (dev - 1) * W_K.over1 : 0); });
      }
    }
    for (let i = 0; i < S; i++) {
      let pc = prevK[i].c, p6 = prevK[i].six, mn = Infinity, mx = 0, nShort = 0;
      for (let j = 0; j < D; j++) {
        const k = g[i][j], cl = PC[k];
        if (k) {
          if (noConsec && cl === pc) c += W_K.consec;
          if (lateEarly && p6 && P1[k]) c += W_K.lateEarly;
          if (pref[i] && (PK[k] === "S" || PK[k] === "T") && PK[k] !== pref[i]) c += W_K.nvPref;
          const h = PH[k]; if (h < mn) mn = h; if (h > mx) mx = h; if (h < 4.5 - 1e-9) nShort++;
        }
        pc = cl; p6 = !!P6[k];
      }
      if (shortLong && mx >= 13 - 1e-9 && nShort) c += nShort * W_K.shortLong;
    }
    // D173: tổng giờ chỉ so giữa NV đi đủ ngày; NV có OFF: giờ TB mỗi ngày cao hơn nhóm đi đủ 1–3 giờ là đạt
    const work = g.map((row) => row.reduce((t, k) => t + (k ? 1 : 0), 0)), isOff = offFair ? offGroups(work) : work.map(() => false);
    const full = tot.filter((_, i) => !isOff[i]), mean = full.reduce((s, x) => s + x, 0) / (full.length || 1);
    for (const t of full) c += W.bal * (t - mean) * (t - mean);
    if (hourGap > 0 && full.length > 1) { const gp = Math.max(...full) - Math.min(...full) - hourGap; if (gp > 0) c += gp * W_K.hourGap; }
    if (offFair) { const mw = Math.max(1, ...work); for (let i = 0; i < S; i++) if (isOff[i]) { const df = tot[i] / work[i] - mean / mw, o = df < OFF_MORE[0] ? OFF_MORE[0] - df : Math.max(0, df - OFF_MORE[1]), h = o * work[i]; c += h * W_D173.offOut + W.bal * h * h; } }
    return c;
  }

  let rnd = seed >>> 0 || 1;
  const rand = () => { rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5; return (rnd >>> 0) / 4294967296; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cells = []; for (let i = 0; i < S; i++) for (let j = 0; j < D; j++) if (!locked[i][j] && allowed[i][j].length > 1) cells.push([i, j]);

  let best = null, bestC = Infinity;
  const tops = [];
  for (let r = 0; r < Math.max(1, restarts); r++) {
    // Có lịch đã học: khởi đầu bốc khối theo tần suất NV hay làm (ngày thường / T7 / CN) → lịch gọn như QL xếp
    const pick = (ok, j) => { if (!LC) return r === 0 ? 0 : ok[Math.floor(rand() * ok.length)];
      const w = ok.map((k) => Math.exp(-LC[j][k] / W_LEARN.pat)), tot = w.reduce((s, x) => s + x, 0); let u = rand() * tot;
      for (let t = 0; t < ok.length; t++) { u -= w[t]; if (u <= 0) return ok[t]; } return ok[ok.length - 1]; };
    const g = allowed.map((row) => row.map((ok, j) => (ok.length === 1 ? ok[0] : pick(ok, j))));
    let cur = cost(g);
    for (let sweep = 0; sweep < 30; sweep++) {
      let improved = false;
      for (const [i, j] of shuffle(cells.slice())) {
        const old = g[i][j]; let bk = old, bc = cur;
        for (const k of allowed[i][j]) { if (k === old) continue; g[i][j] = k; const c = cost(g); if (c < bc - 1e-9) { bc = c; bk = k; } }
        g[i][j] = bk; if (bk !== old) { cur = bc; improved = true; }
      }
      // Đổi chéo khối của 2 NV trong cùng ngày (thoát cực tiểu cục bộ khi chia đều giờ / cặp trái ca)
      for (let j = 0; j < D; j++) for (let a = 0; a < S; a++) for (let b = a + 1; b < S; b++) {
        const ka = g[a][j], kb = g[b][j];
        if (ka === kb || locked[a][j] || locked[b][j] || !allowed[a][j].includes(kb) || !allowed[b][j].includes(ka)) continue;
        g[a][j] = kb; g[b][j] = ka; const c = cost(g);
        if (c < cur - 1e-9) { cur = c; improved = true; } else { g[a][j] = ka; g[b][j] = kb; }
      }
      if (!improved) break;
    }
    tops.push([cur, g.map((row) => row.slice())]);
  }
  // D121: xếp lại nguyên 1 ngày — thử mọi cách chia khối cho các NV sao cho đủ người, không dư (đổi từng ô không tìm ra được
  // kiểu ngày đẹp 2 sáng + 2 tối + 1 gãy vì đổi 1 ô là thiếu người). Chạy trên vài lịch tốt nhất, lặp tới khi hết cải thiện.
  const LOCAL = P.map((p, k) => PPen[k] + RP[k] + AVP[k]);
  function dayOpt(g, j, cur) {
    const free = [], cnt = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < S; i++) { if (locked[i][j] || allowed[i][j].length < 2) { for (const x of P[g[i][j]]) cnt[x - 1]++; } else free.push(i); }
    if (!free.length) return cur;
    free.sort((a, b) => allowed[a][j].length - allowed[b][j].length);
    const opts = free.map((i) => allowed[i][j].slice().sort((a, b) => LOCAL[a] + (LC ? LC[j][a] : 0) - LOCAL[b] - (LC ? LC[j][b] : 0)));
    const nd = need[j], save = free.map((i) => g[i][j]);
    let best = cur, bestK = null, leaves = 0, nodes = 0;
    const pick = new Array(free.length);
    const tryCap = (extra) => {
      const cap = nd.map((n) => n + extra);
      const dfs = (t) => {
        if (leaves > 2500 || nodes > 150000) return;
        nodes++;
        const rem = free.length - t;
        for (let x = 0; x < 6; x++) if (nd[x] - cnt[x] > rem) return;
        if (t === free.length) {
          leaves++;
          free.forEach((i, q) => { g[i][j] = pick[q]; });
          const c = cost(g); if (c < best - 1e-9) { best = c; bestK = pick.slice(); }
          return;
        }
        for (const k of opts[t]) {
          const p = P[k]; if (p.some((x) => cnt[x - 1] + 1 > cap[x - 1])) continue;
          for (const x of p) cnt[x - 1]++; pick[t] = k; dfs(t + 1); for (const x of p) cnt[x - 1]--;
          if (leaves > 2500 || nodes > 150000) return;
        }
      };
      dfs(0);
    };
    tryCap(0); if (!bestK) { leaves = 0; nodes = 0; tryCap(1); }
    free.forEach((i, q) => { g[i][j] = bestK ? bestK[q] : save[q]; });
    return best;
  }
  tops.sort((a, b) => a[0] - b[0]);
  for (const [c0, g] of tops.slice(0, 4)) {
    let cur = c0;
    for (let round = 0; round < 4; round++) { const before = cur; for (let j = 0; j < D; j++) cur = dayOpt(g, j, cur); if (cur > before - 1e-6) break; }
    if (cur < bestC) { bestC = cur; best = g; }
  }

  const grid = {};
  for (let i = 0; i < S; i++) for (let j = 0; j < D; j++) grid[String(staff[i].id) + "|" + days[j]] = P[best ? best[i][j] : 0].slice();
  return { grid, cost: Math.round(bestC), ...report({ days, staff, grid, cfg, store, slots, busy, prev, prefs }) };
}

// Báo cáo 1 lịch (kể cả lịch QL đã sửa tay): thiếu / thừa người từng ca, giờ từng NV, cặp trùng giờ, trùng lịch bận
export function report({ days, staff, grid, cfg, store, slots, busy, prev = {}, prefs = {} }) {
  const hours = slotHours(slots), maxH = Number(cfg?.max_day_h) || 9, minOff = Number(cfg?.min_off ?? 1), minH = Math.min(maxH, Number(cfg?.min_day_h ?? 4));
  const ids = new Set(staff.map((s) => String(s.id)));
  const short = [], over = [], pairHits = [], busyHits = [], longDays = [], shortDays = [], noOff = [], gaps = [], fewSlots = [], nonPref = [], unregOff = [], avoided = [];
  const avoidSet = new Set((cfg?.avoid || []).map(parsePat).filter(Boolean).map(patKey)), offReg = cfg?.off_registered_only === true;
  const minSlots = Math.max(1, Number(cfg?.min_slots ?? 2)), prefSet = new Set((cfg?.prefer || []).map(parsePat).filter(Boolean).map(patKey));
  const consec = [], lateEarly = [], shortLong = [];
  const cover = {};
  days.forEach((d) => {
    const need = needOf(store, isoDow(d)), cnt = [0, 0, 0, 0, 0, 0];
    for (const s of staff) for (const x of grid[s.id + "|" + d] || []) cnt[x - 1]++;
    cover[d] = need.map((n, x) => ({ need: n, have: cnt[x] }));
    need.forEach((n, x) => { if (cnt[x] < n) short.push({ d, slot: x + 1, need: n, have: cnt[x] }); if (cnt[x] > n) over.push({ d, slot: x + 1, need: n, have: cnt[x] }); });
    for (const [a, b] of cfg?.pairs || []) {
      if (!ids.has(String(a)) || !ids.has(String(b))) continue;
      const pa = grid[a + "|" + d] || [], both = (grid[b + "|" + d] || []).filter((x) => pa.includes(x));
      if (both.length) pairHits.push({ d, a: String(a), b: String(b), slots: both });
    }
  });
  const per = staff.map((s) => {
    let h = 0, w = 0, mo = 0, ev = 0, db = 0, mn = 0, mx = 0;
    const kc = { S: 0, T: 0, D: 0, G: 0, O: 0 }, hs = [];
    let pp = (prev?.[String(s.id)] || []).map(Number);
    for (const d of days) {
      const g = grid[s.id + "|" + d] || [];
      const kd = kindOf(g); kc[kd]++;
      if (kd !== "O" && kClass(kd) === kClass(kindOf(pp))) consec.push({ id: String(s.id), d, kind: kClass(kd) });
      if (g.map(Number).includes(1) && pp.includes(6)) lateEarly.push({ id: String(s.id), d });
      pp = g.map(Number);
      if (g.length) { const so0 = [...g].map(Number).sort((a, b) => a - b); if (isMorning(so0)) mo++; else ev++; if (isDouble(so0)) db++; }
      const hh = g.reduce((t, x) => t + hours[x - 1], 0); h += hh; if (g.length) { w++; hs.push([d, hh]); }
      if (hh > maxH + 1e-9) longDays.push({ id: String(s.id), d, h: hh });
      if (hh > 0 && hh < minH - 1e-9) shortDays.push({ id: String(s.id), d, h: hh });
      if (g.length && g.length < minSlots) fewSlots.push({ id: String(s.id), d, n: g.length });
      if (g.length && prefSet.size && !prefSet.has(patKey([...g].sort((a, b) => a - b)))) nonPref.push({ id: String(s.id), d, slots: [...g].sort((a, b) => a - b) });
      const so = [...g].sort((a, b) => a - b); if (so.some((x, t) => t && x !== so[t - 1] + 1)) gaps.push({ id: String(s.id), d });
      if (g.length && avoidSet.has(patKey(so))) avoided.push({ id: String(s.id), d, slots: so });
      const b = (busy || []).find((x) => String(x.staff_id) === String(s.id) && x.busy_date === d);
      if (offReg && !g.length && !b) unregOff.push({ id: String(s.id), d });
      if (b && g.length) {
        const sh = Array.isArray(b.shifts) ? b.shifts.map(Number) : [];
        const hit = b.type === "OFF" || !sh.length ? g : g.filter((x) => sh.includes(x));
        if (hit.length) busyHits.push({ id: String(s.id), d, kind: b.type === "OFF" ? "off" : "ban", slots: hit });
      }
    }
    if (days.length - w < minOff) noOff.push({ id: String(s.id), off: days.length - w });
    if (hs.length) { mn = Math.min(...hs.map((x) => x[1])); mx = Math.max(...hs.map((x) => x[1])); }
    if (mx >= 13 - 1e-9) for (const [d, x] of hs) if (x < 4.5 - 1e-9) shortLong.push({ id: String(s.id), d, h: x });
    return { id: String(s.id), name: s.name, hours: Math.round(h * 10) / 10, days: w, morning: mo, evening: ev, double: kc.D + kc.G,
      s: kc.S, t: kc.T, d: kc.D, g: kc.G, off: kc.O, minDay: mn, maxDay: mx, pref: prefOf(cfg, prefs, s.id) };
  });
  const rng = (k) => { const v = per.map((p) => p[k]); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
  const dup = per.map((p) => p.d + p.g);
  const so = per.map((p) => p.s + p.off);
  // D173: chênh giờ tính trong nhóm đi đủ ngày; offAvg = NV có OFF hơn nhóm đi đủ bao nhiêu giờ / ngày (đạt: 1–3)
  const isOff = cfg?.off_fair !== false ? offGroups(per.map((p) => p.days)) : per.map(() => false), full = per.filter((_, i) => !isOff[i]), fh = full.map((p) => p.hours);
  const mw = Math.max(1, ...per.map((p) => p.days)), fAvg = fh.reduce((t, x) => t + x, 0) / (fh.length || 1) / mw;
  const offAvg = per.filter((_, i) => isOff[i]).map((p) => { const diff = Math.round((p.hours / p.days - fAvg) * 10) / 10; return { id: p.id, avg: Math.round(p.hours / p.days * 10) / 10, diff, ok: diff >= OFF_MORE[0] && diff <= OFF_MORE[1] }; });
  const under = []; for (const s of staff) for (const d of days) { const h = (grid[s.id + "|" + d] || []).reduce((t, x) => t + hours[x - 1], 0); if (h > 0 && h < shortH(cfg) - 1e-9) under.push({ id: String(s.id), d, h }); }
  const fair = { morningGap: so.length ? Math.max(...so) - Math.min(...so) : 0, eveningGap: rng("t"), doubleGap: dup.length ? Math.max(...dup) - Math.min(...dup) : 0, hourGap: fh.length ? Math.round((Math.max(...fh) - Math.min(...fh)) * 10) / 10 : 0, fullAvg: Math.round(fAvg * 10) / 10, offAvg };
  const missing = short.reduce((t, x) => t + (x.need - x.have) * hours[x.slot - 1], 0);
  return { cover, short, over, pairHits, busyHits, longDays, shortDays, fewSlots, nonPref, noOff, gaps, unregOff, avoided, consec, lateEarly, shortLong, under, per, fair, missingHours: Math.round(missing * 10) / 10 };
}

// Bảng Excel cùng dạng "CA LÀM VIỆC.xlsx" (tool khác & baocao v2 đều đọc được):
//   hàng 1: 4 ô trống + "T2 (23/11)" gộp 6 cột × 7 ngày · hàng 2: Bộ phận | User | Họ tên | Tổng | Ca 1 … Ca 6 (lặp)
//   rows: [{ id, name, pos }] theo thứ tự hiển thị · grid: { "<id>|<d>": [ca…] }
export function sheetAoa({ days, rows, grid, slots }) {
  const hours = slotHours(slots), DOW = ["", "T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const h1 = ["", "", "", ""], h2 = ["Bộ phận", "User", "Họ tên", "Tổng"], merges = [];
  days.forEach((d, j) => {
    h1.push(`${DOW[isoDow(d)]} (${d.slice(8, 10)}/${d.slice(5, 7)})`, "", "", "", "", "");
    merges.push({ s: { r: 0, c: 4 + j * 6 }, e: { r: 0, c: 9 + j * 6 } });
    for (let x = 1; x <= 6; x++) h2.push("Ca " + x);
  });
  const body = rows.map((r) => {
    const cells = []; let tot = 0;
    for (const d of days) { const g = grid[r.id + "|" + d] || []; for (let x = 1; x <= 6; x++) { const on = g.includes(x); cells.push(on ? hours[x - 1] : ""); if (on) tot += hours[x - 1]; } }
    return [r.pos || "", Number(r.id) || r.id, r.name || "", Math.round(tot * 10) / 10, ...cells];
  });
  return { aoa: [h1, h2, ...body], merges };
}

// Dòng gửi rpc shift_import (cùng dạng matchStaff trong lib-shift.js)
export function importRows({ days, rows, grid, slots }) {
  const hours = slotHours(slots), out = [];
  for (const r of rows) for (const d of days) {
    const g = [...(grid[r.id + "|" + d] || [])].sort((a, b) => a - b);
    out.push({ staff_id: String(r.id), d, slots: g, hours: Math.round(g.reduce((t, x) => t + hours[x - 1], 0) * 100) / 100, pos: r.pos || "" });
  }
  return out;
}
