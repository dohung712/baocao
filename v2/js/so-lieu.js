// D163 (26/12/2026, chủ quản yêu cầu) Khối số liệu kiểu tab Sức khỏe, dùng chung cho các trang khác: bục Top 3 và bảng từng người dạng thanh.
//   Màu theo D129: g = xanh vượt trội, y = vàng trung bình, r = đỏ cảnh báo. CSS: ql.css (.hs-top, .hs-tb), trang gọi phải nằm trong .hl > .hl-body.
import { esc, shortName } from "./ui.js";

export const ini = (n) => shortName(n).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const wide = (v) => Math.max(0, Math.min(100, Number(v) || 0)).toFixed(1);

// l = [{ name, sub, val, pos, attr }] cao xuống thấp; attr = thuộc tính để bấm mở chi tiết (không có thì không bấm được)
export function podium(l, title = "Top 3 dẫn đầu") {
  if (l.length < 3) return "";
  const col = (x, i) => { const tag = x.attr ? "button" : "div";
    return `<li class="p${i + 1}"><${tag} ${x.attr ? `type="button" ${x.attr}` : 'class="hs-pb"'}><span class="hs-av" aria-hidden="true">${esc(ini(x.name))}</span><b>${esc(shortName(x.name))}</b><small>${esc(x.sub || "")}</small><div class="hs-blk">${x.val}<small>Hạng ${x.pos ?? i + 1}</small></div></${tag}></li>`; };
  return `<section class="hs-top"><h3>${esc(title)}</h3><ol class="n3">${l.slice(0, 3).map(col).join("")}</ol></section>`;
}
// rows = [{ pos, name, me, sub, k, w, mark, pc, nd, md, attr }] · head = [thanh, số chính, số phụ, chi tiết]
export function bars(rows, head, cls = "") {
  const row = (x) => { const tag = x.attr ? "button" : "div";
    return `<${tag} class="hs-row ${x.k || ""}${x.me ? " me" : ""}" ${x.attr ? `type="button" ${x.attr}` : ""}><span class="rk">${x.pos}</span><span class="nm"><b>${esc(shortName(x.name))}${x.me ? " (bạn)" : ""}</b><small>${x.sub || ""}</small></span><span class="ln" aria-hidden="true"><i style="width:${wide(x.w)}%"></i>${x.mark ? `<u style="left:${wide(x.mark)}%"></u>` : ""}</span><span class="pc">${x.pc}</span><span class="nd">${x.nd ?? ""}</span><span class="md">${x.md ?? ""}</span></${tag}>`; };
  return `<section class="hs-tb ${cls}"><div class="hs-row hs-hd" aria-hidden="true"><span></span><span>Nhân viên</span><span class="ln0">${head[0]}</span><span class="r">${head[1]}</span><span class="r">${head[2]}</span><span class="r md0">${head[3]}</span></div>${rows.map(row).join("")}</section>`;
}
export const seg = (id, attr, on, l, label) => `<div class="hs-seg" id="${id}" role="group" aria-label="${label}">${l.map(([v, t]) => `<button type="button" ${attr}="${esc(v)}" aria-pressed="${v === on}">${esc(t)}</button>`).join("")}</div>`;
export const press = (box, b) => box.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
