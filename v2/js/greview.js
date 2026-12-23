// D137 (23/12/2026, chủ quản chốt) Đánh giá Google của siêu thị Topzone, đích 1000 đánh giá tới 23/03/2027.
//  • mountMine: thẻ của NV trên Hôm nay: xong 1 khách thì bấm 1 nút (đưa mã QR / đưa thẻ / nhắn Zalo / chưa mời được) + khách cũ được chia để nhắn Zalo
//  • mountMgr: thẻ của QL trên Hôm nay: nhập số trên map mỗi sáng, cần bao nhiêu mỗi ngày, ai mời được bao nhiêu khách, nạp khách cũ, ảnh gửi nhóm
//  Quy định Google: mời mọi khách, không quà, không xin 5 sao, không nhờ ghi tên nhân viên, không giao chỉ tiêu số đánh giá. Đừng thêm mấy thứ này vào tool.
import { esc, fmt, toast, modal, copyText, dm, dmy, shortName, vnToday, confirmBox } from "./ui.js";
import { S, rpc, errMsg, staffById } from "./store.js";

const QR = new URL("../icons/qr-danhgia.svg", import.meta.url).href, FRESH = 60000;
const link = (place) => `https://search.google.com/local/writereview?placeid=${encodeURIComponent(place || "")}`;
const n1 = (v) => fmt(v, 1), has = (v) => v !== null && v !== undefined;
const tel = (p) => String(p).replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3");

export function zaloMsg(place, cust = null, me = "") {
  const ten = String(cust?.name || "").trim(), hi = ten ? `Dạ em chào anh/chị ${ten}` : "Dạ em chào anh/chị";
  return `${hi}, em${me ? " " + me : ""} ở TopZone 351 Nguyễn Hữu Thọ, Đà Nẵng. Em cảm ơn anh/chị đã mua hàng tại siêu thị${cust?.item ? ` (${cust.item})` : ""}.\nNếu tiện, anh/chị cho siêu thị xin vài dòng nhận xét thật về lần mua đó trên Google ạ, tốt hay chưa tốt bên em đều muốn nghe:\n${link(place)}\nNếu anh/chị không muốn nhận tin nữa thì nhắn lại giúp em, em sẽ không làm phiền ạ.`;
}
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
function drawMine(el) {
  if (!el) return; el.hidden = !M?.on; if (!M?.on) return;
  const open = el.querySelector("details")?.open, l = M.custs || [], s = M.stat || {};
  el.innerHTML = `<div class="hn-h"><h2>Mời khách đánh giá Google</h2><span>${M.served ? `Đã mời ${M.inv}/${M.served} khách` : "Chưa ghi khách nào"}</span></div>
    <p class="hn-note">Xong khách nào bấm 1 nút cho khách đó. Mời mọi khách, không hứa quà, không xin 5 sao, không ép khách viết tại quầy.</p>
    <div class="gr-tap"><button type="button" class="btn primary" data-gr="qr">Đưa mã QR</button><button type="button" class="btn" data-gr="card">Đã đưa thẻ</button><button type="button" class="btn" data-gr="zalo">Chép tin Zalo</button><button type="button" class="btn" data-gr="no">Chưa mời được</button></div>
    ${l.length ? `<details class="gr-old" data-k="gr-old"${open ? " open" : ""}><summary><b>${l.length} khách cũ cần nhắn Zalo</b><span>đã nhắn ${M.old || 0}</span></summary>${l.map(custRow).join("")}</details>` : M.old ? `<p class="hn-note">Đã nhắn xong ${M.old} khách cũ hôm nay.</p>` : ""}
    <div class="hn-foot">${M.served ? '<button type="button" class="hn-link" data-gr="undo">Bớt 1 lượt bấm nhầm</button>' : ""}${has(s.total) ? `<span class="gr-sum">Siêu thị có ${s.total}/${s.goal} đánh giá</span>` : ""}</div>`;
}
const custRow = (c) => `<div class="gr-c" data-id="${c.id}"><div class="hn-t"><b>${esc(c.name || "Khách")}</b><small>${esc([tel(c.phone), c.item, c.bought && "mua " + dmy(c.bought)].filter(Boolean).join(", "))}</small></div>
  <button type="button" class="btn small" data-old="open">Mở Zalo</button>${c._open ? `<div class="gr-done"><button type="button" class="btn small primary" data-old="sent">Đã nhắn</button><button type="button" class="btn small" data-old="copy">Chép tin</button><button type="button" class="btn small" data-old="skip">Không liên hệ được</button><button type="button" class="btn small" data-old="stop">Khách không muốn nhận tin</button></div>` : ""}</div>`;

