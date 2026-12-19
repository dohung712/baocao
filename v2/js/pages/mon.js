// D124 (19/12/2026) Tab Thi đua của QL → Môn cần chạy: đủ môn của từng siêu thị, chia Giữ · Kéo lên · Để sau (cách chia: lib-mon.js)
import { vnToday, addDays } from "../ui.js";
import { errMsg, onChange } from "../store.js";
import { loadBi } from "../bi.js";
import { CHN, monOf, monRow, lateNote } from "./qlhome.js";

const GROUPS = [
  ["giu", "Giữ trên 100%", "Đang đạt, nhưng hôm nay không bán thì mai rớt dưới 100%"],
  ["keo", "Kéo lên 100%", "Dự kiến 70–99%, môn gần 100% nhất ở trên"],
];
export async function render(view) {
  const today = vnToday(), yesterday = addDays(today, -1);
  let dead = false;
  async function draw() {
    let bi; try { bi = await loadBi(today, Number(today.slice(8)) + 1); } catch (e) { if (!dead) view.innerHTML = `<div class="banner bad"><div>${errMsg(e)}</div></div>`; return; }
    if (dead || !view.isConnected) return;
    view.innerHTML = `<div class="hn"><div class="hn-2">${["TGD", "AAR"].map((c) => {
      const m = monOf(bi, c, today);
      if (!m) return `<article class="hn-card"><div class="hn-h"><h3>${CHN[c]}</h3></div><p class="hn-none">Chưa đọc được ảnh Thi đua ${CHN[c]} tháng này. Úp ảnh ở trang Hôm nay.</p></article>`;
      const rest = m.xa.length + m.chac.length;
      return `<article class="hn-card"><div class="hn-h"><h3>${CHN[c]}</h3><span${m.through < yesterday ? ' class="warn"' : ""}>${lateNote(m.through, yesterday)}</span></div>
        <p class="hn-note">${m.ok}/${m.total} môn dự kiến từ 100%</p>
        ${GROUPS.map(([g, t, s]) => `<h4>${t}<small>${s}</small></h4>${m[g].map(monRow).join("") || '<p class="hn-none">Không có môn nào.</p>'}`).join("")}
        ${rest ? `<details class="hn-det"><summary>Để sau: ${rest} môn</summary>${m.xa.length ? `<h4>Còn xa, dưới 70%</h4>${m.xa.map(monRow).join("")}` : ""}${m.chac.length ? `<h4>Chắc đạt</h4>${m.chac.map(monRow).join("")}` : ""}</details>` : ""}</article>`;
    }).join("")}</div></div>`;
  }
  const off = onChange((w) => { if (w === "contest") draw(); });
  await draw();
  return () => { dead = true; off(); };
}
