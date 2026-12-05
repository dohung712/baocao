// D81 🎯 Kế hoạch quản lý: tính lịch việc (1 lần / hằng ngày / theo thứ), phân nhóm hạn, soạn báo cáo gửi cấp trên. Không đụng DOM (test bằng node).
export const GROUPS = [["bc", "📤 Báo cáo cấp trên"], ["cung", "🏬 Phần cứng"], ["mem", "👥 Nhân sự (phần mềm)"], ["tn", "📍 Tài nguyên khách hàng"], ["ch", "🎯 Cơ hội"], ["vh", "⚙️ Vận hành QL"], ["td", "📣 Tuyển dụng"], ["mt", "🏁 Mục tiêu & thi đua"]];
export const FACTORS = [["ngoai", "Phần cứng – Bên ngoài", "Bên ngoài"], ["trong", "Phần cứng – Bên trong", "Bên trong"], ["tainguyen", "File quy hoạch tài nguyên KH", "QH tài nguyên"], ["cohoi", "File cơ hội tháng", "Cơ hội tháng"]];
export const STORES = ["933", "10341"];
export const STATUS = { todo: "Chưa làm", doing: "Đang làm", blocked: "Vướng", done: "Đã xong" };
export const OVER_BACK = 2;   // việc lặp lại bỏ lỡ chỉ tính quá hạn trong 2 ngày gần nhất

export const grpName = (g) => (GROUPS.find((x) => x[0] === g) || [g, g])[1];
export const grpText = (g) => grpName(g).replace(/^\S+\s/, "");
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dowOf = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const atMs = (d, hm) => Date.parse(`${d}T${hm || "17:00"}:00+07:00`);
export const storeText = (s) => s || "933 & 10341";

// Các lần phải làm của 1 việc trong khoảng [from, to]
export function datesOf(it, from, to) {
  if (it.kind === "info") return [];
  if (it.repeat === "once") return it.due_date && it.due_date >= from && it.due_date <= to ? [it.due_date] : [];
  const a = it.start_date && it.start_date > from ? it.start_date : from, b = it.due_date && it.due_date < to ? it.due_date : to, out = [];
  for (let d = a; d <= b; d = addDays(d, 1)) if (it.repeat === "daily" || (it.dows || []).includes(dowOf(d))) out.push(d);
  return out;
}
export const doneMap = (rows) => new Map((rows || []).map((r) => [`${r.item_id}|${r.d}`, r]));
export function occ(it, d, dmap) {
  const rec = it.repeat !== "once", x = rec ? dmap.get(`${it.id}|${d}`) : null;
  return { it, d, at: atMs(d, it.due_hm), done: rec ? !!x : it.status === "done", note: rec ? x?.note || "" : it.result || "" };
}
export function occurrences(items, rows, from, to) {
  const m = doneMap(rows), out = [];
  for (const it of items) for (const d of datesOf(it, from, to)) out.push(occ(it, d, m));
  return out.sort((a, b) => a.at - b.at || a.it.prio - b.it.prio || a.it.sort - b.it.sort || a.it.id - b.it.id);
}
// Quá hạn · còn lại hôm nay · đã xong hôm nay · 3 ngày tới (việc lặp lại chỉ hiện lần gần nhất)
export function buckets(items, rows, today, now = Date.now()) {
  const m = doneMap(rows), over = [];
  for (const it of items) {
    if (it.kind === "info") continue;
    const ds = it.repeat === "once" ? (it.due_date && it.due_date <= today ? [it.due_date] : []) : datesOf(it, addDays(today, -OVER_BACK), today);
    for (const d of ds) { const o = occ(it, d, m); if (!o.done && o.at < now) over.push(o); }
  }
  over.sort((a, b) => b.at - a.at);
  const latest = over.filter((o, i) => over.findIndex((x) => x.it.id === o.it.id) === i);   // việc lặp lại bỏ lỡ: chỉ hiện lần gần nhất
  const t = occurrences(items, rows, today, today), seen = new Set(), soon = [];
  for (const o of occurrences(items, rows, addDays(today, 1), addDays(today, 3))) { if (o.done || seen.has(o.it.id)) continue; seen.add(o.it.id); soon.push(o); }
  return { over: latest.sort((a, b) => a.at - b.at), today: t.filter((o) => !o.done && o.at >= now), doneToday: t.filter((o) => o.done), soon };
}
export function leftText(at, now = Date.now()) {
  const min = Math.round((at - now) / 60000), a = Math.abs(min);
  const s = a < 60 ? `${a} phút` : a < 48 * 60 ? `${Math.floor(a / 60)} giờ${a < 600 && a % 60 ? ` ${a % 60}p` : ""}` : `${Math.round(a / 1440)} ngày`;
  return min < 0 ? `quá hạn ${s}` : `còn ${s}`;
}
export function repeatText(it) {
  if (it.repeat === "daily") return `Hằng ngày ${it.due_hm}`;
  if (it.repeat === "weekly") return `${(it.dows || []).map((n) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][n]).join(", ")} hằng tuần ${it.due_hm}`;
  return it.due_date ? `${it.due_hm} ${dm(it.due_date)}` : "";
}

