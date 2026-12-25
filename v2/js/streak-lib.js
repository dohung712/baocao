// D151 (24/12/2026, chủ quản chốt) Sức khỏe 7 ngày: chuỗi doanh thu và chuỗi từng môn thi đua của mỗi nhân viên.
//   Doanh thu: ngày đạt = bán trong ngày ≥ target tháng × mức min ÷ số ngày của tháng (số cố định cả tháng).
//   Môn: "có số" = % lũy kế tăng so với thẻ trước · "vượt số" = tăng ≥ mức min ÷ số ngày của tháng (115% → 3,7% mỗi ngày).
//   Ngày OFF không làm đứt chuỗi, không tính là ngày chưa ra số; OFF mà vẫn có số thì tính như ngày làm.
//   Cảnh báo (trống): dự kiến < 140% và lũy kế < 90% và chưa ra số từ 3 ngày làm việc. Kèm số lần đã nhận cam kết sáng môn đó trong tháng.
//   Thiếu thẻ BI 1 ngày thì thẻ sau gộp nhiều ngày: không tăng = các ngày đó đều chưa ra số; có tăng = tính cho ngày có thẻ, ngày thiếu ghi "chưa rõ".
//   D158 (25/12/2026): xem 7 / 10 / 15 ngày hoặc từ đầu tháng (span), so với kỳ liền trước cùng số ngày, nhắc theo môn, theo dõi sau khi nhắc có ra số chưa.
// Chỉ tính toán. File này có 2 bản GIỐNG HỆT nhau: v2/js/streak-lib.js (trang web) và supabase/functions/_shared/streak-lib.js (máy chủ), streak_test.mjs so hai bản.
export const DRY = 3, FC_MAX = 140, PCT_MAX = 90;
export const SPANS = [[7, "7 ngày"], [10, "10 ngày"], [15, "15 ngày"], ["m", "Từ đầu tháng"]];
const STORE_TOTAL = /^(topzone|tgdđ|tgdd|thế giới di động)$/i;   // dòng tổng siêu thị, không phải môn
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const addD = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const daysIn = (d) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
const range = (a, b) => { const l = []; for (let d = a; d <= b; d = addD(d, 1)) l.push(d); return l; };
export const itemKey = (s) => String(s || "").replace(/Đ/g, "D").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// pts = [{ d, v }] số lũy kế theo ngày (tăng dần) của 1 người · from = ngày đầu có dữ liệu · trả Map ngày → { g (tăng), w (số ngày làm gộp lại), k: "sale" | "zero" | "off" | "na" }
function daily(pts, from, end, off) {
  const out = new Map(range(from, end).map((d) => [d, { k: "na", g: null, w: 1 }])); let prev = null;
  for (const p of pts) {
    const m1 = p.d.slice(0, 8) + "01"; if (!prev || prev.d < m1) prev = m1 >= from ? { d: addD(m1, -1), v: 0 } : null;   // đầu tháng BI tính lại từ 0
    if (prev) {
      const span = range(addD(prev.d, 1), p.d), g = p.v - prev.v, w = Math.max(1, span.filter((d) => !off.has(d)).length);
      if (g > 0) out.set(p.d, { k: "sale", g, w }); else for (const d of span) out.set(d, { k: off.has(d) ? "off" : "zero", g: d === p.d ? g : 0, w: 1 });
      if (g > 0) for (const d of span) if (d !== p.d && off.has(d)) out.set(d, { k: "off", g: 0, w: 1 });
    }
    prev = p;
  }
  for (const [d, c] of out) if (c.k === "na" && off.has(d)) c.k = "off";
  return out;
}

