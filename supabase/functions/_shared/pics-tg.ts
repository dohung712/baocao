// D135 Máy chủ tự gửi 5 ảnh sáng (exports.ts) vào Telegram, không cần máy ở siêu thị.
//   Đủ doanh thu + thi đua 2 siêu thị + thẻ nhân viên của hôm qua thì gửi ngay; trễ nhất MAIL_LATE (09:30) gửi phần đang có, ghi rõ thiếu gì.
//   Lần đầu thiếu số siêu thị thì khi đủ gửi thêm 1 lần. Mỗi ảnh vẽ ở 1 lượt gọi riêng (notify {mode: draw}) vì mỗi lượt chỉ có 2 giây xử lý.
import { rest, rpc, vnParts, addDays, tgFetch, URL_BASE } from "./common.ts";
import { exportImages } from "./exports.ts";
import { MAIL_LATE } from "./morning-lib.ts";
import { minOf } from "./dayplan-lib.ts";
import { streaks, teleText } from "./streak-lib.js";   // D151
import { lineCfg, lineFlush, lineImg, lineOn, lineQueue, putShot } from "./line.ts";   // D175

export const PICS = "pics5", MAX_ERR = 3, EXTRA = " bổ sung";
export type To = { token: string; chats: string[]; secret: string };
const SELF = `${URL_BASE}/functions/v1/notify`, DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7), esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const state = (n: number) => (n ? `thiếu ${n} số siêu thị` : "đủ số");

export const callSelf = (secret: string, body: unknown) => fetch(SELF, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": secret }, body: JSON.stringify(body) });
const errsOf = async (date: string) => ((await rest(`notify_log?select=id&kind=eq.${PICS}-error&period=like.${date}*`)) as any[]).length;

// tới lượt gửi thì trả về period để ghi nhật ký (chống gửi trùng), chưa tới thì null
export async function picsDue(cfg: Record<string, any>, now: { date: string; hm: string }): Promise<string | null> {
  if (now.hm >= "22:00") return null;
  const sent: any[] = await rest(`notify_log?select=period,detail&kind=eq.${PICS}&ok=eq.true&period=like.${now.date}*`);
  const first = sent.find((r) => r.period === now.date);
  if (sent.some((r) => r.period === now.date + EXTRA) || (first && !/^thiếu/.test(first.detail || "")) || (await errsOf(now.date)) >= MAX_ERR) return null;
  const c: any = await exportImages(cfg, true, "check"); if (!c) return null;
  if (first) return c.missing.length ? null : now.date + EXTRA;
  return now.hm >= MAIL_LATE || !(c.missing.length + c.oldCards.length) ? now.date : null;
}

export function picsCaption(date: string, missing: string[], oldCards: string[], extra = false, count = 5) {
  const y = dm(addDays(date, -1)), l = [`🖼️ <b>${count} ảnh sáng ${DOW[new Date(date + "T00:00:00Z").getUTCDay()]} ${dm(date)}</b> ${missing.length ? "" : ` · ${extra ? "gửi lại, đã đủ số" : "số BI"} tới hết ${y}`}`];
  if (missing.length) l.push(`⚠️ Chưa có số ${y}: ${esc(missing.join(", "))}. Phần này dùng số cũ, đủ số tool gửi lại.`);
  if (oldCards.length) l.push(`Thẻ nhân viên chưa có số ${y}: ${esc(oldCards.map((s) => s.replace(/^Thẻ /, "")).join(", "))}.`);
  return l.join("\n").slice(0, 1000);
}

async function draw(svg: string, secret: string) {
  const r = await callSelf(secret, { mode: "draw", svg: svg.replace(/font-family="[^"]*"/, 'font-family="Be Vietnam Pro"') });   // máy chủ chỉ có phông này
  if (!r.ok || !(r.headers.get("content-type") || "").includes("image/png")) throw new Error(`Vẽ ảnh lỗi ${r.status}: ${(await r.text()).slice(0, 120)}`);
  return new Uint8Array(await r.arrayBuffer());
}
// 5 ảnh thành 1 album = 1 thông báo. Nơi đầu tiên tải ảnh lên, các nơi sau dùng lại mã ảnh của Telegram.
async function album(token: string, chat: string, pics: (Uint8Array | string)[], caption: string): Promise<string[]> {
  const fd = new FormData(); fd.append("chat_id", chat);
  fd.append("media", JSON.stringify(pics.map((p, i) => ({ type: "photo", media: typeof p === "string" ? p : `attach://p${i}`, ...(i ? {} : { caption, parse_mode: "HTML" }) }))));
  pics.forEach((p, i) => { if (typeof p !== "string") fd.append("p" + i, new Blob([p as any], { type: "image/png" }), `p${i}.png`); });
  const j: any = await (await tgFetch(`https://api.telegram.org/bot${token}/sendMediaGroup`, { method: "POST", body: fd })).json();
  if (!j.ok) throw new Error("Telegram: " + (j.description || j.error_code));
  return (j.result as any[]).map((m) => m.photo?.at(-1)?.file_id).filter(Boolean);
}

// D151: danh sách bạn nào đang trống môn nào, gửi ngay sau album. Lỗi phần này không làm hỏng lượt gửi ảnh
export async function streakText(cfg: Record<string, any>): Promise<string | null> {
  const raw = await rpc("_streak_data"); if (!raw?.cards?.length) return null;
  return teleText(streaks(raw, (id: string, m: string) => minOf(cfg.STAFF_MIN, id, m)), raw.cards.map((c: any) => c.d).sort().at(-1));
}
async function say(token: string, chat: string, text: string) {
  const j: any = await (await tgFetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_notification: true }) })).json();
  if (!j.ok) throw new Error("Telegram: " + (j.description || j.error_code));
}

