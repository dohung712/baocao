// D137 (23/12/2026, chủ quản chốt) Đánh giá Google của siêu thị Topzone, đích 1000 đánh giá tới 23/03/2027.
// D138 (23/12, chủ quản: số tự bấm không kiểm được) → chỉ dùng số kiểm được:
//  • mountMine: mã QR + link Zalo RIÊNG của từng NV (khách mở là máy chủ tự đếm), ghi tên khách vừa đăng để QL duyệt, khách cũ được chia để nhắn Zalo
//  • mountMgr: nhập số trên map mỗi sáng, duyệt từng đánh giá NV khai, so số đã duyệt với số map tăng, in thẻ mã riêng, nạp khách cũ, ảnh gửi nhóm
//  Quy định Google: mời mọi khách, không quà, không xin 5 sao, không nhờ ghi tên nhân viên, không giao chỉ tiêu số đánh giá. Đừng thêm mấy thứ này vào tool.
import { esc, fmt, toast, modal, copyText, dm, dmy, shortName, vnToday, confirmBox } from "./ui.js";
import { S, rpc, errMsg, staffById } from "./store.js";
import { qrSvg } from "./qr.js";

const FRESH = 60000, GO = new URL("../../g/", import.meta.url).href;
export const linkOf = (code, ch) => `${GO}?${code}-${ch}`;   // kênh: q màn hình QR, s thẻ sau điện thoại, t thẻ kèm túi, z Zalo khách mới, o Zalo khách cũ, b bảng để bàn
const n1 = (v) => fmt(v, 1), has = (v) => v !== null && v !== undefined;
const tel = (p) => String(p).replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3");

export function zaloMsg(url, cust = null, me = "") {
  const ten = String(cust?.name || "").trim(), hi = ten ? `Dạ em chào anh/chị ${ten}` : "Dạ em chào anh/chị";
  return `${hi}, em${me ? " " + me : ""} ở siêu thị TopZone và Thế Giới Di Động 351 Nguyễn Hữu Thọ, Đà Nẵng. Em cảm ơn anh/chị đã mua hàng tại siêu thị${cust?.item ? ` (${cust.item})` : ""}.\nNếu tiện, anh/chị cho siêu thị xin vài dòng nhận xét thật về lần mua đó trên Google ạ, tốt hay chưa tốt bên em đều muốn nghe:\n${url}\nNếu anh/chị không muốn nhận tin nữa thì nhắn lại giúp em, em sẽ không làm phiền ạ.`;
}
const hm = (t) => new Date(t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }), day = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const when = (t) => (day(t) === vnToday() ? hm(t) : `${hm(t)} ngày ${dm(day(t))}`);
const myName = () => String(staffById(S.me?.staff_id)?.name || "").trim().split(/\s+/).pop();

