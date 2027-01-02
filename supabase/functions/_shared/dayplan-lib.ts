// D126 (19/12/2026) Cam kết hằng ngày + 3 tin mỗi ca — phần TÍNH TOÁN (không gọi mạng, kiểm thử riêng: supabase/tests/day_plan_test.mjs)
// Quy tắc chủ quản chốt: đề xuất = mục tiêu ngày theo mức min của bạn (D177, week-lib.js dayGoal; bỏ cộng 5%) · 2–3 môn · BI hôm sau tự chấm
//   3 tin mỗi ngày: đầu ca, giữa ca, cuối ca · chỉ việc quá hạn báo riêng
import { dayGoal } from "./week-lib.js";
export const PULL_MIN = 70;
const num = (v: any) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const dayNo = (d: any) => Number(String(d || "").slice(8, 10)) || 0;
export const daysIn = (d: any) => new Date(Date.UTC(Number(String(d).slice(0, 4)), Number(String(d).slice(5, 7)), 0)).getUTCDate();
// Làm tròn lên: cái → số nguyên · triệu đồng → 0,1 (dưới 1 triệu → 10 nghìn)
export const up = (v: any, sl: any = false) => (v <= 0 ? 0 : sl ? Math.max(1, Math.ceil(v - 1e-9)) : v >= 1 ? Math.ceil(v * 10 - 1e-9) / 10 : Math.max(0.01, Math.ceil(v * 100 - 1e-9) / 100));
// 38,5 tr · 1,2 tỷ · 280k
export const money = (v: any) => {
  const x = Number(v) || 0, c = (s: any) => String(s).replace(".", ",");
  return x >= 1000 ? c(Math.round(x / 10) / 100) + " tỷ" : x >= 100 ? Math.round(x) + " tr" : x >= 1 || x <= 0 ? c(Math.round(x * 10) / 10) + " tr" : Math.round(x * 1000) + "k";
};
export const qtyTxt = (it: any) => (it.sl ? String(it.q) : money(it.q));

// Đích doanh thu của tháng — cùng cách với v2/js/goal.js
export function goalRev(g: any, ym: any) {
  const c = (v: any, d: any) => { const x = num(v); return x !== null && x >= 100 && x <= 300 ? x : d; }, m = g?.months?.[ym] || {}, base = c(g?.pct, 120), own = c(m.pct, null);
  return c(m.rev, own ?? c(g?.rev, base));
}
// Mức min của 1 NV: riêng từng người → mức chung của tháng → đích siêu thị của tháng (D177). cfg = cả bộ cài đặt
export function minOf(cfg: any, id: any, ym: any) {
  const m = (cfg?.STAFF_MIN || {})[ym] || {}, ok = (v: any) => { const x = num(v); return x !== null && x >= 50 && x <= 300 ? x : null; };
  return ok(m[id]) ?? ok(m.all) ?? goalRev(cfg?.STORE_GOAL, ym);
}

// Môn siêu thị đang cần (Giữ trên 100% / Kéo lên 100%) — cùng cách chia với v2/js/lib-mon.js
export function storeNeeds(rows: any, through: any) {
  const out = new Map(), tot = daysIn(through), el = dayNo(through);
  for (const r of rows || []) {
    const a = num(r.actual) || 0, t = num(r.target) || 0; if (!t || a >= t || !el) continue;
    const fc = num(r.forecast) ?? (((a * 100) / t) * tot) / el, zero = (((a * 100) / t) * tot) / Math.min(tot, el + 1);
    if (fc >= 100 ? zero < 100 : fc >= PULL_MIN) out.set(r.name, fc >= 100 ? "giu" : "keo");
  }
  return out;
}

