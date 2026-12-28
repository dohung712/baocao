// D166 Tờ rơi theo khu: đọc file Cơ hội → gợi ý kế hoạch · chia đều người vào tuyến / khu · tính hiệu quả (thuần JS, chạy được bằng node).
// "place" = mã nơi phát dùng chung: "a:<tên khu>" (khu khảo sát MTK) hoặc "r:<id>" (tuyến / chợ trong danh mục).
export const nrm = (x) => String(x ?? "").replace(/Đ/g, "D").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
export const isMarket = (name) => /^cho\s/.test(nrm(name)) && /^ch[ợỢ]/i.test(String(name).trim());
const add = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const sum = (l, f = (x) => x) => l.reduce((a, x) => a + (Number(f(x)) || 0), 0);

// ---------- Chia số tờ ----------
// Chia đều tuyệt đối: lệch tối đa 1 tờ, người đứng trước nhận phần dư
export function shares(total, ids) { const n = ids.length, b = Math.floor(total / n), r = total - b * n; return new Map(ids.map((id, i) => [id, b + (i < r ? 1 : 0)])); }
// Chia q theo tỷ lệ w (tổng đúng bằng q, mỗi phần ≥ 1 khi đủ tờ)
export function prorate(q, w) {
  const t = sum(w) || w.length, W = sum(w) ? w : w.map(() => 1), raw = W.map((x) => (q * x) / t), out = raw.map(Math.floor);
  let left = q - sum(out); raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => out[i]++);
  for (let i = 0; i < out.length; i++) if (!out[i]) { const k = out.indexOf(Math.max(...out)); if (out[k] > 1) { out[k]--; out[i]++; } }
  return out;
}
export function roadKm(r) {
  let k = 0; for (const s of r.p || []) for (let i = 1; i < s.length; i++) { const [a, b] = s[i - 1], [c, d] = s[i]; k += Math.hypot((c - a) * 110.6, (d - b) * 111.3 * Math.cos((a * Math.PI) / 180)); }
  return k || 0.15;   // đường chưa có nét vẽ: tính tạm 150 m
}
// Cắt danh sách đường (đã xếp theo thứ tự đi) thành k đoạn LIỀN NHAU, dài gần bằng nhau, mỗi đoạn ít nhất 1 đường
export function cut(roads, k) {
  const n = roads.length; if (k < 1 || k > n) return null;
  const pre = [0]; roads.forEach((r) => pre.push(pre[pre.length - 1] + roadKm(r)));
  const INF = 1e9, best = Array.from({ length: k + 1 }, () => Array(n + 1).fill(INF)), from = Array.from({ length: k + 1 }, () => Array(n + 1).fill(0)); best[0][0] = 0;
  for (let j = 1; j <= k; j++) for (let i = j; i <= n; i++) for (let h = j - 1; h < i; h++) { const v = Math.max(best[j - 1][h], pre[i] - pre[h]); if (v < best[j][i] - 1e-9) { best[j][i] = v; from[j][i] = h; } }
  const out = []; for (let j = k, i = n; j > 0; j--) { const h = from[j][i]; out.unshift(roads.slice(h, i)); i = h; }
  return out;
}
const peopleOf = (tasks, share) => [...share].map(([s, q]) => { const T = tasks.filter((t) => t.assigns.some((a) => a.s === s)); return { s, q, tasks: T, km: sum(T.flatMap((t) => t.roadList || []), roadKm), roads: sum(T, (t) => t.roadList?.length || 0) }; });
const finish = (tasks, share, errors, warns) => {
  for (const [s, q] of share) {
    const mine = tasks.filter((t) => t.assigns.some((a) => a.s === s));
    if (q < mine.length) errors.push("Số tờ ít hơn số phần của một người. Tăng số tờ hoặc bớt khu / tuyến.");
    prorate(q, mine.map((t) => t.w)).forEach((x, i) => { mine[i].assigns.find((a) => a.s === s).q = x; });
  }
  tasks.forEach((t) => { t.q = sum(t.assigns, (a) => a.q); });
  return { tasks, people: peopleOf(tasks, share), errors: [...new Set(errors)], warns: [...new Set(warns)] };
};
const uniq = (l) => [...new Set(l)];
// Theo khu. picks = [{ place, name, staff: [id], roads: [đường] }] → mỗi người trong khu 1 đoạn đường riêng. Chợ kèm theo: { place: "r:…", name, staff, market: true }
export function buildArea(total, picks) {
  const errors = [], warns = [], tasks = [], on = picks, ids = uniq(on.flatMap((p) => p.staff));
  if (!(total > 0)) errors.push("Nhập số tờ rơi cần phát.");
  if (!on.length) errors.push("Chọn ít nhất 1 khu.");
  for (const p of on) {
    if (!p.staff.length) { errors.push(`${p.name}: chưa chọn người.`); continue; }
    if (p.market) { if (p.staff.length > 4) errors.push(`${p.name}: tối đa 4 người.`); else tasks.push({ place: p.place, name: p.name, part: 1, of: 1, w: 1.5, assigns: p.staff.map((s) => ({ s, q: 0 })) }); continue; }
    if (!p.roads.length) { errors.push(`${p.name}: chưa chọn đường nào.`); continue; }
    if (p.staff.length > p.roads.length) { errors.push(`${p.name}: chỉ có ${p.roads.length} đường, không đủ cho ${p.staff.length} người.`); continue; }
    cut(p.roads, p.staff.length).forEach((roadList, i) => tasks.push({ place: p.place, name: p.name, part: i + 1, of: p.staff.length, roadList, w: sum(roadList, roadKm), assigns: [{ s: p.staff[i], q: 0 }] }));
  }
  if (errors.length || !ids.length) return { tasks: [], people: [], errors, warns };
  const r = finish(tasks, shares(total, ids), errors, warns);
  for (const t of r.tasks) if (t.roadList && t.q / t.roadList.length < 4) r.warns.push(`${t.name}${t.of > 1 ? ` phần ${t.part}` : ""}: trung bình chưa tới 4 tờ mỗi đường. Nên bỏ bớt đường, hoặc tăng số tờ.`);
  return r;
}
// Theo tuyến. picks = [{ place, name, qty, staff: [id] }]
export function buildRoute(total, picks) {
  const errors = [], on = picks.filter((p) => p.staff.length), ids = uniq(on.flatMap((p) => p.staff));
  if (!(total > 0)) errors.push("Nhập số tờ rơi cần phát.");
  if (!on.length) errors.push("Chưa chọn tuyến và người.");
  for (const p of on) { if (p.staff.length > 1 && !isMarket(p.name)) errors.push(`${p.name}: tuyến đường chỉ 1 người, chỉ tuyến Chợ mới nhiều người.`); if (p.staff.length > 4) errors.push(`${p.name}: tối đa 4 người.`); }
  if (errors.length) return { tasks: [], people: [], errors, warns: [] };
  const r = finish(on.map((p) => ({ place: p.place, name: p.name, cap: p.qty, w: p.qty / p.staff.length, assigns: p.staff.map((s) => ({ s, q: 0 })) })), shares(total, ids), errors, []);
  for (const t of r.tasks) if (t.q > t.cap) r.warns.push(`${t.name}: ${t.q} tờ, vượt mức ${t.cap} tờ của tuyến.`);
  return r;
}
// Tool tự chia theo tuyến (luật D11c): tuyến lâu chưa phát trước · mỗi tuyến đường 1 người · chợ theo cột Số người · phần lớn thì nhận 2–3 tuyến liền nhau
export function autoRoute(total, staff, routes) {
  const act = routes.filter((r) => r.active).sort((a, b) => String(a.last_used || "").localeCompare(String(b.last_used || "")) || a.sort - b.sort || a.id - b.id);
  if (!(total > 0) || !staff.length || !act.length) return null;
  const need = [...shares(total, staff)];
  for (const over of [0, 10, 20, 30]) for (let n = 1; n <= act.length; n++) {
    const sel = act.slice(0, n).sort((a, b) => a.sort - b.sort || a.id - b.id);
    let slots = sel.flatMap((r) => { const k = isMarket(r.name) ? r.people : 1; return Array.from({ length: k }, () => ({ r, cap: Math.floor((r.qty * (1 + over / 100)) / k) })); });
    if (sum(slots, (s) => s.cap) < total) continue;
    const got = new Map(); let ok = true;
    for (const [id, q] of need) {
      let left = q; const mine = new Set();
      while (left > 0) { const i = slots.findIndex((s) => !mine.has(s.r.id)); if (i < 0) { ok = false; break; } const [s] = slots.splice(i, 1); mine.add(s.r.id); left -= s.cap; got.set(s.r.id, [...(got.get(s.r.id) || []), id]); }
      if (!ok) break;
    }
    if (ok) return { over, picks: sel.filter((r) => got.has(r.id)).map((r) => ({ place: "r:" + r.id, staff: got.get(r.id) })) };
  }
  return null;
}
// areas có thể gồm chợ ({ market: true, people }): chợ chỉ nhận đúng số người của chợ.
// Rải người vào các khu đã chọn: người phụ trách khu trước, còn lại vào khu có nhiều km / người nhất
export function autoArea(staff, areas, owners = {}) {
  const out = new Map(areas.map((a) => [a.place, []])), left = new Set(staff), km = (a) => (a.market ? 1.5 * a.people : sum(a.roads, roadKm)), max = (a) => (a.market ? a.people : a.roads.length), n = (a) => out.get(a.place).length;
  for (const a of areas) { const o = (owners[a.name] || []).find((s) => left.has(s)); if (o) { out.get(a.place).push(o); left.delete(o); } }
  const load = (a) => km(a) / (n(a) + 0.001);
  for (const s of left) { const a = areas.filter((x) => n(x) < max(x)).sort((x, y) => (n(x) ? 1 : 0) - (n(y) ? 1 : 0) || load(y) - load(x))[0]; if (a) out.get(a.place).push(s); }
  // khu còn trống mà hết người: ai đang đi ít km nhất thì nhận thêm
  const walk = (s) => sum(areas.filter((x) => out.get(x.place).includes(s)), (x) => km(x) / n(x));
  for (const a of areas) if (!n(a) && staff.length) out.get(a.place).push([...staff].sort((x, y) => walk(x) - walk(y))[0]);
  return out;
}

