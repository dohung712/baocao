// D12 Bảng việc trong Edge Function "notify":
//  • jobDayMsg / jobWeekMsg: tin Telegram báo cáo công việc theo hạng mục (ngày / tuần)
//  • jobMaintenance: mỗi lần tick — chuyển việc quá lâu chưa nộp sang "Bỏ lỡ" (trừ sao), thông báo đẩy (việc mới, sắp tới hạn, quá hạn),
//    30 phút 1 lần đọc file lịch ca mới nhất trong Drive (tool sắp ca bỏ vào) và lưu vào bảng shifts.
import * as XLSX from "npm:xlsx@0.18.5";
import { rest, rpc, vnParts, addDays } from "../_shared/common.ts";
import { pushMany, type PushData } from "../_shared/webpush.ts";
import { isPrice, priceDue, priceWeekText } from "../_shared/pricejob.ts";
import { lineGroup } from "../_shared/line.ts";
import { drive, driveReady, driveVersion } from "../_shared/drive.ts";
import { parseShiftAoa, matchStaff } from "../_shared/shift.ts";
import { biSync } from "../_shared/bi.ts";
import { rtSync } from "../_shared/rtask.ts";
import { top1Run, top1Digest } from "../_shared/top1.ts";
import { tgPlain } from "../_shared/advisor.ts";
import { agentTick } from "./agent.ts";
import { receiptAuto, rtErrAlert, rtZeroAlert } from "../_shared/receipt.ts";
import { sbBack } from "../_shared/sbback.ts";
import { commitLate, dayPlanTick, enTick, shiftDigests } from "../_shared/dayplan.ts";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dow = (d: string) => DOW[new Date(d + "T00:00:00Z").getUTCDay()];
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const vnHmDm = (iso: string) => { const p = vnParts(new Date(iso)); return { date: p.date, hm: p.hm }; };
const mins = (n: number) => n >= 1440 ? `${Math.floor(n / 1440)} ngày` : n >= 60 ? `${Math.floor(n / 60)}g${n % 60 ? String(n % 60).padStart(2, "0") : ""}` : `${n}p`;
const nPhotos = (j: any) => Array.isArray(j.photos) ? j.photos.length : 0;
const dayStart = (d: string) => encodeURIComponent(`${d}T00:00:00+07:00`);
const APP = "https://dohung712.github.io/baocao/v2/";

export async function loadJobs(from: string, to: string) {
  const [jobs, types] = await Promise.all([
    rest(`jobs?select=id,type_id,staff_id,title,due_at,status,done_at,late_min,photos,group_key,done_staff,seen_at,combo,checklist&excused=eq.false&due_at=gte.${dayStart(from)}&due_at=lt.${dayStart(addDays(to, 1))}&order=due_at&limit=5000`),
    rest("job_types?select=id,name,icon,sort,tg&order=sort,id"),
  ]);
  const all = jobs as any[];
  const nhac = (j: any) => j.combo?.k === "nhac";
  return { jobs: collapseGroups(all.filter((j) => !j.combo)), types: types as any[], combo: all.filter((j) => j.combo && CB[j.combo.k]), every: collapseGroups(all.filter((j) => !nhac(j))) };
}

// ---------- D122 thẻ gộp ----------
export const CB: Record<string, string> = { dau: "🌅 Đầu ca", tt: "📣 Truyền thông", td: "🎯 Thi đua", vs: "🧹 Vệ sinh tuần", cuoi: "🌙 Cuối ca", vscn: "🧽 Vệ sinh cuối ngày" };
const CB_ORDER = Object.keys(CB);
const cbLine = (j: any) => String(j.combo?.m === "check" ? (j.checklist || []).join(" · ") || j.title : j.title).replace(/\s+/g, " ").trim().slice(0, 50);
// gộp các dòng thẻ gộp của cùng NV + loại + ngày thành 1 mục ("🌙 Cuối ca (3 mục)"); việc khác giữ nguyên
export function cardify(list: any[]) {
  const out: any[] = [], g = new Map<string, any>();
  for (const j of list) {
    const k = j.combo?.k;
    if (!k || !CB[k]) { out.push(j); continue; }
    const key = `${j.staff_id}|${k}|${vnParts(new Date(j.due_at)).date}`;
    let c = g.get(key);
    if (!c) { c = { ...j, ids: [], lines: [], card: k }; g.set(key, c); out.push(c); }
    c.ids.push(Number(j.id)); c.lines.push(cbLine(j)); if (j.due_at < c.due_at) c.due_at = j.due_at;
    c.title = `${CB[k]} (${c.ids.length} mục)`;
  }
  return out;
}
// Bảng thẻ gộp theo NV: ✅ xong đúng hạn · ⏰ xong trễ · ❌ còn dòng bỏ sót (quá hạn / bỏ lỡ) · ⏳ chưa tới hạn
export function comboStatus(rows: any[], nowIso = new Date().toISOString()) {
  const per = new Map<string, Map<string, any[]>>();
  for (const j of rows) { const m = per.get(j.staff_id) || new Map(); m.set(j.combo.k, [...(m.get(j.combo.k) || []), j]); per.set(j.staff_id, m); }
  return [...per.entries()].map(([staff_id, m]) => {
    const cards = CB_ORDER.filter((k) => m.has(k)).map((k) => {
      const l = m.get(k)!, miss = l.filter((j) => j.status === "missed" || (j.status === "todo" && j.due_at < nowIso));
      const open = l.filter((j) => j.status === "todo" && j.due_at >= nowIso), late = l.some((j) => j.status === "done" && Number(j.late_min) > 0 && (!j.done_staff || j.done_staff === j.staff_id));
      return { k, n: l.length, st: miss.length ? "bad" : open.length ? "open" : late ? "late" : "ok", miss: miss.map(cbLine), shared: miss.filter((j) => j.combo?.sh).length };
    });
    return { staff_id, cards, bad: cards.filter((c) => c.st === "bad").length };
  }).sort((a, b) => b.bad - a.bad);
}
const CB_IC: Record<string, string> = { ok: "✅", late: "⏰", bad: "❌", open: "⏳" };
export function comboTable(rows: any[], names: Map<string, string>) {
  if (!rows.length) return [];
  const st = comboStatus(rows), L = [`🧩 <b>THẺ GỘP</b> · ${CB_ORDER.map((k) => CB[k]).join(" · ")}`];
  for (const r of st) {
    L.push(`${r.bad ? "❌" : "✅"} <b>${esc(short(names.get(r.staff_id) || r.staff_id))}</b>: ${r.cards.map((c) => `${CB[c.k].split(" ")[0]}${CB_IC[c.st]}`).join(" ")}`);
    for (const c of r.cards.filter((x) => x.st === "bad")) L.push(`   ${CB[c.k]} bỏ sót: ${esc(c.miss.slice(0, 4).join(", "))}${c.miss.length > 4 ? "…" : ""}`);
  }
  return L;
}
// D13: việc của cả ca (cùng group_key) tính 1 việc — đã nộp: ghi người nộp; chưa nộp / bỏ lỡ: staff_ids = cả ca
function collapseGroups(jobs: any[]) {
  const out: any[] = [], g = new Map<string, any>();
  for (const j of jobs) {
    if (!j.group_key) { out.push({ ...j, staff_ids: [j.staff_id], seen_ids: j.seen_at ? [j.staff_id] : [] }); continue; }
    let rep = g.get(j.group_key);
    if (!rep) { rep = { ...j, staff_ids: [], seen_ids: [] }; g.set(j.group_key, rep); out.push(rep); }
    if (j.seen_at) rep.seen_ids.push(j.staff_id);
    rep.staff_ids.push(j.staff_id);
    if (j.status === "done" && j.done_staff === j.staff_id) Object.assign(rep, { ...j, staff_ids: rep.staff_ids, seen_ids: rep.seen_ids });   // việc của người đã nộp làm đại diện
  }
  for (const r of out) if (r.status === "done" && r.done_staff) r.staff_id = r.done_staff;
  return out;
}
const who = (j: any, names: Map<string, string>) => (j.staff_ids?.length > 1 ? `Ca (${j.staff_ids.map((id: string) => short(names.get(id) || id)).join(", ")})` : short(names.get(j.staff_id) || j.staff_id));
function byType(jobs: any[], types: any[]) {
  const t = new Map(types.map((x) => [x.id, x]));
  const groups = new Map<string, { name: string; icon: string; sort: number; list: any[] }>();
  for (const j of jobs) {
    const ty = t.get(j.type_id);
    if (ty && ty.tg === false) continue;
    const k = ty ? String(ty.id) : "0";
    if (!groups.has(k)) groups.set(k, { name: ty?.name || "Việc khác", icon: ty?.icon || "📌", sort: ty?.sort ?? 99, list: [] });
    groups.get(k)!.list.push(j);
  }
  return [...groups.values()].sort((a, b) => a.sort - b.sort);
}
const isLate = (j: any) => j.status === "done" && Number(j.late_min) > 0;
// Số lần trễ theo NV: nộp trễ + bỏ lỡ + quá hạn chưa nộp → "Tên 3 (1 bỏ lỡ) · Tên 1"
function lateSummary(all: any[], names: Map<string, string>, nowIso: string) {
  const per = new Map<string, { late: number; miss: number; open: number }>();
  for (const j of all) {
    const k = isLate(j) ? "late" : j.status === "missed" ? "miss" : j.status === "todo" && j.due_at < nowIso ? "open" : null;
    if (!k) continue;
    // nộp trễ → người nộp; bỏ lỡ / chưa nộp việc của cả ca → tính cho mọi người trong ca
    for (const id of k === "late" ? [j.staff_id] : (j.staff_ids?.length ? j.staff_ids : [j.staff_id])) { const x = per.get(id) || { late: 0, miss: 0, open: 0 }; x[k]++; per.set(id, x); }
  }
  return [...per.entries()].map(([id, x]) => ({ id, n: x.late + x.miss + x.open, x })).sort((a, b) => b.n - a.n)
    .map(({ id, n, x }) => `${esc(short(names.get(id) || id))} <b>${n}</b>${x.miss || x.open ? ` (${[x.miss ? `${x.miss} bỏ lỡ` : "", x.open ? `${x.open} chưa nộp` : ""].filter(Boolean).join(", ")})` : ""}`).join(" · ");
}