// ---------- Nhân viên ----------
let M = null, MFOR = "", MAT = 0, busy = false;
const owner = () => S.me?.staff_id + vnToday();
export async function mountMine(el) {
  if (!el) return;
  if (MFOR !== owner()) { M = null; MAT = 0; }
  drawMine(el); el.onclick = (e) => mineClick(e, el);
  if (Date.now() - MAT < FRESH) return;
  MAT = Date.now();
  try { M = await rpc("greview_mine"); MFOR = owner(); } catch (e) { MAT = 0; console.warn("Đánh giá Google:", e); return; }
  drawMine(el.isConnected ? el : document.getElementById("empGreview"));
}
// ---------- D155 Ô ghi tên khách trong báo cáo cuối ngày ----------
// Mỗi dòng 1 tên, gửi cùng báo cáo. Không bắt buộc và không có mốc phải đạt (Google cấm giao chỉ tiêu đánh giá). box.text giữ chữ đang gõ khi trang vẽ lại.
export async function mountReport(el, box) {
  if (!el) return;
  if (MFOR !== owner() || Date.now() - MAT >= FRESH) try { M = await rpc("greview_mine"); MFOR = owner(); MAT = Date.now(); } catch (e) { console.warn("Đánh giá Google:", e); if (MFOR !== owner()) return; }
  drawReport(el, box);
}
function drawReport(el, box) {
  if (!el.isConnected || !M?.on) return;
  const l = (M.claims || []).filter((c) => day(c.at) === vnToday());
  el.innerHTML = `<div class="card gr-rep" style="margin-top:12px"><div class="card-h"><h3>Khách đánh giá Google hôm nay</h3><span class="tiny muted">${l.length ? `đã ghi ${l.length} khách` : "không có thì bỏ trống"}</span></div>
    ${l.map((c) => `<div class="hn-row"><div class="hn-t"><b>${esc(c.name)}</b></div><small class="${ST[c.st]?.[1] || ""}">${ST[c.st]?.[0] || ""}</small>${c.st === "new" ? `<button type="button" class="hn-link" data-grd="${c.id}" aria-label="Xóa ${esc(c.name)}">Xóa</button>` : ""}</div>`).join("")}
    <label>${l.length ? "Thêm khách khác" : "Tên khách hiện trên Google"}, mỗi dòng 1 tên<textarea rows="3" maxlength="2000" placeholder="Nguyễn Văn A&#10;Trần B">${esc(box.text || "")}</textarea></label>
    <p class="tiny muted" style="margin:6px 0 0">Khách quét mã nào cũng ghi được. Chỉ ghi tên khách đã đăng xong, tool gửi cùng báo cáo để quản lý duyệt.</p></div>`;
  el.querySelector("textarea").oninput = (e) => { box.text = e.target.value; };
  el.onclick = async (e) => {
    const b = e.target.closest("[data-grd]"); if (!b) return; b.disabled = true;
    try { Object.assign(M, await rpc("greview_claim_del", { p_id: Number(b.dataset.grd) })); drawReport(el, box); } catch (x) { b.disabled = false; toast(errMsg(x), 4500); }
  };
}
// Gửi các tên đang gõ. Tên đã ghi rồi thì bỏ qua; tên lỗi giữ lại trong ô, không chặn báo cáo. Trả về { n: số khách hôm nay, err }
export async function saveReport(el, box) {
  const seen = new Set(), names = String(box.text || "").split(/\r?\n/).map((s) => s.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s*/, "").replace(/\s+/g, " ").trim()).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase())), left = []; let err = "";
  for (const n of names) try { Object.assign(M, await rpc("greview_claim", { p_name: n })); } catch (x) { const m = errMsg(x); if (!/đã ghi khách/.test(m)) { left.push(n); err = m; } }
  box.text = left.join("\n"); if (el?.isConnected) drawReport(el, box);
  return { n: (M?.claims || []).filter((c) => day(c.at) === vnToday()).length, err };
}
const ST = { new: ["Chờ quản lý xem", "gr-y"], ok: ["Đã thấy trên map", "gr-g"], no: ["Không thấy trên map", "gr-r"] };
function drawMine(el) {
  if (!el) return; el.hidden = !M?.on; if (!M?.on) return;
  const open = el.querySelector(".gr-old")?.open, l = M.custs || [], s = M.stat || {}, c = M.claims || [];
  el.innerHTML = `<div class="hn-h"><h2>Đánh giá Google của bạn</h2><span>${M.ok || 0} đánh giá đã duyệt</span></div>
    <p class="hn-note">Hôm nay <b>${M.hits || 0} khách</b> đã mở mã của bạn. Khách quét là tool tự đếm, bạn không phải bấm ghi.</p>
    <div class="gr-tap"><button type="button" class="btn primary" data-gr="qr">Đưa mã QR của tôi</button><button type="button" class="btn" data-gr="zalo">Chép tin Zalo</button><button type="button" class="btn gr-full" data-gr="claim">Khách vừa đăng đánh giá</button></div>
    ${c.map((x) => `<div class="hn-row"><div class="hn-t"><b>${esc(x.name)}</b><small>${when(x.at)}</small></div><small class="${ST[x.st]?.[1] || ""}">${ST[x.st]?.[0] || ""}</small>${x.st === "new" ? `<button type="button" class="hn-link" data-gr="del" data-id="${x.id}" aria-label="Xóa ${esc(x.name)}">Xóa</button>` : ""}</div>`).join("")}
    ${l.length ? `<details class="gr-old" data-k="gr-old"${open ? " open" : ""}><summary><b>${l.length} khách cũ cần nhắn Zalo</b><span>đã nhắn ${M.old || 0}</span></summary>${l.map(custRow).join("")}</details>` : M.old ? `<p class="hn-note">Đã nhắn xong ${M.old} khách cũ hôm nay.</p>` : ""}
    <p class="hn-note">Mời mọi khách. Không hứa quà, không xin 5 sao, không nhờ khách ghi tên bạn.${has(s.total) ? ` Siêu thị đang có ${s.total}/${s.goal} đánh giá.` : ""}</p>`;
}
const custRow = (c) => `<div class="gr-c" data-id="${c.id}"><div class="hn-t"><b>${esc(c.name || "Khách")}</b><small>${esc([tel(c.phone), c.item, c.bought && "mua " + dmy(c.bought)].filter(Boolean).join(", "))}</small></div>
  <button type="button" class="btn small" data-old="open">Mở Zalo</button>${c._open ? `<div class="gr-done"><button type="button" class="btn small primary" data-old="sent">Đã nhắn</button><button type="button" class="btn small" data-old="copy">Chép tin</button><button type="button" class="btn small" data-old="skip">Không liên hệ được</button><button type="button" class="btn small" data-old="stop">Khách không muốn nhận tin</button></div>` : ""}</div>`;

