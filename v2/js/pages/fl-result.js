// D166 📊 Kết quả từng khu + 🏷️ Mã khu in tem. Không đủ số liệu thì ghi rõ, không đưa tỷ lệ hay lời khuyên.
import { esc, fmt, toast, modal, copyText, dm } from "../ui.js";
import { rpc } from "../store.js";
import { results, MIN } from "../lib-flyer.js";
import { qrSvg } from "../qr.js";
import { F, err, codeTag, loadCusts, money, short } from "./fl-common.js";

let camp = "";
const dec = (n) => n.toFixed(1).replace(".", ",");
export async function resultTab(box) {
  try { await loadCusts(true); } catch (e) { return err(e); }
  if (!box.isConnected) return; const all = F.B.campaigns, C = camp ? all.filter((c) => c.id == camp) : all; if (camp && !C.length) camp = "";
  if (!all.length) { box.innerHTML = '<div class="empty">Chưa có đợt phát nào trong 4 tháng gần đây.</div>'; return; }
  const R = results({ camps: C, custs: F.C, hits: F.H.hits || [], places: F.H.places, today: F.today }), T = R.total, one = C.length === 1 ? C[0] : null, top = Math.max(1, ...R.rows.map((r) => r.per100 || 0));
  const stat = (l, b, s = "") => `<div class="stat"><small>${l}</small><b>${b}</b>${s ? `<span class="tiny muted">${s}</span>` : ""}</div>`, no = '<span class="muted" style="font-size:15px">Chưa đủ</span>';
  box.innerHTML = `<div class="fields" style="margin-bottom:12px"><label class="grow">Đợt phát<select id="flCamp"><option value="">Tất cả đợt (4 tháng gần đây)</option>${all.map((c) => `<option value="${c.id}" ${c.id == camp ? "selected" : ""}>${esc(c.name)} · ${fmt(c.total_qty)} tờ</option>`).join("")}</select></label></div>
    <div class="stats">${stat("Tờ đã phát", fmt(T.sheets), `giao ${fmt(T.plan)}${T.missing ? ` · ${T.missing} phần chưa báo cáo` : ""}`)}${stat("Khách ghi được", fmt(T.all), `${fmt(T.came)} đã tới siêu thị`)}${stat("Khách mới", fmt(T.news), `${fmt(T.newBought)} đã mua`)}${stat("Đơn hàng", fmt(T.orders), T.money ? `doanh thu ${short(T.money)}` : "")}
      ${stat("Chi phí / khách mới", T.perNew != null ? money(T.perNew) : no, T.cost == null ? "chưa nhập chi phí" : T.perNew == null ? `cần từ ${MIN.custs} khách mới` : `tổng ${money(T.cost)}`)}${stat("Quét tem", fmt(T.hits), "mỗi máy tính 1 lần")}</div>
    <div class="fl-act" style="margin-bottom:12px">${one ? `<button class="btn small" id="flCost" type="button">💵 ${one.cost_print == null && one.cost_labor == null ? "Nhập chi phí đợt này" : "Sửa chi phí"}</button>` : '<span class="small muted">Chọn 1 đợt để nhập chi phí.</span>'}<button class="btn small ghost" id="flCopy" type="button">📋 Copy tóm tắt</button></div>
    <div class="fl-list">${R.rows.map((r) => `<div class="fl-row fl-res"><div class="fl-h">${r.place ? codeTag(r.place) : ""}<b class="grow">${esc(r.name)}</b>${r.tip ? `<span class="pill ${{ again: "ok", drop: "bad", keep: "info", wait: "mute" }[r.tip.k]}">${r.tip.t}</span>` : ""}</div>
      <div class="fl-num">${[["Tờ đã phát", fmt(r.sheets)], ["Khách hỏi", fmt(r.all)], ["Cầm tờ rơi tới", fmt(r.withFlyer)], ["Khách mới", fmt(r.news)], ["Đơn hàng", fmt(r.orders)], ["Doanh thu", short(r.money)], ["Quét tem", fmt(r.hits)], ["Chi phí / khách mới", r.perNew != null ? short(r.perNew) : "–"]].map(([l, b]) => `<div><small>${l}</small><b>${b}</b></div>`).join("")}</div>
      ${r.per100 != null && r.all ? `<div class="fl-bar" role="img" aria-label="${dec(r.per100)} khách trên 100 tờ"><i style="width:${Math.max(2, (r.per100 / top) * 100)}%"></i></div>` : ""}${r.tip ? `<div class="fl-tip ${r.tip.k}">${esc(r.tip.d)}</div>` : '<div class="fl-tip wait">Khách không nhớ khu hoặc không có mã, nên không tính cho khu nào.</div>'}</div>`).join("")}</div>
    <details style="margin-top:14px"><summary class="small muted">Cách tính</summary><p class="small muted">Trùng số điện thoại tính 1 khách. Khách mới là người chưa từng mua ở siêu thị, kể cả chưa chốt đơn. Khách vào đợt gần nhất đã phát ở khu đó, trong 60 ngày. Chi phí chia theo số tờ thực phát của từng khu. Chỉ gợi ý phát lại hay bỏ khi khu đã phát từ ${MIN.sheets} tờ, qua ${MIN.days} ngày và có từ ${MIN.custs} khách; gợi ý bỏ cần từ ${MIN.dropSheets} tờ và qua ${MIN.dropDays} ngày. Đây là so giữa các khu, chưa loại được khách tự tới vì lý do khác.</p></details>`;
  box.querySelector("#flCamp").onchange = (e) => { camp = e.target.value; resultTab(box); };
  box.querySelector("#flCopy").onclick = async () => toast((await copyText(summary(R, one))) ? "Đã copy" : "Không copy được");
  const b = box.querySelector("#flCost"); if (b) b.onclick = async () => {
    const f = await modal(`<h3>💵 Chi phí · ${esc(one.name)}</h3><form class="fl-f"><label>Tiền in tờ rơi và tem (đồng)<input name="p" inputmode="numeric" value="${one.cost_print ?? ""}" placeholder="Để trống nếu chưa có"></label><label>Công phát (đồng)<input name="l" inputmode="numeric" value="${one.cost_labor ?? ""}" placeholder="Để trống nếu chưa có"></label></form><div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">💾 Lưu</button></div>`);
    if (!f) return; const n = (x) => { const s = String(x).replace(/\D/g, ""); return s ? Number(s) : null; };
    try { const r = await rpc("flyer_cost_save", { p_id: one.id, p_print: n(f.p), p_labor: n(f.l) }); one.cost_print = n(f.p); one.cost_labor = n(f.l); toast("✅ " + r.message); resultTab(box); } catch (e) { err(e); }
  };
}
function summary(R, one) {
  const T = R.total, L = [`📊 Hiệu quả tờ rơi${one ? ` · ${one.name}` : ""}`, `Đã phát ${fmt(T.sheets)}/${fmt(T.plan)} tờ · ${fmt(T.all)} khách, ${fmt(T.news)} khách mới · ${fmt(T.orders)} đơn${T.money ? ` · ${money(T.money)}` : ""}`];
  if (T.perNew != null) L.push(`Chi phí mỗi khách mới: ${money(T.perNew)}`);
  R.rows.filter((r) => r.place).forEach((r) => L.push(`• ${r.code} ${r.name}: ${fmt(r.sheets)} tờ, ${r.all} khách, ${r.news} mới, ${r.orders} đơn (${r.tip.t.toLowerCase()})`)); return L.join("\n");
}

