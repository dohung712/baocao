// D40 📸 Kiểm tra ảnh báo cáo + 🚩 Canh bất thường (29/11/2026, chủ quản chốt: gắn cờ, QL quyết; không phát sinh chi phí)
//  • dupOldCheck (0 đồng): mỗi ảnh có "dấu vân tay" dHash (h) + ngày chụp (t) do máy NV tính lúc nộp (jobs.photos[].h / .t)
//      → ảnh gần giống ảnh của việc khác trong 60 ngày (lệch ≤ PHOTO_DUP_DIST bit) = ảnh trùng · chụp trước lúc nộp > 36 giờ = ảnh cũ
//  • aiSample: AI xem ảnh có đúng việc không — CHỈ ngẫu nhiên PHOTO_AI_RATE % việc quan trọng (giao tay / có trừ sao / nhóm Hình ảnh,
//      Hàng hóa, Vệ sinh), tối đa PHOTO_AI_DAILY việc / ngày, mỗi việc ≤ 2 ảnh nhỏ → nằm trong hạn mức miễn phí
//  • Có vấn đề → ai_findings + mục 📥 Duyệt "photo_flag" (✅ Ảnh đạt / ↩️ Bắt nộp lại)
//  • fraudDigest: FRAUD_TIME (22:30) gom bất thường trong ngày (kể cả nộp dồn ≥ 5 việc / 10 phút) → Admin (Telegram) + QL (thông báo)
import { rest, vnParts, addDays, gemini } from "./common.ts";
import { aiKey } from "./advisor.ts";
import { pushMany, type PushData } from "./webpush.ts";
import { tgAdmins } from "./receipt.ts";
import { tgOn } from "./tg-on.ts";   // D175

const APP = "https://dohung712.github.io/baocao/v2/";
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const hm = (iso: string) => vnParts(new Date(iso)).hm;
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const setSetting = (key: string, value: unknown) => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  body: JSON.stringify({ key, value, updated_by: "tu-dong", updated_at: new Date().toISOString() }) });
const getSetting = async (key: string) => (await rest(`settings?select=value&key=eq.${key}`))[0]?.value;
const HEX = /^[0-9a-f]{16}$/;
function dist(a: string, b: string) { let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; }
const toB64 = (buf: ArrayBuffer) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

async function finding(f: { key: string; d: string; kind: string; staff_id: string; job_id: number; title: string; detail: string; data?: unknown }) {
  await rest("ai_findings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ ...f, data: f.data || {} }) });
}
// Gắn cờ 1 việc vào 📥 Duyệt (gộp lý do nếu đã có mục đang mở)
async function flag(j: any, reasons: string[], names: Map<string, string>) {
  const sid = j.done_staff || j.staff_id, key = "pf:" + j.id;
  const cur = (await rest(`agent_items?select=id,detail,status&key=eq.${encodeURIComponent(key)}`))[0];
  const detail = [...new Set([...(cur?.status === "open" ? String(cur.detail || "").split(" · ") : []), ...reasons])].filter(Boolean).join(" · ").slice(0, 900);
  await rest("agent_items?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({
    key, kind: "photo_flag", staff_id: sid, job_id: j.id, title: j.title, detail, needs_decision: true,
    data: { name: names.get(sid) || sid, photos: (j.photos || []).map((p: any) => ({ id: p.id, url: p.url })), done_at: j.done_at },
    status: "open", digest_at: null, alerted_at: null, decided_at: null, decided_by: null, note: "", updated_at: new Date().toISOString() }) });
}

