// Edge Function "advisor" (D15 🧠 Cố vấn AI cho Giám đốc)
//  • cron (pg_cron 10 phút, x-cron-secret): tới giờ ADV_BIZ_TIMES → 📊 báo cáo thi đua; ADV_PEOPLE_DOW + ADV_PEOPLE_TIME → 💚 sức khoẻ nhân sự
//    gửi thông báo đẩy cho Giám đốc / QL; Telegram: thi đua → AGENT_CHAT_IDS (trống = NOTIFY_CHAT_IDS); nhân sự → chỉ ADV_PRIVATE_CHAT_IDS (riêng tư)
//  • run  (QL): phân tích lại ngay (kind biz | people)
//  • ask  (QL): hỏi đáp bằng lời
import { json, CORS, rest, member, vnParts, gemini } from "../_shared/common.ts";
import { runReport, ask, tgPlain } from "../_shared/advisor.ts";
import { top1Run } from "../_shared/top1.ts";
import { statsAsk } from "../_shared/statsai.ts";
import { pushMany } from "../_shared/webpush.ts";
import { photoTick, fraudDigest } from "../_shared/photoai.ts";
import { reviewRun, reviewAuto } from "../_shared/review.ts";
import { commitTick, commitPushOpen, commitSummary, qlJobs } from "../_shared/commit.ts";
import { qlRemindTick } from "../_shared/qlpost.ts";
import { mplanTick } from "../_shared/mplan.ts";   // D81
import { planImport, planNew, planFeed } from "../_shared/mplanai.ts";   // D82
import { cleanTick, cleanLate, cleanAssign, cleanSummary } from "../_shared/cleanauto.ts";   // D47 🧹   // D44c nhắc việc quan trọng của QL
import { starTick, starDay, hotAlert } from "../_shared/starbot.ts";   // D48 ⭐ bot sao
import { tgOn } from "../_shared/tg-on.ts";   // D175
import { inactiveTick } from "../_shared/inactive.ts";   // D56 💤
import { raceTick, raceAnalyze, raceDefaultFrom, raceText } from "../_shared/race.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const toMin = (hm: string) => { const m = String(hm || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };
async function cfg() { const rows: any[] = await rest("settings?select=key,value"); return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, any>; }
async function once(d: string, kind: string) {
  const r: any[] = await rest("job_nudges?on_conflict=staff_id,d,kind&select=kind", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify([{ staff_id: "_advisor", d, kind }]) });
  return r.length > 0;
}
async function leaders() {
  const mem: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
  return [...new Set(mem.map((m) => m.staff_id))];
}
const chats = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

async function deliver(kind: "biz" | "people" | "day", text: string, c: Record<string, any>) {
  const title = kind === "biz" ? "📊 Cố vấn thi đua" : kind === "day" ? "📋 Công việc trong ngày" : "💚 Sức khoẻ nhân sự";
  const first = text.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 3).join("\n");
  await pushMany((await leaders()).map((staff_id) => ({ staff_id, data: { title, body: first.slice(0, 220), url: APP + "#advisor", tag: "adv-" + kind, kind: "advisor" } }))).catch(() => {});
  const to = kind !== "people" ? (chats(c.AGENT_CHAT_IDS).length ? chats(c.AGENT_CHAT_IDS) : chats(c.NOTIFY_CHAT_IDS)) : chats(c.ADV_PRIVATE_CHAT_IDS);
  if (kind === "people" || (c.NOTIFY_ENABLED === true && (kind !== "biz" || tgOn(c, "biz")))) await tgPlain(to, `${title.toUpperCase()} · ${String(c.STORE_NAME || "")}\n\n${text}\n\nChi tiết: ${APP}#advisor`).catch(() => {});
}

