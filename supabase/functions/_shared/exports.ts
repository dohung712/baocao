// D132 Xuất 5 ảnh mỗi sáng: đủ doanh thu + thi đua 2 siêu thị thì xuất ngay; 09:30 vẫn thiếu thì xuất phần đang có, ghi rõ thiếu gì; có số bổ sung thì xuất lại cùng tên.
//   Máy chủ tính số, gửi 1 file sang Drive ("Tool Báo Cáo / 03 - Ảnh xuất hằng ngày"); máy ở siêu thị vẽ PNG và lưu vào Dropbox. Tắt: cài đặt DAY_EXPORT = false
import { rest, rpc, vnParts, addDays } from "./common.ts";
import { doneDay } from "./phone-lib.ts";   // D152 ảnh thi đua chụp giữa ngày chưa phải số hết ngày
import { drive, driveReady } from "./drive.ts";
import { minOf, daysIn } from "./dayplan-lib.ts";
import { goalRev, MAIL_LATE } from "./morning-lib.ts";
import { dayGoal, monGoal, weekCon, weekEnd, weekRev } from "./week-lib.js";
import { conImg, greviewImg, revImg, staffImg, weekImg } from "./export-svg.ts";

const CH: [string, string][] = [["TGD", "TGDĐ"], ["AAR", "Topzone"]], DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], KIND = "xuat-anh";
const PATH = ["Tool Báo Cáo", "03 - Ảnh xuất hằng ngày"], STORE_TOTAL = /^(topzone|tgdđ|tgdd|thế giới di động)$/i;
const n = (v: any) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const short = (s: string) => String(s || "").trim().split(/\s+/).slice(-2).join(" ");
const amt = (v: number, sl: boolean) => { const c = (s: any) => String(s).replace(".", ","); return sl ? String(Math.ceil(v - 1e-9)) : v >= 1000 ? c(Math.round(v / 10) / 100) + " tỷ" : v > 0 && v < 1 ? Math.max(10, Math.round(v * 1000)) + "k" : c(Math.round(v * 10) / 10) + " tr"; };
// chữ có dấu → base64, chia khúc (bội số của 3) để không tràn
function b64(s: string) { const b = new TextEncoder().encode(s); let o = ""; for (let i = 0; i < b.length; i += 8190) o += btoa(String.fromCharCode(...b.subarray(i, i + 8190))); return o; }

// d = data thẻ BI → số môn dự kiến từ 100% / tổng (cùng cách với v2/js/lib-health.js)
function cardMon(d: any, through: string) {
  const tot = daysIn(through), el = Number(through.slice(8)), l = (d.programs || []).filter((p: any) => p?.name && n(p.pct) !== null).map((p: any) => ({ name: String(p.name), pct: Number(p.pct) })), has = new Set(l.map((p: any) => p.name.trim().toLowerCase()));
  const none = [...new Set((d.nodata_programs || []).map(String))].filter((s: any) => s && !has.has(s.trim().toLowerCase())) as string[], t = n(d.staff?.contest_total);
  const fc: number[] = [...l, ...none.slice(0, t === null ? none.length : Math.max(0, t - l.length)).map((name) => ({ name, pct: 0 }))].filter((p: any) => !STORE_TOTAL.test(p.name.normalize("NFC").trim())).map((p: any) => (p.pct * tot) / el);
  return { ok: fc.filter((v) => v >= 100).length, total: fc.length, avg: fc.length ? fc.reduce((a, b) => a + Math.min(100, b), 0) / fc.length : 0 };
}