// ---------- Ảnh trùng / ảnh cũ ----------
async function dupOldCheck(cfg: Record<string, any>) {
  const since = new Date(Date.now() - 2 * 864e5).toISOString();
  const fresh: any[] = await rest(`jobs?select=id,staff_id,done_staff,title,done_at,photos&status=eq.done&pchk_at=is.null&done_at=gte.${encodeURIComponent(since)}&order=done_at&limit=150`);
  if (!fresh.length) return null;
  const withH = fresh.filter((j) => (j.photos || []).some((p: any) => HEX.test(String(p?.h || ""))));
  let flagged = 0;
  if (withH.length) {
    const hist: any[] = await rest(`jobs?select=id,staff_id,done_staff,title,done_at,photos&status=eq.done&done_at=gte.${encodeURIComponent(new Date(Date.now() - 60 * 864e5).toISOString())}&photos->0->>h=not.is.null&limit=8000`);
    const pool = hist.flatMap((j) => (j.photos || []).filter((p: any) => HEX.test(String(p?.h || ""))).map((p: any) => ({ h: String(p.h), j })));
    const staff: any[] = await rest("staff?select=id,name");
    const names = new Map(staff.map((s) => [s.id, short(s.name)]));
    const maxD = Math.max(0, Math.min(10, Number(cfg.PHOTO_DUP_DIST ?? 4)));
    for (const j of withH) {
      const reasons: string[] = [], d = vnParts(new Date(j.done_at)).date, sid = j.done_staff || j.staff_id;
      (j.photos || []).forEach((p: any, i: number) => {
        if (HEX.test(String(p?.h || ""))) {
          const hit = pool.find((x) => x.j.id !== j.id && dist(x.h, p.h) <= maxD);
          if (hit) {
            const other = hit.j.done_staff || hit.j.staff_id, txt = `ảnh ${i + 1} trùng ảnh việc "${hit.j.title}" của ${names.get(other) || other} ${dmy(vnParts(new Date(hit.j.done_at)).date)}`;
            reasons.push("🔁 " + txt);
            finding({ key: `dup:${j.id}:${i}`, d, kind: "dup", staff_id: sid, job_id: j.id, title: j.title, detail: txt, data: { other_job: hit.j.id, other_staff: other } });
          }
        }
        const t = Date.parse(String(p?.t || ""));
        if (t && Date.parse(j.done_at) - t > 36 * 3600e3) {
          const days = Math.round((Date.parse(j.done_at) - t) / 864e5), txt = `ảnh ${i + 1} chụp từ ${dmy(vnParts(new Date(t)).date)} (${days} ngày trước khi nộp)`;
          reasons.push("🕰️ " + txt);
          finding({ key: `old:${j.id}:${i}`, d, kind: "old", staff_id: sid, job_id: j.id, title: j.title, detail: txt, data: { taken: p.t } });
        }
      });
      if (reasons.length) { await flag(j, reasons, names); flagged++; }
    }
  }
  for (let i = 0; i < fresh.length; i += 150) await rest(`jobs?id=in.(${fresh.slice(i, i + 150).map((j) => j.id).join(",")})`, { method: "PATCH", body: JSON.stringify({ pchk_at: new Date().toISOString() }) });
  return { checked: fresh.length, flagged };
}

