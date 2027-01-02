// D41 🎯 Vòng cam kết T2 – T5 — phần chạy tự động (cron 10 phút của Edge Function advisor):
//  • commitPushOpen: QL vừa mở vòng → báo ngay từng NV "cam kết trước 9:00"
//  • 8:30 và 8:50: nhắc NV chưa cam kết · 9:00 (COMMIT_DEADLINE_HM): chưa cam kết → "không cam kết" (vẫn cam kết bù được, ghi trễ)
//  • 11:30 (COMMIT_SUMMARY_HM): tổng hợp cam kết + hành động từng NV → QL qua Telegram (nhóm QL AGENT_CHAT_IDS, chưa có thì Admin) + thông báo đẩy
//  • Chấm Đạt / Chưa đạt: kỳ sau, khi có ảnh BI thẻ NV mới (số liệu ≥ ngày trước kỳ sau) → % môn ≥ % cam kết = Đạt (chưa cộng / trừ sao)
//    D78: vòng vắt tháng → mục tiêu và kết quả đều theo tháng của ngày báo cáo (% tháng mới tính từ 0)
import { rest, rpc, vnParts, addDays } from "./common.ts";
import { cardBases } from "./bi.ts";
import { pushMany, type PushData } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";
import { tgOn } from "./tg-on.ts";   // D175
import { tgPlain } from "./advisor.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const hmOf = (iso: string) => vnParts(new Date(iso)).hm;
const norm = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const LBL: Record<string, string> = { hoc: "📚 Đi học", tangca: "⏰ Tăng ca", video: "🎬 Video", rs: "🏃 RS", khac: "✍️" };

export async function commitPushOpen(roundId: number) {
  await commitProgress().catch(() => {});   // D70: tính sẵn target BI của môn để NV thấy số cần bán khi cam kết
  const rows: any[] = await rest(`commitments?select=staff_id,item&round_id=eq.${roundId}&status=eq.pending`);
  const rd = (await rest(`commit_rounds?select=deadline,next_date&id=eq.${roundId}`))[0];
  const by = new Map<string, string[]>(); for (const r of rows) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r.item]);
  if (!by.size) return { staff: 0 };
  const r = await pushMany([...by.entries()].map(([sid, items]) => ({ staff_id: sid, data: { title: `🎯 Cam kết ${items.length} môn trước ${hmOf(rd.deadline)}`, body: `${items.slice(0, 4).join(", ")}${items.length > 4 ? "…" : ""} — mục tiêu tới ${dm(rd.next_date)}, bấm để cam kết`, url: APP + "#commit", tag: "commit-" + roundId, kind: "manual" } as PushData })));
  return { staff: by.size, pushed: r.staff };
}

