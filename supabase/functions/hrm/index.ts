// D34 Edge Function "hrm": dấu trang "⚡ Nhập ca tool" (chạy trên trang Phân ca ngày của HRM) đọc lịch đã duyệt / báo xong bằng mã dùng 1 lần.
// Không cần đăng nhập tool trên trang HRM; mã do QL tạo bằng nút 🚀 Sắp ca lên HRM (hrm_token_create), hết hạn 12 giờ.
import { json, CORS, rpc } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const token = String(body.token || "");
    if (!/^[a-f0-9]{40}$/.test(token)) throw new Error("Mã không đúng — bấm lại 🚀 Sắp ca lên HRM trong tool.");
    if (body.mode === "plan") return json({ status: "success", plan: await rpc("_hrm_plan", { p_token: token }) });
    if (body.mode === "done") {
      const r = body.result && typeof body.result === "object" ? body.result : {};
      const clean = { ok: !!r.ok, saved: Number(r.saved) || 0, cells: Number(r.cells) || 0, skipped: (Array.isArray(r.skipped) ? r.skipped : []).slice(0, 60).map(String),
        missing: (Array.isArray(r.missing) ? r.missing : []).slice(0, 30).map(String), error: String(r.error || "").slice(0, 300), at: new Date().toISOString() };
      await rpc("_hrm_done", { p_token: token, p_result: clean });
      return json({ status: "success" });
    }
    throw new Error("Chế độ không hợp lệ.");
  } catch (e) {
    return json({ status: "error", message: (e as Error).message || "Lỗi" });
  }
});
