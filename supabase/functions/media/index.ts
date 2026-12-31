// Edge Function "media" (D167): tab Truyền thông. Gọi mỗi 5 phút (pg_cron, x-cron-secret).
//  1. Nhắc người phụ trách trước hạn (thông báo đẩy), báo chủ quản khi quá hạn còn thiếu (tin Telegram riêng, không gửi nhóm).
//  2. 18:00, còn thiếu thì 22:00 (REGION_AT): chép số Roadshow / MXH / Livestream của cả TGDĐ và Topzone lên bảng của Vùng và ảnh vào thư mục của Vùng, qua Apps Script Drive chính.
//     Ảnh cần Apps Script bản 9. Không ghi đè ô người khác đã điền số khác. Chép xong mỗi lượt thì báo kết quả; lượt 22:00 chỉ báo khi lượt trước còn thiếu.
//  mode "tick": lịch · "check" | "sync": quản lý bấm trong tool (check chỉ đọc, không ghi).
import { addDays, CORS, json, KEY, member, rest, rpc, tgFetch, URL_BASE, vnParts } from "../_shared/common.ts";
import { drive, driveVersion } from "../_shared/drive.ts";
import { privateChats } from "../_shared/greview-tg.ts";
import { pushMany } from "../_shared/webpush.ts";
import { copied, counts, diff, FIELDS, files, locate, moveText, workText, notes, pass, regionText, type Facts } from "../_shared/mediaday.ts";

const MAX_FILES = 24, TEMP = ["Tool Báo Cáo", "06 - Truyền thông chờ chép sang Vùng"], LINK = "https://dohung712.github.io/baocao/v2/#media";
const log = (kind: string, period: string, ok: boolean, detail: string) => rest("notify_log", { method: "POST", body: JSON.stringify({ kind, period, ok, detail: detail.slice(0, 500) }) }).catch(() => {});
const sent = async (kind: string, period: string) => (await rest(`notify_log?select=id&kind=eq.${kind}&ok=eq.true&period=eq.${period}&limit=1`)).length > 0;

async function tell(text: string) {   // chỉ tin nhắn riêng của chủ quản
  const [cfg, tok, own] = await Promise.all([rest("settings?select=value&key=eq.NOTIFY_CHAT_IDS"), rest("private_settings?select=value&key=eq.TELEGRAM_BOT_TOKEN"), rest("memberships?select=staff_id&active=eq.true&role=eq.owner&staff_id=not.is.null")]);
  const chats = privateChats({ NOTIFY_CHAT_IDS: cfg[0]?.value }), token = tok[0]?.value; let ok = 0;
  for (const chat of token ? chats : []) {
    const r = await (await tgFetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: text + `\n${LINK}`, parse_mode: "HTML", disable_web_page_preview: true }) })).json();
    if (r.ok) ok++;
  }
  const line = text.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").split("\n").filter(Boolean);
  const p = await pushMany([...new Set((own as any[]).map((x) => String(x.staff_id)))].map((id) => ({ staff_id: id, data: { title: line[0], body: line.slice(1).join("\n"), tag: "media", url: LINK, kind: "media", now: true } }) as any)).catch(() => ({ sent: 0 }));
  if (!ok && !p.sent) throw new Error("Chưa gửi được cảnh báo tới chủ quản.");
}

// Báo dời lịch roadshow vào nhóm LINE mà bot của tool đang nối (cài ở Siêu thị 351). LINE tắt hoặc gửi lỗi thì nhắn riêng chủ quản, không để mất tin
async function moves() {
  const l = (await rpc("media_moves", {})) || [], w = (await rpc("work_moves_out", {}).catch(() => [])) || []; if (!l.length && !w.length) return false;   // D169: thêm TikTok, trực vệ sinh
  const text = [l.length && moveText(l), w.length && workText(w)].filter(Boolean).join("\n\n"); let err = "LINE chưa bật";
  try {
    const c = JSON.parse((await rest("private_settings?select=value&key=eq.SUPER351_LINE"))[0]?.value || "null");
    if (c?.enabled && c.token && c.group) {
      const r = await fetch("https://api.line.me/v2/bot/message/push", { method: "POST", headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: JSON.stringify({ to: c.group, messages: [{ type: "text", text: text.slice(0, 4900) }] }), signal: AbortSignal.timeout(10000) });
      err = r.ok ? "" : "LINE " + r.status;
    }
  } catch (e) { err = String((e as Error).message); }
  await log(err ? "media-line-error" : "media-line", vnParts().date, !err, err || `${l.length + w.length} lượt`);
  if (err) await tell(text.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "\nChưa gửi được lên LINE.");
  return true;
}