// Đề xuất cho 1 NV. card = { through, el, tot, sold, target, progs: [{ n, p, b, sl }] } từ thẻ BI mới nhất của tháng; chưa có thẻ → card.el = 0
export function planOf(card: any, min: any, needs: any = new Map()) {
  const t = num(card?.target) || 0, a = num(card?.sold) || 0, el = num(card?.el) || 0, tot = num(card?.tot) || 0;
  if (!t || !tot) return null;
  const left = Math.max(1, tot - el), fc = el ? (((a * 100) / t) * tot) / el : 0, need = dayGoal({ a, t, el, tot }, min)!.need;
  const l = [];
  if (el) for (const x of card.progs || []) {
    const p = num(x.p), b = num(x.b); if (p === null || !b || b <= 0 || p >= 100) continue;
    const f = (p * tot) / el, z = (p * tot) / Math.min(tot, el + 1), g = f >= 100 ? (z < 100 ? "giu" : "chac") : f >= PULL_MIN ? "keo" : "xa";
    if (g === "chac") continue;
    const v = g === "giu" ? (100 * Math.min(tot, el + 1)) / tot - p : (100 - p) / left, q = up((v * b) / 100, x.sl);
    if (!x.sl && q < 0.05) continue;   // dưới 50 nghìn: quá nhỏ, không đáng thành cam kết
    l.push({ n: x.n, q, sl: !!x.sl, p, b, g, hit: needs.has(x.n), f });
  }
  const ord: any = { giu: 0, keo: 1, xa: 2 };
  l.sort((x, y) => Number(y.hit) - Number(x.hit) || ord[x.g] - ord[y.g] || y.f - x.f);
  const pick = l.filter((x) => x.hit).slice(0, 3);
  for (const x of l) if (pick.length < 2 && !pick.includes(x)) pick.push(x);
  return { through: card.through || null, target: t, sold: a, min_pct: min, goal_pct: min, fc: Math.round(fc * 10) / 10, rev_need: up(need),
    items: pick.map(({ n, q, sl, p, b, g }) => ({ n, q, sl, p, b, g })) };
}

// D132 thêm môn siêu thị cần cho mốc thứ 2 vào đề xuất (D177: doanh thu giữ đúng mục tiêu ngày, không cộng phần chia). w = { end, power, items: [{ n, sl, q, p, b }] }
export function withWeek(plan: any, w: any) {
  if (!plan || !w) return plan;
  const moc: any[] = [];
  for (const x of w.items || []) {
    if (!x.b || (!x.sl && x.q < 0.05)) continue;
    const old = plan.items.find((i: any) => i.n === x.n);
    moc.push({ n: x.n, q: Math.max(old?.q || 0, up(x.q, x.sl)), sl: !!x.sl, p: x.p ?? null, b: x.b, g: "moc" });
  }
  const items = [...moc, ...plan.items.filter((i: any) => !moc.some((x) => x.n === i.n))].slice(0, Math.max(4, moc.length));
  return { ...plan, items, wk: { end: w.end, power: Math.round((w.power || 0) * 10) / 10 } };
}

// D151 (24/12/2026, chủ quản chốt) ưu tiên môn chưa ra số lâu nhất (streak-lib.js: từ 3 ngày làm việc). Số đề xuất = mức min chia đều mỗi ngày.
//   dry = [{ n: tên môn trong tool, d: số ngày chưa ra số }] sắp theo ngày trống giảm dần. Mỗi sáng 1 môn; danh sách đã đủ chỗ thì thay môn không phải môn mục tiêu của siêu thị
export function withDry(plan: any, card: any, dry: any[] = [], max = 4) {
  if (!plan) return plan;
  for (const x of dry) {
    const p = (card?.progs || []).find((y: any) => y.n === x.n), b = num(p?.b), tot = num(card?.tot); if (!p || !b || b <= 0 || !tot || (num(p.p) ?? 0) >= 100) continue;
    const old = plan.items.find((i: any) => i.n === x.n), q = up((b * plan.min_pct) / 100 / tot, p.sl); if (!old && !p.sl && q < 0.05) continue;
    const rest = plan.items.filter((i: any) => i !== old);
    if (!old && rest.length >= max) { const k = rest.map((i: any) => i.g).findLastIndex((g: any) => g !== "moc"); if (k >= 0) rest.splice(k, 1); }
    return { ...plan, items: [old ? { ...old, dry: x.d } : { n: x.n, q, sl: !!p.sl, p: p.p, b, g: "trong", dry: x.d }, ...rest] };
  }
  return plan;
}

