// D122 🖼️ Ảnh tổng kết ngày (22:00) mỗi siêu thị — NV / PG thấy ảnh siêu thị mình ở 🏠 Ca của tôi, QL thấy cả 2 ở 🏠 Hôm nay.
//  Ảnh do máy chủ tạo (edge notify → _shared/dayshot.ts), đọc qua day_shot_list. Bấm 📤 để chia sẻ / lưu ảnh rồi chuyển LINE.
import { esc, dm, dow, toast, vnToday, addDays } from "./ui.js";
import { rpc, errMsg } from "./store.js";

const NAME = { TGDD: "TGDĐ 933", TOPZONE: "Topzone 10341" };
let cache = null;   // { t, rows } — trang Ca vẽ lại thường xuyên, 5 phút mới hỏi lại máy chủ

// el: thẻ <section>; ẩn nếu chưa có ảnh hôm nay / hôm qua
export async function mountDayShot(el) {
  if (!el) return;
  let rows = [];
  if (cache && Date.now() - cache.t < 300e3) rows = cache.rows;
  else try { rows = (await rpc("day_shot_list", { p_days: 1 })) || []; cache = { t: Date.now(), rows }; } catch (e) { console.warn("Ảnh tổng kết:", errMsg(e)); }
  if (!el.isConnected) return;
  const today = vnToday(), d = rows.find((r) => r.d === today)?.d || rows.find((r) => r.d === addDays(today, -1))?.d;
  const list = rows.filter((r) => r.d === d);
  if (!list.length) { el.hidden = true; return; }
  el.hidden = false;
  el.classList.add("card", "ds-card");
  el.innerHTML = `<h2 class="ds-h">🖼️ Tổng kết ${d === today ? "hôm nay" : "hôm qua"} · ${dow(d)} ${dm(d)}</h2><p class="small muted ds-sub">Việc theo thẻ · cam kết · xếp hạng — bấm ảnh để phóng to</p>
    <div class="ds-list">${list.map((r, i) => `<figure class="ds-fig"><figcaption><b>${esc(NAME[r.store] || r.store)}</b>${r.info?.bad ? ` <span class="pill bad">${Number(r.info.bad)} người thiếu việc</span>` : ` <span class="pill ok">đủ việc</span>`}</figcaption>
      <a href="${esc(r.url)}" target="_blank" rel="noopener"><img src="${esc(r.url)}" alt="Ảnh tổng kết ${esc(NAME[r.store] || r.store)}" loading="lazy"></a>
      <button type="button" class="btn small block" data-ds="${i}">📤 Chia sẻ / lưu ảnh (gửi LINE)</button></figure>`).join("")}</div>`;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-ds]"); if (!b) return;
    const r = list[Number(b.dataset.ds)]; b.disabled = true;
    try {
      const blob = await (await fetch(r.url)).blob();
      const { shareOrDownload } = await import("./report-image.js");
      await shareOrDownload(blob, `tong-ket-${r.store.toLowerCase()}-${r.d}.png`);
    } catch (err) { toast("Không tải được ảnh: " + errMsg(err), 4000); window.open(r.url, "_blank", "noopener"); }
    finally { b.disabled = false; }
  };
}
