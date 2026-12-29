// D167 Truyền thông hằng ngày: phần tính toán thuần, thử bằng supabase/tests/media_test.mjs
export const CH = { tgdd: "TGDĐ", tz: "Topzone" };
export const KIND = { mxh: ["Bài MXH", "bài đăng"], live: ["Livestream", "phiên live"] };
export const hm = (iso) => (iso ? new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(11, 16) : "");
export const speed = (km, min) => (Number(km) > 0 && Number(min) > 0 ? Math.round((km / min) * 600) / 10 : 0);
export const span = (ms) => { const m = Math.max(0, Math.floor(ms / 6e4)), h = Math.floor(m / 60); return h ? `${h} giờ${m % 60 ? ` ${m % 60} phút` : ""}` : `${m} phút`; };
// Tình trạng 1 mục MXH / live tại lúc now (ms): ok đủ · open còn nộp được · lock đã khoá · late trễ vẫn nhận
export function state(x, now) {
  const due = Date.parse(x.due), ok = x.n >= x.min;
  if (now < due) return { k: ok ? "ok" : "open", can: true, left: due - now, ok };
  const reopen = x.open_until && Date.parse(x.open_until) > now;
  if (x.kind === "mxh") return { k: ok ? "ok" : reopen ? "open" : "lock", can: !!reopen, left: reopen ? Date.parse(x.open_until) - now : 0, ok, reopen: !!reopen };
  return { k: ok ? "ok" : "late", can: true, left: 0, ok };
}
// Gợi ý lỗi trước khi gửi (máy chủ vẫn kiểm lại)
export function rsCheck({ km, min, real }, rule) {
  if (!(km > 0) || !(min > 0)) return "";
  if (km < rule.rs_km) return `Cần ít nhất ${rule.rs_km} km`;
  if (min < rule.rs_min) return `Cần ít nhất ${rule.rs_min} phút`;
  if (speed(km, min) >= rule.rs_max) return `${String(speed(km, min)).replace(".", ",")} km/h, phải dưới ${rule.rs_max} km/h`;
  if (real !== null && min > real + 2) return `Mới bắt đầu ${Math.floor(real)} phút trước`;
  return "";
}
export function sum(D) {
  const ran = new Set(D.rs.filter((r) => r.start_at || r.done).map((r) => r.staff)).size, done = new Set(D.rs.filter((r) => r.done).map((r) => r.staff)).size;
  return { ran, done, need: Number(D.rule.rs_people) };
}
// Số kênh TGDĐ sẽ báo lên bảng Vùng
export const region = (D) => ({ rs: D.rs.filter((r) => r.done && r.channel === "tgdd").length, mxh: D.days.find((x) => x.kind === "mxh" && x.channel === "tgdd")?.n || 0, live: D.days.find((x) => x.kind === "live" && x.channel === "tgdd")?.n || 0 });
// Quản lý cần xem lại: ảnh cũ, vị trí sai số lớn, chạy sau giờ, phút khai lệch nhiều so với giờ thật
export function flags(r, rule) {
  const o = [], a = (r.shots || []).find((s) => s.k === "before"), b = (r.shots || []).find((s) => s.k === "route");
  if (a?.old) o.push("Ảnh trước khi chạy không phải ảnh vừa chụp");
  if (r.start_at && a && a.lat === undefined) o.push("Ảnh trước khi chạy không có vị trí");
  if (b && b.lat === undefined) o.push("Ảnh quãng đường không có vị trí");
  if (a?.acc > 300) o.push(`Vị trí chỉ chính xác khoảng ${a.acc} m`);
  if (r.start_at && hm(r.start_at) >= rule.rs_run_hm) o.push(`Bắt đầu sau ${rule.rs_run_hm}`);
  if (r.done_at && hm(r.done_at) >= rule.rs_hm) o.push(`Báo cáo sau ${rule.rs_hm}`);
  return o;
}
export const sheetId = (s) => (/\/d\/([\w-]{20,})/.exec(s || "") || /^([\w-]{20,})$/.exec(String(s || "").trim()) || ["", ""])[1];
export const folderId = (s) => (/folders\/([\w-]{20,})/.exec(s || "") || /^([\w-]{20,})$/.exec(String(s || "").trim()) || ["", ""])[1];