// only = true (D134 nút "Tải 5 ảnh", D135 Telegram): chỉ dựng rồi trả ảnh; không gửi Drive, không ghi nhật ký · only = "check": chỉ xem đang thiếu số nào
export async function exportImages(cfg: Record<string, any>, force = false, only: boolean | "check" = false) {
  const vn = vnParts(), today = vn.date, yest = addDays(today, -1), ym = today.slice(0, 7), end = weekEnd(today);
  if (!force && (cfg.DAY_EXPORT === false || vn.hm < "06:00" || vn.hm >= "22:00")) return null;
  const heads: any[] = await rest(`bi_files?select=id,kind,channel,staff_id,data_through,captured_at,view:data->>view,n:data->programs->0->>name,hold:data->_check->hold&status=eq.ok&kind=in.(store_revenue,store_contest,staff_card)&data_through=gte.${addDays(today, -10)}&order=data_through.desc,processed_at.desc&limit=600`);
  const ok = heads.filter((h) => h.hold !== true && h.data_through <= yest);
  const rev = (c: string) => ok.find((h) => h.kind === "store_revenue" && h.view !== "day" && h.channel === c), con = (c: string) => ok.find((h) => h.kind === "store_contest" && h.n && h.channel === c);
  const missing: string[] = []; for (const [c, l] of CH) { if (rev(c)?.data_through !== yest) missing.push("Doanh thu " + l); if (doneDay(con(c)?.data_through, con(c)?.captured_at) !== yest) missing.push("Thi đua " + l); }
  if (!force && missing.length && vn.hm < MAIL_LATE) return null;
  const cards = new Map<string, any>(); for (const h of ok) if (h.kind === "staff_card" && h.staff_id && String(h.data_through).slice(0, 7) === yest.slice(0, 7) && !cards.has(String(h.staff_id))) cards.set(String(h.staff_id), h);
  const ids = [...CH.flatMap(([c]) => [rev(c)?.id, con(c)?.id]), ...[...cards.values()].map((h) => h.id)].filter(Boolean).map(Number).sort((a, b) => a - b);
  if (!ids.length) return null;
  const stale = (staff: any[]) => staff.filter((s) => cards.has(String(s.id)) && cards.get(String(s.id)).data_through < yest).map((s) => "Thẻ " + short(s.name)), staffQ = "staff?select=id,name,dept&hidden=eq.false";
  if (only === "check") return { missing, oldCards: stale(await rest(staffQ)) };
  const sig = ids.join("."); let last: any = {};
  if (!only) {
    const logs: any[] = await rest(`notify_log?select=detail&kind=eq.${KIND}&ok=eq.true&period=like.${today}*&order=id.desc&limit=1`);
    try { last = JSON.parse(logs[0]?.detail || "{}"); } catch { /* dòng cũ */ }
    if ((!force && last.sig === sig) || !(await driveReady())) return null;
  }

  const [full, staff, picks] = await Promise.all([
    rest(`bi_files?select=id,data&id=in.(${ids.join(",")})`) as Promise<any[]>, rest(staffQ) as Promise<any[]>,
    rest(`week_picks?select=branch,items&week_end=eq.${end}`).catch(() => []) as Promise<any[]>,
  ]);
  const data = new Map(full.map((r) => [r.id, r.data || {}]));
  const stores = CH.map(([c, name]) => {
    const h = rev(c), k = con(c), v = h ? data.get(h.id)?.revenue || {} : {}, a = n(v.dt_qd), t = n(v.target), out: any = { name, rev: null, con: null, wr: null, wc: null };
    if (h && a !== null && t) {
      const goal = goalRev(cfg.STORE_GOAL, h.data_through.slice(0, 7)), tot = daysIn(h.data_through), el = Number(h.data_through.slice(8)), to = (t * goal) / 100, fc = ((n(v.forecast) ?? (a * tot) / el) * 100) / t, g: any = dayGoal({ a, t, el, tot, fc }, goal);   // D177
      out.rev = { a, t, to, gap: g.gap, need: g.need, pace: a / el, fc, goal, old: h.data_through.slice(0, 7) !== ym };
      out.wr = weekRev({ actual: a, target: t, forecast: v.forecast }, h.data_through, today, goalRev(cfg.STORE_GOAL, ym));
    }
    if (k) {
      const rows = (data.get(k.id)?.programs || []).map((p: any) => ({ name: String(p.name || "").replace(/^\s*T\d{1,2}\s*[-–]\s*/i, "").trim(), type: p.unit === "SL" ? "SỐ LƯỢNG" : "DOANH THU", actual: n(p.actual) ?? 0, target: n(p.target) ?? 0, forecast: n(p.forecast) })).filter((p: any) => p.name && p.target >= 0.05);
      const all: any = weekCon(rows, k.data_through, k.data_through, null, monGoal(cfg.STORE_GOAL, k.data_through.slice(0, 7), c)), left = Math.max(1, daysIn(k.data_through) - Number(k.data_through.slice(8)));
      if (all) out.con = { total: all.total, now: all.now, want: all.want, through: k.data_through, all: [...all.all].sort((p: any, q: any) => q.fc - p.fc).map((m: any) => ({ ...m, ...(m.actual >= m.target ? { day: "Đủ", hint: "đạt cả tháng" } : { day: amt((m.target - m.actual) / left, m.sl), hint: "cần mỗi ngày" }) })) };
      out.wc = weekCon(rows, k.data_through, today, picks.find((p) => p.branch === c)?.items || null, monGoal(cfg.STORE_GOAL, ym, c));
    }
    return out;
  });
  const people = staff.filter((s) => (s.dept === "TGDĐ" || s.dept === "Topzone") && cards.has(String(s.id))).map((s) => {
    const h = cards.get(String(s.id)), d: any = data.get(h.id) || {}, a = n(d.staff?.revenue_qd) || 0, t = n(d.staff?.revenue_target), el = n(d.days_elapsed) || Number(h.data_through.slice(8)), tot = n(d.days_total) || daysIn(h.data_through), min = minOf(cfg, s.id, h.data_through.slice(0, 7));
    return { name: short(s.name), dept: s.dept, min, fc: t ? (((a * 100) / t) * tot) / el : null, need: dayGoal({ a, t, el, tot }, min)?.need || 0, ...cardMon(d, h.data_through) };
  });
  const oldCards = stale(staff);
  const D: any = { oldCards, date: today, dow: DOW[new Date(today + "T00:00:00Z").getUTCDay()], through: yest, missing, stores, people, revThrough: CH.map(([c]) => rev(c)?.data_through).filter(Boolean).sort()[0], end: stores.some((s) => s.wr || s.wc) ? end : null, left: Number(end.slice(8)) - Number(today.slice(8)) + 1 };
  const files = [["1 Doanh thu", revImg(D)], ["2 Thi đua TGDĐ", conImg(D, stores[0])], ["3 Thi đua Topzone", conImg(D, stores[1])], ["4 Nhân viên và xếp hạng", staffImg(D)], ["5 MỤC TIÊU", weekImg(D)]].map((q: any) => ({ name: `${today} ${q[0]}`, ...q[1] }));
  if (cfg.GREVIEW?.on) {   // D137 ảnh thứ 6, lỗi thì vẫn đủ 5 ảnh BI
    const g: any = await rpc("greview_export").catch((e) => { console.warn("Đánh giá Google:", (e as Error).message); return null; });
    if (g?.stat) files.push({ name: `${today} 6 Đánh giá Google`, ...greviewImg(D, g) });
  }
  if (only) return { files, missing, oldCards };
  let err = "", id = "";
  try { const r = await drive({ action: "upload", path: PATH, name: `${today} ${vn.hm.replace(":", "h")}.anh.json`, mime: "application/json", data: b64(JSON.stringify({ v: 1, date: today, at: new Date().toISOString(), files })) }); id = String(r.id || ""); }
  catch (e) { err = String((e as Error).message).slice(0, 200); }
  await rest("notify_log", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ kind: err ? KIND + "-error" : KIND, period: `${today} ${new Date(Date.now() + 7 * 36e5).toISOString().slice(11, 19)}`, ok: !err, detail: err || JSON.stringify({ sig, id, thieu: missing.length }) }) });
  if (!err && last.id) await drive({ action: "delete", ids: [last.id] }).catch(() => {});
  return { exported: err ? 0 : files.length, missing: missing.length, ...(err ? { err } : {}) };
}