// D41b việc nhắc QL (chủ quản 29/11): T2, T5 6:00 "📊 Úp ảnh BI thẻ NV" hạn 8:00 — tự xong khi tool đọc được ảnh BI thẻ NV trong ngày;
// mỗi ngày (từ 7:00) "⭐ Chọn môn trọng tâm tháng" tới khi PUSH_FOCUS tháng này có môn — chọn xong thì tự xong, thôi nhắc.
export async function qlJobs(cfg: Record<string, any>) {
  const vn = vnParts(), out: Record<string, number> = {};
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
  const ids = [...new Set(mgr.map((m) => String(m.staff_id)))];
  const staff: any[] = ids.length ? await rest(`staff?select=id&hidden=eq.false&id=in.(${ids.map(encodeURIComponent).join(",")})`) : [];
  const qls = staff.map((s) => String(s.id));
  const mk = async (src: string, sid: string, title: string, detail: string, due: string) => {
    if ((await rest(`jobs?select=id&src=eq.${encodeURIComponent(src)}`)).length) return 0;
    await rest("jobs", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ title, detail, staff_id: sid, due_at: due, proof: "none", photo_min: 0, photo_max: 6, created_by: "tu-dong", src }) });
    return 1;
  };
  const done = (like: string, note: string) => rest(`jobs?src=like.${encodeURIComponent(like)}&status=eq.todo`, { method: "PATCH", body: JSON.stringify({ status: "done", done_at: new Date().toISOString(), done_by: "tu-dong", note }) });
  // 📊 ảnh BI thẻ NV (T2 = 1, T5 = 4)
  if ((vn.dow === 1 || vn.dow === 4) && vn.hm >= "06:00") {
    const bi: any[] = await rest(`bi_files?select=id&kind=eq.staff_card&status=eq.ok&processed_at=gte.${encodeURIComponent(vn.date + "T00:00:00+07:00")}&limit=1`);
    if (bi.length) await done(`bi:${vn.date}:%`, "Tool đã đọc ảnh BI thẻ NV hôm nay");
    else { let n = 0; for (const sid of qls) n += await mk(`bi:${vn.date}:${sid}`, sid, "📊 Úp ảnh BI thẻ NV (vòng cam kết)", "Chụp ảnh BI thẻ từng NV (lũy kế tháng, % từng môn) → bỏ vào thư mục Drive \"00 - Nhập doanh thu và thi đua\". Tool tự đọc, đọc xong việc này tự hoàn thành. Cần có trước 8:00 để mở vòng cam kết.", `${vn.date}T08:00:00+07:00`); out.bi = n; }
  }
  // ⭐ môn trọng tâm tháng
  // 30/11/2026 môn trọng tâm riêng từng siêu thị: { TGD: [...], AAR: [...] } — đủ khi MỌI siêu thị (BI_STORES) có ≥ 1 môn; dạng cũ [môn] = chung
  const month = addDays(vn.date, 4).slice(0, 7), fm = cfg.PUSH_FOCUS && typeof cfg.PUSH_FOCUS === "object" ? cfg.PUSH_FOCUS[month] : null;   // D78: 4 ngày cuối tháng (vòng dài nhất T5 → T2) nhắc chọn môn cho tháng sau
  const chs = [...new Set(Object.values(cfg.BI_STORES || {}).map(String))].filter((c) => ["TGD", "AAR"].includes(c));
  const missing = Array.isArray(fm) ? (fm.length ? [] : chs.length ? chs : ["?"]) : fm && typeof fm === "object" ? (chs.length ? chs : Object.keys(fm)).filter((c) => !(fm[c] || []).length) : chs.length ? chs : ["?"];
  if (fm && !missing.length) await done("focus:%", "Đã chọn môn trọng tâm");
  else if (vn.hm >= "07:00") {
    await rest(`jobs?src=like.focus:%25&src=not.like.focus:${vn.date}:%25&status=eq.todo`, { method: "PATCH", body: JSON.stringify({ status: "done", excused: true, done_at: new Date().toISOString(), done_by: "tu-dong", note: "Thay bằng việc nhắc hôm nay" }) });
    const nm: Record<string, string> = { TGD: "TGDĐ", AAR: "Topzone" }, which = missing.filter((c) => nm[c]).map((c) => nm[c]).join(" + ");
    let n = 0; for (const sid of qls) n += await mk(`focus:${vn.date}:${sid}`, sid, `⭐ Chọn môn trọng tâm tháng ${month.slice(5)}/${month.slice(0, 4)}${which ? " · " + which : ""}`, "🏅 Xếp hạng → 🎯 Cam kết → chọn siêu thị → bấm chọn các môn trọng tâm cần push số tháng này (mỗi siêu thị chọn riêng). Chưa chọn đủ thì tool nhắc mỗi ngày; chọn xong việc tự hoàn thành.", `${vn.date}T12:00:00+07:00`);
    out.focus = n;
  }
  return out;
}

