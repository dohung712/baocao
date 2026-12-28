// D166 👥 Khách hàng từ tờ rơi: ghi nhanh trên điện thoại, hẹn gọi lại, đổi trạng thái khi khách mua. NV chỉ thấy khách của mình (máy chủ lọc).
import { esc, fmt, toast, confirmBox, modal, dm, dmy, dow, norm, addDays } from "../ui.js";
import { S, rpc, isManager, visibleStaff } from "../store.js";
import { phoneFix, phoneOk } from "../lib-flyer.js";
import { F, err, pick, bindPick, backQuick, codeTag, placeName, loadCusts, money, nm } from "./fl-common.js";

export const STAGE = { ask: ["info", "Tham khảo"], appt: ["warn", "Hẹn ghé"], bought: ["ok", "Đã mua"], lost: ["mute", "Thôi không mua"] };
const VIA = { street: "Gặp lúc phát", flyer: "Cầm tờ rơi tới", call: "Gọi, nhắn hỏi" }, GOODS = ["iPhone", "Samsung", "OPPO", "Xiaomi", "Laptop", "Máy tính bảng", "Đồng hồ", "Phụ kiện", "Thu cũ đổi mới", "Trả chậm"];
let filter = "all", who = "", find = "", limit = 40, host = null;
const mgr = () => isManager(), due = (c) => c.back_on && c.back_on <= F.today && ["ask", "appt"].includes(c.stage);
const FILTERS = [["all", "Tất cả", () => true], ["new", "Khách mới", (c) => c.is_new], ["ask", "Tham khảo", (c) => c.stage === "ask"], ["appt", "Hẹn ghé", (c) => c.stage === "appt"], ["bought", "Đã mua", (c) => c.stage === "bought"]];

const card = (c) => { const on = c.back_on && ["ask", "appt"].includes(c.stage); return `<div class="fl-row fl-cust" data-c="${c.id}"><div class="fl-h"><b class="grow">${esc(c.name || "Khách chưa cho tên")}</b><span class="pill ${STAGE[c.stage][0]}">${STAGE[c.stage][1]}</span></div>
    <div class="fl-sub">${[c.is_new ? "<b>Khách mới</b>" : "Khách cũ", esc(c.product), c.stage === "bought" && c.amount ? `<b>${money(c.amount)}</b>` : "", c.phone ? esc(c.phone.replace(/^(\d{4})(\d{3})(\d+)$/, "$1 $2 $3")) : ""].filter(Boolean).join(" · ")}</div>
    <div class="fl-sub fl-act">${c.place ? `${codeTag(c.place)} <span>${esc(placeName(c.place))}</span>` : "Không rõ khu"}<span>· ${VIA[c.via]}, ${dm(c.day)}${mgr() ? ` · ${c.staff_id ? esc(nm(c.staff_id)) : "Quản lý giữ"}` : ""}${c.dup_of ? " · trùng số, tính 1 khách" : ""}</span></div>
    ${c.note ? `<div class="small">${esc(c.note)}</div>` : ""}${on ? `<div class="small fl-due ${c.back_on < F.today ? "late" : ""}">📞 ${c.back_on < F.today ? "Quá hẹn gọi từ" : c.back_on === F.today ? "Hẹn gọi hôm nay" : "Hẹn gọi"} ${dow(c.back_on)} ${dm(c.back_on)}</div>` : ""}
    <div class="fl-act">${c.phone ? `<a class="btn small" href="tel:${esc(c.phone)}">📞 Gọi</a>` : ""}${on ? '<button class="btn small" data-again type="button">🗓️ Hẹn lại</button>' : ""}${c.stage !== "bought" ? '<button class="btn small primary" data-buy type="button">✅ Đã mua</button>' : ""}<button class="btn small ghost" data-edit type="button">✏️ Sửa</button></div></div>`; };