async function mineClick(e, el) {
  const g = e.target.closest("[data-gr]"), o = e.target.closest("[data-old]"); if ((!g && !o) || busy) return;
  busy = true;
  try {
    if (g) {
      const k = g.dataset.gr, own = (r) => { Object.assign(M, r); drawMine(el.isConnected ? el : document.getElementById("empGreview")); };
      if (k !== "del" && k !== "claim" && !M.code) return toast("Chưa có mã của bạn, tải lại trang giúp");
      if (k === "qr") { MAT = 0; await qrBox(); return mountMine(el.isConnected ? el : document.getElementById("empGreview")); }   // đóng mã là lấy lại số khách vừa quét
      if (k === "zalo") return toast((await copyText(zaloMsg(linkOf(M.code, "z"), null, myName()))) ? "Đã chép tin. Mở Zalo của khách rồi dán gửi" : "Máy chưa cho chép, thử lại giúp", 4000);
      if (k === "del") return own(await rpc("greview_claim_del", { p_id: Number(g.dataset.id) }));
      if (k === "claim") {
        const f = await modal(`<h3>Khách vừa đăng đánh giá</h3><form><label>Tên khách hiện trên Google<input name="name" maxlength="80" minlength="2" required autocomplete="off" placeholder="Ghi đúng như trên Google"></label></form><p class="muted">Chỉ ghi khi khách đã đăng xong. Quản lý sẽ mở map tìm đúng tên này để duyệt.</p><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="submit">Gửi quản lý duyệt</button></div>`);
        if (f) { own(await rpc("greview_claim", { p_name: f.name })); toast("Đã gửi, chờ quản lý xem trên map"); }
      }
      return;
    }
    const id = Number(o.closest("[data-id]").dataset.id), c = M.custs.find((x) => Number(x.id) === id), st = o.dataset.old; if (!c) return;
    if (st === "open") {
      const cp = copyText(zaloMsg(linkOf(M.code, "o"), c, myName())), w = window.open(`https://zalo.me/${c.phone}`, "_blank"); if (w) w.opener = null;   // cả 2 việc phải chạy ngay trong lượt bấm: chờ thì điện thoại chặn cửa sổ mới, mở trước thì không chép được
      const ok = await cp; c._open = true; drawMine(el);
      return toast(ok ? "Đã chép tin. Dán vào Zalo của khách, gửi xong quay lại bấm Đã nhắn" : "Chưa chép được tin, bấm Chép tin rồi mở lại Zalo", 5000);
    }
    if (st === "copy") return toast((await copyText(zaloMsg(linkOf(M.code, "o"), c, myName()))) ? "Đã chép tin" : "Máy chưa cho chép, thử lại giúp");
    await rpc("greview_old", { p_id: id, p_st: st }); M.custs = M.custs.filter((x) => x !== c); if (st === "sent") M.old = (M.old || 0) + 1; drawMine(el);
    toast(st === "sent" ? "Đã ghi" : st === "stop" ? "Tool sẽ không chia khách này nữa" : "Đã bỏ khách này");
  } catch (x) { toast(errMsg(x), 4500); } finally { busy = false; }
}
const qrBox = () => modal(`<div class="gr-qr"><h3>Cảm ơn anh/chị đã ghé TopZone!</h3><p>Mời anh/chị quét mã, chia sẻ cảm nhận trên Google để siêu thị 351 Nguyễn Hữu Thọ phục vụ tốt hơn.</p><div class="gr-svg">${qrSvg(linkOf(M.code, "q"))}</div><p class="muted">Anh/chị quét rồi về nhà viết cũng được ạ.</p>
  <div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button></div></div>`);