export async function commitTick(cfg: Record<string, any>) {
  const vn = vnParts(), now = Date.now(), out: Record<string, unknown> = {};
  try { const q = await qlJobs(cfg); if (Object.keys(q).length) out.ql = q; } catch (e) { out.qlError = String((e as Error).message).slice(0, 120); }
  try { const q = await commitReqPush(); if (q) out.requests = q; } catch (e) { out.reqError = String((e as Error).message).slice(0, 120); }   // D71
  try { const p = await commitProgress(); if (p) out.progress = p; } catch (e) { out.progressError = String((e as Error).message).slice(0, 120); }   // D70
  const rounds: any[] = await rest(`commit_rounds?select=*&round_date=gte.${addDays(vn.date, -10)}&order=round_date.desc&limit=6`);
  for (const rd of rounds) {
    try { const k = await commitDaily(rd, cfg); if (k !== null) out.daily = k; } catch (e) { out.dailyError = String((e as Error).message).slice(0, 120); }   // D70 nhắc mỗi sáng
    const dl = Date.parse(rd.deadline);
    // nhắc 30 phút và 10 phút trước hạn
    const left = (dl - now) / 60000;
    if (left > 0 && left <= 32 && (!rd.remind_at || Date.parse(rd.remind_at) < dl - 25 * 60000 && left <= 12)) {
      const p: any[] = await rest(`commitments?select=staff_id,item&round_id=eq.${rd.id}&status=eq.pending`);   // D91: chỉ môn CÒN CHƯA cam kết — NV đã cam kết / cập nhật rồi thì không nhắc
      const miss = new Map<string, string[]>(); for (const x of p) miss.set(x.staff_id, [...(miss.get(x.staff_id) || []), x.item]);
      const did = new Set(((await rest(`commitments?select=staff_id&round_id=eq.${rd.id}&committed_at=not.is.null`)) as any[]).map((x) => x.staff_id));   // D91: NV đã cam kết / cập nhật môn nào trong vòng này thì thôi nhắc trễ\n      const ids = [...miss.keys()].filter((sid) => !did.has(sid));
      if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `⏰ Còn ${Math.round(left)} phút: cam kết môn yếu`, body: `Chưa cam kết: ${miss.get(sid)!.slice(0, 3).join(", ")}${miss.get(sid)!.length > 3 ? "…" : ""} · hạn ${hmOf(rd.deadline)} — bấm để cam kết`, url: APP + "#commit", tag: "commit-rm-" + rd.id, kind: "nag" } as PushData }))).catch(() => {});
      await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ remind_at: new Date().toISOString() }) });
      out.remind = ids.length;
    }
    // quá hạn: chưa cam kết → "không cam kết"
    if (now >= dl && !rd.auto_at) {
      const p: any[] = await rest(`commitments?round_id=eq.${rd.id}&status=eq.pending`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "none" }) });
      const miss = new Map<string, string[]>(); for (const x of p) miss.set(x.staff_id, [...(miss.get(x.staff_id) || []), x.item]);
      const did = new Set(((await rest(`commitments?select=staff_id&round_id=eq.${rd.id}&committed_at=not.is.null`)) as any[]).map((x) => x.staff_id));   // D91: NV đã cam kết / cập nhật môn nào trong vòng này thì thôi nhắc trễ\n      const ids = [...miss.keys()].filter((sid) => !did.has(sid));
      if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: "⚠️ Bạn chưa cam kết môn yếu", body: `Chưa cam kết: ${miss.get(sid)!.slice(0, 3).join(", ")}${miss.get(sid)!.length > 3 ? "…" : ""} — vẫn cam kết bù được (ghi trễ), quản lý đã được báo`, url: APP + "#commit", tag: "commit-none-" + rd.id, kind: "over" } as PushData }))).catch(() => {});
      await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ auto_at: new Date().toISOString() }) });
      out.none = ids.length;
    }
    // tổng hợp gửi QL
    const sumAt = Date.parse(`${rd.round_date}T${String(cfg.COMMIT_SUMMARY_HM || "11:30")}:00+07:00`);
    if (now >= sumAt && !rd.summary_at && vn.date === rd.round_date) {
      await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ summary_at: new Date().toISOString() }) });
      out.summary = await commitSummary(rd, cfg);
    }
    // chấm Đạt / Chưa đạt theo ảnh BI mới
    if (vn.date >= rd.next_date && !rd.eval_at) out.eval = await commitEval(rd);
  }
  return Object.keys(out).length ? out : null;
}

