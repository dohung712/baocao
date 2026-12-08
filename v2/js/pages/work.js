// D100 (08/12/2026) 📋 Việc & Kế hoạch — bước 2 sắp xếp lại menu QL: 1 tab gom mọi việc
//   🗂️ Việc của QL  = CV Quản lý / Kế hoạch triển khai (plan.js, D99)
//   👥 Việc nhân viên = Giao việc / Theo dõi / CV / Thiết lập (jobs.js)
//   📈 Hiệu quả      = Hiệu quả công việc (v3/performance.js)
// Địa chỉ cũ #plan, #qlcv, #jobs, #performance vẫn mở đúng phần tương ứng trong trang này.
import { esc } from "../ui.js";

export const SEGS = [
  ["plan", "🗂️ Việc của QL", "Việc, hạn, ghi chú, tài liệu, báo cáo sếp của quản lý"],
  ["jobs", "👥 Việc nhân viên", "Giao việc, theo dõi hoàn thành, CV (vệ sinh, roadshow, tờ rơi…), lịch ca"],
  ["performance", "📈 Hiệu quả", "Đúng hạn / trễ / bỏ lỡ theo nhân viên, hạng mục"],
];
const KEY = "thidua-v2-work";
export const lastSeg = () => { try { const s = localStorage.getItem(KEY); return SEGS.some(([k]) => k === s) ? s : "plan"; } catch { return "plan"; } };

// mods: { plan, jobs, performance } — module có render(view, params, ctx)
export async function render(view, params, ctx, seg, mods) {
  let cur = SEGS.some(([k]) => k === seg) ? seg : lastSeg(), clean = null, token = 0, dead = false;
  view.innerHTML = `<div class="wk-head"><div class="wk-title"><h1>📋 Việc & Kế hoạch</h1><p class="small muted" id="wkSub"></p></div>
    <div class="wk-seg" role="tablist">${SEGS.map(([k, l]) => `<button type="button" role="tab" data-wk="${k}">${esc(l)}</button>`).join("")}</div></div>
    <div class="wk-body" id="wkBody"></div>`;
  const body = view.querySelector("#wkBody");
  async function open(k) {
    cur = k; try { localStorage.setItem(KEY, k); } catch { /* bỏ qua */ }
    if (location.hash.slice(1).split("?")[0] !== k) history.replaceState(null, "", "#" + k);
    view.querySelectorAll("[data-wk]").forEach((b) => { const on = b.dataset.wk === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    view.querySelector("#wkSub").textContent = SEGS.find(([x]) => x === k)[2];
    if (clean) { try { clean(); } catch { /* bỏ qua */ } clean = null; }
    const t = ++token;
    body.innerHTML = `<div class="empty"><div class="spinner" style="margin:0 auto 8px"></div>Đang tải…</div>`;
    body.dataset.v3Page = k;
    try {
      const c = (await mods[k].render(body, params, ctx)) || null;
      if (t !== token || dead) { try { c?.(); } catch { /* bỏ qua */ } return; }
      clean = c;
    } catch (e) { if (t === token) body.innerHTML = `<div class="banner bad"><div><b>Không tải được</b>${esc(String(e?.message || e))}</div></div>`; }
  }
  view.querySelector(".wk-seg").onclick = (e) => { const b = e.target.closest("[data-wk]"); if (b && b.dataset.wk !== cur) open(b.dataset.wk); };
  await open(cur);
  return () => { dead = true; if (clean) { try { clean(); } catch { /* bỏ qua */ } } };
}
