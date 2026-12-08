// Trang gộp nhiều phần (dùng cho 📋 Việc & Kế hoạch D100, 📊 Số liệu D101): tiêu đề + nút chọn phần, nhớ phần mở lần trước,
// địa chỉ (#id) đổi theo phần đang mở để tải lại / gửi link vẫn đúng chỗ.
import { esc } from "../ui.js";

// cfg = { title, key, segs: [[id, nhãn, mô tả]], mods: { id: { render } }, seg }
export async function render(view, params, ctx, cfg) {
  const { title, key, segs, mods } = cfg;
  const last = () => { try { const s = localStorage.getItem(key); return segs.some(([k]) => k === s) ? s : segs[0][0]; } catch { return segs[0][0]; } };
  let cur = segs.some(([k]) => k === cfg.seg) ? cfg.seg : last(), clean = null, token = 0, dead = false;
  view.innerHTML = `<div class="wk-head"><div class="wk-title"><h1>${esc(title)}</h1><p class="small muted" data-wksub></p></div>
    <div class="wk-seg" role="tablist">${segs.map(([k, l]) => `<button type="button" role="tab" data-wk="${k}">${esc(l)}</button>`).join("")}</div></div>
    <div class="wk-body"></div>`;
  const body = view.querySelector(".wk-body");
  async function open(k) {
    cur = k; try { localStorage.setItem(key, k); } catch { /* bỏ qua */ }
    if (location.hash.slice(1).split("?")[0] !== k) history.replaceState(null, "", "#" + k);
    view.querySelectorAll("[data-wk]").forEach((b) => { const on = b.dataset.wk === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    view.querySelector("[data-wksub]").textContent = segs.find(([x]) => x === k)[2];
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
