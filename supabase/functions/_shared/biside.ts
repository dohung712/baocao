// D127 (19/12/2026) Ảnh BI do máy tính quản lý đọc sẵn bằng Antigravity — phần TÍNH (không gọi mạng, kiểm thử: supabase/tests/morning_test.mjs)
//   Máy đặt 2 file vào thư mục BI trên Drive: "<tên> [AG].png" và "<tên> [AG].png.bi.json" (khuôn giống BI_SCHEMA).
//   Không có file .bi.json, hoặc số tự mâu thuẫn → AI của tool (Gemini) đọc như cũ.
export const SIDE_EXT = ".bi.json", SIDE_WAIT_MS = 10 * 60000;
// Ảnh [AG] đã lên Drive nhưng file số chưa lên kịp → chờ tối đa 10 phút rồi mới để Gemini đọc
export function waitSide(name: any, updated: any, has: any, now: any) {
  return /\[AG\]\.\w+$/i.test(String(name || "")) && !has && now - Date.parse(String(updated || "")) < SIDE_WAIT_MS;
}
// D133 chạy nhiều ảnh cùng lúc, tối đa k ảnh một lúc; go() trả false → không bắt đầu ảnh mới nữa. Trả số ảnh đã bắt đầu
export async function pool(list: any, k: any, job: any, go: any = () => true) {
  let i = 0; const run = async () => { while (i < list.length && go(i)) { const x = list[i++]; await job(x); } };
  await Promise.all(Array.from({ length: Math.min(k, list.length) }, run)); return i;
}
// D133 bao lâu thì đọc lại ảnh lỗi: AI treo / quá tải 4 phút · hết lượt miễn phí 20 phút · đọc sai khuôn 4, 8, 12 phút (lượt tự đọc 5 phút / lần)
export function retryWait(data: any) {
  if (Number(data?.busy)) return (data.slow && Number(data.busy) < 6 ? 4 : 20) * 60000;
  return Math.max(1, Number(data?.tries) || 1) * 4 * 60000;
}
export function parseSide(text: any, keys: any) {
  let j: any; try { j = JSON.parse(String(text || "").replace(/^\uFEFF/, "")); } catch { return null; }
  if (!j || typeof j !== "object" || Array.isArray(j) || !["store_revenue", "store_contest", "staff_card"].includes(j.kind)) return null;
  const p: any = {}; for (const k of keys) if (j[k] !== null && j[k] !== undefined) p[k] = j[k];
  const lists = ["programs", "stores", "sections", "notes", "efficiency", "unit_prices", "category_mix", "monthly", "nodata_programs"];
  for (const k of lists) if (p[k] !== undefined && !Array.isArray(p[k])) return null;
  if (p.programs) p.programs = p.programs.filter((x: any) => x && typeof x === "object" && String(x.name || "").trim());
  return p;
}