// Nhắc qua Telegram ngay khi việc sắp tới hạn / vừa quá hạn mà chưa nộp ảnh (cùng lúc với thông báo đẩy)
export function jobDueMsg(store: string, soon: any[], over: any[], names: Map<string, string>, before: number) {
  if (!soon.length && !over.length) return null;
  const line = (j: any) => `• <b>${esc(short(names.get(j.staff_id) || j.staff_id))}</b>: ${esc(j.title)} (hạn ${when(j.due_at)})`;
  const L = [`⏰ <b>NHẮC CÔNG VIỆC</b> · ${esc(store)}`];
  if (soon.length) L.push("", `🕐 <b>Sắp tới hạn</b> (trong ${mins(before)}):`, ...soon.map(line));
  if (over.length) L.push("", `⚠️ <b>Quá hạn, chưa nộp ảnh</b> — nộp ngay để tránh bị trừ sao:`, ...over.map(line));
  L.push("", `Nộp ảnh: ${APP}#today`);
  return L.join("\n");
}

// D13b: thông báo đẩy trong ngày (push_log) + NV đã bật thông báo (push_subs)
export async function loadPush(date: string) {
  const [log, subs] = await Promise.all([
    rest(`push_log?select=staff_id,kind,sent,devices,delivered_at,clicked_at,closed_at&at=gte.${dayStart(date)}&at=lt.${dayStart(addDays(date, 1))}&limit=5000`),
    rest("push_subs?select=staff_id"),
  ]);
  return { log: log as any[], subs: new Set((subs as any[]).map((x) => x.staff_id).filter(Boolean)) };
}
const JOB_KINDS = new Set(["new", "soon", "near", "over", "nag", "shift", "manual"]);
// Dòng "📲 Thông báo": NV chưa bật thông báo · NV còn việc trễ / chưa nộp: số lần nhắc tới máy → bấm mở / gạt tắt · chưa mở xem việc
function pushLines(all: any[], names: Map<string, string>, nowIso: string, push: { log: any[]; subs: Set<string> }) {
  const nm = (id: string) => esc(short(names.get(id) || id));
  const everyone = [...new Set(all.flatMap((j) => j.staff_ids?.length ? j.staff_ids : [j.staff_id]))];
  const off = everyone.filter((id) => !push.subs.has(id));
  const bad = new Set<string>(), unseen = new Set<string>();
  for (const j of all) {
    const ids = j.staff_ids?.length ? j.staff_ids : [j.staff_id];
    if (isLate(j)) bad.add(j.staff_id);
    else if (j.status === "missed" || (j.status === "todo" && j.due_at < nowIso)) for (const id of ids) { bad.add(id); if (!(j.seen_ids || []).includes(id)) unseen.add(id); }
  }
  const L: string[] = [];
  if (off.length) L.push(`🔕 Chưa bật thông báo trên điện thoại: ${off.map(nm).join(", ")}`);
  const per = [...bad].filter((id) => push.subs.has(id)).map((id) => {
    const l = push.log.filter((x) => x.staff_id === id && JOB_KINDS.has(x.kind) && x.sent > 0);
    return { id, n: l.length, got: l.filter((x) => x.delivered_at).length, open: l.filter((x) => x.clicked_at).length, shut: l.filter((x) => x.closed_at && !x.clicked_at).length };
  }).filter((x) => x.n).sort((a, b) => b.n - a.n);
  if (per.length) L.push(`📲 Đã nhắc mà vẫn trễ / chưa nộp: ` + per.map((x) => `${nm(x.id)} ${x.n} nhắc (${x.got < x.n ? `${x.got} tới máy, ` : ""}${x.open} bấm mở${x.shut ? `, ${x.shut} gạt tắt` : ""})`).join(" · "));
  if (unseen.size) L.push(`👀 Chưa mở xem việc trễ: ${[...unseen].map(nm).join(", ")}`);
  return L;
}

