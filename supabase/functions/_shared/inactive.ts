// D56 💤 Tài khoản không hoạt động ≥ INACTIVE_DAYS ngày → báo Admin mỗi sáng (INACTIVE_HM), kèm nút Ẩn / Xoá / Giữ lại trên Telegram.
// Mỗi tài khoản báo 1 lần, 7 ngày sau vẫn im thì báo lại. Xoá phải bấm xác nhận. Không in tên NV ra log công khai.
import { rest, rpc, vnParts } from "./common.ts";
import { pushMany } from "./webpush.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const priv = async (k: string) => (await rest("private_settings?select=value&key=eq." + k))[0]?.value as string | undefined;
async function tgSend(text: string, kb: unknown) {
  const token = await priv("TELEGRAM_BOT_TOKEN");
  let ids: string[] = []; try { ids = (JSON.parse((await priv("TGBOT_ADMINS")) || "[]") as unknown[]).map(String); } catch { /* bỏ qua */ }
  let n = 0;
  if (token) for (const chat of ids) {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), reply_markup: kb }) }).catch(() => null);
    if (r?.ok) n++;
  }
  return n;
}
const lastTxt = (x: any) => x.never ? "chưa dùng lần nào" : `lần cuối ${((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`)(vnParts(new Date(x.last_at)).date)}`;
export async function inactiveTick(cfg: Record<string, any>) {
  const vn = vnParts();
  if (vn.hm < String(cfg.INACTIVE_HM || "09:00") || cfg.INACTIVE_DAY === vn.date) return null;
  await rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ key: "INACTIVE_DAY", value: vn.date }]) });
  const list: any[] = (await rpc("_inactive_due")) || [];
  if (!list.length) return { n: 0 };
  const top = list.slice(0, 10), days = Number(cfg.INACTIVE_DAYS) || 5;
  const text = `💤 TÀI KHOẢN KHÔNG HOẠT ĐỘNG ≥ ${days} NGÀY (${list.length})\n\n`
    + top.map((x, i) => `${i + 1}. ${x.name}${x.staff_id ? ` (${x.staff_id}${x.dept ? " · " + x.dept : ""})` : ""}${x.role === "employee" ? "" : " · Quản lý"}\n   ${x.days} ngày · ${lastTxt(x)}`).join("\n")
    + (list.length > 10 ? `\n… và ${list.length - 10} tài khoản khác ở trang Quản lý` : "")
    + `\n\n🙈 Ẩn: khoá đăng nhập, ẩn khỏi danh sách, mở lại được.\n🗑️ Xoá: xoá tài khoản đăng nhập. Báo cáo và sao cũ vẫn giữ.`;
  const kb = { inline_keyboard: [...top.map((x, i) => [{ text: `${i + 1}. 🙈 Ẩn`, callback_data: `iah:${x.id}` }, { text: "🗑️ Xoá", callback_data: `iad:${x.id}` }, { text: "✋ Giữ", callback_data: `iak:${x.id}` }]), [{ text: "⚙️ Mở trang Quản lý", url: APP + "#admin" }]] };
  const tg = await tgSend(text, kb);
  const ad: any[] = await rest("memberships?select=staff_id&is_admin=eq.true&active=eq.true&staff_id=not.is.null").catch(() => []);
  const ps: any = ad.length ? await pushMany(ad.map((m) => ({ staff_id: m.staff_id, data: { title: `💤 ${list.length} tài khoản không hoạt động ≥ ${days} ngày`, body: top.slice(0, 5).map((x) => `• ${x.name}: ${x.days} ngày`).join("\n") + "\nMở Quản lý để Ẩn / Xoá / Giữ lại", url: APP + "#admin", tag: "inactive", kind: "manual" } }))).catch(() => null) : null;
  // chỉ đánh dấu đã báo khi thật sự có tin tới (Telegram hoặc chuông trong tool)
  if (tg || ps) await rest(`account_seen?id=in.(${list.map((x) => x.id).join(",")})`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  return { n: list.length, tg };
}
