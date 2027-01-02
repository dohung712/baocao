// D175 Gửi vào nhóm LINE mà bot của tool đang nối (cài ở Siêu thị 351). Tin xếp vào line_outbox:
//   có người nhắn trong nhóm thì super351 gửi kèm (reply, không tốn hạn mức); quá giờ chờ thì lineFlush gửi bằng hạn mức (push, đếm theo số người trong nhóm)
import { rest, rpc, KEY, URL_BASE } from "./common.ts";
type Cfg = { token: string; group: string; enabled: boolean };
export type LineMsg = { type: "text"; text: string } | { type: "image"; originalContentUrl: string; previewImageUrl: string };
export const lineText = (text: string): LineMsg => ({ type: "text", text: text.slice(0, 4500).replace(/[\uD800-\uDBFF]$/, "") });
export const lineImg = (url: string): LineMsg => ({ type: "image", originalContentUrl: url, previewImageUrl: url });
export const plain = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export const LINE_ITEMS = ["day", "week", "busydl", "rsweek", "pics"];
export const lineOn = (cfg: Record<string, any>, id: string) => cfg.LINE_ITEMS?.[id] !== false;

export async function lineCfg(): Promise<Cfg | null> {
  const c = JSON.parse((await rest("private_settings?select=value&key=eq.SUPER351_LINE"))[0]?.value || "null");
  return c?.enabled && c.token && c.group ? c : null;
}
async function api(c: Cfg, path: string, body?: unknown, head: Record<string, string> = {}) {
  const r = await fetch("https://api.line.me/v2/bot/" + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json", ...head }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
  if (r.status === 409 && r.headers.get("x-line-accepted-request-id")) return {};   // lượt trước LINE đã nhận
  if (!r.ok) throw new Error("LINE " + r.status);
  return await r.json().catch(() => ({}));
}

// Xếp 1 tin (tối đa 5 mục, LINE tính là 1 tin). wait: số phút chờ người nhắn · until: giờ trễ nhất phải gửi · expire: quá giờ này thì bỏ. Trả về "" khi xếp được, không thì lý do
export async function lineQueue(kind: string, period: string, messages: LineMsg[], o: { wait?: number; until?: string; expire?: string } = {}) {
  try {
    if (!(await lineCfg())) return "LINE chưa bật";
    const now = Date.now(), end = o.expire ? Date.parse(o.expire) : now + 864e5, push = Math.min(now + (o.wait ?? 60) * 60000, o.until ? Date.parse(o.until) : Infinity, end);
    await rest("line_outbox?on_conflict=kind,period", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ kind, period, messages: messages.slice(0, 5), push_at: new Date(push).toISOString(), expire_at: new Date(end).toISOString() }) });
    return "";
  } catch (e) { return String((e as Error).message).slice(0, 200); }
}

// Còn đủ hạn mức cho 1 lần gửi cả nhóm không. Không hỏi được thì cứ gửi, LINE tự từ chối khi hết
export async function lineRoom(c: Cfg) {
  try {
    const q: any = await api(c, "message/quota"); if (q.type !== "limited") return true;
    const [u, m]: any[] = await Promise.all([api(c, "message/quota/consumption"), api(c, `group/${c.group}/members/count`)]);
    return Number(q.value) - Number(u.totalUsage) >= Number(m.count || 1);
  } catch { return true; }
}

// Gửi bằng hạn mức các tin đã hết giờ chờ. Hết hạn mức thì để nguyên, chờ người nhắn tới lúc hết hạn
export async function lineFlush() {
  const c = await lineCfg(); if (!c) return 0;
  const due: any[] = await rest(`line_outbox?select=id&status=in.(wait,sending)&push_at=lte.${encodeURIComponent(new Date().toISOString())}&expire_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
  if (!due.length || !(await lineRoom(c))) return 0;
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const m: any = await rpc("line_out_claim", { p_push: true }); if (!m?.id) break;
    try { await api(c, "message/push", { to: c.group, messages: m.messages }, { "X-Line-Retry-Key": `00000000-0000-4000-8000-${Number(m.id).toString(16).padStart(12, "0")}` }); await rpc("line_out_done", { p_id: m.id, p_ok: true, p_via: "push" }); n++; }
    catch (e) { await rpc("line_out_done", { p_id: m.id, p_ok: false, p_err: String((e as Error).message) }); break; }
  }
  return n;
}

// Webhook gọi khi có tin nhắn mới trong nhóm: kèm 1 tin đang chờ vào lời đáp. Tin LINE gửi lại hoặc quá 1 phút thì mã đáp đã hết hạn, bỏ qua
export const canReply = (e: any, group: string, now = Date.now()) => !!group && e?.type === "message" && e.source?.groupId === group && !!e.replyToken && !e.deliveryContext?.isRedelivery && Number.isFinite(e.timestamp) && e.timestamp > now - 50000;
export async function lineReplyNext(c: Cfg, replyToken: string) {
  if (!c.enabled) return false;
  const m: any = await rpc("line_out_claim", {}); if (!m?.id) return false;
  try { await api(c, "message/reply", { replyToken, messages: m.messages }); await rpc("line_out_done", { p_id: m.id, p_ok: true, p_via: "reply" }); return true; }
  catch (e) { await rpc("line_out_done", { p_id: m.id, p_ok: false, p_err: String((e as Error).message) }); return false; }
}

// Lưu ảnh, trả về link xem được 120 ngày
export async function putShot(path: string, png: Uint8Array) {
  const h = { apikey: KEY, Authorization: "Bearer " + KEY };
  const up = await fetch(`${URL_BASE}/storage/v1/object/thidua-v2/${path}`, { method: "POST", headers: { ...h, "Content-Type": "image/png", "x-upsert": "true" }, body: png as any });
  if (!up.ok) throw new Error("Lưu ảnh lỗi: " + (await up.text()).slice(0, 120));
  const sg = await fetch(`${URL_BASE}/storage/v1/object/sign/thidua-v2/${path}`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 120 }) });
  const j = await sg.json(); if (!j.signedURL) throw new Error("Không tạo được link ảnh.");
  return `${URL_BASE}/storage/v1${j.signedURL}`;
}