// ---------- Quản lý ----------
let B = null, W = null;
export async function mountMgr(el) {
  if (!el) return;
  el.onclick = (e) => mgrClick(e, el);
  B = await rpc("greview_board"); if (!el.isConnected) return; drawMgr(el);
}
// Xanh = có đánh giá đã duyệt · vàng = có khách mở mã nhưng chưa có đánh giá · đỏ = chưa có khách nào mở mã
const who = (l) => l.map((p) => { const rest = p.off && !p.hits && !p.ok && !p.wait; return `<div class="hn-row"><div class="hn-t"><b>${esc(shortName(p.name))}</b><small>${rest ? "nghỉ" : [`${p.hits} khách mở mã`, p.old || p.opened ? `báo nhắn ${p.old} khách cũ, ${p.opened} khách mở link` : "", p.no ? `${p.no} không thấy trên map` : ""].filter(Boolean).join(", ")}</small>${p.fast >= 3 ? `<small class="gr-r">${p.fast} lượt mở dồn dập dưới 20 giây, nên hỏi lại</small>` : ""}</div><div class="hn-n"><b class="${rest ? "" : p.ok ? "gr-g" : p.hits ? "gr-y" : "gr-r"}">${p.ok}</b><small>đã duyệt${p.wait ? `, ${p.wait} chờ` : ""}</small></div></div>`; }).join("");
const claimRow = (c) => `<div class="hn-row gr-cl"><div class="hn-t"><b>${esc(c.name)}</b><small>${esc(shortName(c.staff))} khai ${when(c.at)}, ${c.hit ? `khách mở mã ${when(c.hit)}` : '<span class="gr-r">24 giờ trước đó không có khách nào mở mã</span>'}</small>${c.dup ? `<small class="gr-r">Tên này ${esc(shortName(c.dup))} cũng đã khai</small>` : ""}</div>
  ${c.st === "new" ? `<div class="gr-ck"><button type="button" class="btn small primary" data-grm="ok" data-id="${c.id}">Có trên map</button><button type="button" class="btn small" data-grm="no" data-id="${c.id}">Không thấy</button></div>` : `<small class="${ST[c.st][1]}">${c.st === "ok" ? "Đã duyệt" : "Không thấy"}</small><button type="button" class="hn-link" data-grm="new" data-id="${c.id}">Xem lại</button>`}</div>`;