export function jobDayMsg(store: string, date: string, jobs: any[], types: any[], names: Map<string, string>, push?: { log: any[]; subs: Set<string> }, combo: any[] = []) {
  const groups = byType(jobs, types);
  const all = groups.flatMap((g) => g.list);
  if (!all.length && !combo.length) return null;
  if (!all.length) return [`📋 <b>CÔNG VIỆC · ${dow(date)} ${dm(date)}</b>`, esc(store), "", ...comboTable(combo, names), "", `Xem ảnh từng NV: ${APP}#jobs`].join("\n");
  const nowIso = new Date().toISOString();
  const done = all.filter((j) => j.status === "done"), miss = all.filter((j) => j.status === "missed");
  const open = all.filter((j) => j.status === "todo"), over = open.filter((j) => j.due_at < nowIso);
  const L = [`📋 <b>CÔNG VIỆC · ${dow(date)} ${dm(date)}</b>`, esc(store), "",
    `Tổng <b>${all.length}</b> việc · ✅ <b>${done.length}</b> đã nộp${done.some(isLate) ? ` (${done.filter(isLate).length} trễ)` : ""} · ⏳ <b>${open.length}</b> chưa nộp${over.length ? ` (${over.length} quá hạn)` : ""}${miss.length ? ` · ❌ <b>${miss.length}</b> bỏ lỡ` : ""} · 📷 <b>${all.reduce((a, j) => a + nPhotos(j), 0)}</b> ảnh`];
  const lateLine = lateSummary(all, names, nowIso);
  if (lateLine) L.push(`⏰ <b>Trễ hôm nay</b>: ${lateLine}`);
  if (push) L.push(...pushLines(all, names, nowIso, push));
  if (combo.length) L.push("", ...comboTable(combo, names), "", "📌 <b>VIỆC RIÊNG</b>");   // D122
  for (const g of groups) {
    const d = g.list.filter((j) => j.status === "done");
    L.push("", `${g.icon} <b>${esc(g.name)}</b> · ${d.length}/${g.list.length} việc · 📷 ${g.list.reduce((a, j) => a + nPhotos(j), 0)}`);
    const per = new Map<string, { p: number; late: number; n: number }>();
    for (const j of d) { const x = per.get(j.staff_id) || { p: 0, late: 0, n: 0 }; x.p += nPhotos(j); x.n++; if (isLate(j)) x.late = Math.max(x.late, Number(j.late_min)); per.set(j.staff_id, x); }
    if (per.size) L.push("✅ " + [...per.entries()].map(([id, x]) => `${esc(short(names.get(id) || id))}${x.n > 1 ? ` ×${x.n}` : ""} ${x.p}📷${x.late ? ` ⏰trễ ${mins(x.late)}` : ""}`).join(" · "));
    for (const j of g.list.filter((x) => x.status === "todo")) L.push(`${j.due_at < nowIso ? "⚠️" : "⏳"} ${esc(who(j, names))}: ${esc(j.title)} (hạn ${vnHmDm(j.due_at).hm})`);
    for (const j of g.list.filter((x) => x.status === "missed")) L.push(`❌ ${esc(who(j, names))}: ${esc(j.title)} — bỏ lỡ`);
  }
  L.push("", `Xem ảnh từng NV: ${APP}#jobs`);
  return L.join("\n");
}

export function jobWeekMsg(store: string, from: string, to: string, jobs: any[], types: any[], names: Map<string, string>) {
  const groups = byType(jobs, types);
  const all = groups.flatMap((g) => g.list);
  if (!all.length) return null;
  const pct = (a: number, b: number) => b ? Math.round((a * 100) / b) : 0;
  const onTime = (l: any[]) => l.filter((j) => j.status === "done" && !Number(j.late_min)).length;
  const L = [`📋 <b>TỔNG KẾT CÔNG VIỆC TUẦN ${dm(from)} – ${dm(to)}</b>`, esc(store), "",
    `Tổng <b>${all.length}</b> việc · đúng hạn <b>${pct(onTime(all), all.length)}%</b> · trễ ${all.filter(isLate).length} · bỏ lỡ ${all.filter((j) => j.status === "missed").length} · 📷 ${all.reduce((a, j) => a + nPhotos(j), 0)} ảnh`];
  for (const g of groups) {
    L.push("", `${g.icon} <b>${esc(g.name)}</b> · ${g.list.length} việc · đúng hạn ${pct(onTime(g.list), g.list.length)}% · 📷 ${g.list.reduce((a, j) => a + nPhotos(j), 0)}`);
    const per = new Map<string, any[]>(); for (const j of g.list) per.set(j.staff_id, [...(per.get(j.staff_id) || []), j]);
    L.push("   " + [...per.entries()].sort((a, b) => pct(onTime(b[1]), b[1].length) - pct(onTime(a[1]), a[1].length)).map(([id, l]) => {
      const d = l.filter((j) => j.status === "done").length, late = l.filter(isLate).length, miss = l.filter((j) => j.status === "missed").length;
      return `${esc(short(names.get(id) || id))} ${d}/${l.length}${late ? ` (${late} trễ)` : ""}${miss ? ` (${miss} bỏ lỡ)` : ""}`;
    }).join(" · "));
  }
  const per = new Map<string, any[]>(); for (const j of all) per.set(j.staff_id, [...(per.get(j.staff_id) || []), j]);
  const rank = [...per.entries()].map(([id, l]) => ({ id, n: l.length, p: pct(onTime(l), l.length), bad: l.filter((j) => j.status !== "done" || isLate(j)).length }));
  const top = rank.filter((r) => r.p === 100 && r.n >= 2).map((r) => esc(short(names.get(r.id) || r.id)));
  const lateLine = lateSummary(all, names, new Date().toISOString());
  if (top.length) L.push("", `🏅 Đúng hạn 100%: ${top.join(", ")}`);
  if (lateLine) L.push(`${top.length ? "" : "\n"}⏰ <b>Số lần trễ trong tuần</b>: ${lateLine}`);
  L.push("", `Chi tiết: ${APP}#jobs`);
  return L.join("\n");
}

// Kỳ tuần: gửi CN → tuần đang kết thúc; ngày khác → tuần trước (T2–CN)
export function weekRange(date: string) {
  const w = new Date(date + "T00:00:00Z").getUTCDay();
  const to = w === 0 ? date : addDays(date, -w);
  return { from: addDays(to, -6), to };
}