// ---------- AI xem ảnh có đúng việc (lấy mẫu, có hạn mức) ----------
async function aiSample(cfg: Record<string, any>) {
  const vn = vnParts(), cap = Math.max(0, Math.min(100, Number(cfg.PHOTO_AI_DAILY ?? 15))), rate = Math.max(0, Math.min(100, Number(cfg.PHOTO_AI_RATE ?? 30)));
  const cnt = (await getSetting("PHOTO_AI_COUNT")) || {};
  let n = cnt.d === vn.date ? Number(cnt.n) || 0 : 0;
  if (n >= cap || vn.hm < "07:00" || vn.hm > "23:00") return null;
  const cands: any[] = await rest(`jobs?select=id,staff_id,done_staff,title,detail,done_at,photos,type_id,template_id,src,pen_late,pen_miss&status=eq.done&excused=eq.false&ai_at=is.null&proof=in.(photo,check)&done_at=gte.${encodeURIComponent(new Date(Date.now() - 3 * 3600e3).toISOString())}&order=done_at.desc&limit=80`);
  if (!cands.length) return null;
  const types: any[] = await rest("job_types?select=id,name");
  const tn = new Map(types.map((t) => [t.id, String(t.name || "")]));
  const important = (j: any) => (!j.template_id && !j.src) || Number(j.pen_late) > 0 || Number(j.pen_miss) > 0 || /hình ảnh|hàng hóa|hàng hoá|vệ sinh/i.test(tn.get(j.type_id) || "");
  const pick: any[] = [], skip: number[] = [];
  for (const j of cands) {
    const ok = (j.photos || []).length && important(j) && !/chụp màn hình/i.test(`${j.title} ${j.detail}`) && (Number(j.id) * 2654435761 % 4294967296) % 100 < rate;
    if (ok && pick.length < 3 && n + pick.length < cap) pick.push(j); else if (!ok) skip.push(j.id);
  }
  if (skip.length) await rest(`jobs?id=in.(${skip.join(",")})`, { method: "PATCH", body: JSON.stringify({ ai_at: new Date().toISOString(), ai_note: "bỏ qua (không lấy mẫu)" }) });
  if (!pick.length) return { skipped: skip.length };
  const key = await aiKey(), staff: any[] = await rest("staff?select=id,name"), names = new Map(staff.map((s) => [s.id, short(s.name)]));
  let flagged = 0;
  for (const j of pick) {
    const parts: any[] = [];
    for (const p of (j.photos || []).slice(0, 2)) {
      const r = await fetch(String(p.id || "").startsWith("sb:") ? String(p.url) : `https://drive.google.com/thumbnail?id=${encodeURIComponent(p.id)}&sz=w640`, { redirect: "follow" }).catch(() => null);
      if (r?.ok && /^image\//.test(r.headers.get("content-type") || "")) parts.push({ inline_data: { mime_type: r.headers.get("content-type")!.split(";")[0], data: toB64(await r.arrayBuffer()) } });
    }
    let note = "không tải được ảnh", bad = false;
    if (parts.length) {
      n++;
      const prompt = `Bạn kiểm tra ảnh báo cáo công việc của nhân viên siêu thị điện máy (Thế Giới Di Động / Topzone).
Việc: "${j.title}". Yêu cầu: ${String(j.detail || "(không ghi)").slice(0, 400)}
Xem ${parts.length} ảnh NV nộp: ảnh có đúng nội dung việc không?
Trả JSON {"match":"yes"|"no"|"unsure","reason":"lý do ngắn tiếng Việt"}. CHỈ trả "no" khi rõ ràng không liên quan (ảnh đen / mờ không thấy gì, selfie, ảnh không phải nơi làm việc, chụp thứ khác hẳn yêu cầu). Không chắc → "unsure".`;
      try {
        const out = JSON.parse(await gemini(key, { contents: [{ role: "user", parts: [{ text: prompt }, ...parts] }], generationConfig: { temperature: 0, maxOutputTokens: 400, responseMimeType: "application/json" } }, "bulk"));
        bad = out.match === "no"; note = `${out.match === "yes" ? "✓ đúng việc" : out.match === "no" ? "✗ không khớp" : "? chưa chắc"}: ${String(out.reason || "").slice(0, 160)}`;
      } catch (e) { note = "AI lỗi: " + String((e as Error).message).slice(0, 100); }
    }
    await rest(`jobs?id=eq.${j.id}`, { method: "PATCH", body: JSON.stringify({ ai_at: new Date().toISOString(), ai_note: note.slice(0, 300) }) });
    if (bad) {
      const d = vnParts(new Date(j.done_at)).date, sid = j.done_staff || j.staff_id;
      await finding({ key: `ai:${j.id}`, d, kind: "ai", staff_id: sid, job_id: j.id, title: j.title, detail: "AI: " + note });
      await flag(j, ["🤖 AI: " + note], names); flagged++;
    }
  }
  await setSetting("PHOTO_AI_COUNT", { d: vn.date, n });
  return { ai: pick.length, flagged, today: n, cap };
}

export async function photoTick(cfg: Record<string, any>) {
  if (cfg.PHOTO_FLAG_ON === false) return null;   // 30/11/2026 chủ quản tạm ẩn gắn cờ ảnh (bật lại: settings PHOTO_FLAG_ON = true)
  const out: Record<string, unknown> = {};
  try { const r = await dupOldCheck(cfg); if (r) out.dup = r; } catch (e) { out.dupError = String((e as Error).message).slice(0, 120); }
  if (cfg.PHOTO_AI_ON !== false) try { const r = await aiSample(cfg); if (r) out.ai = r; } catch (e) { out.aiError = String((e as Error).message).slice(0, 120); }
  return Object.keys(out).length ? out : null;
}

// ---------- 🚩 Bản tin bất thường cuối ngày ----------
const KIND: Record<string, string> = { dup: "🔁 Ảnh trùng", old: "🕰️ Ảnh cũ", ai: "🤖 AI: ảnh không khớp việc", batch: "⏱️ Nộp dồn" };
export async function fraudDigest(cfg: Record<string, any>, force = false, send = true) {
  if (cfg.FRAUD_ON === false && !force) return null;
  const vn = vnParts(), at = String(cfg.FRAUD_TIME || "22:30");
  if (!force && (vn.hm < at || (await getSetting("FRAUD_SENT")) === vn.date)) return null;
  const from = encodeURIComponent(`${vn.date}T00:00:00+07:00`), to = encodeURIComponent(`${addDays(vn.date, 1)}T00:00:00+07:00`);
  // nộp dồn: ≥ 5 việc trong 10 phút (cùng người nộp)
  const done: any[] = await rest(`jobs?select=id,staff_id,done_staff,title,done_at&status=eq.done&excused=eq.false&done_at=gte.${from}&done_at=lt.${to}&order=done_at&limit=5000`);
  const by = new Map<string, any[]>(); for (const j of done) { const s = j.done_staff || j.staff_id; if (!j.done_staff || j.done_staff === j.staff_id) by.set(s, [...(by.get(s) || []), j]); }
  for (const [sid, l] of by) {
    let best = 0, bi = 0;
    for (let i = 0, k = 0; i < l.length; i++) { while (Date.parse(l[i].done_at) - Date.parse(l[k].done_at) > 10 * 60e3) k++; if (i - k + 1 > best) { best = i - k + 1; bi = k; } }
    if (best >= 5) await finding({ key: `batch:${vn.date}:${sid}`, d: vn.date, kind: "batch", staff_id: sid, job_id: l[bi].id, title: `${best} việc`, detail: `nộp ${best} việc trong 10 phút (${hm(l[bi].done_at)}–${hm(l[bi + best - 1].done_at)}): ${l.slice(bi, bi + best).map((x) => x.title).slice(0, 5).join(", ")}` });
  }
  const list: any[] = await rest(`ai_findings?select=kind,staff_id,title,detail&d=eq.${vn.date}&order=staff_id,kind&limit=300`);
  if (!force) await setSetting("FRAUD_SENT", vn.date);
  if (!list.length) return { findings: 0 };
  const staff: any[] = await rest("staff?select=id,name"), nm = (id: string) => short(staff.find((s) => s.id === id)?.name || id);
  const per = new Map<string, any[]>(); for (const f of list) per.set(f.staff_id || "-", [...(per.get(f.staff_id || "-") || []), f]);
  const text = `🚩 BẤT THƯỜNG HÔM NAY ${dmy(vn.date)} (${list.length} điểm, ${per.size} NV)\n\n` + [...per.entries()].map(([sid, l]) => `👤 ${nm(sid)}\n` + l.slice(0, 6).map((f) => `• ${KIND[f.kind] || f.kind}: ${f.kind === "batch" ? f.detail : `"${f.title}" — ${f.detail}`}`).join("\n")).join("\n\n")
    + `\n\nẢnh bị gắn cờ nằm ở 📥 Duyệt (✅ Ảnh đạt / ↩️ Bắt nộp lại). Đây là dấu hiệu để kiểm tra, chưa phải kết luận vi phạm.`;
  if (!send) return { findings: list.length, text };
  const tg = tgOn(cfg, "fraud") ? await tgAdmins(text).catch(() => 0) : 0;
  const mgr: any[] = await rest("memberships?select=staff_id&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null").catch(() => []);
  const ids = [...new Set(mgr.map((m) => m.staff_id))];
  if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title: `🚩 ${list.length} dấu hiệu bất thường hôm nay`, body: [...per.keys()].slice(0, 5).map(nm).join(", "), url: APP + "#ai", tag: "fraud-" + vn.date, kind: "manual" } as PushData }))).catch(() => {});
  return { findings: list.length, tg, push: ids.length, text };
}