async function readRow(rg: any, d: string) {
  for (const skip of [0, 480]) {
    const r = await drive({ action: "sheet_read", sheet: rg.sheet, tab: rg.tab, skip });
    if (skip && !r.skip) break;   // Apps Script bản cũ chỉ đọc được 500 dòng đầu
    const head = skip ? await headOf(rg) : [], hit = locate([...head, ...r.values], d, String(rg.store), skip ? skip - head.length : 0);
    if (hit?.row) return hit; if (hit && hit.n > 1) throw new Error("Bảng Vùng có nhiều hơn 1 dòng cho ngày này."); if (!hit) throw new Error("Bảng Vùng đã đổi cột, tool chưa dám ghi.");
  }
  throw new Error("Không thấy dòng của siêu thị trong ngày này ở bảng Vùng.");
}
let headMem: string[][] = [];
async function headOf(rg: any) { if (!headMem.length) { const v: string[][] = (await drive({ action: "sheet_read", sheet: rg.sheet, tab: rg.tab })).values, i = v.findIndex((r) => r.some((c) => /siêu thị/i.test(c)) && r.some((c) => c.trim() === "Ngày")); headMem = i < 0 ? [] : [v[i]]; } return headMem; }

async function photo(key: string) {
  const r = await fetch(`${URL_BASE}/storage/v1/object/thidua-v2/${key.slice(3).split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: KEY, Authorization: "Bearer " + KEY } });
  if (!r.ok) throw new Error("Không đọc được ảnh trong tool (" + r.status + ")");
  const b = new Uint8Array(await r.arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
}

const inRange = (rg: any, d: string) => rg?.on === true && (!rg.from || d >= rg.from) && (!rg.to || d <= rg.to);
async function sync(f: Facts) {
  const rg = f.cfg.region, d = f.d, want = counts(f), all = files(f, String(rg.store)), g = f.region || {}, done: Record<string, string> = { ...(g.files || {}) }, was: Record<string, number> = { ...(g.sent || {}) };
  const todo = all.filter((x) => !copied(done[x.key])), stale = FIELDS.some(([k]) => want[k] !== null && was[k] !== want[k]);
  if (!stale && !todo.length && g.state) return null;   // không có gì mới
  if (!(await rpc("media_region_lock", { p_date: d }))) return null;   // lượt trước còn đang chép
  let clash: any[] = [], err = "";
  try {
    if (FIELDS.some(([k]) => want[k] !== null)) {
      const hit = await readRow(rg, d), x = diff(hit.cells as any, want, was); clash = x.clash;
      const cells = Object.entries(x.write).map(([k, v]) => [(hit.head.at as any)[k] + 1, v]);
      if (cells.length) await drive({ action: "sheet_row", sheet: rg.sheet, tab: rg.tab, row: hit.row, cells });
      Object.assign(was, x.ok, x.write);
      await rest(`media_region?d=eq.${d}`, { method: "PATCH", body: JSON.stringify({ sent: was }) });   // nhớ ngay, lỗi ở phần ảnh cũng không ghi nhầm lần sau
    }
    if (todo.length) {
      if ((await driveVersion()) < 9) {   // chưa ghi được vào folder Vùng: để sẵn ở Drive của chủ quản
        for (const x of todo.filter((x) => !done[x.key]).slice(0, MAX_FILES)) {
          const r = await drive({ path: [...TEMP, d], name: x.name, mime: "image/jpeg", data: await photo(x.key) });
          done[x.key] = "tam:" + r.id; await rest(`media_region?d=eq.${d}`, { method: "PATCH", body: JSON.stringify({ files: done }) });
        }
        err = "Ảnh chưa sang được folder Vùng, tool đã để sẵn trong Drive của bạn. Apps Script cần cập nhật bản 9.";
      }
      else for (const x of todo.slice(0, MAX_FILES)) {
        const folder = rg.folders?.[x.field]; if (!folder) { err = "Chưa cài thư mục ảnh của Vùng."; break; }
        const r = await drive({ action: "upload_to", folder, name: x.name, mime: "image/jpeg", data: await photo(x.key) });
        done[x.key] = r.id; await rest(`media_region?d=eq.${d}`, { method: "PATCH", body: JSON.stringify({ files: done }) });
      }
    }
  } catch (e) { err = String((e as Error).message); }
  const n = all.filter((x) => copied(done[x.key])).length, t = regionText(f, String(rg.store), want, { clash, filesDone: n, filesAll: all.length, err });
  await rest(`media_region?d=eq.${d}`, { method: "PATCH", body: JSON.stringify({ sent: was, files: done, state: err ? "err" : t.good ? "ok" : "part", msg: t.text.replace(/<[^>]+>/g, "").slice(0, 900), busy_until: null, at: new Date().toISOString() }) });
  return t;
}

async function tick(force = false) {
  const now = vnParts(), f: Facts = await rpc("media_facts", { p_date: now.date }), out: string[] = [];
  if (f.cfg.from && now.date < f.cfg.from) return ["chưa tới ngày bắt đầu"];
  for (const n of notes(f, now.hm)) {
    const kind = "media-" + n.key; if (await sent(kind, now.date)) continue;
    try {
      if (n.to === "ql") await tell(n.text!); else await pushMany(n.push!.map((p) => ({ staff_id: p.staff, data: { title: p.title, body: p.body, tag: "media", url: LINK, kind: "media", now: true } }) as any));
      await log(kind, now.date, true, "auto"); out.push(n.key);
    } catch (e) { await log(kind + "-error", now.date, false, String((e as Error).message)); }
  }
  try { if (await moves()) out.push("line"); } catch (e) { await log("media-line-error", now.date, false, String((e as Error).message)); }
  const lot = force ? 2 : pass(now.hm);
  if (inRange(f.cfg.region, now.date) && lot) {
    const last = lot === 2 ? (await rest(`media_region?select=state&d=eq.${now.date}`))[0]?.state : "", key = "media-region" + (lot === 2 ? "2" : "");
    await sync(f); out.push("vung");
    if (last !== "ok" && !force && !(await sent(key, now.date))) {
      const g = (await rest(`media_region?select=msg,state&d=eq.${now.date}`))[0];
      if (g?.state !== "ok" && Number(now.hm.slice(3)) < 10) return out;   // còn thiếu: chờ các lần thử lại trong 10 phút đầu rồi mới báo
      const [a, ...b] = String(g?.msg || "⚠️ Chưa có gì để báo cáo lên bảng Vùng").replace(/&/g, "&amp;").replace(/</g, "&lt;").split("\n");
      try { await tell([`<b>${a}</b>`, ...b, lot === 1 && g?.state !== "ok" ? "22:00 tool chép lại lần nữa." : ""].filter(Boolean).join("\n")); await log(key, now.date, true, g?.state || ""); } catch (e) { await log("media-region-error", now.date, false, String((e as Error).message)); }
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({})), mode = String(body.mode || "");
    if (mode === "tick") {
      const s = (await rest("private_settings?select=value&key=eq.CRON_SECRET"))[0]?.value;
      if (!s || req.headers.get("x-cron-secret") !== s) return json({ status: "error", message: "forbidden" }, 403);
      const job = tick(body.region === true).catch((e) => log("media-error", vnParts().date, false, String(e?.message || e))), rt = (globalThis as any).EdgeRuntime;
      if (rt?.waitUntil) { rt.waitUntil(job); return json({ status: "success", queued: true }); }
      return json({ status: "success", done: await job });
    }
    const m = await member(req); if (!["owner", "manager"].includes(m.role)) throw new Error("Chỉ quản lý được dùng chức năng này.");
    const today = vnParts().date, d = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || "")) ? String(body.date) : today, f: Facts = await rpc("media_facts", { p_date: d }), rg = f.cfg.region;
    if (mode === "check") {
      const v = await driveVersion(), hit = await readRow(rg, d);
      return json({ status: "success", message: `Đọc được bảng Vùng, dòng ${hit.row}. ` + (v >= 9 ? "Chép ảnh: sẵn sàng." : "Chép ảnh: Apps Script cần cập nhật bản 9."), cells: hit.cells, version: v });
    }
    if (mode === "sync") {
      if (d > today || d < addDays(today, -7)) throw new Error("Chỉ chép được trong 7 ngày gần đây.");
      if (!inRange(rg, d)) throw new Error("Ngày này nằm ngoài kỳ báo cáo của Vùng, hoặc chưa bật.");
      const t = await sync(f); return json({ status: "success", good: t?.good ?? true, message: t ? t.text.replace(/<[^>]+>/g, "") : "Bảng Vùng đã đủ, không có gì mới." });
    }
    throw new Error("Chế độ không hợp lệ.");
  } catch (e) { return json({ status: "error", message: (e as Error).message || "Lỗi" }); }
});