async function cron() {
  const c = await cfg();
  // D40 🤖 Trợ lý AI: kiểm tra ảnh (trùng / cũ / AI lấy mẫu) · bất thường cuối ngày · tổng kết tuần / tháng — bật / tắt riêng, không theo ADV_ON
  const extra: Record<string, unknown> = {};
  try { const p = await photoTick(c); if (p) extra.photo = p; } catch (e) { extra.photoError = String((e as Error).message).slice(0, 120); }
  try { const f = await fraudDigest(c); if (f) extra.fraud = { findings: f.findings }; } catch (e) { extra.fraudError = String((e as Error).message).slice(0, 120); }
  try { const r = await reviewAuto(c); if (r) extra.review = r; } catch (e) { extra.reviewError = String((e as Error).message).slice(0, 120); }
  try { const k = await commitTick(c); if (k) extra.commit = k; } catch (e) { extra.commitError = String((e as Error).message).slice(0, 120); }   // D41 🎯
  try { const k = await cleanTick(c); if (k) extra.clean = k; } catch (e) { extra.cleanError = String((e as Error).message).slice(0, 120); }   // D47 🧹
  try { const q = await qlRemindTick(c); if (q) extra.qlRemind = q; } catch (e) { extra.qlRemindError = String((e as Error).message).slice(0, 120); }   // D44c 📌
  try { const k = await mplanTick(c); if (k) extra.mplan = k; } catch (e) { extra.mplanError = String((e as Error).message).slice(0, 120); }   // D81 ke hoach QL
  try { const k = await starTick(c); if (k) extra.star = k; } catch (e) { extra.starError = String((e as Error).message).slice(0, 120); }   // D48 ⭐
  try { const k = await inactiveTick(c); if (k) extra.inactive = k; } catch (e) { extra.inactiveError = String((e as Error).message).slice(0, 120); }   // D56 💤
  try { const k = await raceTick(c); if (k) extra.race = k; } catch (e) { extra.raceError = String((e as Error).message).slice(0, 120); }   // D43 🏁
  if (c.ADV_ON === false) return { skipped: "off", ...extra };
  const vn = vnParts(), n = toMin(vn.hm), done: string[] = [];
  const due = (t: string) => n >= toMin(t) && n < toMin(t) + 30;
  // 📊 thi đua (07:30): ảnh BI úp 06:30–07:00 → chờ đọc xong (chưa có ảnh nào hôm nay hoặc vừa đọc < 6 phút trước) tối đa 25 phút
  const biBusy = async () => {
    const r: any[] = await rest(`bi_files?select=processed_at&processed_at=gte.${encodeURIComponent(vn.date + "T00:00:00+07:00")}&order=processed_at.desc&limit=1`);
    return !r.length || Date.now() - Date.parse(r[0].processed_at) < 6 * 60000;
  };
  for (const t of (Array.isArray(c.ADV_BIZ_TIMES) ? c.ADV_BIZ_TIMES : ["07:30"]).map(String)) {
    if (!due(t)) continue;
    if (n < toMin(t) + 25 && (await biBusy())) { done.push("biz-wait-bi " + t); continue; }
    if (!(await once(vn.date, "biz-" + t))) continue;
    try { const r = await runReport("biz", "tu-dong"); await deliver("biz", r.text, c); done.push("biz " + t); } catch (e) { done.push("biz-error " + String((e as Error).message).slice(0, 120)); }
  }
  // 📋 công việc trong ngày (21:00): việc còn sót / thiếu, tình hình hoàn thành
  const dt = String(c.ADV_DAY_TIME || "21:00");
  if (c.ADV_DAY_TIME !== "" && due(dt) && (await once(vn.date, "day"))) {
    try { const r = await runReport("day", "tu-dong"); await deliver("day", r.text, c); done.push("day"); } catch (e) { done.push("day-error " + String((e as Error).message).slice(0, 120)); }
  }
  const pt = String(c.ADV_PEOPLE_TIME || "08:00"), pd = Number(c.ADV_PEOPLE_DOW ?? 1);
  if (vn.dow === pd && due(pt) && (await once(vn.date, "people"))) {
    try { const r = await runReport("people", "tu-dong"); await deliver("people", r.text, c); done.push("people"); } catch (e) { done.push("people-error " + String((e as Error).message).slice(0, 120)); }
  }
  return { done, ...extra };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.mode === "cron") {
      const secret = (await rest("private_settings?select=value&key=eq.CRON_SECRET"))[0]?.value;
      if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ status: "error", message: "forbidden" }, 403);
      // AI viết báo cáo mất 10–60 giây: trả lời pg_cron ngay, phần việc chạy nền (tối đa 150 giây / lượt)
      const job = cron().catch((e) => ({ error: String((e as Error).message) }));
      const rt = (globalThis as any).EdgeRuntime;
      if (rt?.waitUntil) { rt.waitUntil(job); return json({ status: "success", queued: true }); }
      return json({ status: "success", ...(await job) });
    }
    if (body.mode === "plan_feed") return json({ status: "success", ...(await planFeed(body.token)) });   // D82 Apps Script (mo bang ma rieng)
    const m = await member(req);
    // D16 💬 Hỏi cách dùng (mọi thành viên): AI trả lời theo guide.json (nguồn hướng dẫn duy nhất), đúng vai trò người hỏi
    if (body.mode === "howto") {
      const q = String(body.question || "").trim().slice(0, 600);
      if (!q) throw new Error("Chưa có câu hỏi.");
      // D16b: nội dung trong CSDL (guide_content); chỉ đưa AI phần của vai trò người hỏi + vai trò thấp hơn
      const g = (await rest("guide_content?select=data&id=eq.1"))[0]?.data;
      if (!g) throw new Error("Chưa có nội dung hướng dẫn.");
      const role = m.role === "owner" ? "gd" : m.role === "manager" ? "ql" : "nv";
      const RANK: Record<string, number> = { nv: 1, ql: 2, gd: 3 }, my = RANK[role];
      const mine = (r: string[]) => (r || []).some((x) => (RANK[x] || 99) <= my);
      const ctx = { vai_tro: g.roles?.[role], huong_dan: (g.cards || []).filter((c: any) => mine(c.roles)), co_gi_moi: (g.news || []).filter((n: any) => mine(n.roles)).slice(0, 8), ...(my >= 2 ? { lich_ql: g.qlday } : {}), link_huong_dan: APP + "#guide" };
      const key = (await rest("private_settings?select=value&key=eq.GEMINI_API_KEY"))[0]?.value;
      if (!key) throw new Error("Chưa cài khoá AI.");
      const answer = await gemini(key, {
        systemInstruction: { parts: [{ text: "Bạn là người hướng dẫn dùng tool quản lý công việc của siêu thị. Trả lời tiếng Việt, rất ngắn (≤ 90 chữ), dạng các bước bấm cụ thể (Menu → nút …). CHỈ dựa vào HƯỚNG DẪN dưới đây; không có thì nói chưa có hướng dẫn và gợi ý hỏi quản lý. Văn bản thường, không markdown, gạch đầu dòng bằng '•'.\n\nHƯỚNG DẪN:\n" + JSON.stringify(ctx) }] },
        contents: [{ role: "user", parts: [{ text: q }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 800, thinkingConfig: { thinkingLevel: "low" } },
      });
      return json({ status: "success", answer: answer || "Chưa trả lời được — hỏi quản lý giúp nhé." });
    }
    // D43 🏁 Agent Thi Đua: so sánh đầu kỳ → cuối kỳ (NV chỉ xem được chính mình) · preview = bản tin Telegram (QL)
    if (body.mode === "race") {
      const today = vnParts().date, isD = (x: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ""));
      const to = isD(body.to) ? String(body.to) : today, from = isD(body.from) ? String(body.from) : await raceDefaultFrom(to);
      const mgr = ["owner", "manager"].includes(m.role);
      if (!mgr && !m.staff_id) throw new Error("Tài khoản chưa gắn mã NV.");
      const a = await raceAnalyze({ from, to, only: mgr ? null : m.staff_id });
      let text = "";
      if (mgr && body.preview) { const st: any[] = await rest("staff?select=id,name"); text = raceText(a, (id) => String(st.find((s) => s.id === id)?.name || id).trim().split(/\s+/).slice(-2).join(" ")); }
      return json({ status: "success", ...a, text, role: mgr ? "ql" : "nv" });
    }
    if (!["owner", "manager"].includes(m.role)) throw new Error("Cố vấn AI chỉ dành cho quản lý.");
    if (body.mode === "run") {
      const kind = body.kind === "people" ? "people" : body.kind === "day" ? "day" : "biz";
      const r = await runReport(kind, m.email);
      return json({ status: "success", ...r });
    }
    // D30 🏆 Trợ Lý top 1: QL soạn lại / chạy thử ngay cho 1 NV (push = false: không gửi thông báo cho NV)
    if (body.mode === "top1") {
      const sid = String(body.staff || "").trim();
      if (!/^[\w.-]{1,40}$/.test(sid)) throw new Error("Thiếu mã NV.");
      const r = await top1Run({ only: sid, push: body.push === true });
      const row = (await rest(`top1_reports?select=text,summary,d&staff_id=eq.${encodeURIComponent(sid)}&d=eq.${r.d}`))[0];
      return json({ status: "success", ...r, report: row || null });
    }
    // D40 📊 tổng kết tuần / tháng khi QL bấm · 🚩 xem bất thường hôm nay ngay
    if (body.mode === "review") {
      const kind = body.kind === "month" ? "month" : "week";
      return json({ status: "success", ...(await reviewRun(kind, m.email)) });
    }
    // D41 🎯 vòng cam kết: báo NV ngay khi QL mở vòng · xem trước bản tổng hợp (không gửi)
    if (body.mode === "plan_import") return json({ status: "success", ...(await planImport(body)) });   // D82 doc noi dung / file thanh viec
    if (body.mode === "plan_new") return json({ status: "success", out: await planNew(body.ids) });   // D82 bao ngay viec moi
    if (body.mode === "plan_remind_now") return json({ status: "success", out: await mplanTick(await cfg(), true) });   // D81 gui nhac ke hoach ngay
    if (body.mode === "clean_preview") return json({ status: "success", summary: (await cleanSummary(undefined, false)).text });   // D47 xem trước tổng kết vệ sinh (không gửi)
    if (body.mode === "clean_now") { const c2 = await cfg(); return json({ status: "success", late: await cleanLate(undefined, String(c2.CLEAN_LATE_FROM || "2026-12-01")), assign: await cleanAssign() }); }   // D47 chạy ngay
    if (body.mode === "star_preview") { const c2 = await cfg(); return json({ status: "success", text: (await starDay(c2, String(body.date || vnParts().date), false))?.text || "Chưa có báo cáo nào." }); }   // D48 xem trước (không gửi)
    if (body.mode === "hot_now") return json({ status: "success", out: await hotAlert(await cfg()) });   // D48 quét thưởng nóng ngay
    if (body.mode === "ql_remind_now") return json({ status: "success", out: await qlRemindTick(await cfg(), true) });   // D44c gửi nhắc việc quan trọng ngay
    if (body.mode === "ql_jobs_now") return json({ status: "success", out: await qlJobs(await cfg()) });   // chạy ngay việc nhắc QL (an toàn: không tạo trùng)
    if (body.mode === "commit_push") return json({ status: "success", ...(await commitPushOpen(Number(body.round) || 0)) });
    if (body.mode === "commit_preview") {
      const rd = (await rest(`commit_rounds?select=*&id=eq.${Number(body.round) || 0}`))[0];
      if (!rd) throw new Error("Không thấy vòng cam kết.");
      return json({ status: "success", ...(await commitSummary(rd, await cfg(), false)) });
    }
    if (body.mode === "fraud_now") {
      const r = await fraudDigest(await cfg(), true, false);
      return json({ status: "success", findings: r?.findings ?? 0, text: (r as any)?.text || "" });
    }
    // D33 🤖 AI tra cứu Thống kê công việc
    if (body.mode === "stats_ask") {
      const q = String(body.question || "").trim().slice(0, 500);
      if (!q) throw new Error("Chưa có câu hỏi.");
      return json({ status: "success", ...(await statsAsk(q)) });
    }
    if (body.mode === "ask") {
      const q = String(body.question || "").trim();
      if (!q) throw new Error("Chưa có câu hỏi.");
      return json({ status: "success", answer: await ask(q, Array.isArray(body.history) ? body.history : []) });
    }
    throw new Error("Chế độ không hợp lệ.");
  } catch (e) {
    return json({ status: "error", message: (e as Error).message || "Lỗi" });
  }
});