async function tap(kind, el) {
  const r = await rpc("greview_tap", { p_kind: kind }); Object.assign(M, r); drawMine(el.isConnected ? el : document.getElementById("empGreview"));
}
async function mineClick(e, el) {
  const g = e.target.closest("[data-gr]"), o = e.target.closest("[data-old]"); if ((!g && !o) || busy) return;
  busy = true;
  try {
    if (g) {
      const k = g.dataset.gr;
      if (k === "qr") { if ((await qrBox()) === "ok") { await tap("qr", el); toast("Đã ghi 1 khách được mời"); } }
      else if (k === "zalo") { const ok = await copyText(zaloMsg(M.place, null, myName())); if (!ok) return toast("Máy chưa cho chép, thử lại giúp"); await tap("zalo", el); toast("Đã chép tin. Mở Zalo của khách rồi dán gửi", 4000); }
      else { await tap(k, el); toast(k === "card" ? "Đã ghi 1 khách được mời" : k === "no" ? "Đã ghi 1 khách chưa mời được" : "Đã bớt 1 lượt"); }
      return;
    }
    const id = Number(o.closest("[data-id]").dataset.id), c = M.custs.find((x) => Number(x.id) === id), st = o.dataset.old; if (!c) return;
    if (st === "open") {
      const cp = copyText(zaloMsg(M.place, c, myName())), w = window.open(`https://zalo.me/${c.phone}`, "_blank"); if (w) w.opener = null;   // cả 2 việc phải chạy ngay trong lượt bấm: chờ thì điện thoại chặn cửa sổ mới, mở trước thì không chép được
      const ok = await cp; c._open = true; drawMine(el);
      return toast(ok ? "Đã chép tin. Dán vào Zalo của khách, gửi xong quay lại bấm Đã nhắn" : "Chưa chép được tin, bấm Chép tin rồi mở lại Zalo", 5000);
    }
    if (st === "copy") return toast((await copyText(zaloMsg(M.place, c, myName()))) ? "Đã chép tin" : "Máy chưa cho chép, thử lại giúp");
    await rpc("greview_old", { p_id: id, p_st: st }); M.custs = M.custs.filter((x) => x !== c); if (st === "sent") M.old = (M.old || 0) + 1; drawMine(el);
    toast(st === "sent" ? "Đã ghi" : st === "stop" ? "Tool sẽ không chia khách này nữa" : "Đã bỏ khách này");
  } catch (x) { toast(errMsg(x), 4500); } finally { busy = false; }
}
const qrBox = () => modal(`<div class="gr-qr"><h3>Cảm ơn anh/chị đã ghé TopZone!</h3><p>Mời anh/chị quét mã, chia sẻ cảm nhận trên Google để siêu thị 351 Nguyễn Hữu Thọ phục vụ tốt hơn.</p><img src="${QR}" alt="Mã QR mở trang đánh giá Google" width="260" height="260"><p class="muted">Anh/chị quét rồi về nhà viết cũng được ạ.</p>
  <div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="ok">Đã mời khách này</button></div></div>`);