function recLine(r) {
  if (!r || !has(r.grew)) return "";
  const lost = r.grew - r.ok, tail = lost < 0 ? `<span class="gr-r">Duyệt nhiều hơn map tăng ${-lost}: nhập lại số trên map, nếu vẫn lệch thì có đánh giá duyệt nhầm hoặc đã bị Google gỡ.</span>` : lost > 0 ? `Còn ${lost} chưa rõ của ai: khách tự viết, hoặc nhân viên chưa khai.` : "Khớp nhau.";
  return `<p class="gr-rec">Từ ${dm(r.from)} tới ${dm(r.at)}, map tăng <b>${r.grew}</b>. Đã duyệt <b>${r.ok}</b> của nhân viên. ${tail}</p>`;
}
function drawMgr(el) {
  const s = B.stat || {}, on = B.cfg?.on === true, cl = B.claims || [], wait = cl.filter((c) => c.st === "new"), did = cl.filter((c) => c.st !== "new").reverse(), op = el.querySelector(".gr-did")?.open; el.hidden = !on; if (!on) return;
  const done = has(s.total) && s.total >= s.goal, cls = done || (s.fc ?? 0) >= s.goal ? "ok" : (s.fc ?? 0) >= s.goal * 0.7 ? "warn" : "bad", seen = B.today.some((p) => p.hits || p.old || p.ok || p.wait), l = seen ? B.today : B.yest;
  el.innerHTML = `<div class="hn-h"><h2>Đánh giá Google Topzone</h2><span>${done ? "Đã đủ" : `còn ${s.left} ngày, tới ${dm(s.to)}`}</span></div>
    ${has(s.total) ? `<div class="gr-top ${cls}"><p class="hn-big">${s.total}<small>/ ${s.goal} đánh giá${s.rating ? `, ${n1(s.rating)} sao` : ""}</small></p><div class="hn-bar"><i style="width:${Math.min(100, (s.total * 100) / s.goal)}%"></i></div>
      <p class="hn-sub">${done ? "Đã đạt mục tiêu." : `Cần <b>${n1(s.need)}</b> đánh giá mỗi ngày${has(s.pace) ? `, đang được <b>${n1(s.pace)}</b>. Giữ nhịp này thì tới ${dm(s.to)} có khoảng <b>${s.fc}</b>` : ". Có số từ 2 ngày trở lên tool sẽ tính nhịp"}.`}${has(s.gain) ? ` So với ${dm(s.prev)}: ${s.gain > 0 ? "+" : ""}${s.gain}.` : ""}</p></div>` : '<p class="hn-none">Chưa có số đánh giá nào.</p>'}
    ${s.low > 0 ? `<div class="hn-warn"><p>${s.low} đánh giá 1–3 sao mới, trả lời khách trong hôm nay <a class="hn-link" href="https://business.google.com/reviews" target="_blank" rel="noopener">Mở trang trả lời</a></p></div>` : ""}
    ${s.today ? "" : dayForm(s)}
    <h4>${wait.length ? `${wait.length} đánh giá chờ duyệt` : "Duyệt đánh giá"}</h4>${wait.length ? `<p class="hn-note">Mở danh sách đánh giá, xếp Mới nhất, tìm đúng tên. <a class="hn-link" href="https://search.google.com/local/reviews?placeid=${esc(B.cfg.place)}" target="_blank" rel="noopener">Mở danh sách đánh giá</a></p>${wait.map(claimRow).join("")}` : '<p class="hn-none">Không có đánh giá nào chờ duyệt.</p>'}
    ${did.length ? `<details class="gr-old gr-did"${op ? " open" : ""}><summary><b>Đã xem 3 ngày gần đây</b><span>${did.length}</span></summary>${did.map(claimRow).join("")}</details>` : ""}${recLine(B.rec)}
    <h4>${seen ? "Từng bạn hôm nay" : "Từng bạn hôm qua"}</h4>${who(l) || '<p class="hn-none">Chưa có nhân viên nào.</p>'}
    <p class="hn-note">Khách cũ: ${B.pool.all ? `còn ${B.pool.left}/${B.pool.all} chưa nhắn, đã nhắn ${B.pool.sent}, từ chối nhận tin ${B.pool.stop}` : "chưa nạp danh sách, nhân viên chưa có ai để nhắn"}</p>
    <div class="hn-foot"><button type="button" class="hn-link" data-grm="print">In thẻ mã riêng</button><button type="button" class="hn-link" data-grm="import">Nạp khách cũ</button><button type="button" class="hn-link" data-grm="pic">Tải ảnh gửi nhóm</button>${s.today ? '<button type="button" class="hn-link" data-grm="day">Sửa số hôm nay</button>' : ""}<button type="button" class="hn-link" data-grm="week">7 ngày</button><button type="button" class="hn-link" data-grm="cfg">Cài đặt</button></div>`;
}
const field = (n, l, v, x = "") => `<label>${l}<input name="${n}" value="${esc(v ?? "")}" ${x}></label>`;
const dayFields = (s) => `${field("total", "Tổng đánh giá", s.today ? s.total : "", 'inputmode="numeric" required')}${field("rating", "Số sao", s.rating ? n1(s.rating) : "", 'inputmode="decimal"')}${field("low", "1–3 sao mới", s.today ? s.low : 0, 'inputmode="numeric"')}`;
const dayForm = (s) => `<form class="gr-day" data-form="day"><p><b>Nhập số hôm nay</b> <a class="hn-link" href="https://www.google.com/maps/place/?q=place_id:${esc(B.cfg.place)}" target="_blank" rel="noopener">Mở map để xem số</a></p><div class="gr-f">${dayFields(s)}</div><button type="button" class="btn primary block" data-grm="save">Lưu số hôm nay</button></form>`;
const int = (v) => (/^\d+$/.test(String(v ?? "").replace(/[.\s]/g, "")) ? Number(String(v).replace(/[.\s]/g, "")) : null);
async function saveDay(f) {
  const total = int(f.total), low = String(f.low ?? "").trim() ? int(f.low) : 0, r = String(f.rating || "").trim().replace(",", "."), rating = r ? Number(r) : null;
  if (total === null) throw new Error("Nhập tổng số đánh giá đang hiện trên map.");
  if (low === null) throw new Error("Số đánh giá 1–3 sao mới phải là số.");
  if (rating !== null && !(rating >= 1 && rating <= 5)) throw new Error("Số sao từ 1 tới 5, ví dụ 4,3.");
  const before = B.stat?.prev && B.stat.today ? B.stat.total - B.stat.gain : B.stat?.total;
  if (has(before) && total < before && !(await confirmBox("Số giảm so với lần trước?", `Lần trước ${before}, bạn nhập ${total}. Google có thể đã gỡ bớt đánh giá, hoặc bạn gõ nhầm.`, "Vẫn lưu"))) return false;
  await rpc("greview_day_save", { p_total: total, p_rating: rating, p_low: low }); return true;
}
async function mgrClick(e, el) {
  const b = e.target.closest("[data-grm]"); if (!b || b.disabled) return;
  const a = b.dataset.grm; b.disabled = true;
  try {
    let again = false;
    if (a === "save") { again = await saveDay(Object.fromEntries(new FormData(b.closest("form")))); if (again) toast("Đã lưu số hôm nay"); }
    if (a === "day") { const f = await modal(`<h3>Sửa số hôm nay</h3><form><div class="gr-f">${dayFields(B.stat)}</div></form><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="submit">Lưu</button></div>`); again = !!f && (await saveDay(f)); }
    if (a === "pic") { const { savePics } = await import("./day-pics.js"); await savePics(b, /Đánh giá Google/); }
    if (a === "week") await modal(`<h3>Từng bạn, 7 ngày gần nhất</h3><div class="hn">${who(B.week)}</div>${B.desk ? `<p class="muted">Bảng để bàn: ${B.desk} khách mở mã.</p>` : ""}<div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button></div>`);
    if (a === "import") again = await importBox();
    if (a === "ok" || a === "no" || a === "new") { await rpc("greview_check", { p_id: Number(b.dataset.id), p_st: a }); again = true; }
    if (a === "print") again = await printBox();
    if (a === "cfg") {
      const f = await modal(`<h3>Cài đặt đánh giá Google</h3><form><div class="gr-f">${field("goal", "Mục tiêu", B.cfg.goal, 'inputmode="numeric"')}${field("to", "Hạn", B.cfg.to, 'type="date"')}${field("old", "Khách cũ / bạn / ngày", B.cfg.old, 'inputmode="numeric"')}</div></form><p class="muted">Khách cũ chia cho bạn nào có ca hôm đó. Để 0 thì ngừng chia.</p><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="submit">Lưu</button></div>`);
      if (f) { await rpc("greview_cfg_save", { p_old: int(f.old), p_to: f.to || null, p_goal: int(f.goal) }); again = true; toast("Đã lưu cài đặt"); }
    }
    if (again) await mountMgr(el);
  } catch (x) { toast(errMsg(x), 5000); } finally { b.disabled = false; }
}

