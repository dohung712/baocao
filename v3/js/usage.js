// Đếm số lần QL mở từng chức năng (14 ngày gần nhất, theo từng tài khoản, lưu trên máy) → mục dùng nhiều tự lên trước.
const DAYS = 14, MAX = 400;
const key = (who) => "thidua-v3-usage:" + String(who || "anon").toLowerCase();
function read(who) { try { const o = JSON.parse(localStorage.getItem(key(who)) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } }
export function recordUse(who, id, now = Date.now()) {
  if (!id) return;
  try {
    const o = read(who), cut = now - DAYS * 864e5;
    for (const k of Object.keys(o)) { o[k] = (o[k] || []).filter((t) => t > cut); if (!o[k].length) delete o[k]; }
    o[id] = [...(o[id] || []), now].slice(-MAX);
    localStorage.setItem(key(who), JSON.stringify(o));
  } catch { /* bỏ qua */ }
}
export function useCounts(who, now = Date.now()) {
  const o = read(who), cut = now - DAYS * 864e5, out = {};
  for (const [k, v] of Object.entries(o)) out[k] = (Array.isArray(v) ? v : []).filter((t) => t > cut).length;
  return out;
}
// Sắp theo số lần mở giảm dần; bằng nhau giữ thứ tự gốc
export function byUsage(list, who, now = Date.now()) {
  const c = useCounts(who, now);
  return list.map((p, i) => [p, i]).sort((a, b) => (c[b[0].id] || 0) - (c[a[0].id] || 0) || a[1] - b[1]).map((x) => x[0]);
}