export async function commitSummary(rd: any, cfg: Record<string, any>, send = true) {
  const [rows, staff] = await Promise.all([rest(`commitments?select=*&round_id=eq.${rd.id}&order=staff_id,item`) as Promise<any[]>, rest("staff?select=id,name") as Promise<any[]>]);
  const nm = (id: string) => short(staff.find((s) => s.id === id)?.name || id);
  const by = new Map<string, any[]>(); for (const r of rows) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  const done = rows.filter((r) => r.status === "committed" || r.status === "reported").length;
  const text = `🎯 CAM KẾT ${dm(rd.round_date)} → kết quả ${dm(rd.next_date)} · ${done}/${rows.length} môn đã cam kết (${by.size} NV)\n\n` + [...by.entries()].map(([sid, l]) => {
    const no = l.filter((r) => r.status === "pending" || r.status === "none");
    return `👤 ${nm(sid)}${no.length === l.length ? " — ❌ CHƯA CAM KẾT" : ""}\n` + l.map((r) => {
      const head = `• ${r.item}: đang ${r.pct_now ?? "?"}% / tiến độ ${r.pct_expected ?? "?"}%`;
      if (r.status === "pending" || r.status === "none") return `${head} → ❌ chưa cam kết`;
      const acts = (r.actions || []).map((a: any) => `${LBL[a.type] || "✍️"}${a.text ? " " + a.text : ""} (hạn ${hmOf(a.due)} ${dm(vnParts(new Date(a.due)).date)})`).join("; ");
      return `${head} → cam kết ${r.target_pct ?? "?"}%${r.qty ? ` · ${r.qty}` : ""}${r.late ? " (trễ)" : ""}\n   ${acts}`;
    }).join("\n");
  }).join("\n\n") + `\n\nChi tiết: ${APP}#commit`;
  if (!send) return { text };
  const chats = (Array.isArray(cfg.AGENT_CHAT_IDS) ? cfg.AGENT_CHAT_IDS : []).map(String).filter(Boolean);
  const tg = !tgOn(cfg, "commit") ? 0 : chats.length ? await tgPlain(chats, text).catch(() => 0) : await tgAdmins(text).catch(() => 0);
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const ids = [...new Set(mgr.map((m) => m.staff_id))];
  if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `🎯 Cam kết ${dm(rd.round_date)}: ${done}/${rows.length} môn`, body: `${[...by.keys()].filter((s) => by.get(s)!.every((r) => r.status === "pending" || r.status === "none")).map(nm).join(", ") || "Mọi NV đã cam kết"}`, url: APP + "#commit", tag: "commit-sum-" + rd.id, kind: "manual" } as PushData }))).catch(() => {});
  return { tg, push: ids.length };
}

