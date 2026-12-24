// Edge Function "biphone" (D152): iPhone gõ lưng → Phím tắt chụp màn hình BI → POST thẳng ảnh vào đây, đọc bằng đường B16 (biUpload).
//  Không đăng nhập: nhận ra máy bằng mã trong header "ma" (bảng bi_phones, chỉ lưu SHA-256). Mã chỉ GỬI ảnh được, trả về 1 câu về chính ảnh đó.
import { rest, rpc } from "../_shared/common.ts";
import { biUpload } from "../_shared/bi.ts";
import { commitProgress } from "../_shared/commit.ts";
import { nowStamp, phoneText, sniff } from "../_shared/phone-lib.ts";

const MAX = 10_000_000, WAIT = 25000;   // chờ tối đa 25 giây rồi trả lời, phần còn lại chạy tiếp ở nền
const say = (t: string, status = 200) => new Response(t, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
function b64(b: Uint8Array) { let o = ""; for (let i = 0; i < b.length; i += 8190) o += btoa(String.fromCharCode(...b.subarray(i, i + 8190))); return o; }

Deno.serve(async (req) => {
  if (req.method !== "POST") return say("Chỉ nhận ảnh gửi từ Phím tắt.", 405);
  try {
    const key = (req.headers.get("ma") || "").trim();
    if (!/^[\w-]{32}$/.test(key)) return say("❌ Mã sai. Mở tool, tạo lại mã cho iPhone.", 401);
    if (Number(req.headers.get("content-length") || 0) > MAX) return say("❌ Ảnh quá lớn.", 413);
    const who: any = await rpc("bi_phone_hit", { p_hash: hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))) });
    if (who?.err === "max") return say("❌ Hôm nay máy này đã gửi 80 ảnh, mai gửi tiếp.", 429);
    if (!who?.id) return say("❌ Mã đã bị xoá hoặc sai. Mở tool, tạo lại mã cho iPhone.", 401);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length > MAX) return say("❌ Ảnh quá lớn.", 413);
    const mime = sniff(bytes); if (!mime) return say("❌ Không nhận được ảnh. Xem lại ô Tệp trong phím tắt.", 400);
    const at = nowStamp(), name = `iPhone ${at.replace(":", "h")}.${mime.split("/")[1].replace("jpeg", "jpg")}`;
    const job = (async () => {
      let t: string;
      try {
        const f = (await biUpload(who.email, [{ name, mime, data: b64(bytes), at }])).files[0];
        t = phoneText(f, f?.id ? (await rest(`bi_files?select=kind,channel,data_through,data&file_id=eq.${encodeURIComponent(f.id)}`))[0] : null);
        await commitProgress().catch(() => null);
      } catch (e) { console.error("biphone:", (e as Error).message); t = "❌ Máy chủ lỗi, thử gửi lại."; }
      await rest(`bi_phones?id=eq.${who.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ last_msg: t.slice(0, 300) }) }).catch(() => {});
      return t;
    })();
    (globalThis as any).EdgeRuntime?.waitUntil?.(job);
    return say(await Promise.race([job, new Promise<string>((ok) => setTimeout(() => ok("⏳ Đã nhận ảnh, đang đọc. Số tự hiện trên tool sau ít phút."), WAIT))]));
  } catch (e) { console.error("biphone:", (e as Error).message); return say("❌ Máy chủ lỗi, thử gửi lại.", 500); }
});