// ---------- Quản lý ----------
let B = null;
export async function mountMgr(el) {
  if (!el) return;
  el.onclick = (e) => mgrClick(e, el);
  B = await rpc("greview_board"); if (!el.isConnected) return; drawMgr(el);
}
const who = (l) => l.map((p) => `<div class="hn-row"><div class="hn-t"><b>${esc(shortName(p.name))}</b><small>${p.served ? `phục vụ ${p.served} khách` : "chưa ghi khách nào"}${p.old ? `, nhắn ${p.old} khách cũ` : ""}</small></div><div class="hn-n"><b class="${p.served ? (p.inv * 100 >= p.served * 90 ? "gr-g" : p.inv * 100 >= p.served * 60 ? "gr-y" : "gr-r") : "gr-r"}">${p.served ? `${p.inv}/${p.served}` : "0"}</b><small>đã mời</small></div></div>`).join("");
function drawMgr(el) {
  const s = B.stat || {}, on = B.cfg?.on === true; el.hidden = !on; if (!on) return;
  const done = has(s.total) && s.total >= s.goal, cls = done || (s.fc ?? 0) >= s.goal ? "ok" : (s.fc ?? 0) >= s.goal * 0.7 ? "warn" : "bad", seen = B.today.some((p) => p.served || p.old), l = seen ? B.today : B.yest;
  el.innerHTML = `<div class="hn-h"><h2>Đánh giá Google Topzone</h2><span>${done ? "Đã đủ" : `còn ${s.left} ngày, tới ${dm(s.to)}`}</span></div>
    ${has(s.total) ? `<div class="gr-top ${cls}"><p class="hn-big">${s.total}<small>/ ${s.goal} đánh giá${s.rating ? `, ${n1(s.rating)} sao` : ""}</small></p><div class="hn-bar"><i style="width:${Math.min(100, (s.total * 100) / s.goal)}%"></i></div>
      <p class="hn-sub">${done ? "Đã đạt mục tiêu." : `Cần <b>${n1(s.need)}</b> đánh giá mỗi ngày${has(s.pace) ? `, đang được <b>${n1(s.pace)}</b>. Giữ nhịp này thì tới ${dm(s.to)} có khoảng <b>${s.fc}</b>` : ". Có số từ 2 ngày trở lên tool sẽ tính nhịp"}.`}${has(s.gain) ? ` So với ${dm(s.prev)}: ${s.gain > 0 ? "+" : ""}${s.gain}.` : ""}</p></div>` : '<p class="hn-none">Chưa có số đánh giá nào.</p>'}
    ${s.low > 0 ? `<div class="hn-warn"><p>${s.low} đánh giá 1–3 sao mới, trả lời khách trong hôm nay <a class="hn-link" href="https://business.google.com/reviews" target="_blank" rel="noopener">Mở trang trả lời</a></p></div>` : ""}
    ${s.today ? "" : dayForm(s)}
    <h4>${seen ? "Mời khách hôm nay" : "Mời khách hôm qua"}</h4>${who(l) || '<p class="hn-none">Chưa có nhân viên Topzone.</p>'}
    <p class="hn-note">Khách cũ: ${B.pool.all ? `còn ${B.pool.left}/${B.pool.all} chưa nhắn, đã nhắn ${B.pool.sent}, từ chối nhận tin ${B.pool.stop}` : "chưa nạp danh sách, nhân viên chưa có ai để nhắn"}</p>
    <div class="hn-foot"><button type="button" class="hn-link" data-grm="import">Nạp khách cũ</button><button type="button" class="hn-link" data-grm="pic">Tải ảnh gửi nhóm</button>${s.today ? '<button type="button" class="hn-link" data-grm="day">Sửa số hôm nay</button>' : ""}<button type="button" class="hn-link" data-grm="week">7 ngày</button><button type="button" class="hn-link" data-grm="cfg">Cài đặt</button></div>`;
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
    if (a === "week") await modal(`<h3>Mời khách 7 ngày</h3><div class="hn">${who(B.week)}</div><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button></div>`);
    if (a === "import") again = await importBox();
    if (a === "cfg") {
      const f = await modal(`<h3>Cài đặt đánh giá Google</h3><form><div class="gr-f">${field("goal", "Mục tiêu", B.cfg.goal, 'inputmode="numeric"')}${field("to", "Hạn", B.cfg.to, 'type="date"')}${field("old", "Khách cũ / bạn / ngày", B.cfg.old, 'inputmode="numeric"')}</div></form><p class="muted">Khách cũ chia cho bạn nào có ca hôm đó. Để 0 thì ngừng chia.</p><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Đóng</button><button type="button" class="btn primary" data-v="submit">Lưu</button></div>`);
      if (f) { await rpc("greview_cfg_save", { p_old: int(f.old), p_to: f.to || null, p_goal: int(f.goal) }); again = true; toast("Đã lưu cài đặt"); }
    }
    if (again) await mountMgr(el);
  } catch (x) { toast(errMsg(x), 5000); } finally { b.disabled = false; }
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
