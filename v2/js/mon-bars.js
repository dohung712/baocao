// D130 (19/12/2026, chủ quản yêu cầu) Khối thi đua dạng thanh, dùng chung cho siêu thị, môn của NV và trang đầy đủ của 1 NV.
//   Trên cùng: 3 ô màu rộng theo số môn (đạt / gần đạt / còn xa). Dưới: mỗi môn 1 thanh dự kiến cuối tháng, vạch đậm = 100%.
//   Màu: xanh = từ 100% · vàng = 70–99% · đỏ = dưới 70% (ngưỡng của lib-mon.js)
import { esc } from "./ui.js";
import { pct } from "./hn.js";
import { PULL_MIN } from "./lib-mon.js";

const MAX = 150;   // thanh đầy = 150%, vạch 100% nằm ở 2/3
export const monZone = (fc) => (fc === null || fc === undefined ? "" : fc >= 100 ? "g" : fc >= PULL_MIN ? "y" : "r");
const ZT = { g: ["Đạt", "từ 100%"], y: ["Gần đạt", `${PULL_MIN}–99%`], r: ["Còn xa", `dưới ${PULL_MIN}%`] };

// 1 thanh: x = { name, fc, sub, act: [số, chú thích], k } — k ghi đè màu ("n" = trung tính) · mon = tên môn: bấm tên mở trang của môn (D158, app.js bắt data-mon)
export function bar(x, max = MAX, mark = 100) {
  const w = (v) => Math.max(0, Math.min(100, (v * 100) / max)).toFixed(1);
  return `<div class="mb-r ${x.k ?? monZone(x.fc)}"><span class="mb-n">${x.mon ? `<button type="button" class="mon-a" data-mon="${esc(x.mon)}">${esc(x.name)}</button>` : `<b>${esc(x.name)}</b>`}${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span><span class="mb-b" aria-hidden="true"><i style="width:${w(x.fc || 0)}%"></i>${mark ? `<u style="left:${w(mark)}%"></u>` : ""}</span><b class="mb-p">${pct(x.fc)}</b>${x.act ? `<span class="mb-w"><b>${esc(x.act[0])}</b><small>${esc(x.act[1])}</small></span>` : ""}</div>`;
}
// Dải màu đếm môn
export function tally(items) {
  const n = { g: 0, y: 0, r: 0 }; items.forEach((x) => { n[monZone(x.fc)]++; });
  return `<div class="mb-t">${["g", "y", "r"].filter((k) => n[k]).map((k) => `<div class="${k}" style="flex-grow:${n[k]}"><b>${n[k]}</b><span>${ZT[k][0]}</span></div>`).join("")}</div>`;
}
// Cả khối: dải màu + các thanh chia nhóm, cao xuống thấp. row(x) trả về { sub, act }
export function monBars(items, row) {
  const l = [...items].sort((a, b) => b.fc - a.fc);
  return `<div class="mb">${tally(l)}${["g", "y", "r"].map((k) => { const z = l.filter((x) => monZone(x.fc) === k);
    return z.length ? `<h4 class="mb-h ${k}"><span>${ZT[k][0]}, ${ZT[k][1]}</span><span>${z.length} môn</span></h4>${z.map((x) => bar({ name: x.name, mon: x.name, fc: x.fc, ...row(x) })).join("")}` : ""; }).join("")}</div>`;
}
// Ô nhỏ theo môn (danh sách NV): mỗi môn 1 ô, đúng màu
export const monDots = (items) => `<span class="mb-d" aria-hidden="true">${[...items].sort((a, b) => b.fc - a.fc).map((x) => `<i class="${monZone(x.fc)}"></i>`).join("")}</span>`;
