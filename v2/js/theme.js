// D72 🎨 Giao diện: mỗi người tự chọn (lưu trên máy); chủ quản đặt được mặc định cho cả cửa hàng (settings UI_THEME)
import { modal, toast, esc } from "./ui.js";
import { sb, S, setting, loadSettings, errMsg } from "./store.js";
import { runFx, fxOn, setFx } from "./fx.js";

export const THEMES = [
  { id: "xanh", name: "Xanh lá", sw: ["#0d7a57", "#2cc28b", "#f59e0b"], meta: "#0d7a57", hi: "" },   // D124 màu gốc của tool (moi.css :root), dùng khi chưa chọn gì
  { id: "mwg", name: "Xanh MWG", sw: ["#1a4c95", "#3b82e6", "#f5b800"], meta: "#1d56a6", hi: "" },
  { id: "tgdd", name: "Thế Giới Di Động", sw: ["#ffd400", "#ffc400", "#111111"], meta: "#ffd400", hi: "" },
  { id: "topzone", name: "Topzone", sw: ["#000000", "#2c2c2e", "#0071e3"], meta: "#000000", hi: "" },
  { id: "tet", name: "Tết", sw: ["#9f0f17", "#e8442f", "#ffd35a"], meta: "#a3121b", hi: "Chúc năm mới phát lộc" },
  { id: "noel", name: "Giáng Sinh", sw: ["#0b4d33", "#127a52", "#c8102e"], meta: "#0b4d33", hi: "Giáng sinh an lành" },
];
const KEY = "thidua-v2-theme", STORE = "thidua-v2-theme-store";
const get = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const put = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* bỏ qua */ } };
const find = (id) => THEMES.find((t) => t.id === id);
const storeTheme = () => find(setting("UI_THEME", "") || get(STORE))?.id || "xanh";
export const currentTheme = () => find(get(KEY))?.id || storeTheme();

export function applyTheme() {
  if (setting("UI_THEME", "")) put(STORE, setting("UI_THEME", ""));
  const id = currentTheme();
  document.documentElement.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", find(id).meta);
  runFx(id);
}
export function greeting() {
  const h = new Date(Date.now() + 7 * 3600e3).getUTCHours(), hi = find(currentTheme()).hi;
  return hi || (h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối");
}
export async function openThemes() {
  const owner = S.me?.role === "owner" && !S.me?.viewAs, mine = find(get(KEY))?.id || "";
  const card = (v, name, sw, on) => `<label class="th-card"><input type="radio" name="theme" value="${v}" ${on ? "checked" : ""}><span class="th-prev" style="background:linear-gradient(135deg,${sw[0]},${sw[1]})"><i style="background:${sw[2]}"></i></span><b>${esc(name)}</b></label>`;
  const v = await modal(`<h3>🎨 Giao diện</h3><form><div class="th-grid">${card("", "Theo cửa hàng", find(storeTheme()).sw, !mine)}${THEMES.map((t) => card(t.id, t.name, t.sw, mine === t.id)).join("")}</div>
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" name="fx" ${fxOn() ? "checked" : ""}> ✨ Hiệu ứng động (hoa rơi, tuyết, pháo hoa…)</label>
    ${owner ? `<label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" name="all"> Đặt làm giao diện mặc định cho cả cửa hàng</label>` : ""}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Áp dụng</button></div>`);
  if (!v) return;
  try {
    setFx(!!v.fx);
    if (owner && v.all) {
      const value = v.theme || storeTheme();
      const { error } = await sb.from("settings").upsert({ key: "UI_THEME", value, updated_by: S.me.email, updated_at: new Date().toISOString() });
      if (error) throw error;
      put(STORE, value); await loadSettings(); put(KEY, "");
    } else put(KEY, v.theme || "");
    applyTheme(); toast("Đã đổi giao diện", 2500);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } catch (x) { toast(errMsg(x), 5000); }
}
