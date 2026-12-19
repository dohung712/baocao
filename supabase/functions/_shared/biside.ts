// D127 (19/12/2026) Ảnh BI do máy tính quản lý đọc sẵn bằng Antigravity — phần TÍNH (không gọi mạng, kiểm thử: supabase/tests/morning_test.mjs)
//   Máy đặt 2 file vào thư mục BI trên Drive: "<tên> [AG].png" và "<tên> [AG].png.bi.json" (khuôn giống BI_SCHEMA).
//   Không có file .bi.json, hoặc số tự mâu thuẫn → AI của tool (Gemini) đọc như cũ.
export const SIDE_EXT = ".bi.json", SIDE_WAIT_MS = 10 * 60000;
// Ảnh [AG] đã lên Drive nhưng file số chưa lên kịp → chờ tối đa 10 phút rồi mới để Gemini đọc
export function waitSide(name: any, updated: any, has: any, now: any) {
  return /\[AG\]\.\w+$/i.test(String(name || "")) && !has && now - Date.parse(String(updated || "")) < SIDE_WAIT_MS;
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
