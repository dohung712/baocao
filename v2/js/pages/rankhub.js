// 🏅 Xếp hạng (gộp 23/11/2026): 1 trang, 4 tab — Điểm (C10) · Sao (B8, BXH sao) · Của tôi (C11) · 🎯 Cam kết (D41, đưa vào 30/11/2026).
// Địa chỉ cũ #score / #ranking / #me vẫn mở được, vào đúng tab. Tab nào bị ẩn (Cài đặt → Ẩn trang) thì không hiện.
import { $, esc } from "../ui.js";
import { isHidden, isManager } from "../store.js";
import { toolOn } from "../tools.js";

const TABS = [["score", "Điểm", () => import("./score.js")], ["ranking", "Sao", () => import("./ranking.js")], ["me", "Của tôi", () => import("./me.js")], ["commit", "Cam kết", () => import("./commit.js")], ["race", "Agent", () => import("./race.js")], ["nvtrack", "Từng người", () => import("./staff-track.js")]];   // D55: tải khi mở
// D124: với QL trang này là tab "Nhân viên" — gom xếp hạng, chi tiết, cam kết, doanh thu NV tự báo
const MGR_TABS = [["dayrep", "Báo cáo ngày"], ["score", "Điểm thưởng"], ["minset", "Mức min"], ["nvtrack", "Từng người"], ["commit", "Cam kết"], ["selfrev", "Tự báo"], ["ranking", "Sao"], ["race", "Agent"]];
const MGR_MOD = { dayrep: () => import("./day-report.js"), selfrev: () => import("./selfrev.js"), minset: () => import("./minset.js") };
const tabsNow = () => (isManager() ? MGR_TABS.map(([id, l]) => [id, l, TABS.find(([x]) => x === id)?.[2] || MGR_MOD[id]]) : TABS).filter(([id]) => toolOn(id) && !isHidden(id));
export const anyOpen = () => TABS.some(([id]) => !isHidden(id));
let sub = null;

export function make(defTab) {
  return async function render(view, params = {}, ctx = {}) {
    const tabs = tabsNow();
    let tab = params.tab || defTab;
    if (!tabs.some(([id]) => id === tab)) tab = tabs[0]?.[0];
    view.innerHTML = `<div class="wk-seg hub-tabs" id="hubTabs">${tabs.map(([id, l]) => `<button type="button" data-hub="${id}" class="${id === tab ? "on" : ""}">${esc(l)}</button>`).join("")}</div><div id="hubBody" class="hub-body"></div>`;
    const open = async (id) => {
      if (sub) { try { sub(); } catch { /* bỏ qua */ } sub = null; }
      tab = id;
      view.querySelectorAll("[data-hub]").forEach((b) => b.classList.toggle("on", b.dataset.hub === id));
      const bar = $("#hubTabs"), on = bar?.querySelector(".on"); if (on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;   // D163: tab đang mở luôn nằm trong màn hình
      try { history.replaceState(null, "", "#" + id); } catch { /* bỏ qua */ }
      const mod = await tabs.find(([x]) => x === id)?.[2]?.();
      if (tab !== id || !$("#hubBody")) return;   // đã bấm tab khác trong lúc tải
      sub = mod ? (await mod.render($("#hubBody"), {}, ctx)) || null : null;
    };
    $("#hubTabs").onclick = (e) => { const b = e.target.closest("[data-hub]"); if (b && b.dataset.hub !== tab) open(b.dataset.hub); };
    if (tab) await open(tab); else $("#hubBody").innerHTML = `<div class="empty">Không có bảng xếp hạng nào đang mở.</div>`;
    return () => { if (sub) { try { sub(); } catch { /* bỏ qua */ } sub = null; } };
  };
}