// raw = streak_board() · minOf(id, "YYYY-MM") = mức min (%) · span = 7 | 10 | 15 | "m" (từ đầu tháng của ngày hôm qua) · trả danh sách từng bạn
export function streaks(raw, minOf, span = 7) {
  const today = raw.today, from = raw.from, end = addD(today, -1), first = span === "m" ? end.slice(0, 8) + "01" : addD(today, -span), days = range(first < from ? from : first, end), before = span === "m" ? "" : addD(first, -span), pre = before && before >= from ? range(before, addD(first, -1)) : [], ym = today.slice(0, 7);
  const alias = raw.alias || {}, named = (s) => { const n = alias[itemKey(s)] || String(s || "").trim(); return { n, k: itemKey(n) }; };
  const isItem = (n) => n && !STORE_TOTAL.test(n.normalize("NFC").trim());
  return (raw.staff || []).map((s) => {
    const id = String(s.id), cards = (raw.cards || []).filter((c) => String(c.s) === id && c.d >= from && c.d <= end).sort((a, b) => (a.d < b.d ? -1 : 1)); if (!cards.length) return null;
    const off = new Set((raw.off || []).filter((x) => String(x.s) === id).map((x) => x.d)), last = cards[cards.length - 1], cur = cards.filter((c) => c.d.slice(0, 7) === ym);
    // ---- doanh thu
    const minDay = (d) => { const c = [...cards].reverse().find((x) => x.d.slice(0, 7) === d.slice(0, 7) && num(x.t)); return c ? (num(c.t) * minOf(id, d.slice(0, 7))) / 100 / daysIn(d) : null; };
    const rv = daily(cards.filter((c) => num(c.r) !== null).map((c) => ({ d: c.d, v: num(c.r) })), from, end, off);
    const state = (d) => { const c = rv.get(d), m = minDay(d); if (!c || c.k === "off" || c.k === "na") return c?.k || "na"; return m !== null && c.g / c.w >= m - 0.05 ? "ok" : "low"; };
    const cut = (l) => l.map((d) => ({ d, k: state(d), g: rv.get(d)?.g ?? null, w: rv.get(d)?.w || 1 })), isWork = (c) => c.k === "ok" || c.k === "low", cells = cut(days), work = cells.filter(isWork), old = cut(pre).filter(isWork);
    let run = 0; for (const c of [...cells].reverse()) { if (c.k === "off" || c.k === "na") continue; if (c.k === work[work.length - 1].k) run++; else break; }
    const rev = { min: minDay(end) ?? minDay(last.d), cells, ok: work.filter((c) => c.k === "ok").length, n: work.length, run, good: work[work.length - 1]?.k === "ok", through: last.d, sum: work.reduce((a, c) => a + (c.g || 0), 0), pre: old.length ? { ok: old.filter((c) => c.k === "ok").length, n: old.length } : null };
    // ---- từng môn: danh sách lấy theo tháng này; môn đọc thiếu trên 1 thẻ thì coi là chưa rõ, không coi là 0
    const names = new Map(), pts = new Map();
    for (const c of cards) {
      const seen = new Map();
      for (const [nm, p] of c.p || []) { const x = named(nm); if (isItem(x.n) && num(p) !== null) { seen.set(x.k, num(p)); if (cur.includes(c) || !cur.length) names.set(x.k, x.n); } }
      const total = num(c.n), room = total === null ? 99 : Math.max(0, total - (c.p || []).length); let took = 0;
      for (const nm of c.z || []) { const x = named(nm), l = pts.get(x.k), before = l?.length && l[l.length - 1].d.slice(0, 7) === c.d.slice(0, 7) ? l[l.length - 1].v : 0; if (!isItem(x.n) || seen.has(x.k) || took >= room) continue; took++; if (before > 0) continue; seen.set(x.k, 0); if (cur.includes(c) || !cur.length) names.set(x.k, x.n); }
      for (const [k, v] of seen) { if (!pts.has(k)) pts.set(k, []); pts.get(k).push({ d: c.d, v }); }
    }
    const known = new Set((raw.items || []).map((x) => named(x)).map((x) => x.k)), mine = (raw.commits || []).filter((c) => String(c.s) === id && c.d.slice(0, 7) === ym);
    const items = [...names].filter(([k]) => !known.size || known.has(k)).map(([k, name]) => {
      const l = pts.get(k), z = l[l.length - 1], dd = daily(l, from, end, off), tot = daysIn(z.d), step = minOf(id, z.d.slice(0, 7)) / tot, el = Number(z.d.slice(8)), fc = (z.v * tot) / el;
      const cs = days.map((d) => { const c = dd.get(d); return { d, g: c.g, w: c.w, k: c.k === "sale" ? (c.g / c.w >= step - 0.05 ? "over" : "sold") : c.k }; });
      const sales = [...dd].filter(([, c]) => c.k === "sale").map(([d]) => d), sum = (l) => l.reduce((a, d) => a + (dd.get(d)?.k === "sale" ? dd.get(d).g : 0), 0), left = tot - el;
      let dry = 0, all = true; for (const d of range(from, z.d).reverse()) { const c = dd.get(d); if (c.k === "sale") { all = false; break; } if (c.k === "zero") dry++; }
      const cm = mine.filter((c) => (c.i || []).some((x) => named(x).k === k)), ok = cm.filter((c) => (c.ok || []).some((x) => named(x).k === k)).length;
      return { k, name, pct: z.v, fc, through: z.d, cells: cs, sold: cs.filter((c) => c.k === "sold" || c.k === "over").length, over: cs.filter((c) => c.k === "over").length, dry, all, flag: dry >= DRY && z.v < PCT_MAX && fc < FC_MAX, cm: cm.length, cmOk: ok, sales, gain: sum(days), was: pre.length ? sum(pre) : null, need: left > 0 ? Math.max(0, 100 - z.v) / left : 0 };
    }).sort((a, b) => Number(b.flag) - Number(a.flag) || b.dry - a.dry || a.pct - b.pct);
    return { id, name: s.name || id, dept: s.dept || "", rev, items, flags: items.filter((x) => x.flag), days, cmDays: mine.length };
  }).filter(Boolean).sort((a, b) => (b.flags[0]?.dry || 0) - (a.flags[0]?.dry || 0) || b.flags.length - a.flags.length);
}
// Theo môn: gộp cùng 1 môn của các bạn (2 siêu thị tính riêng target nên vẫn ghi tên siêu thị ở từng bạn)
export function byItem(people) {
  const m = new Map(); for (const p of people) for (const x of p.items) { if (!m.has(x.k)) m.set(x.k, { k: x.k, name: x.name, rows: [] }); m.get(x.k).rows.push({ p, x }); }
  return [...m.values()].map((g) => ({ ...g, rows: g.rows.sort((a, b) => Number(b.x.flag) - Number(a.x.flag) || b.x.dry - a.x.dry), flags: g.rows.filter((r) => r.x.flag).length })).sort((a, b) => b.flags - a.flags || Math.max(...b.rows.map((r) => r.x.dry)) - Math.max(...a.rows.map((r) => r.x.dry)));
}
// Tên môn gọn cho ô nhỏ và tin Telegram
export const brief = (n) => String(n).replace(/^(Trả chậm FE).*/, "$1").replace(/^Cho vay tiền mặt.*/, "Vay tiền mặt").replace(/^Điện thoại (?!&)/, "").replace(/^Điện thoại & Tablet Android/, "Android").replace(/^Avapos \(SIM\/VAS\)/, "SIM/VAS").replace(/ Phụ Kiện$/i, "");
// Trống suốt từ ngày đầu có dữ liệu (31 ngày) thì ghi "28+"
export const dryTxt = (x) => `${x.dry}${x.all ? "+" : ""} ngày`;
export const cmTxt = (x) => (x.cm ? `cam kết ${x.cm} lần, đạt ${x.cmOk}` : "chưa cam kết lần nào");
// Tin nhắc gửi cho 1 bạn
export function nudge(p) {
  const l = p.flags; if (!l.length) return null;
  return { title: `Bạn có ${l.length} môn chưa ra số từ ${DRY} ngày`, body: `${l.slice(0, 4).map((x) => `${brief(x.name)}: ${dryTxt(x)}, ${cmTxt(x)}`).join("\n")}${l.length > 4 ? `\nvà ${l.length - 4} môn nữa` : ""}` };
}
// Tin nhắc 1 môn cho 1 bạn (nhắc theo môn)
const p1 = (v) => `${String(Math.round(v * 10) / 10).replace(".", ",")}%`;
export function nudgeItem(x) {
  return { title: `${brief(x.name)}: ${x.dry >= DRY ? `${dryTxt(x)} chưa ra số` : "cần đẩy thêm"}`.slice(0, 80), body: `Lũy kế ${Math.round(x.pct)}%, dự kiến ${Math.round(x.fc)}%, ${cmTxt(x)}.${x.need > 0 ? `\nCần thêm ${p1(x.need)} target mỗi ngày để đủ tháng.` : ""}` };
}
// Sau khi nhắc ngày d: "ok" = đã ra số · "no" = có số BI rồi mà vẫn trống · "wait" = chưa có số BI của ngày nhắc
export const after = (x, d) => (x.sales.some((s) => s >= d) ? "ok" : x.through >= d ? "no" : "wait");
// Tin Telegram sáng: mỗi bạn 1 dòng, môn trống lâu nhất trước
export function teleText(people, dates, max = 4) {
  const e = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`, short = (n) => String(n).trim().split(/\s+/).slice(-2).join(" "), L = [];
  for (const dept of ["TGDĐ", "Topzone"]) {
    const l = people.filter((p) => p.dept === dept && p.flags.length); if (!l.length) continue;
    L.push("", `<b>${dept}</b>`, ...l.map((p) => `• <b>${e(short(p.name))}</b>: ${p.flags.slice(0, max).map((x) => `${e(brief(x.name))} ${dryTxt(x)}${x.cm ? ` (cam kết ${x.cm}, đạt ${x.cmOk})` : ""}`).join(", ")}${p.flags.length > max ? `, và ${p.flags.length - max} môn nữa` : ""}`));
  }
  if (!L.length) return null;
  let t = `📉 <b>Môn chưa ra số từ ${DRY} ngày</b> (số BI tới hết ${dm(dates)})\nChỉ tính môn dự kiến dưới ${FC_MAX}% và lũy kế dưới ${PCT_MAX}%, bỏ ngày OFF.`;
  for (const x of L) { if (t.length + x.length > 3900) { t += "\nCòn nữa, xem ở Sức khỏe, phần Theo dõi."; break; } t += "\n" + x; }   // Telegram tối đa 4096 ký tự, cắt theo dòng để không hỏng thẻ
  return t;
}
