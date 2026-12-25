// D48 ⭐ Bot sao (advisor cron 10 phút / lần, không dùng AI):
//  A. 🔥 Thưởng nóng: quét báo cáo hôm nay (+ hôm qua) — môn TARGET THẤP NV bán trong 1 ngày ≥ 30% target tháng siêu thị
//     → tạo đề xuất (SQL _hot_scan: 30% → 600 · 40% → 800 · ≥ 50% → 1000⭐, trần HOT_MAX) → nhắn Telegram + thông báo QL NGAY để duyệt.
//     Luật cũ "> x lần target ngày" (X8) tạm dừng: HOT_DAY_RULE = false.
//  B. ⭐ Sao trong ngày (STARBOT_HM, mặc định 22:30): từng NV kiếm / bị trừ bao nhiêu sao, môn nào trừ nhiều
//     + gợi ý phân bổ sao cho môn thi đua quan trọng (môn trọng tâm tháng PUSH_FOCUS, Tập trung, Target thấp) theo tiến độ % siêu thị so với ngày trong tháng.
//  Tên NV chỉ nằm trong tin gửi QL / 📥 Duyệt (không in ra log công khai).
import { rest, rpc, vnParts, addDays } from "./common.ts";
import { pushMany } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";
import { dmS, planText, staffNote, starCfg, starOn, starTrial } from "./star-lib.js";   // D159

const APP = "https://dohung712.github.io/baocao/v2/";
const fmt = (n: number) => Math.round(n).toLocaleString("vi-VN");
const sgn = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const norm = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const isTest = (id: string, name = "") => /^test/i.test(String(id || "")) || /^test/i.test(String(name || ""));

async function saveSet(key: string, value: unknown) {
  await rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ key, value }]) });
}
async function mgrIds() {
  const mem: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
  return [...new Set(mem.map((m) => String(m.staff_id)))];
}
async function staffMap() {
  const s: any[] = await rest("staff?select=id,name,dept");
  return new Map(s.map((x) => [String(x.id), x]));
}
const who = (m: Map<string, any>, id: string) => { const s = m.get(String(id)); return `${s?.name || id} (${id}${s?.dept ? " · " + s.dept : ""})`; };

