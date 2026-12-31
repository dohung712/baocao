// Gửi chữ vào nhóm LINE mà bot của tool đang nối (cài ở Siêu thị 351). Trả về "" khi gửi được, không thì lý do
import { rest } from "./common.ts";
export async function lineGroup(text: string) {
  try {
    const c = JSON.parse((await rest("private_settings?select=value&key=eq.SUPER351_LINE"))[0]?.value || "null");
    if (!(c?.enabled && c.token && c.group)) return "LINE chưa bật";
    const r = await fetch("https://api.line.me/v2/bot/message/push", { method: "POST", headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: JSON.stringify({ to: c.group, messages: [{ type: "text", text: text.slice(0, 4900) }] }), signal: AbortSignal.timeout(10000) });
    return r.ok ? "" : "LINE " + r.status;
  } catch (e) { return String((e as Error).message); }
}