export async function custTab(box) {
  host = box; try { await loadCusts(); } catch (e) { box.innerHTML = `<div class="banner bad"><div>Chưa tải được danh sách khách. Thử lại sau.</div></div>`; return err(e); }
  if (!box.isConnected) return; draw();
}
function draw() {
  const box = host; if (!box?.isConnected) return; const all = F.C.filter((c) => !who || c.staff_id === who), q = norm(find), D = all.filter(due).sort((a, b) => a.back_on.localeCompare(b.back_on));
  const f = FILTERS.find(([k]) => k === filter)[2], L = all.filter(f).filter((c) => !q || norm(`${c.name} ${c.phone} ${c.product} ${c.note} ${placeName(c.place)}`).includes(q));
  box.innerHTML = `<button class="btn primary block big" data-new type="button" style="margin-bottom:14px">➕ Ghi khách</button>
    ${D.length ? `<div class="card" style="margin-bottom:14px"><div class="card-h"><h2>📞 Cần gọi lại (${D.length})</h2></div><div class="fl-list">${D.map(card).join("")}</div></div>` : ""}
    <div class="fl-chips" style="margin-bottom:10px">${FILTERS.map(([k, t, fn]) => `<button class="chip ${k === filter ? "on" : ""}" data-f="${k}" type="button">${t} ${all.filter(fn).length}</button>`).join("")}</div>
    <div class="fields" style="margin-bottom:12px">${mgr() ? `<label>Nhân viên<select data-who><option value="">Tất cả</option>${visibleStaff().map((s) => `<option value="${esc(s.id)}" ${s.id === who ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>` : ""}<label class="grow">Tìm khách<input data-find type="search" value="${esc(find)}" placeholder="Tên, số điện thoại, sản phẩm"></label></div>
    <div class="fl-list">${L.slice(0, limit).map(card).join("") || `<div class="empty">${all.length ? "Không có khách nào khớp." : "Chưa có khách nào. Gặp khách quan tâm thì bấm Ghi khách."}</div>`}</div>${L.length > limit ? `<button class="btn block" data-more type="button" style="margin-top:10px">Xem thêm ${L.length - limit} khách</button>` : ""}
    ${mgr() && F.C.length ? '<details style="margin-top:18px"><summary class="small muted">🔒 Xoá thông tin khách cũ</summary><p class="small muted">Xoá tên, số điện thoại và ghi chú của khách không cập nhật quá 6 tháng. Số đếm trong báo cáo vẫn giữ.</p><button class="btn small danger" data-purge type="button">Xoá thông tin khách quá 6 tháng</button></details>' : mgr() ? "" : '<p class="tiny muted" style="margin-top:14px">Bạn chỉ thấy khách mình ghi. Chỉ lưu số điện thoại khi khách đồng ý.</p>'}`;
  box.onchange = (e) => { if (e.target.dataset.who !== undefined) { who = e.target.value; draw(); } };
  box.oninput = (e) => { if (e.target.dataset.find === undefined) return; find = e.target.value; clearTimeout(box._t); box._t = setTimeout(() => { draw(); const i = box.querySelector("[data-find]"); if (i) { i.focus(); i.setSelectionRange(find.length, find.length); } }, 350); };
  box.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset, c = F.C.find((x) => x.id == b.closest("[data-c]")?.dataset.c);
    try {
      if (d.new !== undefined) return custForm();
      if (d.f) { filter = d.f; limit = 40; return draw(); }
      if (d.more !== undefined) { limit += 40; return draw(); }
      if (d.edit !== undefined) return custForm(c);
      if (d.buy !== undefined) return custForm(c, { stage: "bought" });
      if (d.again !== undefined) return again(c);
      if (d.purge !== undefined) { const day = addDays(F.today, -180); if (!(await confirmBox("Xoá thông tin khách cũ?", `Tên, số điện thoại, ghi chú của khách không cập nhật từ trước ${dmy(day)} sẽ mất hẳn, không lấy lại được.`, "Xoá", true))) return; toast((await rpc("flyer_cust_purge", { p_before: day })).message); await loadCusts(true); draw(); }
    } catch (x) { err(x); }
  };
}
const put = async (p) => { const r = await rpc("flyer_cust_save", { p }); if (r.status === "success") { await loadCusts(true); draw(); document.dispatchEvent(new Event("remind:refresh")); } return r; };
async function again(c) {
  let day = "";
  await modal(`<h3>🗓️ Hẹn lại · ${esc(c.name || "khách")}</h3><div class="fl-f"><label>Ngày gọi lại<input type="date" id="flBk" min="${F.today}" value="${addDays(F.today, 3)}"></label><div class="fl-pick">${backQuick().map(([d, t]) => `<button type="button" data-d="${d}">${t}</button>`).join("")}</div>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" id="flBkOk" type="button">Lưu</button></div></div>`, { onOpen: (b) => { b.querySelectorAll("[data-d]").forEach((x) => { x.onclick = () => { b.querySelector("#flBk").value = x.dataset.d; }; }); b.querySelector("#flBkOk").onclick = () => { day = b.querySelector("#flBk").value; b.querySelector("[data-v=cancel]").click(); }; } });
  if (!day) return; await put({ ...c, back_on: day }); toast("✅ Đã hẹn " + dow(day) + " " + dm(day));
}
const LAST = "thidua-v2-flyer-place";
// Mở form ghi / sửa khách. pre: giá trị điền sẵn (place, via, stage)
export async function custForm(c = null, pre = {}) {
  let last = ""; try { last = localStorage.getItem(LAST) || ""; } catch { /* bỏ qua */ }
  const v = { via: "", stage: "", is_new: null, place: "", name: "", phone: "", phone_ok: false, product: "", note: "", amount: "", back_on: "", staff_id: S.me.staff_id || "", ...(c || { place: F.H.places.some((p) => p.k === last) ? last : "" }), ...pre }, A = F.H.places.filter((p) => p.k.startsWith("a:")), R = F.H.places.filter((p) => p.k.startsWith("r:")), op = (l) => l.map((p) => `<option value="${esc(p.k)}" ${p.k === v.place ? "selected" : ""}>${esc(p.code)} · ${esc(p.n)}</option>`).join("");
  let next = null, open = null;
  await modal(`<h3>${c ? "✏️ Sửa khách" : "➕ Ghi khách"}</h3><form id="flCust" class="fl-f" novalidate>
    ${pick("via", "Gặp khách thế nào?", Object.entries(VIA), v.via)}
    ${pick("is_new", "Khách mới hay khách cũ?", [["1", "Khách mới"], ["0", "Khách cũ"]], v.is_new === null ? "" : v.is_new ? "1" : "0")}
    ${pick("stage", "Tình trạng", [["ask", "Tham khảo"], ["appt", "Hẹn ghé"], ["bought", "Đã mua"], ...(c ? [["lost", "Thôi"]] : [])], v.stage)}
    <label class="inline" data-if="ask appt lost" data-came><input type="checkbox" name="came" ${v.came_on ? "checked" : ""}> <span>Khách đã tới siêu thị</span></label>
    <label data-if="bought">Số tiền đơn hàng (đồng)<input name="amount" inputmode="numeric" value="${v.amount ? fmt(v.amount) : ""}" placeholder="VD: 12.990.000"></label>
    <label>Sản phẩm quan tâm<input name="product" maxlength="120" value="${esc(v.product)}" placeholder="VD: iPhone 17"></label><div class="fl-chips" style="margin-top:-6px">${GOODS.map((g) => `<button type="button" class="chip" data-g="${esc(g)}">${esc(g)}</button>`).join("")}</div>
    <label>Khu hoặc mã trên tờ rơi<select name="place"><option value="">Không rõ</option><optgroup label="Khu">${op(A)}</optgroup><optgroup label="Tuyến, chợ">${op(R)}</optgroup></select></label>
    <label>Tên khách<input name="name" maxlength="80" autocomplete="off" value="${esc(v.name)}" placeholder="Tên khách cho biết"></label>
    <label>Số điện thoại<input name="phone" type="tel" inputmode="tel" autocomplete="off" maxlength="16" value="${esc(v.phone)}"></label>
    <label class="inline"><input type="checkbox" name="phone_ok" ${v.phone_ok ? "checked" : ""}> <span>Khách đồng ý cho siêu thị lưu số và gọi lại</span></label>
    <div data-if="ask appt" class="fl-f" style="gap:8px"><label>Hẹn gọi lại<input name="back_on" type="date" min="${c?.back_on && c.back_on < F.today ? c.back_on : F.today}" value="${esc(v.back_on || "")}"></label><div class="fl-pick">${backQuick().map(([d, t]) => `<button type="button" data-d="${d}">${t}</button>`).join("")}</div></div>
    <label>Ghi chú<textarea name="note" rows="2" maxlength="400">${esc(v.note)}</textarea></label>
    ${mgr() ? `<label>Nhân viên phụ trách<select name="staff_id"><option value="">Quản lý giữ</option>${visibleStaff().map((s) => `<option value="${esc(s.id)}" ${s.id === v.staff_id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>` : ""}
    <div id="flDup"></div>
    <div class="modal-actions">${c ? '<button class="btn danger" id="flDel" type="button">🗑</button>' : ""}<button class="btn" data-v="cancel" type="button">Huỷ</button>${c ? "" : '<button class="btn" data-save="more" type="button">Lưu, ghi tiếp</button>'}<button class="btn primary" data-save="1" type="button">💾 Lưu</button></div></form>`, { onOpen: (b) => {
    const f = b.querySelector("#flCust"), show = () => b.querySelectorAll("[data-if]").forEach((x) => { x.hidden = !x.dataset.if.split(" ").includes(f.stage.value) || (x.dataset.came !== undefined && f.via.value === "flyer"); }), end = () => b.querySelector("[data-v=cancel]")?.click(); show(); bindPick(b, show);
    f.amount.oninput = () => { const n = f.amount.value.replace(/\D/g, ""); f.amount.value = n ? fmt(n) : ""; };
    b.addEventListener("click", async (e) => {
      const t = e.target.closest("button"); if (!t) return; const d = t.dataset;
      if (d.g) { const l = f.product.value.split(",").map((x) => x.trim()).filter(Boolean); f.product.value = l.includes(d.g) ? l.filter((x) => x !== d.g).join(", ") : [...l, d.g].join(", "); return; }
      if (d.d) { f.back_on.value = d.d; return; }
      if (d.open) { open = Number(d.open); return end(); }
      if (t.id === "flDel") { if (!t.dataset.sure) { t.dataset.sure = "1"; t.textContent = "Bấm lần nữa để xoá"; return; } try { toast((await rpc("flyer_cust_delete", { p_id: c.id })).message); await loadCusts(true); draw(); end(); } catch (x) { err(x); } return; }
      if (!d.save) return;
      if (!f.via.value) return toast("Chọn gặp khách thế nào."); if (!f.is_new.value) return toast("Chọn khách mới hay khách cũ."); if (!f.stage.value) return toast("Chọn tình trạng của khách.");
      const ph = phoneFix(f.phone.value); if (ph && !phoneOk(ph)) return toast("Số điện thoại chưa đúng (10 số, bắt đầu bằng 0)."); if (ph && !f.phone_ok.checked) return toast("Chỉ lưu số khi khách đồng ý. Tick ô đồng ý, hoặc xoá số.", 4500);
      if (f.stage.value === "appt" && !ph && !f.name.value.trim()) return toast("Khách hẹn ghé: ghi tên hoặc số điện thoại để nhận ra khách.", 4500);
      const p = { id: c?.id ?? null, via: f.via.value, is_new: f.is_new.value === "1", stage: f.stage.value, amount: f.amount.value.replace(/\D/g, "") || null, product: f.product.value, place: f.place.value, name: f.name.value, phone: ph, phone_ok: f.phone_ok.checked, back_on: f.back_on.value || null, note: f.note.value, staff_id: f.staff_id ? f.staff_id.value : S.me.staff_id, came_on: f.came.checked || f.via.value === "flyer" ? c?.came_on || F.today : null, bought_on: c?.bought_on || null, force: d.save === "force" };
      t.disabled = true;
      try {
        const r = await put(p); try { localStorage.setItem(LAST, p.place); } catch { /* bỏ qua */ }
        if (r.status === "dup") {
          b.querySelector("#flDup").innerHTML = `<div class="banner warn" style="margin:0"><div><b>Số này đã được ghi ngày ${dm(r.on)}</b>${r.id ? `${esc(r.name || "Khách chưa cho tên")}${mgr() && r.staff ? ` · ${esc(r.staff)}` : ""}. Nên mở khách cũ để cập nhật.` : "Bạn khác trong siêu thị đã ghi khách này."}<div class="fl-act" style="margin-top:8px">${r.id ? `<button type="button" class="btn small primary" data-open="${r.id}">Mở khách cũ</button>` : ""}<button type="button" class="btn small" data-save="force">Vẫn lưu, tính là 1 khách</button></div></div></div>`;
          b.querySelector("#flDup").scrollIntoView({ block: "center" }); t.disabled = false; return;
        }
        toast("✅ " + r.message); if (d.save === "more") next = { via: p.via, place: p.place }; end();
      } catch (x) { err(x); t.disabled = false; }
    });
  } });
  if (open) { const o = F.C.find((x) => x.id === open); return o && custForm(o); }
  if (next) return custForm(null, next);
}
