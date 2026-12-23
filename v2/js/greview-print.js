// D138 In thẻ mã riêng từng nhân viên (dán sau điện thoại, kèm túi, để bàn). Mở cửa sổ mới rồi in, khổ A4 / A6, cỡ 100%.
// Hai mã ở hai góc chéo cho khỏi quét nhầm. Không ghi 5 sao, quà, tên nhân viên cần khen (quy định Google).
import { esc } from "./ui.js";
import { qrSvg } from "./qr.js";
const LOGO = "https://cdnv2.tgdd.vn/webmwg/2024/tz/images/logo-video.png?v=4", ZALO = "http://zalo.me/339593261672212957?src=qr&f=1";
const CSS = `*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Segoe UI Variable Display','Segoe UI',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}svg,img{display:block}
.c{background:#0b0b0d;color:#fff;position:relative;overflow:hidden}.t{background:#fff}.t svg{width:100%;height:100%}
.k{position:absolute;left:0;right:0;bottom:0;display:flex}.k i{flex:1}.k i:nth-child(1){background:#ed1c24}.k i:nth-child(2){background:#00a651}.k i:nth-child(3){background:#00aeef}.k i:nth-child(4){background:#c6168d}
.v{width:62mm;height:92mm}.v .g{position:absolute;left:4mm;top:4mm;width:32mm;height:32mm;border-radius:3mm}.v .r{position:absolute;left:38.5mm;right:3.5mm;top:4.5mm}.v .l{width:100%}
.v .cap{margin-top:3.4mm;font-size:8pt;line-height:1.3}.v .cap b{display:block;font-size:11pt;line-height:1.15;margin-bottom:1mm}
.v .m{position:absolute;left:0;right:0;top:45.5mm;text-align:center;white-space:nowrap}.v h2{font-size:17.5pt;line-height:1.1;font-weight:700}.v h3{font-size:12pt;line-height:1.2;font-weight:600;color:#ffd400;margin-top:.8mm}
.v .z{position:absolute;right:4mm;bottom:4.6mm;display:flex;align-items:center;gap:2.5mm;text-align:right}.v .z .t{width:20mm;height:20mm;border-radius:2.2mm;flex:none}.v .z b{font-size:11pt;line-height:1.15;display:block}.v .z b.n{font-size:12pt;white-space:nowrap}.v .z p{font-size:7.6pt;line-height:1.3;color:#d5d5da;white-space:nowrap}.v .k{height:1.3mm}
.h{width:90mm;height:55mm}.h .g{position:absolute;left:4mm;top:4mm;width:31mm;height:31mm;border-radius:3mm}.h .cap{position:absolute;left:4mm;top:36.6mm;width:31mm;text-align:center;font-size:7.3pt;line-height:1.25;white-space:nowrap}.h .cap b{display:block;font-size:9.5pt;line-height:1.25}
.h .r{position:absolute;right:4mm;top:4.2mm;text-align:right}.h .l{width:25mm;margin-left:auto}.h h2{font-size:14.5pt;line-height:1.1;font-weight:700;white-space:nowrap;margin-top:1.6mm}.h h3{font-size:9.6pt;line-height:1.2;font-weight:600;color:#ffd400;margin-top:.4mm;white-space:nowrap}
.h .z{position:absolute;right:4mm;bottom:3.6mm;display:flex;align-items:center;gap:2.5mm;text-align:right}.h .z .t{width:20mm;height:20mm;border-radius:2mm;flex:none}.h .z b{display:block;white-space:nowrap;font-size:9.3pt;line-height:1.2}.h .a{white-space:nowrap;font-size:6.8pt;color:#d5d5da;line-height:1.3}.h .k{height:1.2mm}
.w9{width:210mm;height:296.5mm;padding:8mm 10mm;display:grid;grid-template-columns:repeat(3,62mm);grid-auto-rows:92mm;gap:2mm;break-after:page}.w9 .v{border-radius:4mm}
.w10{width:210mm;height:296.5mm;padding:7mm 14mm;display:grid;grid-template-columns:90mm 90mm;grid-auto-rows:55mm;gap:1.5mm 2mm;break-after:page}.w10 .h{border-radius:3mm}
.w1{width:105mm;height:147.9mm;background:#0b0b0d;overflow:hidden;position:relative}.w1 .v{zoom:1.6;width:65.6mm;height:92.4mm}
.own{position:absolute;left:4mm;bottom:2.1mm;font-size:5.6pt;color:#8b8b93;line-height:1}
.bar{position:sticky;top:0;z-index:9;display:flex;gap:12px;align-items:center;justify-content:center;padding:12px;background:#fff;color:#111;font-size:15px;box-shadow:0 1px 8px #0003}.bar button{font:inherit;font-weight:700;padding:10px 18px;border:0;border-radius:10px;background:#0b6bd3;color:#fff}
@media print{.bar{display:none}}`;
const tel = (p) => String(p).replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3"), BAR = '<div class="k"><i></i><i></i><i></i><i></i></div>';
const G = (u) => qrSvg(u, { eyes: ["#e0151f", "#00833c", "#0077c8"] }), Z = () => qrSvg(ZALO, { eyes: ["#0068ff", "#0068ff", "#0068ff"], logo: "Zalo" });
const own = (n) => (n ? `<span class="own">Mã của ${esc(n)}</span>` : "");
const tall = (u, c, n) => `<div class="c v"><div class="t g">${G(u)}</div><div class="r"><img class="l" src="${LOGO}" alt=""><p class="cap"><b>Cảm ơn<br>anh/chị!</b>Quét mã,<br>chia sẻ<br>cảm nhận<br>trên Google</p></div><div class="m"><h2>TopZone Đà Nẵng</h2><h3>iPhone chính hãng, giá tốt</h3></div><div class="z"><div><p>Hỏi giá qua Zalo</p><b style="margin-top:.6mm">${esc(c.who)}</b><b class="n">${tel(c.tel)}</b><p style="margin-top:.8mm">351 Nguyễn Hữu Thọ</p></div><div class="t">${Z()}</div></div>${own(n)}${BAR}</div>`;
const flat = (u, c, n) => `<div class="c h"><div class="t g">${G(u)}</div><p class="cap"><b>Cảm ơn anh/chị!</b>Quét mã, chia sẻ<br>cảm nhận trên Google</p><div class="r"><img class="l" src="${LOGO}" alt=""><h2>TopZone Đà Nẵng</h2><h3>iPhone chính hãng, giá tốt</h3></div><div class="z"><div><p class="a">Hỏi giá qua Zalo</p><b style="margin-top:.5mm">${esc(c.who)}</b><b>${tel(c.tel)}</b><p class="a" style="margin-top:.7mm">351 Nguyễn Hữu Thọ</p></div><div class="t">${Z()}</div></div>${own(n)}${BAR}</div>`;
// kind: phone (mỗi bạn 1 thẻ, 9 thẻ / A4) · bag (mỗi bạn 1 tờ A4 = 10 thẻ) · desk (bảng A6, mã chung của quầy). list = [{ name, code }], url(code, kênh) → link
export function cardsHtml(kind, list, contact, url) {
  let body = "";
  if (kind === "desk") body = `<div class="w1">${tall(url("quay", "b"), contact, "")}</div>`;
  else if (kind === "bag") body = list.map((p) => `<div class="w10">${flat(url(p.code, "t"), contact, p.name).repeat(10)}</div>`).join("");
  else for (let i = 0; i < list.length; i += 9) body += `<div class="w9">${list.slice(i, i + 9).map((p) => tall(url(p.code, "s"), contact, p.name)).join("")}</div>`;
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><title>Thẻ đánh giá Google</title><style>${CSS}@page{size:${kind === "desk" ? "105mm 148mm" : "210mm 297mm"};margin:0}</style><body><div class="bar">In cỡ 100%, bật in nền (Background graphics)<button type="button" onclick="print()">In</button></div>${body}</body></html>`;
}