// ---------- Định kỳ ----------
const idsIn = (ids: number[]) => `id=in.(${ids.join(",")})`;
async function mark(ids: number[], col: string) {
  for (let i = 0; i < ids.length; i += 150) await rest(`jobs?${idsIn(ids.slice(i, i + 150))}`, { method: "PATCH", body: JSON.stringify({ [col]: new Date().toISOString() }) });
}
function groupPush(list: any[], one: (j: any) => PushData, many: (l: any[]) => PushData, kind = "other") {
  const by = new Map<string, any[]>(); for (const j of list) by.set(j.staff_id, [...(by.get(j.staff_id) || []), j]);
  return [...by.entries()].map(([staff_id, l]) => ({ staff_id, data: { ...(l.length === 1 ? one(l[0]) : many(l)), kind, jobs: l.flatMap((j) => j.ids || [Number(j.id)]) } }));
}
// D126: việc mới có hạn trong 3 giờ tới là gấp → báo ngay, còn lại chờ tin ca kế tiếp
const URGENT_MS = 3 * 3600e3;
const when = (iso: string) => { const p = vnHmDm(iso), today = vnParts().date; return p.date === today ? p.hm : `${p.hm} ${dow(p.date)} ${dm(p.date)}`; };
// D115 nhắc thông minh: việc lặp lại mà NV đã tự nộp đúng hạn ≥ 3 lần trong 7 ngày qua, không lần nào trễ / bỏ lỡ → không cần nhắc trước hạn
export async function habitOk(list: any[], date: string, minOk = 3) {
  const out = new Set<number>(), rt = list.filter((j) => j.template_id);
  if (!rt.length) return out;
  const tpl = [...new Set(rt.map((j) => j.template_id))], sids = [...new Set(rt.map((j) => encodeURIComponent(j.staff_id)))];
  const hist: any[] = await rest(`jobs?select=staff_id,template_id,status,late_min,done_staff&excused=eq.false&template_id=in.(${tpl.join(",")})&staff_id=in.(${sids.join(",")})&due_at=gte.${dayStart(addDays(date, -7))}&due_at=lt.${dayStart(date)}&limit=3000`);
  const st = new Map<string, { ok: number; bad: number }>();
  for (const h of hist) {
    const k = h.staff_id + "|" + h.template_id, x = st.get(k) || { ok: 0, bad: 0 };
    if (h.status === "missed" || (h.status === "done" && Number(h.late_min) > 0 && (!h.done_staff || h.done_staff === h.staff_id))) x.bad++;
    else if (h.status === "done" && (!h.done_staff || h.done_staff === h.staff_id)) x.ok++;
    st.set(k, x);
  }
  for (const j of rt) { const x = st.get(j.staff_id + "|" + j.template_id); if (x && x.ok >= minOk && !x.bad) out.add(Number(j.id)); }
  return out;
}

// D170: 8h thứ 2 báo nhóm LINE bạn nào lấy giá trễ tuần trước. Lỗi thì lượt sau (5 phút) thử lại tới 9h
async function priceWeek(vn: { date: string; hm: string }) {
  if (dow(vn.date) !== "T2" || vn.hm < "08:00" || vn.hm >= "09:00") return "";
  if (((await rest(`notify_log?select=id&kind=eq.price-week&ok=eq.true&period=eq.${vn.date}&limit=1`)) as any[]).length) return "";
  const from = addDays(vn.date, -7), text = priceWeekText((await rpc("price_week", { p_from: from })) || [], from, addDays(vn.date, -1));
  const err = text ? await lineGroup(text) : "";
  await rest("notify_log", { method: "POST", body: JSON.stringify({ kind: err ? "price-week-error" : "price-week", period: err ? `${vn.date} ${vn.hm}` : vn.date, ok: !err, detail: (err || text || "không có việc lấy giá").slice(0, 500) }) }).catch(() => {});
  return err || "sent";
}