// ---------- In thẻ mã riêng ----------
async function printBox() {
  const l = B.codes || [], c = B.cfg;
  const f = await modal(`<h3>In thẻ mã riêng</h3><form><label>Loại thẻ<select name="kind"><option value="phone">Dán sau điện thoại, mỗi bạn 1 thẻ</option><option value="bag">Thẻ kèm túi, mỗi bạn 1 tờ A4 (10 thẻ)</option><option value="desk">Bảng để bàn A6, mã chung của quầy</option></select></label>
    <label>In cho<select name="who"><option value="">Tất cả ${l.length} bạn</option>${l.map((p) => `<option value="${esc(p.id)}">${esc(shortName(p.name))}</option>`).join("")}</select></label>
    <label>Tên in trên thẻ<input name="who2" value="${esc(c.who || "")}" maxlength="30" required></label><label>Số điện thoại in trên thẻ<input name="tel" value="${esc(c.tel || "")}" inputmode="tel" required></label></form>
    <p class="muted">Mỗi thẻ ghi nhỏ "Mã của …" ở góc dưới. Phát đúng thẻ cho đúng bạn, vì khách quét thẻ nào thì tính cho bạn đó.</p><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="submit">Mở bản in</button></div>`, { onOpen: (box) => {
    box.querySelector('[data-v="submit"]').addEventListener("click", () => { if (box.querySelector("form").checkValidity()) W = window.open("", "_blank"); });   // mở ngay trong lượt bấm, chờ máy chủ xong mới mở thì trình duyệt chặn
  } });
  const w = W; W = null; if (!f) { w?.close(); return false; }
  try {
    if (!w) throw new Error("Trình duyệt chặn cửa sổ mới. Cho phép mở cửa sổ rồi bấm lại.");
    const cfg = await rpc("greview_contact_save", { p_name: f.who2, p_phone: f.tel }), { cardsHtml } = await import("./greview-print.js");
    w.document.write(cardsHtml(f.kind, l.filter((p) => !f.who || String(p.id) === f.who).map((p) => ({ name: shortName(p.name), code: p.code })), cfg, linkOf)); w.document.close(); return true;
  } catch (e) { w?.close(); throw e; }
}

