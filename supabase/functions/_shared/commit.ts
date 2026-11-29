// D41 🎯 Vòng cam kết T2 – T5 — phần chạy tự động (cron 10 phút của Edge Function advisor):
//  • commitPushOpen: QL vừa mở vòng → báo ngay từng NV "cam kết trước 9:00"
//  • 8:30 và 8:50: nhắc NV chưa cam kết · 9:00 (COMMIT_DEADLINE_HM): chưa cam kết → "không cam kết" (vẫn cam kết bù được, ghi trễ)
//  • 11:30 (COMMIT_SUMMARY_HM): tổng hợp cam kết + hành động từng NV → QL qua Telegram (nhóm QL AGENT_CHAT_IDS, chưa có thì Admin) + thông báo đẩy
//  • Chấm Đạt / Chưa đạt: kỳ sau, khi có ảnh BI thẻ NV mới (số liệu ≥ ngày trước kỳ sau) → % môn ≥ % cam kết = Đạt (chưa cộng / trừ sao)
import { rest, vnParts, addDays } from "./common.ts";
import { pushMany, type PushData } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";
import { tgPlain } from "./advisor.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const hmOf = (iso: string) => vnParts(new Date(iso)).hm;
const norm = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const LBL: Record<string, string> = { hoc: "📚 Đi học", tangca: "⏰ Tăng ca", video: "🎬 Video", rs: "🏃 RS", khac: "✍️" };

export async function commitPushOpen(roundId: number) {
  const rows: any[] = await rest(`commitments?select=staff_id,item&round_id=eq.${roundId}&status=eq.pending`);
  const rd = (await rest(`commit_rounds?select=deadline,next_date&id=eq.${roundId}`))[0];
  const by = new Map<string, string[]>(); for (const r of rows) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r.item]);
  if (!by.size) return { staff: 0 };
  const r = await pushMany([...by.entries()].map(([sid, items]) => ({ staff_id: sid, data: { title: `🎯 Cam kết ${items.length} môn trước ${hmOf(rd.deadline)}`, body: `${items.slice(0, 4).join(", ")}${items.length > 4 ? "…" : ""} — mục tiêu tới ${dm(rd.next_date)}, bấm để cam kết`, url: APP + "#commit", tag: "commit-" + roundId, kind: "manual" } as PushData })));
  return { staff: by.size, pushed: r.staff };
}

export async function commitTick(cfg: Record<string, any>) {
  const vn = vnParts(), now = Date.now(), out: Record<string, unknown> = {};
  const rounds: any[] = await rest(`commit_rounds?select=*&round_date=gte.${addDays(vn.date, -10)}&order=round_date.desc&limit=6`);
  for (const rd of rounds) {
    const dl = Date.parse(rd.deadline);
    // nhắc 30 phút và 10 phút trước hạn
    const left = (dl - now) / 60000;
    if (left > 0 && left <= 32 && (!rd.remind_at || Date.parse(rd.remind_at) < dl - 25 * 60000 && left <= 12)) {
      const p: any[] = await rest(`commitments?select=staff_id&round_id=eq.${rd.id}&status=eq.pending`);
      const ids = [...new Set(p.map((x) => x.staff_id))];
      if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `⏰ Còn ${Math.round(left)} phút: cam kết môn yếu`, body: `Hạn ${hmOf(rd.deadline)} — bấm để cam kết mục tiêu + hành động`, url: APP + "#commit", tag: "commit-rm-" + rd.id, kind: "nag" } as PushData }))).catch(() => {});
      await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ remind_at: new Date().toISOString() }) });
      out.remind = ids.length;
    }
    // quá hạn: chưa cam kết → "không cam kết"
    if (now >= dl && !rd.auto_at) {
      const p: any[] = await rest(`commitments?round_id=eq.${rd.id}&status=eq.pending`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "none" }) });
      const ids = [...new Set(p.map((x) => x.staff_id))];
      if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: "⚠️ Bạn chưa cam kết môn yếu", body: "Quá hạn — vẫn cam kết bù được (ghi trễ), quản lý đã được báo", url: APP + "#commit", tag: "commit-none-" + rd.id, kind: "over" } as PushData }))).catch(() => {});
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
  const tg = chats.length ? await tgPlain(chats, text).catch(() => 0) : await tgAdmins(text).catch(() => 0);
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const ids = [...new Set(mgr.map((m) => m.staff_id))];
  if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `🎯 Cam kết ${dm(rd.round_date)}: ${done}/${rows.length} môn`, body: `${[...by.keys()].filter((s) => by.get(s)!.every((r) => r.status === "pending" || r.status === "none")).map(nm).join(", ") || "Mọi NV đã cam kết"}`, url: APP + "#commit", tag: "commit-sum-" + rd.id, kind: "manual" } as PushData }))).catch(() => {});
  return { tg, push: ids.length };
}

async function commitEval(rd: any) {
  const rows: any[] = await rest(`commitments?select=id,staff_id,item,target_pct,verdict,pct_new&round_id=eq.${rd.id}&verdict=is.null`);
  if (!rows.length) { await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ eval_at: new Date().toISOString() }) }); return { done: true }; }
  const month = rd.next_date.slice(0, 7);
  const cards: any[] = await rest(`bi_files?select=staff_id,data_through,data&kind=eq.staff_card&status=eq.ok&month=eq.${month}&data_through=gte.${addDays(rd.next_date, -1)}&order=data_through.desc&limit=300`);
  let n = 0;
  for (const r of rows) {
    const c = cards.find((x) => x.staff_id === r.staff_id); if (!c) continue;
    const p = (c.data?.programs || []).find((x: any) => norm(x.name) === norm(r.item));
    if (!p || p.pct === null || p.pct === undefined) continue;
    const v = r.target_pct !== null && Number(p.pct) >= Number(r.target_pct) ? "dat" : "chua";
    await rest(`commitments?id=eq.${r.id}`, { method: "PATCH", body: JSON.stringify({ pct_new: Number(p.pct), verdict: v }) }); n++;
  }
  // quá 3 ngày sau kỳ sau mà vẫn thiếu ảnh BI → dừng chấm tự động (QL xem tay)
  if (n === rows.length || vnParts().date > addDays(rd.next_date, 3)) await rest(`commit_rounds?id=eq.${rd.id}`, { method: "PATCH", body: JSON.stringify({ eval_at: new Date().toISOString() }) });
  return { graded: n, left: rows.length - n };
}