// ---------- báo cáo ----------
export function vtbMap(rows) { return new Map((rows || []).map((r) => [`${r.store}|${r.factor}`, !!r.done])); }
// 2 dòng (933, 10341) × 4 cột, đúng thứ tự cột G→J của sheet vùng
export const vtbCells = (rows) => { const m = vtbMap(rows); return STORES.map((s) => FACTORS.map(([f]) => (m.get(`${s}|${f}`) ? "Đã hoàn tất" : "")).join("\t")).join("\n"); };
// Gộp theo việc trong kỳ [from, to]: việc lặp lại → "x/y lần"
export function summary(items, rows, from, to, today, now = Date.now()) {
  const by = new Map();
  for (const o of occurrences(items, rows, from, to)) { const g = by.get(o.it.id) || { it: o.it, list: [] }; g.list.push(o); by.set(o.it.id, g); }
  // việc 1 lần quá hạn từ trước kỳ vẫn phải xuất hiện
  const m = doneMap(rows);
  for (const it of items) if (it.kind !== "info" && it.repeat === "once" && it.due_date && it.due_date < from && it.status !== "done") by.set(it.id, { it, list: [occ(it, it.due_date, m)] });
  return [...by.values()].map(({ it, list }) => {
    const passed = list.filter((o) => o.at <= now || o.done), done = list.filter((o) => o.done).length;
    const late = list.filter((o) => !o.done && o.at < now).length;
    const next = list.find((o) => !o.done && o.at >= now);
    const state = it.repeat === "once" ? (list[0].done ? "done" : it.status === "blocked" ? "blocked" : late ? "over" : it.status === "doing" ? "doing" : "todo")
      : late ? "over" : passed.length ? "done" : "todo";
    const notes = it.repeat === "once" ? it.result : [...new Set(list.map((o) => o.note).filter(Boolean))].slice(-3).join("; ");
    return { it, list, done, passed: passed.length, late, next, state, notes: notes || "" };
  }).sort((a, b) => GROUPS.findIndex((g) => g[0] === a.it.grp) - GROUPS.findIndex((g) => g[0] === b.it.grp) || a.list[0].at - b.list[0].at);
}
const stateText = (r) => r.it.repeat !== "once" ? (r.passed ? `${r.done}/${r.passed} lần` : "Chưa tới hạn") : r.state === "over" ? "Quá hạn" : STATUS[r.state];
export function reportText({ items, done, vtb, from, to, today, now = Date.now(), stamp = "" }) {
  const rows = summary(items, done, from, to, today, now), m = vtbMap(vtb);
  const counted = rows.filter((r) => r.passed || r.late);
  const total = counted.reduce((a, r) => a + Math.max(r.passed, r.late), 0), ok = counted.reduce((a, r) => a + Math.min(r.done, Math.max(r.passed, r.late)), 0);
  const line = (r, extra = "") => `• ${r.it.title}${r.it.store ? ` [${r.it.store}]` : ""}${r.it.repeat !== "once" && r.passed ? ` (${r.done}/${r.passed} lần)` : ""}${extra}${r.notes ? ` → ${r.notes}` : ""}`;
  const L = [`📊 BÁO CÁO TRIỂN KHAI – ST ${STORES.join(" & ")}`, `Kỳ: ${from === to ? dm(from) : `${dm(from)} – ${dm(to)}`}${stamp ? ` · cập nhật ${stamp}` : ""}`, "", "1) 4 yếu tố cơ bản"];
  for (const s of STORES) L.push(`• ${s}: ${FACTORS.map(([f, , n]) => `${m.get(`${s}|${f}`) ? "✅" : "⬜"} ${n}`).join(" | ")}`);
  L.push("", `2) Tiến độ việc tới hạn: ${ok}/${total}${total ? ` (${Math.round((ok * 100) / total)}%)` : ""}`);
  const did = rows.filter((r) => r.done > 0), bad = rows.filter((r) => r.state === "over" || r.state === "blocked"), doing = rows.filter((r) => r.state === "doing");
  L.push("", `3) ✅ Đã làm (${did.length})`, ...(did.length ? did.map((r) => line(r)) : ["• Chưa có"]));
  if (doing.length) L.push("", `⏳ Đang làm (${doing.length})`, ...doing.map((r) => line(r)));
  if (bad.length) L.push("", `4) ⛔ Quá hạn / vướng (${bad.length})`, ...bad.map((r) => line(r, r.state === "blocked" ? " (vướng)" : "")));
  const next = [], seen = new Set();
  for (const o of occurrences(items, done, today, addDays(today, 7))) { if (o.done || o.at < now || seen.has(o.it.id) || o.it.repeat === "daily") continue; seen.add(o.it.id); next.push(`• ${dm(o.d)} ${o.it.due_hm} – ${o.it.title}`); }
  if (next.length) L.push("", "5) 📅 Kế hoạch 7 ngày tới", ...next.slice(0, 15));
  return L.join("\n");
}
export const TABLE_HEAD = ["STT", "Nhóm", "Công việc", "Siêu thị", "Phụ trách", "Hạn", "Trạng thái", "Kết quả / ghi chú"];
export function reportTable({ items, done, from, to, today, now = Date.now() }) {
  return [TABLE_HEAD, ...summary(items, done, from, to, today, now).map((r, i) => [i + 1, grpText(r.it.grp), r.it.title, storeText(r.it.store), r.it.pic || "QL", repeatText(r.it), stateText(r), r.notes])];
}
const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[\t\n"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toTsv = (rows) => rows.map((r) => r.map(cell).join("\t")).join("\n");