// ---------- Nạp khách cũ: dán thẳng từ Excel, tool tự nhận cột ----------
export function phoneOf(v) {
  let d = String(v ?? "").trim(); if (!/^[+(]?[\d\s.()-]{9,18}$/.test(d)) return ""; d = d.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("84")) d = "0" + d.slice(2); else if (d.length === 9) d = "0" + d;   // Excel hay làm mất số 0 đầu
  return /^0[35789]\d{8}$/.test(d) ? d : "";
}
export function dateOf(v) {
  const s = String(v ?? "").trim(), a = s.match(/^(20\d{2})-(\d{1,2})-(\d{1,2})(?!\d)/), b = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})(?!\d)/), [y, m, d] = a ? [a[1], a[2], a[3]] : b ? [b[3], b[2], b[1]] : [];
  if (!y) return ""; const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`, t = new Date(iso + "T00:00:00Z"); return !isNaN(t) && t.toISOString().slice(0, 10) === iso ? iso : "";
}
export function parseCusts(text) {
  const rows = [], bad = [], seen = new Set();
  for (const line of String(text || "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = line.split(line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",").map((x) => x.trim().replace(/^"|"$/g, "")), at = c.findIndex((x) => phoneOf(x));
    if (at < 0) { bad.push(line.trim()); continue; }
    const phone = phoneOf(c[at]); if (seen.has(phone)) continue; seen.add(phone);
    const words = c.filter((x, i) => i !== at && !dateOf(x) && /\p{L}/u.test(x) && !/\d{6,}/.test(x));   // bỏ mã đơn, mã khách
    rows.push({ phone, name: (words[0] || "").slice(0, 80), item: (words[1] || "").slice(0, 80), bought: c.map(dateOf).find(Boolean) || "" });
  }
  return { rows, bad };
}
async function importBox() {
  let p = { rows: [], bad: [] };
  const ok = await modal(`<h3>Nạp khách cũ</h3><p>Chép các cột <b>Tên, Số điện thoại, Sản phẩm, Ngày mua</b> trong Excel rồi dán vào đây. Thứ tự: tên đứng trước sản phẩm.</p>
    <form><textarea name="t" rows="8" aria-label="Danh sách khách" placeholder="Dán từ Excel"></textarea><div id="grPrev" class="hn-note" aria-live="polite">Chưa có dòng nào.</div>
    <label class="gr-ok"><input type="checkbox" name="agree" required> <span>Đây là khách đã mua tại Topzone 351 và đã đồng ý cho siêu thị liên hệ</span></label></form>
    <div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="submit">Nạp danh sách</button></div>`, { onOpen: (box) => {
    const t = box.querySelector("textarea"), prev = box.querySelector("#grPrev");
    t.oninput = () => { p = parseCusts(t.value); prev.innerHTML = `<b>${p.rows.length} khách đọc được</b>${p.bad.length ? `, bỏ qua ${p.bad.length} dòng không có số điện thoại đúng` : ""}${p.rows.slice(0, 3).map((r) => `<br>${esc([r.name || "(không tên)", tel(r.phone), r.item, r.bought && dmy(r.bought)].filter(Boolean).join(" · "))}`).join("")}`; };
  } });
  if (!ok) return false; if (!p.rows.length) { toast("Chưa có khách nào đọc được", 4000); return false; }
  let added = 0, dup = 0;
  for (let i = 0; i < p.rows.length; i += 500) { toast(`Đang nạp ${Math.min(i + 500, p.rows.length)}/${p.rows.length}`); const r = await rpc("greview_import", { p_rows: p.rows.slice(i, i + 500) }); added += r.added; dup += r.dup; }
  toast(`Đã nạp ${added} khách mới${dup ? `, ${dup} khách đã có sẵn` : ""}`, 5000); return true;
}