// ---------- Mã khu + in tem ----------
export const HIT_URL = "https://dohung712.github.io/baocao/t/?";
const PER = 65;   // decal A4 65 tem, 38 × 21 mm
export function codeTab(box) {
  const P = F.H.places, A = P.filter((p) => p.k.startsWith("a:")), R = P.filter((p) => p.k.startsWith("r:"));
  const tile = (p) => `<button type="button" class="fl-qr" data-code="${esc(p.code)}" style="cursor:pointer;font:inherit">${qrSvg(HIT_URL + p.code)}<b>${esc(p.code)}</b><span>${esc(p.n)}</span></button>`;
  box.innerHTML = `<div class="banner info"><div><b>Mỗi khu 1 mã, dán tem lên tờ rơi trước khi phát</b>Khách quét tem thì tool tự đếm. Khách cầm tờ rơi tới thì nhân viên nhìn mã và chọn đúng khu khi ghi khách.</div></div>
    <form id="flStk" class="card" style="margin-bottom:14px"><div class="card-h"><h2>🖨️ In tem</h2></div><p class="small muted" style="margin-top:0">Giấy decal A4 loại 65 tem (38 x 21 mm). In cỡ 100%.</p><div class="fl-list">${A.map((p) => { const q = next(p.k); return `<label class="fl-act" style="flex-direction:row;flex-wrap:nowrap;color:var(--ink)">${codeTag(p.k)}<span class="grow" style="font-size:14.5px;min-width:0">${esc(p.n)}</span><input type="number" inputmode="numeric" min="0" max="3000" step="1" name="${esc(p.code)}" value="${q || ""}" placeholder="0" style="width:86px;text-align:right" aria-label="Số tem ${esc(p.code)}"></label>`; }).join("")}</div>
      <div class="fl-act" style="margin-top:12px"><span class="grow small" id="flStkN"></span><button class="btn primary" type="submit" data-print>🖨️ Mở trang in</button></div></form>
    <div class="fl-codes">${A.map(tile).join("")}</div><details style="margin-top:14px"><summary><b>Mã của ${R.length} tuyến, chợ</b></summary><div class="fl-codes" style="margin-top:10px">${R.map(tile).join("")}</div></details>`;
  const f = box.querySelector("#flStk"), list = () => A.map((p) => ({ ...p, q: Math.max(0, Math.min(3000, Math.round(Number(f.elements[p.code].value) || 0))) })).filter((p) => p.q), count = () => { const l = list(), n = l.reduce((a, p) => a + p.q, 0); f.querySelector("#flStkN").textContent = n ? `${fmt(n)} tem, ${Math.ceil(n / PER)} tờ A4` : "Nhập số tem cho từng khu"; };
  count(); f.oninput = count; f.onsubmit = (e) => { e.preventDefault(); const l = list(); if (!l.length) return toast("Nhập số tem trước."); const w = window.open("", "_blank"); if (!w) return toast("Trình duyệt chặn cửa sổ in, cho phép rồi bấm lại."); w.document.write(stickerHtml(l)); w.document.close(); };
  box.onclick = (e) => { const c = e.target.closest("[data-code]")?.dataset.code, p = P.find((x) => x.code === c); if (p) modal(`<div style="text-align:center"><div class="fl-qr" style="max-width:280px;margin:0 auto"><div style="width:220px">${qrSvg(HIT_URL + c).replace("<svg", '<svg style="width:220px;height:220px"')}</div><b style="font-size:44px">${esc(c)}</b><span style="font-size:15px">${esc(p.n)}</span></div></div><div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button></div>`); };
}
// Số tem gợi ý = số tờ đang giao cho khu trong đợt chưa kết thúc
const next = (k) => F.B.campaigns.filter((c) => c.end_date >= F.today).flatMap((c) => c.tasks).filter((t) => "a:" + t.area === k).reduce((a, t) => a + t.qty, 0);
export function stickerHtml(list) {
  const S = list.flatMap((p) => { const s = `<div class="s">${qrSvg(HIT_URL + p.code)}<div><b>${esc(p.code)}</b><span>Quét để xem đường tới 351 Nguyễn Hữu Thọ</span></div></div>`; return Array(p.q).fill(s); }), pages = []; for (let i = 0; i < S.length; i += PER) pages.push(`<div class="p">${S.slice(i, i + PER).join("")}</div>`);
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><title>Tem mã khu tờ rơi ${dm(F.today)}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}.p{width:210mm;height:296.5mm;padding:10.7mm 4.65mm 0;display:grid;grid-template-columns:repeat(5,38.1mm);grid-auto-rows:21.2mm;column-gap:2.5mm;align-content:start;break-after:page}.s{display:flex;align-items:center;gap:1.2mm;padding:1.2mm 1.4mm;overflow:hidden}.s svg{width:18mm;height:18mm;flex:none}.s b{display:block;font-size:17pt;line-height:1}.s span{display:block;font-size:5.6pt;line-height:1.2;margin-top:.8mm}.bar{position:sticky;top:0;display:flex;gap:12px;align-items:center;justify-content:center;padding:12px;background:#fff;font-size:15px;box-shadow:0 1px 8px #0003}.bar button{font:inherit;font-weight:700;padding:10px 18px;border:0;border-radius:10px;background:#0d7a57;color:#fff}@page{size:A4;margin:0}@media print{.bar{display:none}}</style><body><div class="bar">In cỡ 100%, giấy decal 65 tem<button type="button" onclick="print()">In</button></div>${pages.join("")}</body></html>`;
}
