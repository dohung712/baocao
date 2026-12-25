// D158 (25/12/2026, chủ quản) Bấm tên môn thi đua ở bất kỳ đâu (data-mon): mọi số của môn đó trong 1 trang.
//   Siêu thị (ảnh BI thi đua): đã bán / target, dự kiến, cần mỗi ngày · Từng bạn (thẻ BI): lũy kế, dự kiến, các ô ngày, số ngày trống, cam kết, đã nhắc và kết quả
//   Quản lý tick chọn bạn rồi bấm Nhắc. NV xem cả siêu thị như phần Theo dõi, không có nút Nhắc.
import { esc, modal, vnToday, addDays, dm, shortName, toast } from "./ui.js";
import { S, isManager, isHidden, errMsg } from "./store.js";
import { loadBi } from "./bi.js";
import { CHN, pct, monOf, lateNote } from "./hn.js";
import { tr } from "./bi-brief.js";
import { bar, monZone } from "./mon-bars.js";
import * as SK from "./streak.js";
import { brief } from "./streak-lib.js";

const amt = (x, v) => (x.qty ? String(v).replace(".", ",") : tr(v));
function storeCard(bi, k) {
  const today = vnToday(), l = ["TGD", "AAR"].map((c) => { const m = monOf(bi, c, today), x = m?.all.find((r) => SK.keyOf(r.name) === k); return x ? { c, m, x } : null; }).filter(Boolean); if (!l.length) return "";
  return `<section class="hn-card"><div class="hn-h"><h3>Siêu thị</h3><span>Dự kiến cuối tháng, vạch đậm là 100%</span></div><div class="mb">${l.map(({ c, m, x }) => bar({ name: CHN[c], fc: x.fc, sub: `Đã ${amt(x, x.actual)} / ${amt(x, x.target)}. ${lateNote(m.through, addDays(today, -1), m.live)}`, act: x.actual >= x.target ? ["Đủ", "cả tháng"] : [amt(x, x.per), "cần mỗi ngày"] })).join("")}</div></section>`;
}
const rowsOf = (k) => SK.people().map((p) => ({ p, x: p.items.find((i) => i.k === k) })).filter((r) => r.x);
function staffCard(k, pick, mgr) {
  const rows = rowsOf(k), me = String(S.me?.staff_id || ""); if (!rows.length) return `<section class="hn-card"><p class="hn-none">${SK.loadErr() ? esc(SK.loadErr()) : "Thẻ BI nhân viên tháng này không có môn này nên chưa có số từng bạn."}</p></section>`;
  const days = rows[0].p.days, sz = SK.wide(days.length), sum = rows.filter((r) => r.x.sold).length;
  const one = ({ p, x }) => `<div class="mon-r">${mgr ? `<label class="mon-c"><input type="checkbox" data-mp="${esc(p.id)}" ${pick.has(p.id) ? "checked" : ""} ${SK.asked(p, x) ? "disabled" : ""} aria-label="Chọn ${esc(shortName(p.name))} để nhắc"></label>` : ""}<div class="mon-b">${SK.line(`<button type="button" class="sk-a" data-insight="${esc(p.id)}">${esc(shortName(p.name))}${p.id === me ? " (bạn)" : ""}</button><span class="mon-p ${monZone(x.fc)}">${pct(x.fc)}</span>`, x, p)}</div></div>`;
  const dept = (d) => { const l = rows.filter((r) => r.p.dept === d).sort((a, b) => b.x.fc - a.x.fc); return l.length ? `<h4 class="mon-h">${d} <span>${l.filter((r) => r.x.fc >= 100).length}/${l.length} bạn dự kiến từ 100%</span></h4>${l.map(one).join("")}` : ""; };
  return `<section class="hn-card sk"><div class="hn-h"><h3>Từng nhân viên</h3><span>${sum}/${rows.length} bạn có số ${SK.spanTxt()}</span></div>${SK.spanSeg()}
    <div class="mon-r">${mgr ? '<span class="mon-c"></span>' : ""}<div class="mon-b"><div class="sk-l1 sk-h0${sz}"><b></b>${SK.dayHeads(days)}</div></div></div>${dept("TGDĐ")}${dept("Topzone")}${SK.itemLegend()}</section>
    ${mgr ? `<div class="mon-f"><button type="button" class="btn primary" data-ms ${pick.size ? "" : "disabled"}>${pick.size ? `Nhắc ${pick.size} bạn đã chọn` : "Tick chọn bạn cần nhắc"}</button></div>` : ""}`;
}

export async function openItem(name) {
  const mgr = isManager() && !S.me?.viewAs, store = isManager() || !isHidden("store"), today = vnToday();
  await modal(`<div class="hn hl nv mon"><header class="nv-h"><div><h3>${esc(brief(name))}</h3><p>Môn thi đua</p></div><button type="button" class="btn" data-v="ok">Đóng</button></header><div class="hl-body" data-k="body"><p class="hn-none">Đang gom số…</p></div></div>`, {
    onOpen: async (box) => {
      const el = box.querySelector('[data-k="body"]'); let bi = null, bad = "";
      const [, b] = await Promise.allSettled([SK.load(), store ? loadBi(today, Number(today.slice(8)) + 1) : null]); if (!el.isConnected) return;   // đã đóng
      if (b.status === "fulfilled") bi = b.value; else bad = errMsg(b.reason);
      const k = SK.keyOf(name), pick = new Set(rowsOf(k).filter((r) => r.x.flag && !SK.asked(r.p, r.x)).map((r) => r.p.id));
      const paint = () => { el.innerHTML = `${bad ? `<div class="banner bad"><div>${esc(bad)}</div></div>` : ""}${bi ? storeCard(bi, k) : ""}${staffCard(k, pick, mgr)}`; };
      el.addEventListener("change", (e) => { const i = e.target.closest("[data-mp]"); if (!i) return; if (i.checked) pick.add(i.dataset.mp); else pick.delete(i.dataset.mp); paint(); el.querySelector(`[data-mp="${CSS.escape(i.dataset.mp)}"]`)?.focus({ preventScroll: true }); });
      el.addEventListener("click", async (e) => {
        const s = e.target.closest("[data-sks]"); if (s) { SK.setSpan(s.dataset.sks); paint(); el.querySelector(`[data-sks="${SK.span()}"]`)?.focus({ preventScroll: true }); return; }
        const g = e.target.closest("[data-ms]"); if (!g) return; g.disabled = true; g.textContent = "Đang nhắc…";
        try { await SK.remindMany(rowsOf(k).filter((r) => pick.has(r.p.id)).map((r) => [r.p, [r.x]]), true); pick.clear(); } catch (x) { toast(errMsg(x), 5000); }
        if (el.isConnected) paint();
      });
      paint();
    },
  });
  document.dispatchEvent(new CustomEvent("mon-closed"));   // trang Sức khỏe vẽ lại: số ngày và lần nhắc có thể đã đổi
}