// Chấm 1 ngày: c1 = thẻ BI đầu tiên có số tới hết ngày đó, c0 = thẻ ngay trước (không có = đầu tháng). BI thiếu ngày thì chia đều; quá 3 ngày không chấm.
export function gradeOf(row: any, c0: any, c1: any) {
  const days = Math.max(1, dayNo(c1.through) - (c0 ? dayNo(c0.through) : 0)), r1 = (x: any) => Math.round(x * 100) / 100;
  const got_rev = r1(((num(c1.sold) || 0) - (c0 ? num(c0.sold) || 0 : 0)) / days), pc = (c: any, n: any) => num((c?.progs || []).find((x: any) => x.n === n)?.p);
  const want = row.accepted_at ? row.pick || row.items || [] : row.items || [];
  const got_items = want.map((it: any) => {
    const p1 = pc(c1, it.n), p0 = c0 ? pc(c0, it.n) ?? 0 : 0; if (p1 === null) return { n: it.n, q: it.q, got: null, ok: null };
    const g = Math.max(0, ((p1 - p0) * Number(it.b)) / 100 / days);
    return { n: it.n, q: it.q, sl: !!it.sl, got: it.sl ? Math.round(g) : r1(g), ok: p1 > p0 && g >= Number(it.q) - Number(it.b) / 100 };   // BI làm tròn 1% → cho lệch 1% target môn
  });
  const oks = [got_rev >= (num(row.rev) ?? num(row.rev_need) ?? 0) - 0.05, ...got_items.filter((x: any) => x.ok !== null).map((x: any) => x.ok)];
  const verdict = !row.accepted_at || days > 3 ? null : oks.every(Boolean) ? "dat" : oks.some(Boolean) ? "gan" : "chua";
  return { got_rev, got_items, got_days: days, verdict };
}