// ---------- A. thưởng nóng ----------
export async function hotAlert(cfg: Record<string, any>) {
  const vn = vnParts();
  let made = 0;
  for (const d of [vn.date, addDays(vn.date, -1)]) made += Number(await rpc("_hot_scan", { p_date: d }).catch(() => 0)) || 0;
  const rows: any[] = await rest(`hot_bonuses?select=id,staff_id,report_date,item_name,actual,store_target,reason,stars&status=eq.${encodeURIComponent("Chờ duyệt")}&notified_at=is.null&order=id&limit=40`);
  if (!rows.length) return made ? { made } : null;
  const sm = await staffMap();
  const list = rows.filter((r) => !isTest(r.staff_id, sm.get(String(r.staff_id))?.name));
  if (list.length) {
    const tiers: number[][] = Array.isArray(cfg.HOT_TIERS) ? cfg.HOT_TIERS : [[30, 600], [40, 800], [50, 1000]];
    const lines = list.map((r) => `• ${who(sm, r.staff_id)} — ${r.item_name} ngày ${dm(r.report_date)}: ${r.reason} → đề xuất ${fmt(r.stars)}⭐`);
    const text = `🔥 THƯỞNG NÓNG — CẦN QL DUYỆT (${list.length})\n${lines.join("\n")}\n\nLuật: môn target thấp, NV bán trong 1 ngày đạt ${tiers.map((t) => `${t[0]}% → ${fmt(t[1])}⭐`).join(" · ")} target tháng siêu thị (tối đa ${fmt(Number(cfg.HOT_MAX ?? 1000))}⭐).\nDuyệt / sửa số sao: ${APP}#duyet`;
    await tgAdmins(text).catch(() => 0);
    const mg = await mgrIds();
    if (mg.length) await pushMany(mg.map((sid) => ({ staff_id: sid, data: { title: `🔥 ${list.length} thưởng nóng chờ duyệt`, body: lines.slice(0, 4).join("\n").replace(/• /g, ""), url: APP + "#duyet", tag: "hot-bonus", kind: "manual" } }))).catch(() => {});
  }
  await rest(`hot_bonuses?id=in.(${rows.map((r) => r.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  return { made, alerted: list.length };
}

// ---------- B. sao trong ngày + gợi ý phân bổ ----------
export async function starDay(cfg: Record<string, any>, date: string, send = true) {
  const sm = await staffMap();
  const [dr, adj]: any[][] = await Promise.all([
    rest(`daily_results?select=staff_id,item_name,actual,star_change,status&report_date=eq.${date}&limit=5000`),
    rest(`star_adjustments?select=staff_id,delta,kind,reason&created_at=gte.${encodeURIComponent(date + "T00:00:00+07:00")}&created_at=lt.${encodeURIComponent(addDays(date, 1) + "T00:00:00+07:00")}&kind=neq.reset&limit=2000`),
  ]);
  const per = new Map<string, { plus: number; minus: number; adj: number; bad: Map<string, number> }>();
  const get = (id: string) => { let x = per.get(id); if (!x) { x = { plus: 0, minus: 0, adj: 0, bad: new Map() }; per.set(id, x); } return x; };
  const itemPlus = new Map<string, number>(), itemMinus = new Map<string, { s: number; n: number }>();
  for (const r of dr) {
    if (isTest(r.staff_id, sm.get(String(r.staff_id))?.name)) continue;
    const v = Number(r.star_change) || 0, x = get(String(r.staff_id));
    if (v > 0) { x.plus += v; itemPlus.set(r.item_name, (itemPlus.get(r.item_name) || 0) + v); }
    if (v < 0) { x.minus += v; x.bad.set(r.item_name, (x.bad.get(r.item_name) || 0) + v); const m = itemMinus.get(r.item_name) || { s: 0, n: 0 }; m.s += v; m.n++; itemMinus.set(r.item_name, m); }
  }
  for (const a of adj) { if (isTest(a.staff_id, sm.get(String(a.staff_id))?.name)) continue; get(String(a.staff_id)).adj += Number(a.delta) || 0; }
  if (!per.size) return null;
  const rows = [...per.entries()].map(([id, x]) => ({ id, ...x, net: x.plus + x.minus + x.adj })).sort((a, b) => b.net - a.net);
  const T = rows.reduce((s, x) => ({ p: s.p + x.plus, m: s.m + x.minus, a: s.a + x.adj }), { p: 0, m: 0, a: 0 });
  const L: string[] = [`⭐ BOT SAO · ${dm(date)} · ${String(cfg.STORE_NAME || "")}`, `Cả siêu thị: kiếm ${sgn(T.p)}⭐ · bị trừ ${sgn(T.m)}⭐${T.a ? ` · thưởng / điều chỉnh ${sgn(T.a)}⭐` : ""} · ròng ${sgn(T.p + T.m + T.a)}⭐`, "", "👤 Từng nhân viên (kiếm / trừ / ròng):"];
  for (const x of rows) {
    const bad = [...x.bad.entries()].sort((a, b) => a[1] - b[1]).slice(0, 2).map(([k, v]) => `${k} ${sgn(v)}`);
    L.push(`• ${who(sm, x.id)}: ${sgn(x.plus)} / ${sgn(x.minus)}${x.adj ? ` / thưởng ${sgn(x.adj)}` : ""} = ${sgn(x.net)}⭐${bad.length ? ` — trừ nhiều: ${bad.join(", ")}` : ""}`);
  }
  const topBad = [...itemMinus.entries()].sort((a, b) => a[1].s - b[1].s).slice(0, 5);
  if (topBad.length) L.push("", "📉 Môn bị trừ sao nhiều nhất:", ...topBad.map(([k, v]) => `• ${k}: ${sgn(v.s)}⭐ (${v.n} NV)`));
  const auto = starCfg(cfg.STAR_AUTO), plan = starOn(auto, date) || starTrial(auto, date) ? [] : await allocPlan(cfg, date, itemPlus);   // D159: đã có danh sách nhóm môn mỗi tuần
  if (plan.length) L.push("", "🎯 Gợi ý phân bổ sao cho môn thi đua quan trọng:", ...plan, "→ Áp dụng: Quản lý → Môn & sao (Gợi ý sao theo kết quả siêu thị).");
  const text = L.join("\n");
  if (send) {
    await tgAdmins(text).catch(() => 0);
    await rest("agent_items?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{
      key: "star_day:" + date, kind: "star_day", needs_decision: false, urgent: false, title: `Sao ngày ${dm(date)}: kiếm ${sgn(T.p)} · trừ ${sgn(T.m)} · ròng ${sgn(T.p + T.m + T.a)}⭐`, detail: L.slice(3).join("\n").slice(0, 3800), data: { date } }]) }).catch(() => {});
  }
  return { text, staff: rows.length };
}

// Gợi ý: môn quan trọng = môn trọng tâm tháng (PUSH_FOCUS) + Tập trung + Target thấp; so % siêu thị với tiến độ ngày trong tháng
async function allocPlan(cfg: Record<string, any>, date: string, itemPlus: Map<string, number>) {
  const items: any[] = await rest("items?select=name,store,focus,low_target,store_pct,store_pct_at,bonus_star,penalty_star&active=eq.true&limit=1000");
  const ym = date.slice(0, 7), pf = (cfg.PUSH_FOCUS && cfg.PUSH_FOCUS[ym]) || {};
  const focusSet = (store: string) => { const k = /topzone/i.test(store) ? "AAR" : "TGD"; return new Set(((pf[k] || []) as string[]).map(norm)); };
  const SP = cfg.STAR_POINTS || {}, B = Number(SP.bonus ?? 100), P = Number(SP.penalty ?? 50);
  const day = Number(date.slice(8, 10)), dim = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
  const pace = Math.round((day / dim) * 100), monthStart = ym + "-01";
  const out: string[] = [], stale: string[] = [];
  for (const it of items) {
    const fs = focusSet(String(it.store || ""));
    const imp = fs.has(norm(it.name)) || it.focus || it.low_target;
    if (!imp) continue;
    const tag = `${it.name} (${it.store || "chung"})`, cur = `${fmt(Number(it.bonus_star) || 0)}/−${fmt(Number(it.penalty_star) || 0)}`;
    const got = itemPlus.get(it.name) || 0;
    if (it.store_pct == null || !it.store_pct_at || String(it.store_pct_at).slice(0, 10) < monthStart) { stale.push(it.name); continue; }
    const pct = Number(it.store_pct), gap = pace - pct;
    let want = 0, why = "";
    if (pct >= 100) { want = 0; why = `đã về số ${Math.round(pct)}%`; }
    else if (gap >= 25) { want = 5; why = `${Math.round(pct)}% (tiến độ cần ${pace}%) → tụt xa`; }
    else if (gap >= 10) { want = 3; why = `${Math.round(pct)}% (cần ${pace}%) → hơi chậm`; }
    else { want = 1; why = `${Math.round(pct)}% (cần ${pace}%) → đúng tiến độ`; }
    const wb = want * B, wp = want * P, now = Number(it.bonus_star) || 0;
    if (Math.abs(wb - now) < B) continue;   // đã gần đúng mức
    const act = wb > now ? `⬆️ tăng lên +${fmt(wb)}/−${fmt(wp)}` : wb === 0 ? "⬇️ về 0 (dồn sao sang môn khác)" : `⬇️ giảm còn +${fmt(wb)}/−${fmt(wp)}`;
    out.push(`• ${tag}: ${why} · đang +${cur} → ${act}${got ? ` · hôm nay NV nhận ${fmt(got)}⭐ ở môn này` : ""}`);
  }
  const st2 = [...new Set(stale)]; stale.length = 0; stale.push(...st2);
  if (stale.length) out.push(`• Chưa có số BI tháng ${ym.slice(5)} cho ${stale.length} môn quan trọng (${stale.slice(0, 4).join(", ")}${stale.length > 4 ? "…" : ""}) → úp ảnh thi đua siêu thị vào thư mục 00 để bot tính.`);
  return out.slice(0, 16);
}

// ---------- C. ⭐ Sao tự động (D159): ngày 1 + thứ 2 đề xuất nhóm môn, 10:00 tự áp dụng, môn đủ 100% về 0/0, báo người không báo cáo ----------
export async function autoTick(cfg: Record<string, any>) {
  const auto = starCfg(cfg.STAR_AUTO); if (!auto.on || vnParts().date < auto.trial_from) return null;
  const ev: any[] = (await rpc("star_tick", {})) || []; if (!ev.length) return null;
  const mg = await mgrIds(), sm = await staffMap(), tell = (title: string, body: string, tag: string) => mg.length ? pushMany(mg.map((sid) => ({ staff_id: sid, data: { title, body, url: APP + "#stars", tag, kind: "manual" } }))).catch(() => {}) : null;
  for (const p of ev.filter((x) => x.t === "plan")) {
    const trial = !starOn(auto, p.d_from);
    await tgAdmins(planText(p, auto, trial), trial ? undefined : { inline_keyboard: [[{ text: "✅ Áp dụng ngay", callback_data: `sao:${p.id}` }]] }).catch(() => 0);
    await tell(`Đề xuất sao ${p.dept}`, trial ? "Bản xem thử, chưa tính thật. Bấm để xem và đổi nhóm môn." : `Tới ${auto.at} tự áp dụng. Bấm để xem và đổi nhóm môn.`, "star-plan-" + p.dept);
  }
  for (const p of ev.filter((x) => x.t === "applied")) {
    const trial = p.status === "trial", n = staffNote(p, auto, trial), to = [...sm.values()].filter((x) => x.dept === p.dept && !isTest(x.id, x.name) && !mg.includes(String(x.id)));
    if (!trial) await tgAdmins(`⭐ Đã áp dụng nhóm môn ${p.dept} từ ${dmS(p.d_from)}. Muốn đổi môn nào thì nhắn, ví dụ: sao laptop chủ lực`).catch(() => 0);
    if (to.length) await pushMany(to.map((x) => ({ staff_id: String(x.id), data: { ...n, url: APP + "#stars", tag: "star-week", kind: "manual" } }))).catch(() => {});
  }
  const done = ev.filter((x) => x.t === "done"), nr = ev.filter((x) => x.t === "noreport");
  if (done.length) await tgAdmins(`⭐ Môn đủ 100% lũy kế, từ hôm nay không cộng không trừ:\n${done.map((x) => `• ${x.item} (${x.dept}): ${String(Math.round(x.pct * 10) / 10).replace(".", ",")}%`).join("\n")}`).catch(() => 0);
  if (nr.length) {
    await tgAdmins(`📝 Không báo cáo ngày ${dmS(nr[0].d)}:\n${nr.map((x) => `• ${x.name}: ${x.amount ? `trừ ${fmt(x.amount)} sao` : "đang 0 sao nên không trừ"}`).join("\n")}`).catch(() => 0);
    await pushMany(nr.map((x) => ({ staff_id: String(x.staff), data: { title: `Bạn chưa báo cáo ngày ${dmS(x.d)}`, body: x.amount ? `Đã trừ ${fmt(x.amount)} sao. Có lý do chính đáng thì nhắn quản lý.` : "Bạn đang 0 sao nên không bị trừ. Nhớ báo cáo mỗi ngày có ca.", url: APP + "#report", tag: "no-report", kind: "manual" } }))).catch(() => {});
  }
  return { plan: ev.length - done.length - nr.length, done: done.length, noReport: nr.length };
}

export async function starTick(cfg: Record<string, any>) {
  if (cfg.STARBOT_ON === false) return null;
  const vn = vnParts(), out: Record<string, unknown> = {};
  { const a = await autoTick(cfg).catch((e) => ({ error: String((e as Error).message).slice(0, 100) })); if (a) out.auto = a; }   // D159
  if (vn.hm >= "07:00") { const h = await hotAlert(cfg).catch((e) => ({ error: String((e as Error).message).slice(0, 100) })); if (h) out.hot = h; }
  const st = (cfg.STARBOT_STATE && typeof cfg.STARBOT_STATE === "object") ? cfg.STARBOT_STATE : {};
  if (vn.hm >= String(cfg.STARBOT_HM || "22:30") && st.day !== vn.date) {
    await saveSet("STARBOT_STATE", { ...st, day: vn.date });
    const r = await starDay(cfg, vn.date).catch((e) => ({ error: String((e as Error).message).slice(0, 100) }));
    out.day = r && "staff" in r ? { staff: r.staff } : r;
  }
  return Object.keys(out).length ? out : null;
}