export async function jobMaintenance(cfg: Record<string, any>) {
  const out: Record<string, unknown> = {};
  try { out.missed = (await rpc("job_tick"))?.missed ?? 0; } catch (e) { out.tickError = String((e as Error).message); }
  // D13 việc lặp lại: 30 phút 1 lần đọc lại trang tính; mỗi lượt giao việc hôm nay theo lịch ca (thêm người mới vào ca, bỏ người đã đổi ca)
  try { const r = await rtAuto(cfg); if (r) out.rt = r; } catch (e) { out.rtError = String((e as Error).message).slice(0, 200); }
  // D126 cam kết hằng ngày: có thẻ BI mới → đề xuất số hôm nay; có số của ngày đã qua → tự chấm
  try { const p = await dayPlanTick(cfg); if (p) out.dayPlan = p; } catch (e) { out.dayPlanError = String((e as Error).message).slice(0, 200); }
  // Không nhắc sau RT_NAG_UNTIL (22:15) tới 06:00 — việc quá hạn để trễ hẹn
  const vn = vnParts(), quiet = vn.hm >= String(cfg.RT_NAG_UNTIL || "22:15") || vn.hm < "06:00";
  if (quiet) {
    out.quiet = true;
    // nhật ký thông báo giữ 60 ngày
    if (vn.hm.startsWith("03:0")) await rest(`push_log?at=lt.${encodeURIComponent(new Date(Date.now() - 60 * 864e5).toISOString())}`, { method: "DELETE" }).catch(() => {});
  }
  else try {
    const now = Date.now(), nowIso = new Date(now).toISOString();
    // D115 NHẮC GỌN (mặc định bật, tắt: NOTIFY_LEAN = false) — trước đó mỗi NV ~22 thông báo / ngày, chỉ ~10% được bấm mở:
    //  • việc lặp lại không báo "📌 việc mới" (tin 🕑 Vào ca đã liệt kê) · 1 lần nhắc trước hạn JOB_REMIND_LEAN_MIN (30) phút, bỏ nhắc "còn 5 phút"
    //  • NV đã quen làm đúng hạn việc lặp lại đó (≥ 3 lần / 7 ngày, không lần nào trễ / bỏ lỡ) → không nhắc trước hạn
    //  • quá hạn: báo 1 lần + nhắc lại đúng 1 lần (RT_NAG_EVERY_MIN sau) → Trợ lý báo QL (AGENT_ESC_MIN), không nhắc mỗi 15 phút cả ngày nữa
    const lean = cfg.NOTIFY_LEAN !== false;
    const before = lean ? Math.max(5, Number(cfg.JOB_REMIND_LEAN_MIN ?? 30) || 30) : Math.max(5, Number(cfg.JOB_REMIND_BEFORE_MIN ?? 60) || 60);
    const sel = "jobs?select=id,staff_id,title,due_at,template_id,group_key,overdue_at,nag_at,combo,checklist&status=eq.todo";
    const notNhac = (l: any[]) => l.filter((j) => j.combo?.k !== "nhac");   // D122 việc nhắc (đăng ký vệ sinh) chỉ nhắc trong tin 🕑 Vào ca
    const fresh: any[] = notNhac(await rest(`${sel}&pushed_at=is.null&created_at=gte.${encodeURIComponent(new Date(now - 2 * 864e5).toISOString())}&order=due_at&limit=300`));
    const soonAt = new Date(now + before * 60000).toISOString();
    const soon: any[] = notNhac(await rest(`${sel}&reminded_at=is.null&due_at=gt.${encodeURIComponent(nowIso)}&due_at=lte.${encodeURIComponent(soonAt)}&order=due_at&limit=300`))
      .filter((j: any) => !fresh.some((f) => f.id === j.id));
    const over: any[] = notNhac(await rest(`${sel}&info=eq.false&overdue_at=is.null&due_at=lte.${encodeURIComponent(nowIso)}&due_at=gte.${encodeURIComponent(new Date(now - 864e5).toISOString())}&order=due_at&limit=300`));
    // việc lặp lại mới giao mà đã sát hạn (vd. NV vừa thêm vào ca) → không báo "việc mới" nhưng vẫn nhắc "sắp tới hạn"
    const soonAll = lean ? [...soon, ...fresh.filter((j) => j.template_id && j.due_at <= soonAt && Date.parse(j.due_at) > now)] : soon;
    const habit = lean ? await habitOk(soonAll, vn.date).catch(() => new Set<number>()) : new Set<number>();
    // D122: thẻ gộp → mỗi mốc hạn 1 tin / NV ("🌙 Cuối ca (5 mục)"), không báo từng dòng
    const freshPush = cardify(lean ? fresh.filter((j) => !j.template_id) : fresh), soonPush = cardify(soonAll.filter((j) => !isPrice(j)).filter((j) => !habit.has(Number(j.id)) || j.combo));
    if (lean) out.lean = { skipNew: fresh.length - freshPush.length, skipSoon: soonAll.length - soonPush.length };
    const msgs = [
      ...groupPush(freshPush, (j) => ({ title: "📌 Việc mới: " + j.title, body: `Hạn ${when(j.due_at)} · bấm để xem và nộp ảnh`, url: APP + "#today", tag: "job-" + j.id }),
        (l) => ({ title: `📌 Bạn có ${l.length} việc mới`, body: l.slice(0, 4).map((j) => `• ${j.title} (hạn ${when(j.due_at)})`).join("\n"), url: APP + "#today", tag: "jobs-new" }), "new").map((m) => ({ ...m, data: { ...m.data, now: freshPush.some((j) => j.staff_id === m.staff_id && Date.parse(j.due_at) <= now + URGENT_MS) } })),
      ...groupPush(soonPush, (j) => ({ title: "⏰ Sắp tới hạn: " + j.title, body: `Hạn ${when(j.due_at)} · nộp ảnh trên tool`, url: APP + "#today", tag: "job-" + j.id }),
        (l) => ({ title: `⏰ ${l.length} việc sắp tới hạn`, body: l.slice(0, 4).map((j) => `• ${j.title} (hạn ${when(j.due_at)})`).join("\n"), url: APP + "#today", tag: "jobs-soon" }), "soon"),
      ...groupPush(cardify(over.filter((j) => !isPrice(j))), (j) => ({ title: "⚠️ Quá hạn: " + j.title, body: `Hạn ${when(j.due_at)} · ${j.template_id ? "nộp ngay (trễ được ghi nhận)" : "nộp ngay để tránh bị trừ sao"}`, url: APP + "#today", tag: "job-" + j.id }),
        (l) => ({ title: `⚠️ ${l.length} việc quá hạn`, body: l.slice(0, 4).map((j) => `• ${j.title}`).join("\n"), url: APP + "#today", tag: "jobs-over" }), "over"),
    ];
    // D13: còn 5 phút → nhắc lại; quá hạn → cứ 15 phút nhắc 1 lần (chỉ việc hạn trong hôm nay) · D115 nhắc gọn: bỏ "còn 5 phút", quá hạn chỉ nhắc lại 1 lần
    const soonMin = Math.max(1, Number(cfg.RT_REMIND_SOON_MIN ?? 5) || 5), every = Math.max(5, Number(cfg.RT_NAG_EVERY_MIN ?? 15) || 15);
    const near: any[] = lean ? [] : await rest(`${sel}&remind5_at=is.null&due_at=gt.${encodeURIComponent(nowIso)}&due_at=lte.${encodeURIComponent(new Date(now + soonMin * 60000).toISOString())}&order=due_at&limit=300`);
    const nag = ((await rest(`${sel}&info=eq.false&overdue_at=not.is.null${lean ? "&nag_at=is.null" : ""}&due_at=lt.${encodeURIComponent(nowIso)}&due_at=gte.${dayStart(vn.date)}&order=due_at&limit=500`)) as any[])
      .filter((j) => !j.combo && !isPrice(j) && !over.some((o) => o.id === j.id) && Date.parse(j.nag_at || j.overdue_at) <= now - every * 60000);   // D122 thẻ gộp: quá hạn báo 1 lần, không nhắc lại
    msgs.push(
      ...groupPush(near, (j) => ({ title: `⏰ Còn ${soonMin} phút: ${j.title}`, body: `Hạn ${when(j.due_at)} · nộp ảnh ngay trên tool`, url: APP + "#today", tag: "job-" + j.id }),
        (l) => ({ title: `⏰ ${l.length} việc còn ${soonMin} phút`, body: l.slice(0, 4).map((j) => `• ${j.title} (hạn ${when(j.due_at)})`).join("\n"), url: APP + "#today", tag: "jobs-near" }), "near"),
      ...groupPush(nag, (j) => ({ title: `⚠️ Quá hạn ${mins(Math.floor((now - Date.parse(j.due_at)) / 60000))}: ${j.title}`, body: `Hạn ${when(j.due_at)} · nộp ngay`, url: APP + "#today", tag: "job-" + j.id }),
        (l) => ({ title: `⚠️ Còn ${l.length} việc quá hạn chưa nộp`, body: l.slice(0, 4).map((j) => `• ${j.title} (hạn ${when(j.due_at)})`).join("\n"), url: APP + "#today", tag: "jobs-nag" }), "nag"),
    );
    // D170 Lấy giá trước 9h: 8:00, 8:30, 8:45, rồi 15 phút 1 lần tới khi nộp (nag_at = lần nhắc gần nhất), kể cả bạn chưa vào ca
    const price = ((await rest(`${sel}&template_id=not.is.null&title=ilike.${encodeURIComponent("lấy giá *")}&excused=not.is.true&due_at=gte.${dayStart(addDays(vn.date, -7))}&due_at=lte.${encodeURIComponent(new Date(now + 60 * 60000).toISOString())}&order=due_at&limit=100`)) as any[])
      .filter((j) => isPrice(j) && vn.hm >= "07:30" && priceDue(now, Date.parse(j.due_at), j.nag_at ? Date.parse(j.nag_at) : null, vnHmDm(j.due_at).date === vn.date));
    msgs.push(...price.map((j) => { const p = Math.floor((now - Date.parse(j.due_at)) / 60000); return { staff_id: j.staff_id, data: { title: p < 0 ? `⏰ Còn ${-p} phút: ${j.title}` : `⚠️ Quá hạn ${mins(p)}: ${j.title}`, body: "Gửi giá lên nhóm Zalo Săn Sale rồi nộp ảnh chụp màn hình", url: APP + "#today", tag: "job-" + j.id, kind: p < 0 ? "soon" : "nag", jobs: [Number(j.id)], now: true } as PushData }; }));
    try { msgs.push(...(await enTick())); } catch (e) { out.enError = String((e as Error).message).slice(0, 120); }   // D139, trước tin ca để tin ca có bài hôm nay
    // D126: 3 tin mỗi ca (đầu, giữa, cuối) thay tin 🕑 Vào ca; NOTIFY_3 = false → về tin cũ
    try { msgs.push(...(cfg.NOTIFY_3 === false ? await shiftStartNudges(vn) : await shiftDigests(vn, cardify))); } catch (e) { out.nudgeError = String((e as Error).message).slice(0, 120); }
    try { msgs.push(...(await commitLate())); } catch (e) { out.commitLateError = String((e as Error).message).slice(0, 120); }   // D131
    // D23 việc thông báo (họp, học…): nhắc trước giờ diễn ra 60 và 15 phút — cả người đã bấm Đã nhận
    try {
      const evSel = "jobs?select=id,staff_id,title,event_at&info=eq.true&event_at=not.is.null&status=neq.missed";
      const ev60: any[] = await rest(`${evSel}&ev60_at=is.null&event_at=gt.${encodeURIComponent(new Date(now + 15 * 60000).toISOString())}&event_at=lte.${encodeURIComponent(new Date(now + 60 * 60000).toISOString())}&limit=300`);
      const ev15: any[] = await rest(`${evSel}&ev15_at=is.null&event_at=gt.${encodeURIComponent(nowIso)}&event_at=lte.${encodeURIComponent(new Date(now + 15 * 60000).toISOString())}&limit=300`);
      const evMsg = (j: any) => ({ staff_id: j.staff_id, data: { title: `📅 Còn ${Math.max(1, Math.round((Date.parse(j.event_at) - now) / 60000))} phút: ${j.title}`, body: `Diễn ra lúc ${when(j.event_at)} — chuẩn bị tham gia`, url: APP + "#today", tag: "ev-" + j.id, kind: "event", jobs: [Number(j.id)] } as PushData });
      msgs.push(...ev60.map(evMsg), ...ev15.map(evMsg));
      if (ev60.length) await mark(ev60.map((j) => j.id), "ev60_at");
      if (ev15.length) await mark(ev15.map((j) => j.id), "ev15_at");
    } catch (e) { out.eventError = String((e as Error).message).slice(0, 120); }
    if (msgs.length) out.push = await pushMany(msgs);
    const soonFresh = fresh.filter((j) => j.due_at <= soonAt).map((j) => j.id);
    if (fresh.length) await mark(fresh.map((j) => j.id), "pushed_at");
    if (soon.length || soonFresh.length) await mark([...soon.map((j) => j.id), ...soonFresh], "reminded_at");
    if (over.length) await mark(over.map((j) => j.id), "overdue_at");
    if (near.length) await mark(near.map((j) => j.id), "remind5_at");
    if (nag.length) await mark(nag.map((j) => j.id), "nag_at");
    if (price.length) await mark(price.map((j) => j.id), "nag_at");
    // cho tick gửi Telegram "Nhắc công việc" (mục jobdue) — việc lặp lại chỉ nhắc bằng thông báo đẩy (chủ quản chọn)
    const manual = (l: any[]) => l.filter((j) => !j.template_id && !j.combo);
    // D122 thẻ gộp: Telegram chỉ báo thẻ quá hạn ≥ 30 phút (mỗi thẻ 1 lần, đánh dấu nag_at)
    const cbLate: any[] = await rest(`${sel}&combo=not.is.null&nag_at=is.null&due_at=lte.${encodeURIComponent(new Date(now - 30 * 60000).toISOString())}&due_at=gte.${dayStart(vn.date)}&order=due_at&limit=500`).catch(() => []);
    const cbOver = cardify(notNhac(cbLate));
    if (cbLate.length) await mark(cbLate.map((j) => j.id), "nag_at");
    Object.defineProperty(out, "due", { value: { soon: manual([...soon, ...fresh.filter((j) => j.due_at <= soonAt)]), over: [...manual(over), ...cbOver], before }, enumerable: false });
  } catch (e) { out.pushError = String((e as Error).message); }
  try { const w = await priceWeek(vn); if (w) out.priceWeek = w; } catch (e) { out.priceWeekError = String((e as Error).message).slice(0, 120); }
  try { const s = await shiftAuto(cfg); if (s) out.shift = s; } catch (e) { out.shiftError = String((e as Error).message); }
  try { const b = await biAuto(); if (b) out.bi = { read: b.read, errors: b.errors, remaining: b.remaining }; } catch (e) { out.biError = String((e as Error).message); }
  // D14 Trợ lý vận hành: báo lên trên, đối soát hết ca, canh lỗi, hộp duyệt theo khung giờ
  try { const a = await agentTick(cfg, { rtError: out.rtError as string | undefined }); if (a) { out.agent = a; Object.defineProperty(out, "agentText", { value: { digest: (a as any).digestText, alert: (a as any).alertText }, enumerable: false }); } } catch (e) { out.agentError = String((e as Error).message).slice(0, 160); }
  // D30 🏆 Trợ Lý top 1: từ TOP1_TIME (22:00) mỗi lượt soạn + gửi tối đa TOP1_BATCH NV; xong hết → bản tổng hợp cho QL / Admin
  try { const t = await top1Auto(cfg); if (t) out.top1 = t; } catch (e) { out.top1Error = String((e as Error).message).slice(0, 160); }
  // D39 📬 báo nhận việc cho người giao · việc lặp lại tới giờ mà không ai nhận
  try { const r = await receiptAuto(); if (r) out.receipt = r; } catch (e) { out.receiptError = String((e as Error).message).slice(0, 160); }
  try { const z = await rtZeroAlert(); if (z) out.rtZero = z; } catch (e) { out.rtZeroError = String((e as Error).message).slice(0, 160); }
  // D106 ảnh dự phòng Supabase → Drive + báo khi kho dự phòng ≥ 500 MB
  try { const s = await sbBack(cfg); if (s) out.sbBack = s; } catch (e) { out.sbBackError = String((e as Error).message).slice(0, 160); }
  return out;
}

