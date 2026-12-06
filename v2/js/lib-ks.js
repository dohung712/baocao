// D84 trang Khảo sát: trạng thái từng tuyến / cụm, việc còn thiếu, cảnh báo cho quản lý (thuần JS, chạy được bằng node).
import { parseCounts, zoneInfo, INFO } from "./lib-mtk.js";

// old = số cũ (ước lượng) · back = QL trả lại · done = NV đã nhập · ok = QL đã duyệt · edit = đã sửa chữ, chưa đếm · new = tuyến NV thêm, chưa đếm
export function roadState(r) {
  if (r.flag) return "back";
  if (r.checked_at) return r.ok_at ? "ok" : "done";
  if (!r.base) return "new";
  return JSON.stringify(r.data) === JSON.stringify(r.base) || r.data.every((v, i) => INFO.includes(i) || v === r.base[i]) ? "old" : "edit";
}
export const STATE = {
  old: ["mute", "⚪ Số cũ (ước lượng)"], edit: ["info", "✏️ Đã sửa chữ, chưa đếm"], new: ["info", "➕ Tuyến mới, chưa đếm"],
  back: ["warn", "🟠 Cần làm lại"], done: ["ok", "🟢 NV đã cập nhật"], ok: ["ok", "✅ QL đã duyệt"],
};
export const pending = (r) => !r.checked_at;

export const firstRow = (rows) => rows.reduce((a, r) => (!a || r.id < a.id ? r : a), null);
// check = dòng mtk_zone_check của khu (đủ tuyến, chợ / KCN / điểm đông người)
export function infoState(rows, check) {
  const f = firstRow(rows);
  if (!f) return "none";
  return f.info_flag ? "back" : f.info_at && check?.places_at ? "done" : "old";
}
export const roadsState = (check) => (check?.roads_flag ? "back" : check?.roads_at ? "done" : "old");
const INFO_NAME = ["công ty", "số nhân viên", "ngày lương công ty", "trường học", "quán trà sữa / ăn vặt"];
export const infoEmpty = (rows) => INFO.map((i, k) => (zoneInfo(rows, i) ? "" : INFO_NAME[k])).filter(Boolean);

// areas = [{ area, rows, check }] → những gì còn thiếu
export function missing(areas) {
  return areas.map(({ area, rows, check }) => {
    const roads = rows.filter(pending), info = infoState(rows, check), f = firstRow(rows);
    const full = !f || roadsState(check) === "done" ? "" : roadsState(check);
    const blank = rows.filter((r) => [3, 4, 8].some((i) => !String(r.data[i] ?? "").trim())).map((r) => r.data[0]);
    return { area, total: rows.length, full, fullNote: check?.roads_flag || "", roads, back: roads.filter((r) => r.flag), info: info === "done" ? "" : info, note: f?.info_flag || "", empty: infoEmpty(rows), blank,
      count: roads.length + (info === "done" || info === "none" ? 0 : 1) + (full ? 1 : 0) };
  });
}

const total = (c) => (c.v ?? 0) + (c.d ?? 0);
// Dấu hiệu nên đi kiểm lại 1 tuyến đã nhập (all = mọi tuyến, để phát hiện nhập quá nhanh)
export function warns(r, all) {
  if (!r.checked_at) return [];
  const now = parseCounts(r.data), old = r.base ? parseCounts(r.base) : null, out = [];
  if (old) {
    const a = total(old), b = total(now);
    if (Math.abs(b - a) >= 5 && Math.abs(b - a) > a * 0.4) out.push(`lệch nhiều so với ước lượng (${a} → ${b} cột)`);
    if (["v", "d", "pd", "pv"].every((k) => old[k] === now[k]) && a >= 5) out.push("trùng y số ước lượng");
  }
  if ((now.pt ?? 0) > total(now)) out.push("số phướn nhiều hơn số cột");
  const t = Date.parse(r.checked_at);
  if (all.some((x) => x.id !== r.id && x.checked_at && x.checked_by === r.checked_by && Math.abs(Date.parse(x.checked_at) - t) < 60000)) out.push("nhập 2 tuyến cách nhau dưới 1 phút");
  return out;
}

export function compare(r) {
  const n = parseCounts(r.data), o = r.base ? parseCounts(r.base) : null;
  return [["Cột vuông", "v"], ["Cột đèn", "d"], ["Phướn", "pt"]].map(([l, k]) => `${l} ${o && o[k] !== n[k] ? `${o[k] ?? "?"} → ` : ""}${n[k] ?? "?"}`).join(" · ");
}

export function remindText(staff, areasOf, due) {
  const L = staff.map((s) => {
    const m = missing(areasOf(s)).filter((x) => x.count);
    return m.length ? `• ${s.name}: ${m.map((x) => `${x.area} (${[x.full ? "chưa xác nhận đủ tuyến" : "", x.roads.length ? `${x.roads.length} tuyến chưa đếm` : "", x.info ? "công ty/KCN/chợ/trường/quán" : ""].filter(Boolean).join(", ")})`).join("; ")}` : "";
  }).filter(Boolean);
  return L.length ? [`📣 Khảo sát khu vực còn thiếu${due ? ` — hạn ${due}` : ""}:`, ...L, "Nhập tại: https://dohung712.github.io/baocao/v2/khaosat.html"].join("\n") : "";
}
