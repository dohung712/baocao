// Gọi Apps Script trên Google Drive (địa chỉ + mã bí mật nằm ở private_settings, không lộ ra trình duyệt)
import { rest } from "./common.ts";

const secret = async (k: string) => (await rest("private_settings?select=value&key=eq." + k))[0]?.value as string | undefined;
export async function driveReady() { return !!(await secret("DRIVE_UPLOAD_URL")) && !!(await secret("DRIVE_UPLOAD_SECRET")); }
// Phiên bản Apps Script (GET → {version}); bản 1 không có version. Nhớ 5 phút để khỏi hỏi mỗi lần.
let ver: { v: number; at: number } | null = null;
export async function driveVersion() {
  if (ver && Date.now() - ver.at < 300_000) return ver.v;
  const url = await secret("DRIVE_UPLOAD_URL");
  if (!url) return 0;
  // D107: Google trả trang lỗi (hết hạn mức "Limit Exceeded", mạng chập) ≠ script bản cũ → dùng bản đã biết gần nhất,
  //   chưa biết thì coi như bản mới (lệnh thật sau đó tự báo lỗi / lưu dự phòng). Không nhớ kết quả lỗi.
  try {
    const r = await fetch(url, { redirect: "follow" }); const j = JSON.parse(await r.text());
    if (j && j.ok !== false) { const v = Number(j.version) || 1; ver = { v, at: Date.now() }; return v; }
  } catch { /* trang lỗi của Google */ }
  return ver?.v ?? 99;
}
// D105: kho ảnh riêng (Gmail khác) — DRIVE_PHOTO_URL / DRIVE_PHOTO_SECRET. Chỉ ảnh NV nộp đi đường này; BI / lịch ca / Sheet vẫn ở Drive chính.
//   Chưa đặt 2 khoá này → dùng Drive chính như cũ.
export async function photoDriveReady() { return !!(await secret("DRIVE_PHOTO_URL")) && !!(await secret("DRIVE_PHOTO_SECRET")); }
export async function drive(payload: Record<string, unknown>, store: "main" | "photo" = "main") {
  const alt = store === "photo" && (await photoDriveReady());
  const [url, sec] = await Promise.all([secret(alt ? "DRIVE_PHOTO_URL" : "DRIVE_UPLOAD_URL"), secret(alt ? "DRIVE_PHOTO_SECRET" : "DRIVE_UPLOAD_SECRET")]);
  if (!url || !sec) throw new Error("Chưa nối Google Drive (thiếu địa chỉ Apps Script).");
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...payload, secret: sec }), redirect: "follow" });
  const t = await r.text(); let j: any; try { j = JSON.parse(t); } catch { throw new Error("Drive trả lời không hợp lệ (HTTP " + r.status + ")"); }
  if (!j.ok) throw new Error("Drive lỗi: " + (j.error || "không rõ"));
  return j;
}