// D175: đủ số trước 08:30 thì 5 ảnh vào luôn nhóm LINE (chờ người nhắn, trễ nhất 08:25 gửi), sau 08:30 bỏ qua. Ảnh thứ 6 có tên khách nên không gửi. Lỗi ở đây không làm hỏng tin Telegram
export async function picsLine(cfg: Record<string, any>, pngs: Uint8Array[], vn = vnParts()): Promise<string> {
  if (!lineOn(cfg, "pics") || vn.hm >= "08:30") return "";
  try {
    if (!(await lineCfg())) return "";
    const urls: string[] = []; for (const [i, p] of pngs.slice(0, 5).entries()) urls.push(await putShot(`lineshot/${vn.date.slice(8)}-${i + 1}.png`, p));   // ghi đè theo ngày trong tháng nên không phình kho
    const err = await lineQueue("pics", vn.date, urls.map(lineImg), { until: `${vn.date}T08:25:00+07:00`, expire: `${vn.date}T08:30:00+07:00` });
    if (!err && vn.hm >= "08:20") await lineFlush();
    return err || "đã xếp LINE";
  } catch (e) { return "LINE lỗi: " + String((e as Error).message).slice(0, 120); }
}

// period = null: bấm "Gửi ngay" (không tính là lượt tự gửi) · dry: chỉ vẽ thử, không gửi, không ghi nhật ký
export async function picsRun(cfg: Record<string, any>, to: To, period: string | null, dry = false) {
  const date = vnParts().date, r: any = await exportImages(cfg, true, true);
  if (!r) throw new Error("Chưa có ảnh BI nào gần đây nên chưa có gì để gửi.");
  const pngs: Uint8Array[] = []; for (const f of r.files) pngs.push(await draw(f.svg, to.secret));
  if (dry) return { drawn: pngs.map((p) => p.length), missing: r.missing.length };
  // giữ chỗ trước khi gửi: 2 lượt chạy chồng nhau thì lượt sau bị chặn (notify_log_once), không gửi trùng
  let id: number | null = null;
  if (period) {
    try { id = (await rest("notify_log?select=id", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ kind: PICS, period, ok: true, detail: state(r.missing.length) }) }))[0].id; }
    catch (e) { if (/duplicate|unique/i.test(String((e as Error).message))) return { skipped: "đã gửi" }; throw e; }
  }
  const caption = picsCaption(date, r.missing, r.oldCards, !!period?.endsWith(EXTRA), pngs.length), errs: string[] = []; let ids: string[] = [], n = 0;
  const text = period?.endsWith(EXTRA) ? null : await streakText(cfg).catch((e) => { console.error("chuỗi 7 ngày:", (e as Error).message); return null; });
  for (const c of to.chats) try { const got = await album(to.token, c, ids.length === pngs.length ? ids : pngs, caption); if (!ids.length) ids = got; n++; if (text) await say(to.token, c, text).catch((e) => { errs.push("danh sách môn trống: " + String((e as Error).message).slice(0, 120)); }); } catch (e) { errs.push(String((e as Error).message).slice(0, 150)); }
  if (id !== null && n) await rest(`notify_log?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ detail: `${state(r.missing.length)} · gửi ${n} nơi${errs.length ? " · lỗi: " + errs.join("; ") : ""}`.slice(0, 500) }) }).catch(() => {});
  if (n && period && !r.missing.length && !r.oldCards.length) { const l = await picsLine(cfg, pngs); if (l && id !== null) await rest(`notify_log?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ detail: `${state(0)} · gửi ${n} nơi · ${l}`.slice(0, 500) }) }).catch(() => {}); }
  if (!n) { if (id !== null) await rest(`notify_log?id=eq.${id}`, { method: "DELETE" }); throw new Error(errs[0] || "Chưa chọn nơi nhận Telegram."); }   // không nơi nào nhận được: bỏ giữ chỗ để lượt sau thử lại
  return { sent: n, missing: r.missing.length, errs };
}

// lỗi thì ghi lại, tick sau thử tiếp; lần thứ MAX_ERR trong ngày thì nhắn 1 tin rồi thôi
export async function picsFail(e: unknown, tell: (text: string) => Promise<unknown>) {
  const vn = vnParts(), msg = String((e as Error).message).slice(0, 300);
  await rest("notify_log", { method: "POST", body: JSON.stringify({ kind: PICS + "-error", period: `${vn.date} ${vn.hm}`, ok: false, detail: msg }) }).catch(() => {});
  if ((await errsOf(vn.date).catch(() => 0)) === MAX_ERR) await tell(`⚠️ Máy chủ chưa gửi được 5 ảnh sáng ${dm(vn.date)}. Mở tool, vào Sức khỏe, bấm <b>Tải 5 ảnh</b> để lấy ảnh.`).catch(() => {});
  return { err: msg };
}
export const picsJob = (cfg: Record<string, any>, to: To, period: string, tell: (text: string) => Promise<unknown>) => picsRun(cfg, to, period).catch((e) => picsFail(e, tell));
