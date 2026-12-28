// Edge Function "flyer" (D166): khách quét tem mã khu trên tờ rơi thì ghi 1 lượt. Công khai, không cần đăng nhập: chỉ ghi được lượt quét, không đọc ra gì.
// Trang gọi: /baocao/t/?<mã>. Chống đếm trùng, giới hạn lượt nằm trong hàm SQL flyer_hit.
import { CORS, rpc } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "POST") {
    try {
      const t = await req.text(); if (t.length > 200) throw new Error("quá dài");
      const b = JSON.parse(t); await rpc("flyer_hit", { p_code: String(b.c || ""), p_dev: String(b.v || "") });
    } catch (e) { console.warn("flyer:", (e as Error).message); }
  }
  return new Response(null, { status: 204, headers: CORS });
});