async function top1Auto(cfg: Record<string, any>) {
  if (cfg.TOP1_ON === false) return null;
  const vn = vnParts(), at = String(cfg.TOP1_TIME || "22:00");
  if (vn.hm < at || vn.hm > "23:45") return null;
  const r = await top1Run({ d: vn.date, limit: Number(cfg.TOP1_BATCH) || 5, at });
  if (r.left === 0 && cfg.TOP1_DIGEST !== vn.date) {
    await rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "TOP1_DIGEST", value: vn.date, updated_by: "tu-dong", updated_at: new Date().toISOString() }) });
    const dg = await top1Digest(vn.date);
    if (dg) {
      const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
      await pushMany([...new Set(mgr.map((m) => m.staff_id))].map((sid) => ({ staff_id: sid, data: { title: "🏆 Trợ Lý top 1 · tổng hợp đội", body: dg.short, url: APP + "#top1", tag: "top1-dg-" + vn.date, kind: "manual" } as PushData }))).catch(() => {});
      const chats = (Array.isArray(cfg.ADV_PRIVATE_CHAT_IDS) ? cfg.ADV_PRIVATE_CHAT_IDS : []).map(String).filter(Boolean);
      if (chats.length) await tgPlain(chats, dg.text).catch(() => {});
      return { ...r, digest: true };
    }
  }
  return r.done ? r : null;
}

// D13: phút 0–4 và 30–34 đọc lại trang tính việc lặp lại (Apps Script bản 4); mọi lượt giao việc hôm nay theo lịch ca
async function rtAuto(cfg: Record<string, any>) {
  const vn = vnParts(), m = Number(vn.hm.slice(3)) % 30;
  if (m < 5 && cfg.RT_SHEET_ID && (await driveReady()) && (await driveVersion()) >= 4) {
    const r = await rtSync("tu-dong");
    let err = null; try { err = await rtErrAlert(r.errList || [], (r as any).fixList || []); } catch { /* bỏ qua */ }   // D39 dòng lỗi → báo Admin ngay
    return { sync: r.rows, new: r.new, removed: r.removed, ...(err ? { errAlert: err } : {}) };
  }
  const tpl: any[] = await rest("job_templates?select=id&active=eq.true&limit=1");
  if (!tpl.length) return null;
  const g = await rpc("rt_generate", { p_date: vn.date });
  return g?.new || g?.removed ? { new: g.new, removed: g.removed } : null;
}