// ---------- 3 tin mỗi ca ----------
export const toMin = (hm: any) => { const m = String(hm || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
export const hmOf = (m: any) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// Các khoảng làm liền nhau trong ngày, tính bằng phút. ranges = giờ ghi tay (ưu tiên), slots = số thứ tự khung ca
export function blocksOf(slots: any, ranges: any, defs: any) {
  const l = ((ranges || []).length ? ranges : (slots || []).map((i: any) => String(defs?.[i - 1] || "").split("-"))).map((r: any) => [toMin(r[0]), toMin(r[1])]).filter((r: any) => r[0] >= 0 && r[1] > r[0]).sort((a: any, b: any) => a[0] - b[0]);
  const out: any[] = []; for (const r of l) { const p = out[out.length - 1]; if (p && r[0] <= p[1]) p[1] = Math.max(p[1], r[1]); else out.push([...r]); }
  return out;
}
// Tin nào tới giờ gửi: đầu ca (15 phút trước → 15 phút sau) · giữa ca (ca gãy: lúc vào lại) · cuối ca (45 → 15 phút trước khi hết ca)
export function phaseAt(blocks: any, now: any) {
  if (!blocks.length) return null;
  const s = blocks[0][0], e = blocks[blocks.length - 1][1], mid = blocks.length > 1 ? blocks[blocks.length - 1][0] : Math.round((s + e) / 2);
  if (now >= s - 15 && now < s + 15) return { k: "shift", end: hmOf(e) };
  if (now >= e - 45 && now < e - 15) return { k: "shift3", end: hmOf(e) };
  if (e - s >= 240 && now >= mid && now < Math.min(mid + 30, e - 45)) return { k: "shift2", end: hmOf(e) };
  return null;
}
// jobs = [{ title, hm, over }] đã gộp thẻ, sắp theo hạn · plan = dòng day_commits hôm nay · prev = dòng gần nhất đã chấm · held = số tin khác chưa đọc trong chuông
export function digestText(x: any) {
  const { k, plan, prev, jobs = [], remind = [], held = 0, end, en = null } = x, n = jobs.length, over = jobs.filter((j: any) => j.over).length;
  const need = plan ? (plan.accepted_at ? plan.rev : plan.rev_need) : 0, its = plan ? (plan.accepted_at ? plan.pick : plan.items) || [] : [];
  const mon = its.map((i: any) => `${i.n} ${qtyTxt(i)}`).join(", "), L: string[] = [], list = (c: any) => jobs.slice(0, c).map((j: any) => `• ${j.title} (${j.over ? "quá hạn " : "hạn "}${j.hm})`);
  if (k === "shift") {
    if (!need && !n && !its.length) return null;
    if (prev?.verdict) L.push(`Hôm trước bán ${money(prev.got_rev)}, cam kết ${money(prev.rev)}: ${prev.got_rev >= prev.rev - 0.05 ? "đạt" : "chưa đạt"}`);
    if (mon) L.push(`Đẩy: ${mon}`);
    if (n) L.push(`${n} việc trong ca${over ? `, ${over} việc quá hạn` : ""}:`, ...list(3));
    for (const r of remind.slice(0, 1)) L.push(`Nhớ: ${r}`);
    if (en) L.push(enLine(en));
    if (plan && !plan.accepted_at) L.push("Bấm để nhận cam kết hôm nay, trong 30 phút đầu ca");
    if (held) L.push(`${held} tin khác trong chuông thông báo`);
    return { title: need ? `Hôm nay bạn cần bán ${money(need)}` : n ? `Vào ca: ${n} việc hôm nay` : "Vào ca: môn cần đẩy hôm nay", body: L.join("\n") };
  }
  if (!n && !plan && !held) return null;
  L.push(...list(4));
  if (n > 4) L.push(`và ${n - 4} việc nữa`);
  if (k === "shift2" && plan) L.push(plan.accepted_at ? `Cam kết: ${[need ? money(need) : "", mon].filter(Boolean).join(", ")}` : `Bạn chưa nhận cam kết hôm nay${need ? ` (${money(need)})` : ""}`);
  if (k === "shift3") L.push("Nhớ làm báo cáo cuối ca");
  if (k === "shift3" && en) L.push(enLine(en));
  if (held) L.push(`${held} tin khác trong chuông thông báo`);
  const head = k === "shift2" ? "Giữa ca" : `Sắp hết ca ${end}`;
  return { title: n ? `${head}: còn ${n} việc` : `${head}: đã xong hết việc`, body: L.join("\n") };
}
// D131 tin nhắc nhận cam kết. x = { n, star, lock_week, done } do máy chủ ghi trễ
export function lateText(x: any) {
  const dm = (d: any) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`, more = x.done ? "" : " Mở tool nhận ngay, chưa nhận thì chưa hoàn tất được việc khác.";
  if (x.lock_week) return { title: `Nhận cam kết trễ lần ${x.n} trong tháng`, body: `Tuần bắt đầu ${dm(x.lock_week)} bạn không đăng ký bận / OFF được.${more}` };
  if (x.star > 0) return { title: `Nhận cam kết trễ lần ${x.n}: trừ ${x.star} sao`, body: `Trễ thêm lần nữa trong tháng sẽ khoá đăng ký bận / OFF tuần tiếp theo.${more}` };
  return { title: "Bạn nhận cam kết trễ (lần 1, nhắc nhở)", body: `Lần 2 trong tháng trừ sao, lần 3 khoá đăng ký bận / OFF tuần tiếp theo.${more}` };
}
// D139 Tiếng Anh cho Topzone. en = { n: bài đầu tiên chưa học, c: số bài chưa học, hm }
export const enLine = (e: any) => `Tiếng Anh: ${e.c > 1 ? `${e.c} bài, học bù bài ${e.n} trước` : `bài ${e.n}`}, xong trước ${e.hm}`;
export function enWarnText(x: any) {
  const next = Number(x.week_miss) + 1;
  return { title: x.owe ? `Còn ${Number(x.owe) + 1} bài Tiếng Anh, có ${x.owe} bài học bù` : `Tiếng Anh bài ${x.n}: học trước ${x.hm}`,
    body: next === 1 ? "Khoảng 12 phút. Quên thì mai phải học bù." : next === 2 ? "Tuần này bạn đã quên 1 lần. Quên thêm lần nữa thì bị khoá đăng ký bận / OFF 1 tuần." : next === 3 ? "Tuần này bạn đã quên 2 lần. Quên thêm lần nữa thì bị khoá đăng ký bận / OFF 2 tuần." : `Tuần này bạn đã quên ${x.week_miss} lần. Quên thêm thì quản lý xét cho OFF ca.` };
}
export function enMissText(x: any) {
  const dm = (d: any) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`, more = x.done ? "" : ` Học bù bài ${x.n} trong ngày làm việc này.`;
  return { title: `Bạn quên bài Tiếng Anh ngày ${dm(x.d)} (lần ${x.k} trong tuần)`,
    body: (x.k === 1 ? "Lần này nhắc nhở, lần 2 trong tuần sẽ khoá đăng ký bận / OFF." : `Khoá đăng ký bận / OFF từ ${dm(x.lock_from)} tới ${dm(x.lock_to)}.${x.k >= 4 ? " Đã báo quản lý xét cho OFF ca." : ""}`) + more };
}
// Tin cho NV: now = đẩy ngay · hold = chỉ vào chuông, tin ca sau nhắc lại · drop = tin ca đã nói rồi, không ghi thêm
//   Đẩy ngay: 3 tin ca, việc quá hạn, sự kiện (họp / học), QL bấm nhắc, việc mới giao có hạn trong 3 giờ (data.now)
export function pushRule(d: any, emp: any) {
  const kind = String(d?.kind || "other");
  if (!emp || d?.now) return "now";
  if (kind === "soon" || kind === "near" || kind === "nag") return "drop";
  if (kind === "new" || kind === "dayshot" || /^(commit-|race-|top1-|pg-week)/.test(String(d?.tag || ""))) return "hold";
  return "now";
}