// D114: tool TỰ CHẤM (thay thẻ "🎯 Báo cáo kết quả cam kết"): có ảnh BI thẻ NV số tới hết ngày trước kỳ báo cáo → ghi % + Đạt / Chưa đạt,
// dòng đã cam kết thành "đã báo cáo (tool)", hành động còn dở đóng (bỏ lỡ, không trừ sao). Quá 3 ngày vẫn thiếu ảnh → chấm theo số BI gần nhất đã có.
// Mỗi NV nhận 1 thông báo kết quả; chấm xong cả vòng → QL nhận 1 thông báo tổng.
async function commitEval(rd: any) {
  const rows: any[] = await rest(`commitments?select=id,staff_id,item,status,target_pct,verdict,pct_new,cur_pct,cur_through&round_id=eq.${rd.id}&verdict=is.null&achieved_at=is.null`);
  const late = vnParts().date > addDays(rd.next_date, 3);
  const month = rd.next_date.slice(0, 7);
  const cards: any[] = rows.length ? await rest(`bi_files?select=staff_id,data_through,data&kind=eq.staff_card&status=eq.ok&month=eq.${month}&data_through=gte.${addDays(rd.next_date, -1)}&order=data_through.desc&limit=300`) : [];
  const graded: any[] = [];
  for (const r of rows) {
    const c = cards.find((x) => x.staff_id === r.staff_id);
    const p: any = c ? progOf(c, r.item) : null;   // D64: môn ở mục "Chưa có số liệu" = chưa bán → 0%
    let pct: number | null = p && p.pct !== null && p.pct !== undefined ? Number(p.pct) : null, through: string | null = c?.data_through || null;
    if (pct === null && !late) continue;
    if (pct === null) { pct = r.cur_pct ?? null; through = r.cur_through || null; }   // quá 3 ngày: số BI gần nhất
    const x = await rpc("_commit_autograde", { p_id: r.id, p_pct: pct, p_through: through });
    if (x?.done) graded.push({ ...r, pct, through, verdict: x.verdict });
  }
  const finished = graded.length === rows.length || late;
  if (finished) await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ eval_at: new Date().toISOString() }) });
  await evalPush(rd, graded, finished).catch(() => {});
  return { graded: graded.length, left: rows.length - graded.length };
}
async function evalPush(rd: any, graded: any[], finished: boolean) {
  const cm = graded.filter((r) => r.status === "committed" || r.status === "reported");
  const by = new Map<string, any[]>(); for (const r of cm) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  if (by.size) await pushMany([...by.entries()].map(([sid, l]) => {
    const ok = l.filter((r) => r.verdict === "dat");
    return { staff_id: sid, data: { title: `🎯 Kết quả cam kết ${dm(rd.round_date)}: đạt ${ok.length}/${l.length} môn`, body: l.map((r) => `${r.verdict === "dat" ? "✅" : "❌"} ${r.item} ${r.pct ?? "?"}%/${r.target_pct ?? "?"}%`).join(" · ").slice(0, 180) + " — tool tự chấm theo BI", url: APP + "#commit", tag: "commit-eval-" + rd.id, kind: "manual" } as PushData };
  }));
  if (!finished) return;
  const all: any[] = await rest(`commitments?select=staff_id,item,status,verdict,achieved_at&round_id=eq.${rd.id}&status=in.(committed,reported)`);
  if (!all.length) return;
  const ok = all.filter((r) => r.achieved_at || r.verdict === "dat");
  const [staff, mgr] = await Promise.all([rest("staff?select=id,name") as Promise<any[]>, rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null") as Promise<any[]>]);
  const miss = new Map<string, number>(); for (const r of all) if (!(r.achieved_at || r.verdict === "dat")) miss.set(r.staff_id, (miss.get(r.staff_id) || 0) + 1);
  const body = [...miss.entries()].sort((a, b) => b[1] - a[1]).map(([sid, n]) => `${short(staff.find((s) => s.id === sid)?.name || sid)} ${n}`).join(" · ");
  const ids = [...new Set(mgr.map((x) => x.staff_id))];
  if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `🎯 Chấm cam kết ${dm(rd.round_date)}: đạt ${ok.length}/${all.length} môn`, body: (body ? `Chưa đạt: ${body}` : "Tất cả môn đã đạt 🎉").slice(0, 180), url: APP + "#commit", tag: "commit-eval-ql-" + rd.id, kind: "manual" } as PushData })));
}

