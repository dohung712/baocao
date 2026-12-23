// Edge Function "greview" (D138): khách mở mã QR / link đánh giá thì ghi 1 lượt. Công khai, không cần đăng nhập: chỉ ghi được lượt mở, không đọc ra gì.
// Trang gọi: /baocao/g/?<mã>-<kênh>. Chống đếm trùng, giới hạn lượt nằm trong hàm SQL greview_hit.
import { CORS, rpc } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "POST") {
    try {
      const t = await req.text(); if (t.length > 200) throw new Error("quá dài");
      const b = JSON.parse(t); await rpc("greview_hit", { p_code: String(b.c || ""), p_ch: String(b.h || ""), p_dev: String(b.v || "") });
    } catch (e) { console.warn("greview:", (e as Error).message); }
  }
  return new Response(null, { status: 204, headers: CORS });
});