// ---------- Đọc file Cơ hội tháng ----------
// Dán từ Google Sheet / Excel: ô cách nhau bằng tab, ô nhiều dòng nằm trong dấu nháy kép
export function tsv(text) {
  const rows = [[]]; let c = "", q = false; const t = String(text || "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < t.length; i++) {
    const h = t[i];
    if (q) { if (h === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += h; }
    else if (h === '"' && c === "") q = true;
    else if (h === "\t") { rows[rows.length - 1].push(c); c = ""; }
    else if (h === "\n") { rows[rows.length - 1].push(c); c = ""; rows.push([]); }
    else c += h;
  }
  rows[rows.length - 1].push(c); return rows;
}
const inMonth = (ym, d) => d >= 1 && d <= new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
const iso = (ym, d) => `${ym}-${String(d).padStart(2, "0")}`;
// Ô ghi ngày: "Thứ 6\n1/1" · "1/12" · "01/01/2027" · số ngày trần "8" (chỉ trong lịch dạng ô) · số ngày kiểu Excel
function cellDate(v, ym, bare = false) {
  const s = nrm(v).replace(/\bam \d+\/\d+.*$/, "").trim().replace(/^(\d+)\.0+$/, "$1"), m = +ym.slice(5); if (!s) return null;
  let x = s.match(/^(?:(?:thu \w+|t[2-7]|cn|chu nhat|ngay)[ ,.]*)?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (x) return +x[2] === m && (!x[3] || (+x[3]) % 100 === (+ym.slice(0, 4)) % 100) && inMonth(ym, +x[1]) ? iso(ym, +x[1]) : null;
  if (/^\d{5}$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 864e5).toISOString().slice(0, 10); return d.startsWith(ym) ? d : null; }
  x = bare && s.match(/^(\d{1,2})$/); return x && inMonth(ym, +x[1]) ? iso(ym, +x[1]) : null;
}
const SKIP_ROW = /^(phu trach|nhom hang|ghi chu)/;
// → Map ngày → [các đoạn chữ]. Nhận cả bảng mỗi ngày 1 dòng lẫn lịch tháng dạng ô (tuần theo hàng, thứ theo cột), không phụ thuộc vị trí cột.
export function readDays(grid, ym) {
  const days = new Map(), put = (d, t) => { const s = String(t ?? "").trim(); if (s) days.set(d, [...(days.get(d) || []), s]); };
  let head = null, cols = null;
  for (const row of grid) {
    const at = row.map((c, i) => [i, cellDate(c, ym, true)]).filter(([, d]) => d);
    const strict = row.map((c, i) => [i, cellDate(c, ym)]).filter(([, d]) => d);
    const run = at.filter(([i, d], k) => (k && at[k - 1][0] === i - 1 && at[k - 1][1] < d) || (at[k + 1]?.[0] === i + 1 && at[k + 1][1] > d));
    if (run.length >= 3 || (at.length && row.some((c) => /^ngay\b/.test(nrm(c))) && !strict.length)) { cols = new Map(run.length >= 3 ? run : at); for (const d of cols.values()) if (!days.has(d)) days.set(d, []); continue; }   // hàng ngày của lịch tháng
    if (strict.length === 1 && strict[0][0] <= 3) { cols = null; const [i, d] = strict[0]; row.forEach((c, k) => { if (k > i && !SKIP_ROW.test(nrm(head?.[k])) && !/^\d{1,2}\/\d{1,2}(\n|$)/.test(String(c).trim())) put(d, c); }); if (!days.has(d)) days.set(d, []); continue; }
    if (cols) { for (const [i, d] of cols) put(d, row[i]); continue; }
    if (row.filter(Boolean).length > 1) head = row;
  }
  // ô gộp nhiều ngày ghi "5-10/1": chép sang đủ các ngày đó
  const m = +ym.slice(5);
  for (const [d0, l] of [...days]) for (const cell of l) for (const line of cell.split("\n")) {
    const x = line.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})\/(\d{1,2})(?!\d)/); if (!x || +x[3] !== m || +x[1] >= +x[2] || !/luong/.test(nrm(line)) || /to roi/.test(nrm(line))) continue;
    for (let k = +x[1]; k <= +x[2]; k++) if (inMonth(ym, k)) { const d = iso(ym, k), h = days.get(d) || []; if (d !== d0 && !h.some((t) => t.includes(line))) days.set(d, [line, ...h]); }
  }
  return days;
}
const expand = (s) => ` ${nrm(s).replace(/[.()]/g, " ")} `.replace(/\bxvnt\b/g, "xo viet nghe tinh").replace(/\bnht\b/g, "nguyen huu tho").replace(/\bcmt8\b|\bcmt 8\b/g, "cach mang thang 8").replace(/\bst\b/g, "sieu thi").replace(/\b30 thang 4\b/g, "30/4").replace(/\b2 thang 9\b/g, "2/9").replace(/\s+/g, " ").trim();
const partsOf = (s) => expand(s).split(/\s*[-–+]\s*/).map((x) => x.replace(/^(khu|duong|quanh)\s+/, "").trim()).filter(Boolean);
// Tìm khu / tuyến được nhắc trong 1 câu. Khu ghi 2 chiều khác nhau ("30/4 - Tiểu La" và "Tiểu La - 30/4") phân biệt bằng thứ tự.
export function findPlaces(line, areas, routes) {
  const out = [];
  for (const piece of String(line).split(/[,:;]|\bvà\b/)) {
    const pp = partsOf(piece), whole = expand(piece); if (!pp.length) continue;
    let best = null;
    for (const a of areas) {
      const ap = partsOf(a.name), hit = ap.map((x) => pp.findIndex((y) => y === x || (` ${y} `).includes(` ${x} `))), k = hit.filter((i) => i >= 0);
      if (k.length < Math.min(2, ap.length)) continue;
      const order = k.every((v, i) => !i || v > k[i - 1]) ? 0.1 : 0, s = k.length / ap.length + k.length / Math.max(k.length, pp.length) + order;
      if (!best || s > best.s) best = { s, p: a.place };
    }
    const mk = routes.find((r) => isMarket(r.name) && whole.includes(expand(r.name.replace(/\(.*/, ""))));
    if (mk) out.push(mk.place);
    else if (best) out.push(best.p);
    else { const w = whole.replace(/^.*\bduong /, "").replace(/ (gio|buoi|chieu|toi|sang)\b.*$/, ""), a = w.split(" ").length >= 2 && areas.find((x) => (x.roads || []).some((r) => expand(r.n).replace(/^duong /, "").replace(/ doan .*$/, "") === w)); if (a) out.push(a.place); }
  }
  return uniq(out);
}
const NOT_JOB = /dem so|dat them|tinh dat|\bin to roi|khach cam to roi/;
export const isPay = (t) => /\bluong\b/.test(nrm(t).replace(/(chat|so|nang) luong/g, ""));
const EVENT = /ra mat|mo ban|khai truong|ngay doi|giang sinh|\btet\b|cho hoa|event|ctkm|hot sale/;
// Ngày lương trong khảo sát có trùng khoảng ngày này không ("Ngày 1-5 và 5-10")
export function payHit(pay, a, b) { return [...String(pay || "").matchAll(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/g)].some((m) => { const x = +m[1], y = +(m[2] || m[1]); return x <= 31 && x <= b && y >= a; }); }
const short = (s, n = 90) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
let seq = 0; const rid = () => "p" + Date.now().toString(36) + (seq++).toString(36);
// → { rows: [{ id, from, to, places, qty, why, on, src }], total, days, found }
export function suggestPlan(grid, ym, areas, routes, total = 0) {
  const days = readDays(grid, ym), rows = []; let qty = total, after = false;
  for (const [d, cells] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const lines = cells.flatMap((c) => c.split("\n")).map((x) => x.trim()).filter(Boolean), why = lines.filter((l) => !/^\d+\.\s/.test(l) && !/^[-–•]/.test(l) && (isPay(l) || EVENT.test(nrm(l))))
      .filter((l, i, a) => !a.some((x, k) => k !== i && nrm(x).includes(nrm(l)) && (nrm(x) !== nrm(l) || k < i))).slice(0, 2).join(" · ");
    const jobs = lines.filter((l) => /\bto roi\b/.test(nrm(l)) && !NOT_JOB.test(nrm(l)));
    if (!jobs.length) continue;
    const src = jobs.map((l) => l.replace(/^\d+\.\s*/, "")).join(" · "), n = nrm(src).match(/(\d{1,3}(?:[.,]\d{3})+|\d{2,5})\s*to\b/), end = /het so to|con lai/.test(nrm(src)); if (n && !total && !qty) qty = +n[1].replace(/[.,]/g, "");
    const places = findPlaces(src.replace(/^.*?tờ rơi/i, " "), areas, routes);
    rows.push({ id: rid(), from: d, to: d, places, qty: 0, why: short(why), src: short(src, 160), on: !after && places.length > 0 }); if (end) after = true;
  }
  if (!rows.length) {   // file không ghi việc tờ rơi: tự gợi ý theo kỳ lương, rồi theo sự kiện
    const list = [...days].sort(([a], [b]) => a.localeCompare(b)), run = [];
    for (const [d, c] of list) { const l = c.flatMap((x) => x.split("\n")).find(isPay); if (!l) continue; const g = run[run.length - 1]; if (g && add(g.to, 1) === d && +d.slice(8) - +g.from.slice(8) < 7) g.to = d; else run.push({ from: d, to: d, why: l }); }
    for (const g of run) { const a = +g.from.slice(8), b = +g.to.slice(8), rank = areas.map((x) => ({ x, n: x.roads.filter((r) => payHit(r.pay, a, b)).length })).filter((y) => y.n >= 3).sort((p, q) => q.n - p.n).slice(0, 3); if (rank.length) rows.push({ id: rid(), from: g.from, to: g.to, places: rank.map((y) => y.x.place), qty: 0, why: short(g.why), src: "Tool gợi ý theo ngày lương trong khảo sát khu", on: true }); }
    const near = areas.find((x) => /doi dien/.test(nrm(x.name)));
    for (const [d, c] of list) { const l = c.flatMap((x) => x.split("\n")).find((t) => /ra mat|mo ban|khai truong|ngay doi/.test(nrm(t))); if (l && near) rows.push({ id: rid(), from: d, to: d, places: [near.place], qty: 0, why: short(l), src: "Tool gợi ý theo sự kiện", on: true }); }
    rows.sort((a, b) => a.from.localeCompare(b.from));
  }
  return { rows: spread(rows, qty, areas, routes), total: qty, days: days.size, found: rows.length };
}
// Rải tổng số tờ vào các dòng đang chọn theo số đường của khu (khu nhắc nhiều lần thì chia ra), tròn chục
export function spread(rows, total, areas, routes) {
  const on = rows.filter((r) => r.on && !r.camp && r.places.length), used = {}; on.forEach((r) => r.places.forEach((p) => { used[p] = (used[p] || 0) + 1; }));
  const w = (p) => (areas.find((a) => a.place === p)?.roads.length ?? (routes.find((r) => r.place === p)?.qty || 50) / 8) / used[p];
  const free = Math.max(0, total - sum(rows.filter((r) => r.camp), (r) => r.qty)), tens = Math.floor(free / 10), q = on.length ? prorate(tens, on.map((r) => sum(r.places, w))) : [];
  return rows.map((r) => { const i = on.indexOf(r); return r.camp ? r : { ...r, qty: i < 0 ? 0 : q[i] * 10 + (i === on.length - 1 ? free - tens * 10 : 0) }; });
}

// Gom các dòng kế hoạch thành đợt tối đa 7 ngày (mỗi đợt 1 hạn chung ngày cuối)
export function batches(rows) {
  const out = [];
  for (const r of rows.filter((x) => x.on && !x.camp && x.places.length && x.qty > 0).sort((a, b) => a.from.localeCompare(b.from))) {
    const g = out[out.length - 1]; if (g && r.to <= add(g.from, 6)) { g.rows.push(r); if (r.to > g.to) g.to = r.to; g.qty += r.qty; } else out.push({ from: r.from, to: r.to, qty: r.qty, rows: [r] });
  }
  return out.map((g) => ({ ...g, places: uniq(g.rows.flatMap((r) => r.places)), days: Math.min(7, Math.round((Date.parse(g.to) - Date.parse(g.from)) / 864e5) + 1) }));
}

// ---------- Hiệu quả ----------
export const MIN = { sheets: 100, custs: 5, days: 7, dropSheets: 200, dropDays: 14 };   // dưới mức này không kết luận
// Gộp dòng trùng số điện thoại thành 1 khách
export function people(custs) {
  const by = new Map();
  for (const c of [...custs].sort((a, b) => a.id - b.id)) { const k = c.dup_of && custs.some((x) => x.id === c.dup_of) ? c.dup_of : c.id; by.set(k, [...(by.get(k) || []), c]); }
  return [...by.values()].map((l) => ({ ...l[0], is_new: l[0].is_new, came: l.some((c) => c.came_on), withFlyer: l.some((c) => c.via === "flyer"), bought: l.filter((c) => c.stage === "bought"), appt: l.some((c) => c.stage === "appt") }));
}
export function results({ camps, custs, hits = [], places, today }) {
  const ids = new Set(camps.map((c) => c.id)), P = new Map(), row = (k) => { if (!P.has(k)) P.set(k, { place: k, name: places.find((p) => p.k === k)?.n || (k ? k.slice(2) : "Không rõ khu"), code: places.find((p) => p.k === k)?.code || "", plan: 0, sheets: 0, hits: 0, all: 0, came: 0, withFlyer: 0, news: 0, newBought: 0, orders: 0, money: 0, cost: null, last: "", missing: 0 }); return P.get(k); };
  const areaKeys = [];
  for (const c of camps) {
    const got = new Map();
    for (const t of c.tasks) { const k = t.area ? "a:" + t.area : t.route_id ? "r:" + t.route_id : ""; if (!k) continue; const r = row(k); areaKeys.push(k); r.plan += t.qty;
      for (const a of t.assigns) { if (!a.done_at) { r.missing++; continue; } const q = a.done_qty ?? a.qty; r.sheets += q; if (q && t.due_date > r.last) r.last = t.due_date; got.set(k, (got.get(k) || 0) + q); } }
    const cost = c.cost_print == null && c.cost_labor == null ? null : (Number(c.cost_print) || 0) + (Number(c.cost_labor) || 0), all = sum([...got.values()]);
    for (const [k, q] of got) { const r = row(k); if (cost == null) r.noCost = true; else if (all) r.cost = (r.cost || 0) + (cost * q) / all; }
  }
  const from = camps.reduce((a, c) => (!a || c.start_date < a ? c.start_date : a), "");
  for (const h of hits) { const k = places.find((p) => p.code === h.code)?.k; if (k && P.has(k) && h.d >= from) P.get(k).hits += h.n; }
  for (const u of people(custs.filter((c) => (c.campaign_id ? ids.has(c.campaign_id) : !c.place)))) {
    const r = row(u.place && P.has(u.place) ? u.place : ""); r.all++; if (u.came) r.came++; if (u.withFlyer) r.withFlyer++; if (u.is_new) { r.news++; if (u.bought.length) r.newBought++; } r.orders += u.bought.length; r.money += sum(u.bought, (c) => c.amount);
  }
  const rows = [...P.values()].map((r) => ({ ...r, cost: r.noCost ? null : r.cost })), known = rows.filter((r) => r.place);
  const S = sum(known, (r) => r.sheets), A = sum(known.filter((r) => r.sheets), (r) => r.all), avg = S ? (A / S) * 100 : 0;
  for (const r of rows) {
    r.age = r.last ? Math.round((Date.parse(today) - Date.parse(r.last)) / 864e5) : 0; r.per100 = r.sheets >= MIN.sheets ? (r.all / r.sheets) * 100 : null;
    r.perNew = r.cost != null && r.news >= MIN.custs ? r.cost / r.news : null; r.tip = advice(r, avg, known.filter((x) => x.sheets >= MIN.sheets).length);
  }
  rows.sort((a, b) => (b.place ? 1 : 0) - (a.place ? 1 : 0) || b.news - a.news || b.all - a.all || b.sheets - a.sheets);
  const t = {}; for (const k of ["plan", "sheets", "hits", "all", "came", "withFlyer", "news", "newBought", "orders", "money", "missing"]) t[k] = sum(rows, (r) => r[k]);
  t.cost = known.length && known.filter((r) => r.sheets).every((r) => r.cost != null) && S ? sum(known, (r) => r.cost) : null; const paid = sum(known.filter((r) => r.cost != null), (r) => r.news); t.perNew = t.cost != null && paid >= MIN.custs ? t.cost / paid : null; t.avg = S >= MIN.sheets ? avg : null;
  return { rows, total: t };
}
// Gợi ý phát lại / bỏ: chỉ nói khi đủ số tờ, đủ khách và đã qua đủ ngày để khách kịp tới
function advice(r, avg, n) {
  if (!r.place) return null;
  if (r.sheets < MIN.sheets) return { k: "wait", t: "Chưa đủ số liệu", d: `mới phát ${r.sheets} tờ, cần từ ${MIN.sheets}` };
  if (r.age < MIN.days) return { k: "wait", t: "Chưa đủ số liệu", d: `chờ thêm ${MIN.days - r.age} ngày cho khách kịp tới` };
  if (n < 2) return { k: "wait", t: "Chưa đủ số liệu", d: "cần ít nhất 2 khu để so" };
  const v = r.per100, tail = `${v.toFixed(1).replace(".", ",")} khách / 100 tờ, trung bình ${avg.toFixed(1).replace(".", ",")}`;
  if (r.all >= MIN.custs && v >= avg * 1.25) return { k: "again", t: "Nên phát lại", d: tail };
  if (r.sheets >= MIN.dropSheets && r.age >= MIN.dropDays && v <= avg * 0.4) return { k: "drop", t: "Cân nhắc bỏ", d: tail };
  if (r.all < MIN.custs) return { k: "wait", t: "Chưa đủ số liệu", d: `mới ghi ${r.all} khách, cần từ ${MIN.custs}` };
  return { k: "keep", t: "Giữ, thử giờ khác", d: tail };
}
export const phoneFix = (s) => { const d = String(s || "").replace(/\D/g, ""); return /^84\d{9,10}$/.test(d) ? "0" + d.slice(2) : d; };
export const phoneOk = (s) => /^0\d{9,10}$/.test(s);