// ---------- D70: bám sát cam kết ----------
// % môn mới nhất từ ảnh BI thẻ NV (số tới trong kỳ cam kết) → lưu vào dòng cam kết; đạt % đã cam kết → tự hoàn tất + đóng thẻ việc + báo NV, QL
const progOf = (card: any, item: string) => [...(card.data?.programs || []), ...((card.data?.nodata_programs || []) as string[]).map((name) => ({ name, pct: 0 }))].find((x: any) => norm(x.name) === norm(item));
export async function commitProgress() {
  const vn = vnParts();
  const rounds: any[] = await rest(`commit_rounds?select=id,round_date,next_date&next_date=gte.${addDays(vn.date, -3)}`);
  if (!rounds.length) return null;
  const rows: any[] = await rest(`commitments?select=id,round_id,staff_id,item,status,pct_now,target_pct,data_through,cur_pct,cur_through,base,base_sl,achieved_at&round_id=in.(${rounds.map((r) => r.id).join(",")})&limit=2000`);
  if (!rows.length) return null;
  const monthOf = (r: any) => String(rounds.find((x) => x.id === r.round_id).next_date).slice(0, 7);   // D78: % lũy kế theo tháng của ngày báo cáo
  const ids = [...new Set(rows.map((r) => r.staff_id))], months = [...new Set(rows.map(monthOf))];
  const cards: any[] = (await rest(`bi_files?select=staff_id,month,data_through,data&kind=eq.staff_card&status=eq.ok&month=in.(${months.join(",")})&staff_id=in.(${ids.map((x) => `"${encodeURIComponent(x)}"`).join(",")})&order=data_through.desc,processed_at.desc&limit=1000`))
    .filter((c: any) => c.data_through && !c.data?._check?.hold);   // số nghi sai chờ QL xem thì chưa dùng
  const pick = new Map<number, any>();
  for (const r of rows) {
    const rd = rounds.find((x) => x.id === r.round_id);
    const c = cards.find((x) => x.staff_id === r.staff_id && x.month === monthOf(r) && x.data_through <= rd.next_date && (!r.data_through || x.data_through >= r.data_through));
    if (c) pick.set(r.id, c);
  }
  const bases = await cardBases([...new Map([...pick.values()].map((c) => [c.staff_id + "|" + c.month, c])).values()]);
  let updated = 0; const won: any[] = [];
  for (const r of rows) {
    const c = pick.get(r.id); if (!c) continue;
    const p: any = progOf(c, r.item); if (!p || p.pct === null || p.pct === undefined) continue;
    const pct = Number(p.pct), b = bases.get(c.staff_id + "|" + c.month)?.get(String(p.name));
    const base = b ? b.base : null, sl = b ? b.sl : null;
    if (!r.achieved_at && (Number(r.cur_pct ?? NaN) !== pct || r.cur_through !== c.data_through || Number(r.base ?? -1) !== Number(base ?? -1) || r.base_sl !== sl)) {
      await rest(`commitments?id=eq.${r.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ cur_pct: pct, cur_through: c.data_through, cur_at: new Date().toISOString(), base, base_sl: sl }) }); updated++;
    }
    if (!r.achieved_at && (r.status === "committed" || r.status === "reported") && r.target_pct !== null && Number(r.target_pct) > Number(r.pct_now || 0) && pct >= Number(r.target_pct)) {
      const x = await rpc("_commit_achieve", { p_id: r.id, p_pct: pct, p_through: c.data_through });
      if (x?.done) won.push({ ...r, pct, through: c.data_through });
    }
  }
  if (won.length) {
    await pushMany(won.map((w) => ({ staff_id: w.staff_id, data: { title: `🏆 Hoàn tất cam kết: ${w.item}`, body: `BI ${Math.round(w.pct)}% đã đạt cam kết ${Math.round(w.target_pct)}% (số tới hết ${dm(w.through)}). Thẻ việc môn này đã tự đóng, giỏi lắm!`, url: APP + "#commit", tag: "commit-won-" + w.id, kind: "manual" } as PushData }))).catch(() => {});
    const [staff, mgr] = await Promise.all([rest("staff?select=id,name") as Promise<any[]>, rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null") as Promise<any[]>]);
    const body = won.map((w) => `${short(staff.find((s) => s.id === w.staff_id)?.name || w.staff_id)}: ${w.item} ${Math.round(w.pct)}%`).join(" · ").slice(0, 180);
    const m = [...new Set(mgr.map((x) => x.staff_id))];
    if (m.length) await pushMany(m.map((sid) => ({ staff_id: sid, data: { title: `🏆 ${won.length} cam kết đã hoàn tất`, body, url: APP + "#commit", tag: "commit-won-ql", kind: "manual" } as PushData }))).catch(() => {});
  }
  return updated || won.length ? { updated, achieved: won.length } : null;
}
// Còn thiếu bao nhiêu để đạt cam kết: có target BI thì nói theo số (cái / triệu), không thì theo %
function needText(r: any, days: number) {
  const gap = Math.max(0, Number(r.target_pct) - Number(r.cur_pct ?? r.pct_now ?? 0));
  if (!r.base) return `${r.item}: còn ${Math.round(gap)}%`;
  const v = (gap * Number(r.base)) / 100, vn = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
  if (r.base_sl) { const n = Math.max(1, Math.ceil(v - 0.05)); return `${r.item}: còn ${n}${days > 1 && n >= days ? ` (hôm nay ${Math.ceil(n / days)})` : ""}`; }
  return `${r.item}: còn ${vn(v)}tr${days > 1 ? ` (hôm nay ${vn(v / days)}tr)` : ""}`;
}
// 1 lần mỗi sáng trong kỳ (sau ngày cam kết → ngày báo cáo): nhắc NV còn thiếu bao nhiêu; NV OFF hôm đó thì thôi
async function commitDaily(rd: any, cfg: Record<string, any>) {
  const vn = vnParts(), at = String(cfg.COMMIT_DAILY_HM ?? "08:15");
  if (!at || vn.date <= rd.round_date || vn.date > rd.next_date || vn.hm < at || vn.hm >= "20:00" || rd.daily_on === vn.date) return null;
  await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ daily_on: vn.date }) });
  const rows: any[] = await rest(`commitments?select=staff_id,item,target_pct,pct_now,cur_pct,base,base_sl&round_id=eq.${rd.id}&status=eq.committed&achieved_at=is.null&order=item`);
  if (!rows.length) return 0;
  const shifts: any[] = await rest(`shifts?select=staff_id,slots,ranges&d=eq.${vn.date}`).catch(() => []);
  const off = new Set(shifts.filter((s) => !s.slots?.length && !s.ranges?.length).map((s) => s.staff_id));
  const days = Math.max(1, Math.round((Date.parse(rd.next_date) - Date.parse(vn.date)) / 864e5));
  const by = new Map<string, any[]>(); for (const r of rows) if (!off.has(r.staff_id) && Number(r.target_pct) > Number(r.cur_pct ?? r.pct_now ?? 0)) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  if (!by.size) return 0;
  const left = vn.date === rd.next_date ? "hôm nay báo cáo" : `còn ${days} ngày`;
  await pushMany([...by.entries()].map(([sid, l]) => ({ staff_id: sid, data: { title: `🎯 Cam kết hôm nay · ${left}`, body: l.slice(0, 3).map((r) => needText(r, days)).join(" · ") + (l.length > 3 ? ` · +${l.length - 3} môn` : ""), url: APP + "#commit", tag: "commit-day-" + rd.id, kind: "nag" } as PushData }))).catch(() => {});
  return by.size;
}

// ---------- D71: yêu cầu sửa cam kết đã khoá → báo QL; QL duyệt / từ chối → báo NV ----------
async function commitReqPush() {
  const mark = (ids: number[], col: string) => rest(`commitments?id=in.(${ids.join(",")})`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ [col]: new Date().toISOString() }) });
  const [asks, done]: any[][] = await Promise.all([
    rest("commitments?select=id,staff_id,item,target_pct,req&req=not.is.null&req_pushed_at=is.null&achieved_at=is.null&limit=50"),
    rest("commitments?select=id,staff_id,item,req_ok,req_note&req_done_at=not.is.null&req_done_pushed_at=is.null&limit=50"),
  ]);
  if (asks.length) {
    await mark(asks.map((r) => r.id), "req_pushed_at");
    const [staff, mgr] = await Promise.all([rest("staff?select=id,name") as Promise<any[]>, rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null") as Promise<any[]>]);
    const body = asks.map((r) => `${short(staff.find((s) => s.id === r.staff_id)?.name || r.staff_id)}: ${r.item} ${r.target_pct ?? "?"}% → ${r.req.target}%`).join(" · ").slice(0, 180);
    const ids = [...new Set(mgr.map((x) => x.staff_id))];
    if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `✋ ${asks.length} yêu cầu sửa cam kết chờ duyệt`, body, url: APP + "#commit", tag: "commit-req", kind: "manual" } as PushData }))).catch(() => {});
  }
  if (done.length) {
    await mark(done.map((r) => r.id), "req_done_pushed_at");
    await pushMany(done.map((r) => ({ staff_id: r.staff_id, data: { title: r.req_ok ? `✅ Đã duyệt sửa cam kết: ${r.item}` : `✖ Không duyệt sửa cam kết: ${r.item}`, body: r.req_note || (r.req_ok ? "Cam kết đã cập nhật theo yêu cầu của bạn" : "Cam kết cũ vẫn giữ nguyên"), url: APP + "#commit", tag: "commit-req-" + r.id, kind: "manual" } as PushData }))).catch(() => {});
  }
  return asks.length || done.length ? { asked: asks.length, decided: done.length } : null;
}