// D13: lúc vào ca (15 phút trước → 15 phút sau giờ bắt đầu ca đầu tiên) báo tổng quan việc hôm nay — mỗi NV mỗi ngày 1 lần
const toMin = (hm: string) => { const m = String(hm || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
async function shiftStartNudges(vn: { date: string; hm: string }) {
  const slots: string[] = ((await rest("settings?select=value&key=eq.SHIFT_SLOTS"))[0]?.value || []).map(String);
  const shifts: any[] = await rest(`shifts?select=staff_id,slots&d=eq.${vn.date}`);
  const now = toMin(vn.hm);
  // D51: PG vào ca theo giờ đăng ký (pg_schedule), không theo khung ca All In One
  const pg: any[] = await rest(`pg_schedule?select=staff_id,off,ranges&d=eq.${vn.date}`).catch(() => []);
  const pgStart = new Map(pg.map((p) => [String(p.staff_id), p.off || !(p.ranges || []).length ? -1 : Math.min(...(p.ranges as string[][]).map((r) => toMin(r[0])))]));
  const startOf = (x: any) => pgStart.has(String(x.staff_id)) ? pgStart.get(String(x.staff_id))! : toMin(String(slots[Math.min(...x.slots) - 1] || "").split("-")[0]);
  const starting = shifts.filter((x) => (x.slots || []).length).filter((x) => { const st = startOf(x); return st >= 0 && now >= st - 15 && now < st + 15; });
  if (!starting.length) return [];
  const ids = starting.map((x) => encodeURIComponent(x.staff_id)).join(",");
  const sent = new Set(((await rest(`job_nudges?select=staff_id&d=eq.${vn.date}&kind=eq.shift&staff_id=in.(${ids})`)) as any[]).map((x) => x.staff_id));
  const todo = starting.filter((x) => !sent.has(x.staff_id));
  if (!todo.length) return [];
  const jobs: any[] = await rest(`jobs?select=id,staff_id,title,due_at,combo,checklist&status=eq.todo&staff_id=in.(${todo.map((x) => encodeURIComponent(x.staff_id)).join(",")})&due_at=gte.${dayStart(vn.date)}&due_at=lt.${dayStart(addDays(vn.date, 1))}&order=due_at&limit=1000`);
  await rest("job_nudges?on_conflict=staff_id,d,kind", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(todo.map((x) => ({ staff_id: x.staff_id, d: vn.date, kind: "shift" }))) });
  // D122: 1 tin liệt kê các thẻ của ca (🌅 Đầu ca · 📣 Truyền thông · 🌙 Cuối ca…) + việc riêng + nhắc đăng ký vệ sinh nếu còn thiếu
  return todo.map((x) => ({ x, raw: jobs.filter((j) => j.staff_id === x.staff_id) })).filter(({ raw }) => raw.length)
    .map(({ x, raw }) => {
      const nhac = raw.filter((j) => j.combo?.k === "nhac"), l = cardify(raw.filter((j) => j.combo?.k !== "nhac"));
      const cards = l.filter((j) => j.card), rest = l.filter((j) => !j.card);
      const body = [...cards.map((c) => `• ${c.title.replace(/ \(.*/, "")} hạn ${when(c.due_at)}: ${c.lines.slice(0, 3).join(", ")}${c.lines.length > 3 ? "…" : ""}`),
        ...rest.slice(0, 4).map((j) => `• ${j.title} (hạn ${when(j.due_at)})`), ...nhac.slice(0, 2).map((j) => `🧹 Nhớ: ${j.title.replace(/^🧹\s*/, "")}`)];
      return { staff_id: x.staff_id, data: { title: cards.length ? `🕑 Vào ca: ${cards.length} thẻ việc${rest.length ? ` + ${rest.length} việc riêng` : ""}` : `🕑 Vào ca: bạn có ${l.length} việc hôm nay`, body: body.slice(0, 8).join("\n"),
        url: APP + "#today", tag: "shift-start", kind: "shift", jobs: raw.map((j) => Number(j.id)) } as PushData };
    });
}

// B16: mỗi lượt (5 phút) từ 06:00 đến 22:59 xem thư mục "00 - Nhập doanh thu và thi đua", có ảnh mới thì đọc (D133: 4 ảnh cùng lúc, mỗi lượt ≤ 10 ảnh + mọi ảnh Antigravity đã đọc sẵn)
//   → 13 ảnh đọc xong trong khoảng 2 lượt
async function biAuto() {
  const h = Number(vnParts().hm.slice(0, 2));
  if (h < 6 || h >= 23) return null;
  if (!(await driveReady()) || (await driveVersion()) < 3) return null;
  const r = await biSync("tu-dong", 10, [], 45000);   // ≤ 45 giây bắt đầu ảnh mới, xong trước giây 105 (còn chỗ cho Telegram trong 150 giây)
  return r.read || r.errors ? r : null;
}

// D117: tự nạp file lịch ca chỉ sáng các ngày SHIFT_AUTO_DAYS (mặc định T6, T7, CN = [5,6,0]) từ 06:00 tới SHIFT_AUTO_BEFORE (09:00),
// mỗi 30 phút 1 lần (phút 0–4, 30–34); ngày khác QL bấm 📥 ở 🗓️ Ca làm việc → 🗓️ Lịch ca. File đè lịch ca các ngày trong file.
// Sau khi nạp: file có tuần đã qua → chuyển vào thư mục con SHIFT_OLD_DIR ("Tuần cũ") (Apps Script bản 7).
export function shiftAutoWindow(cfg: Record<string, any>, p: { date: string; hm: string }) {
  const days = Array.isArray(cfg.SHIFT_AUTO_DAYS) ? cfg.SHIFT_AUTO_DAYS.map(Number) : [5, 6, 0];
  const dow = new Date(p.date + "T00:00:00Z").getUTCDay(), before = String(cfg.SHIFT_AUTO_BEFORE || "09:00");
  return days.includes(dow) && p.hm >= "06:00" && p.hm < before && Number(p.hm.slice(3)) % 30 < 5;
}
async function shiftAuto(cfg: Record<string, any>, force = false) {
  const p = vnParts();
  if (!force && !shiftAutoWindow(cfg, p)) return null;
  if (!(await driveReady())) return null;
  const ver = await driveVersion();
  if (ver < 2) return null;   // Apps Script bản 1 chưa có "latest"
  const last = cfg.SHIFT_LAST && typeof cfg.SHIFT_LAST === "object" ? cfg.SHIFT_LAST : {};
  const path = Array.isArray(cfg.SHIFT_DRIVE_PATH) ? cfg.SHIFT_DRIVE_PATH.map(String) : ["Tool Báo Cáo", "02 - Lịch ca làm việc"];
  if (ver >= 3) return await shiftAll(cfg, path, ver);   // bản 3: đọc MỌI file mới / vừa sửa (TGDĐ, Topzone… mỗi bên 1 file)
  const r = await drive({ action: "latest", path, since: last.updated || "", since_id: last.file_id || "" });
  if (!r.version || !r.file || !r.data) return null;
  return await importShiftFile(r.file, r.data, "tu-dong");
}
// Mọi file Excel / CSV trong thư mục lịch ca sửa trong 21 ngày gần đây mà chưa đọc (hoặc đã sửa từ lần đọc trước) → đọc lần lượt (≤ 3 file / lượt).
// Nhớ file đã đọc ở cài đặt SHIFT_SEEN {file_id: updated}, ngày cuối của từng file ở SHIFT_FILE_TO {file_id: yyyy-mm-dd}.
async function shiftAll(cfg: Record<string, any>, path: string[], ver = 3) {
  const l = await drive({ action: "list", path });
  const files = ((l.files || []) as any[]).filter((f) => /\.(xlsx|xls|csv)$/i.test(f.name));
  const since = new Date(Date.now() - 21 * 864e5).toISOString();
  const seen: Record<string, string> = cfg.SHIFT_SEEN && typeof cfg.SHIFT_SEEN === "object" ? { ...cfg.SHIFT_SEEN } : {};
  const to: Record<string, string> = cfg.SHIFT_FILE_TO && typeof cfg.SHIFT_FILE_TO === "object" ? { ...cfg.SHIFT_FILE_TO } : {};
  const todo = files.filter((f) => f.updated >= since && seen[f.id] !== f.updated).sort((a, b) => (a.updated < b.updated ? -1 : 1)).slice(0, 3);
  const done: any[] = [], list: any[] = [];
  for (const f of todo) {
    try {
      const g = await drive({ action: "get", id: f.id, path });
      const r: any = await importShiftFile({ id: f.id, name: f.name, updated: f.updated }, g.data, "tu-dong");
      if (r.to) to[f.id] = r.to;
      done.push({ file: r.file, n: r.n, unmatched: r.unmatched, conflicts: r.conflicts }); list.push(...(r.list || []));
    } catch (e) { done.push({ file: f.name, error: String((e as Error).message).slice(0, 200) }); }
    seen[f.id] = f.updated;   // lỗi cũng đánh dấu để không đọc lại mãi — sửa file thì đọc lại
  }
  // D117 file tuần cũ → thư mục con "Tuần cũ" (ngày cuối < thứ 2 tuần này; không rõ ngày thì file sửa > 14 ngày trước)
  let archived = 0;
  if (ver >= 7) {
    const dir = String(cfg.SHIFT_OLD_DIR || "Tuần cũ"), today = vnParts().date, dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
    const mon = new Date(Date.parse(today + "T00:00:00Z") - dow * 864e5).toISOString().slice(0, 10), old14 = new Date(Date.now() - 14 * 864e5).toISOString();
    const isOld = (f: any) => (to[f.id] ? to[f.id] < mon : f.updated < old14);
    for (const f of files.filter(isOld).slice(0, 5)) {
      try { await drive({ action: "move", id: f.id, path, to: [...path, dir] }); archived++; delete to[f.id]; delete seen[f.id]; } catch { /* để lượt sau */ }
    }
  }
  if (!todo.length && !archived) return null;
  const left = new Set(files.map((f) => f.id));
  for (const k of Object.keys(seen)) if (!left.has(k)) delete seen[k];   // file đã xoá / đã chuyển
  for (const k of Object.keys(to)) if (!left.has(k)) delete to[k];
  const put = (key: string, value: unknown) => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key, value, updated_by: "tu-dong" }) });
  await put("SHIFT_SEEN", seen); await put("SHIFT_FILE_TO", to);
  const out = { files: done, conflicts: list.length, file: done.map((x) => x.file).join(", "), ...(archived ? { archived } : {}) };
  Object.defineProperty(out, "list", { value: list, enumerable: false });
  return out;
}

