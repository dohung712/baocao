// D127 (19/12/2026) Bản tin Gmail mỗi sáng — phần TÍNH + soạn chữ (không gọi mạng, kiểm thử: supabase/tests/morning_test.mjs)
//   Gửi khi đủ ảnh BI của hôm qua, trễ nhất MAIL_LATE (09:30); thiếu ảnh nào ghi rõ ảnh đó.
import { minOf, money } from "./dayplan-lib.ts";
export const MAIL_LATE = "09:30", MAIL_END = "12:00", PULL_MIN = 70;
const STORE_TOTAL = /^(topzone|tgdđ|tgdd|thế giới di động)$/i;
const num = (v: any) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const dayNo = (d: any) => Number(String(d || "").slice(8, 10)) || 0;
const daysIn = (d: any) => new Date(Date.UTC(Number(String(d).slice(0, 4)), Number(String(d).slice(5, 7)), 0)).getUTCDate();
const esc = (s: any) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dm = (d: any) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`;

export function mailDue(hm: any, full: any) { return hm >= "06:00" && hm < MAIL_END && (full || hm >= MAIL_LATE); }
// Đích doanh thu của tháng — cùng cách với v2/js/goal.js
export function goalRev(g: any, ym: any) {
  const c = (v: any, d: any) => { const x = num(v); return x !== null && x >= 100 && x <= 300 ? x : d; }, m = g?.months?.[ym] || {}, base = c(g?.pct, 120), own = c(m.pct, null);
  return c(m.rev, own ?? c(g?.rev, base));
}
// d = data của ảnh Doanh thu lũy kế
export function storeNeed(d: any, goal: any) {
  const a = num(d?.revenue?.dt_qd), t = num(d?.revenue?.target), el = num(d?.days_elapsed), tot = num(d?.days_total);
  if (a === null || !t || !el || !tot) return null;
  const to = (t * goal) / 100, gap = Math.max(0, to - a), left = Math.max(1, tot - el);
  return { need: gap / left, pace: a / el, gap, goal, fc: ((num(d?.revenue?.forecast) ?? (a / el) * tot) * 100) / t };   // dự kiến: lấy số BI ghi trên ảnh (như trang Sức khỏe), không có mới tự tính
}
// Môn Giữ (hôm nay không bán thì mai rớt dưới 100%) và Kéo lên (70–99%) — cùng cách với v2/js/lib-mon.js
export function monNeed(programs: any, through: any, today: any) {
  const out: any = { giu: [], keo: [] }, tot = daysIn(through), d = dayNo(through);
  const l = (programs || []).filter((p: any) => (num(p.target) || 0) > 0 && !STORE_TOTAL.test(String(p.name || "").normalize("NFC").trim()));
  if (!l.length || !d || String(through).slice(0, 7) !== String(today).slice(0, 7)) return out;
  const es = l.map((p: any) => { const a = num(p.actual) || 0, f = num(p.forecast) || 0; return a > 0 && f > 20 ? (((a * 100) / Number(p.target)) * tot) / f : 0; }).filter((x: any) => x >= d && x <= d + 1).sort((a: any, b: any) => a - b);
  const el = es.length ? es[Math.floor(es.length / 2)] : d, next = Math.min(tot, el + Math.max(1, dayNo(today) - d)), left = Math.max(1, tot - d);
  for (const p of l) {
    const a = num(p.actual) || 0, t = Number(p.target), sl = p.unit === "SL", fc = num(p.forecast) ?? (((a * 100) / t) * tot) / el, zero = (((a * 100) / t) * tot) / next;
    const q = (v: any) => (sl ? String(Math.ceil(v - 1e-9)) : money(v));
    if (a >= t) continue;
    if (fc >= 100) { if (zero < 100) out.giu.push({ n: p.name, fc, q: q((t * next) / tot - a) }); }
    else if (fc >= PULL_MIN) out.keo.push({ n: p.name, fc, q: q((t - a) / left) });
  }
  out.giu.sort((x: any, y: any) => x.fc - y.fc); out.keo.sort((x: any, y: any) => y.fc - x.fc);
  return out;
}
// cards = [{ id, name, data }] thẻ BI mới nhất của từng NV
export function lowStaff(cards: any, cfgMin: any, ym: any) {
  const l: any[] = [];
  for (const c of cards || []) {
    const s = c.data?.staff || {}, a = num(s.revenue_qd), t = num(s.revenue_target), el = num(c.data?.days_elapsed), tot = num(c.data?.days_total);
    if (a === null || !t || !el || !tot) continue;
    const min = minOf(cfgMin, c.id, ym), fc = ((a / el) * tot * 100) / t; if (fc >= min) continue;
    l.push({ name: c.name, fc, min, need: Math.max(0, (t * min) / 100 - a) / Math.max(1, tot - el) });
  }
  return l.sort((x, y) => x.fc - x.min - (y.fc - y.min));
}
// x = { today, through, stores: [{ name, need, giu, keo }], low, jobs: [{ name, n }], missing: [] }
export function mailOf(x: any, app: any) {
  const p = (v: any) => Math.round(v) + "%", box = (t: any, b: any) => `<h3 style="margin:22px 0 6px;font-size:16px">${t}</h3>${b}`, li = (l: any) => `<ul style="margin:0;padding-left:20px">${l.map((i: any) => `<li style="margin:4px 0">${i}</li>`).join("")}</ul>`;
  const has = x.stores.filter((s: any) => s.need), subject = `Sáng ${dm(x.today)}: ` + (has.length ? has.map((s: any) => `${s.name} cần ${money(s.need.need)}`).join(", ") : "chưa có số doanh thu tháng này");
  const H: string[] = [];
  if (x.missing.length) H.push(`<p style="background:#fff4e0;padding:10px 12px;border-radius:8px;margin:0 0 12px"><b>Thiếu ảnh BI ngày ${dm(x.through)}:</b> ${esc(x.missing.join(", "))}. Phần liên quan dùng số cũ gần nhất.</p>`);
  for (const s of x.stores) H.push(s.need ? `<p style="margin:14px 0 0"><b>${esc(s.name)}</b> hôm nay cần bán<br><span style="font-size:30px;font-weight:700;color:#0b6b3a">${money(s.need.need)}</span><br>Đang bán ${money(s.need.pace)}/ngày, còn thiếu ${money(s.need.gap)} để đạt ${p(s.need.goal)}, dự kiến ${p(s.need.fc)}.</p>` : `<p style="margin:14px 0 0"><b>${esc(s.name)}</b>: chưa có số doanh thu tháng này.</p>`);
  for (const s of x.stores) {
    const l = [...s.giu.map((m: any) => `<b>Giữ</b> ${esc(m.n)}: tối thiểu ${m.q} hôm nay (dự kiến ${p(m.fc)})`), ...s.keo.map((m: any) => `<b>Kéo lên</b> ${esc(m.n)}: ${m.q} mỗi ngày (dự kiến ${p(m.fc)})`)];
    if (l.length) H.push(box(`Môn cần đẩy ${esc(s.name)}`, li(l)));
  }
  if (x.low.length) H.push(box("Nhân viên dưới mức min", li(x.low.map((s: any) => `${esc(s.name)}: dự kiến ${p(s.fc)}, min ${p(s.min)}, cần ${money(s.need)} mỗi ngày`))));
  if (x.jobs.length) H.push(box("Việc quá hạn từ hôm qua", li(x.jobs.map((j: any) => `${esc(j.name)}: ${j.n} việc`))));
  return { subject, html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1b2a22;max-width:560px">${H.join("")}<p style="margin:24px 0 0"><a href="${app}" style="color:#0b6b3a">Mở tool</a></p></div>` };
}
