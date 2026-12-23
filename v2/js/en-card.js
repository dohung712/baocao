// D139 Tiếng Anh Topzone: ai được học + thẻ bài hôm nay trong "Việc hôm nay" của NV (pages/emp.js). Trang học: pages/english.js
import { esc } from "./ui.js";
import { lesson } from "./en-lessons.js";
export { enRule, isLearner, isFree, setEnDue } from "./en-rule.js";

// Bài phải học bây giờ: bài cũ nhất chưa xong
export const enNext = (st) => (st?.days || []).find((x) => !x.done) || null;
export const enLeft = (st) => (st?.days || []).filter((x) => !x.done).length;

export function enCard(st) {
  const x = st?.on ? enNext(st) : null; if (!x) return "";
  const owe = st.days.filter((y) => !y.done && y.missed).length, l = lesson(x.n), bad = x.missed;
  return `<button type="button" class="jb-card leg lv-${bad ? "bad" : "info"} en-job" data-go="english"><span class="jb-ic">🗣️</span><span class="jb-main"><b>${bad ? `Học bù Tiếng Anh bài ${x.n}` : `Tiếng Anh bài ${x.n}: ${esc(l?.t || "")}`}</b>
    <span class="jb-meta">${bad ? `Còn ${enLeft(st)} bài${enLeft(st) > owe ? ", tính cả bài hôm nay" : ""}. Xong trước ${esc(st.rule.hm)}` : `Khoảng 12 phút, xong trước ${esc(st.rule.hm)}`}</span></span><span class="pill ${bad ? "bad" : "info"}">Học ›</span></button>`;
}