export async function importShiftFile(file: { id: string; name: string; updated: string }, b64: string, actor: string) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const wb = XLSX.read(bytes, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" }) as unknown[][];
  const sch = parseShiftAoa(aoa, vnParts().date);
  if (!sch.ok) throw new Error("File lịch ca " + file.name + ": " + sch.msg);
  const staff = await rest("staff?select=id,name&hidden=eq.false");
  const { rows, unmatched } = matchStaff(sch.people, staff);
  if (!rows.length) throw new Error("File lịch ca " + file.name + ": không khớp được nhân viên nào.");
  const res = await rpc("_shift_save", { p_rows: rows, p_source: file.name, p_actor: actor, p_file: { id: file.id, updated: file.updated, unmatched: unmatched.length } });
  const conf: any[] = Array.isArray(res?.conflicts) ? res.conflicts : [];
  if (conf.length) {   // D12d: xếp ca trùng lịch bận / OFF → báo QL ngay trên điện thoại (Telegram gửi ở tick)
    try {
      const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
      await pushMany(mgr.map((x) => ({ staff_id: x.staff_id, data: { title: `⚠️ Lịch ca trùng lịch bận: ${conf.length} chỗ`, body: conf.slice(0, 4).map((c) => `• ${dm(c.d)} ${short(c.name)}: ${c.kind === "off" ? "OFF" : "bận"} nhưng có ca`).join("\n"), url: APP + "#lichca", tag: "shift-conflict" } })));
    } catch { /* không có máy nào bật thông báo */ }
  }
  const out = { file: file.name, n: res?.n ?? rows.length, unmatched: unmatched.length, conflicts: conf.length, to: sch.days[sch.days.length - 1] || "" };
  Object.defineProperty(out, "list", { value: conf, enumerable: false });   // cho tin Telegram, không đưa tên ra kết quả trả về
  return out;
}

// Tin Telegram: các chỗ xếp ca trùng lịch bận / OFF NV đã đăng ký
export function shiftConflictMsg(store: string, file: string, list: any[], slots: string[]) {
  if (!list.length) return null;
  const rng = (x: number[]) => { const s = [...x].sort((a, b) => a - b), g: number[][] = []; for (const v of s) { const l = g[g.length - 1]; if (l && v === l[1] + 1) l[1] = v; else g.push([v, v]); } return g.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", "); };
  const time = (x: number[]) => { const s = [...x].sort((a, b) => a - b), t1 = String(slots[s[0] - 1] || "").split("-")[0], t2 = String(slots[s[s.length - 1] - 1] || "").split("-")[1]; return t1 && t2 ? ` (${t1}–${t2})` : ""; };
  const L = [`⚠️ <b>LỊCH CA TRÙNG LỊCH BẬN / OFF</b> · ${esc(store)}`, `File: ${esc(file)} · ${list.length} chỗ cần xem lại`, ""];
  for (const c of list) {
    const what = c.kind === "off" ? "đăng ký <b>OFF</b>" : c.kind === "ban" ? `bận <b>Ca ${rng(c.busy)}</b>` : "bận (chưa ghi ca)";
    L.push(`• ${dow(c.d)} ${dm(c.d)} · <b>${esc(short(c.name))}</b>: ${what} nhưng xếp Ca ${rng(c.slots)}${time(c.slots)}${c.kind === "ban" ? ` → trùng Ca ${rng(c.overlap)}` : ""}`);
  }
  L.push("", `Sửa ở 🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca rồi bấm 🚀 chạy lại lên HRM. Xem: ${APP}#lichca`);
  return L.join("\n");
}
