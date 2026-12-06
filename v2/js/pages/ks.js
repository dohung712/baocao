// D84 trang Khảo sát riêng (khaosat.html): NV thấy việc còn thiếu và nhập; QL giao việc + nhắc, kiểm tra, duyệt / trả lại, tải Excel.
import { $, esc, toast, modal, confirmBox, vnToday, addDays, shortName, copyText } from "../ui.js";
import { S, rpc, isManager, errMsg } from "../store.js";
import { parseCounts, countData, zoneInfo, zoneTotals, surveyCopy, INFO, SURVEY } from "../lib-mtk.js";
import { roadState, STATE, pending, firstRow, infoState, roadsState, missing, warns, compare, remindText } from "../lib-ks.js";

let B = null, host = null, tab = "", filter = "todo", openZone = "";
const err = (e) => toast(errMsg(e), 5000);
const stamp = (ts) => (ts ? new Date(ts).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : "");
const low = (s) => String(s).toLowerCase();
const rowsOf = (area) => B.surveys.filter((x) => low(x.area) === low(area)).sort((a, b) => (a.seq ?? 1e9) - (b.seq ?? 1e9) || a.id - b.id);
const gmap = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=two-wheeler`;
const gpts = (list) => list.filter((r) => r.geo?.c);
const gmulti = (list) => { const p = gpts(list).slice(0, 10).map((r) => r.geo.c.join(",")); return p.length ? `https://www.google.com/maps/dir/?api=1&destination=${p[p.length - 1]}${p.length > 1 ? "&waypoints=" + p.slice(0, -1).join("%7C") : ""}&travelmode=two-wheeler` : ""; };
const allAreas = () => [...B.zones, ...[...new Set(B.surveys.map((x) => x.area))].filter((a) => !B.zones.some((z) => low(z) === low(a)))];
const myAreas = () => B.staff.find((s) => s.id === B.me)?.areas || [];
const checkOf = (area) => (B.checks || []).find((c) => low(c.area) === low(area));
const zoneOf = (area) => ({ area, rows: rowsOf(area), check: checkOf(area) });
const areasOf = (s) => s.areas.map(zoneOf);
const isInfoDone = (area) => infoState(rowsOf(area), checkOf(area)) === "done";
const PLACE_NAME = ["Chợ", "Khu công nghiệp / cụm công ty", "Điểm đông người"];
const whoOf = (area) => B.staff.filter((s) => s.areas.some((a) => low(a) === low(area)));
const dueText = () => { const j = B.jobs.filter((x) => x.status === "todo").sort((a, b) => a.due_at.localeCompare(b.due_at))[0]; return j ? stamp(j.due_at) : ""; };

export async function ks(el) {
  host = el;
  try { B = await rpc("mtk_map"); } catch (e) { el.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  B.mgr = B.mgr && isManager();
  if (!B.mgr) B.me = S.me.staff_id;
  tab ||= B.mgr ? "check" : "mine";
  paint();
}

const GUIDE_NV = [
  "Bạn làm <b>3 việc</b> cho khu của mình, theo thứ tự 1 → 2 → 3. Làm xong cả 3 là xong.",
  "<b>Việc 1 – Rà tuyến đường.</b> Đi quanh khu, xem trong danh sách có thiếu đường, kiệt, hẻm nào không. Thiếu thì bấm <b>➕ Chưa đủ, bổ sung</b> và gõ mỗi dòng 1 tên đường. Đủ rồi thì bấm <b>✅ Đã đủ</b>.",
  "<b>Việc 2 – Đếm từng tuyến.</b> Bấm <b>▶ Nhập tuyến tiếp theo</b>, đi đúng đường đó, đếm và điền 3 số: <b>cột bê tông vuông</b>, <b>cột sắt có bóng đèn</b>, <b>phướn treo được</b>. Số mờ là số đoán, bạn đếm thật rồi điền đè lên. Không có thì điền 0. Xong bấm <b>💾 Lưu &amp; tuyến tiếp</b>.",
  "<b>Việc 3 – Xem lại công ty, chợ, trường, quán.</b> Bấm <b>Kiểm tra &amp; xác nhận</b>. Sai thì sửa, thiếu thì <b>➕ Thêm</b>, không còn thì <b>🗑 Xoá</b>. Ô có dấu * phải điền. Chợ hoặc khu công nghiệp không có thì ghi <i>Không có</i>. Xong bấm <b>✔ Lưu &amp; xác nhận</b>.",
  "Dòng <b>📌 Bạn còn thiếu</b> ở đầu trang cho biết còn việc gì chưa làm. Tuyến có nhãn <b>🟠 Cần làm lại</b> là quản lý trả về: đọc lý do rồi đếm lại.",
  "Làm đủ 3 việc thì thẻ việc ở 🏠 Hôm nay tự hoàn thành, bạn không cần bấm gì thêm.",
];
const GUIDE_QL = [
  "Tab <b>📊 Kiểm tra</b> → khung <b>🔔 Giao việc và nhắc</b>: chọn hạn (ngày, giờ) rồi bấm <b>🔔 Nhắc tất cả người còn thiếu</b>, hoặc 🔔 từng người ở bảng bên dưới. Nhân viên nhận thẻ việc ở 🏠 Hôm nay và thông báo điện thoại. Có thêm <b>📋 Copy tin nhắc Zalo</b>.",
  "Bảng nhân sự cho biết ai đã đủ tuyến, đã đếm bao nhiêu, đã rà công ty / chợ chưa, nhập lần cuối khi nào.",
  "<b>🔎 Chờ duyệt</b>: đi kiểm các tuyến có ⚠️ và 1–2 tuyến bất kỳ mỗi người. Đúng thì <b>✅ Duyệt</b>, sai thì <b>↩ Trả lại</b> kèm lý do.",
  "Tab <b>🗺️ Các khu</b>: xem từng khu, <b>↩ Trả lại</b> nếu khu còn thiếu tuyến hoặc công ty / quán chưa đúng.",
  "<b>📥 Tải file Excel</b> khi cần nộp báo cáo. Ô tô vàng là số ước lượng, chưa xác nhận.",
];
function guideCard() {
  const seen = (() => { try { return localStorage.getItem("ks-guide") === "1"; } catch { return false; } })();
  const list = (a) => `<ol class="small" style="margin:6px 0 0;padding-left:20px">${a.map((x) => `<li style="margin-bottom:6px">${x}</li>`).join("")}</ol>`;
  return `<details class="card ksg" style="margin-bottom:14px" ${seen ? "" : "open"}><summary><b>📖 Cách làm${B.mgr ? " (nhân viên và quản lý)" : ""}</b> <span class="small muted">bấm để xem / ẩn</span></summary>
    <div style="margin-top:8px"><b class="small">👷 Nhân viên</b>${list(GUIDE_NV)}</div>${B.mgr ? `<div style="margin-top:10px"><b class="small">🧑‍💼 Quản lý</b>${list(GUIDE_QL)}</div>` : ""}</details>`;
}

function paint() {
  const tabs = B.mgr ? [["check", "📊 Kiểm tra"], ["all", "🗺️ Các khu"], ...(myAreas().length ? [["mine", "✍️ Khu của tôi"]] : [])] : [];
  const legend = `<p class="small muted" style="margin:0 0 10px">⚪ số cũ, chưa ai đi đếm · 🟢 nhân viên đã cập nhật · 🟠 quản lý trả lại, làm lại · ✅ quản lý đã duyệt</p>`;
  host.innerHTML = (tabs.length ? `<div class="chips" style="margin-bottom:10px">${tabs.map(([k, l]) => `<button type="button" class="chip ${tab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("")}</div>` : "")
    + guideCard() + legend + (tab === "check" ? checkView() : tab === "all" ? allView() : mineView());
  host.onclick = click;
  const g = host.querySelector("details.ksg"); if (g) g.ontoggle = () => { try { localStorage.setItem("ks-guide", g.open ? "0" : "1"); } catch { /* bỏ qua */ } };
}

// ---------- Nhân viên ----------
function mineView() {
  const areas = myAreas();
  if (!areas.length) return `<div class="empty">Bạn chưa được giao khu vực khảo sát.</div>`;
  const M = missing(areas.map(zoneOf));
  const left = M.reduce((n, x) => n + x.count, 0), first = M.flatMap((x) => x.roads).sort((a, b) => !!b.flag - !!a.flag)[0], due = dueText();
  const todo = `<div class="card" style="margin-bottom:14px"><div class="card-h"><h2>${left ? `📌 Bạn còn thiếu ${left} mục` : "🎉 Bạn đã nhập đủ"}</h2></div>
    ${due && left ? `<div class="banner warn"><div>Hạn nhập: <b>${due}</b></div></div>` : ""}
    ${M.map((x) => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>📍 ${esc(x.area)}</b>
      <div class="small">${x.full ? `• Đủ tuyến đường chưa: <b>chưa xác nhận</b>${x.fullNote ? ` — 🟠 ${esc(x.fullNote)}` : ""}` : "• ✅ đã xác nhận đủ tuyến"}</div>
      <div class="small">${x.roads.length ? `• ${x.roads.length}/${x.total} tuyến chưa nhập số đếm${x.back.length ? ` (🟠 ${x.back.length} tuyến bị trả lại)` : ""}` : `• ✅ đủ số đếm ${x.total} tuyến`}</div>
      <div class="small">${x.info ? `• Công ty / KCN / chợ / trường / quán: <b>chưa xác nhận</b>${x.note ? ` — 🟠 ${esc(x.note)}` : ""}` : "• ✅ đã xác nhận công ty / KCN / chợ / trường / quán"}${x.empty.length ? ` · đang trống: ${esc(x.empty.join(", "))}` : ""}</div>
      ${x.blank.length ? `<div class="small">• Thiếu nghề / ngày lương / thu nhập: ${esc(x.blank.join(", "))}</div>` : ""}</div>`).join("")}
    ${first ? `<button class="btn primary" type="button" data-cnt="${first.id}" style="margin-top:8px">▶ Nhập tuyến tiếp theo</button>` : ""}</div>`;
  return todo + `<div class="chips" style="margin-bottom:10px"><button type="button" class="chip ${filter === "todo" ? "on" : ""}" data-filter="todo">Còn thiếu</button><button type="button" class="chip ${filter === "all" ? "on" : ""}" data-filter="all">Tất cả tuyến</button></div>`
    + areas.map((a) => `<div class="card" style="margin-bottom:14px"><div class="card-h"><h2>🗺️ ${esc(a)}</h2></div>${zoneBody(a, filter === "todo")}</div>`).join("");
}

// Địa điểm đã điền của khu: tên, địa chỉ, nhân sự, ngày lương, thu nhập (thiếu gì thì báo ⚠️)
const IT = {
  co: ["🏢 Công ty / cơ quan", [["n", "Tên công ty *"], ["a", "Địa chỉ *"], ["s", "Nhân sự (VD: 100-200 người) *"], ["p", "Ngày nhận lương *"], ["i", "Thu nhập (VD: 10-12tr) *"]]],
  sc: ["🏫 Trường học", [["n", "Tên trường *"], ["a", "Địa chỉ *"]]],
  sh: ["🧋 Quán trà sữa · ăn vặt · cà phê", [["k", "Loại"], ["n", "Tên quán / cụm quán *"], ["a", "Địa chỉ / điểm nhận diện *"]]],
};
const KINDS = ["Trà sữa", "Ăn vặt", "Cà phê", "Khác"];
const lack = (sec, it) => IT[sec][1].filter(([f, l]) => l.endsWith("*") && !String(it[f] ?? "").trim()).map(([, l]) => l.replace(/ \(.*\)| \*/g, "").replace(/^Tên.*/, "tên").toLowerCase());
function itemsView(c) {
  const it = c?.items || {}, out = [];
  for (const sec of ["co", "sc", "sh"]) {
    const list = it[sec] || [];
    if (!list.length) continue;
    out.push(`<div style="margin-top:6px"><b class="small">${IT[sec][0]} (${list.length})</b>${list.map((x) => {
      const miss = lack(sec, x);
      return `<div class="small" style="padding:3px 0 3px 8px;border-left:3px solid var(--line)">${sec === "sh" ? `<span class="pill mute">${esc(x.k || "Khác")}</span> ` : ""}<b>${esc(x.n)}</b>${x.a ? ` — ${esc(x.a)}` : ""}
        ${sec === "co" ? `<div class="tiny muted">Nhân sự: ${esc(x.s || "?")} · Ngày lương: ${esc(x.p || "?")} · Thu nhập: ${esc(x.i || "?")}</div>` : ""}${miss.length ? `<div class="tiny c-bad">⚠️ Thiếu: ${esc(miss.join(", "))}</div>` : ""}</div>`;
    }).join("")}</div>`);
  }
  return out.join("");
}

function infoLine(area) {
  const rows = rowsOf(area), f = firstRow(rows), c = checkOf(area), st = infoState(rows, c);
  if (!f) return "";
  const places = itemsView(c) + PLACE_NAME.map((l, k) => (c?.places?.[k] ? `<div class="small" style="margin-top:4px"><b>${["🛒", "🏭", "👥"][k]} ${l}:</b> ${esc(c.places[k].replace(/\n/g, " · "))}</div>` : "")).join("");
  const pill = st === "done" ? `<span class="pill ok">🟢 ${esc(shortName(f.info_by || ""))} xác nhận ${stamp(f.info_at)}</span>` : st === "back" ? `<span class="pill warn">🟠 Cần bổ sung</span>` : `<span class="pill mute">⚪ Số cũ, chưa xác nhận</span>`;
  return `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap"><span class="grow" style="min-width:180px"><b>🏢 Công ty · KCN · Chợ · Trường · Quán</b> ${pill}${f.info_flag ? `<div class="small">${esc(f.info_flag)}</div>` : ""}${places}${places && !c.places_at ? `<div class="tiny muted">Gợi ý từ bản đồ, cần kiểm tra lại.</div>` : ""}</span>
    <button class="btn small ${st === "done" ? "ghost" : "primary"}" type="button" data-info="${esc(area)}">${st === "done" ? "Xem / sửa" : "Kiểm tra & xác nhận"}</button>
    ${B.mgr && st !== "back" ? `<button class="btn small ghost" type="button" data-back="${f.id}|info">↩ Trả lại</button>` : ""}</div>`;
}

function fullLine(area) {
  const rows = rowsOf(area), f = firstRow(rows), c = checkOf(area), st = roadsState(c);
  const pill = st === "done" ? `<span class="pill ok">✅ ${esc(shortName(c.roads_by || ""))} xác nhận đủ ${stamp(c.roads_at)}</span>` : st === "back" ? `<span class="pill warn">🟠 Còn thiếu tuyến</span>` : `<span class="pill mute">⚪ Chưa xác nhận</span>`;
  return `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap"><span class="grow" style="min-width:180px"><b>🧭 Đã đủ tuyến đường trong khu chưa?</b> ${pill}<div class="small muted">Danh sách đang có ${rows.length} tuyến.${c?.roads_flag ? ` 🟠 ${esc(c.roads_flag)}` : ""}</div></span>
    ${st !== "done" && f ? `<button class="btn small primary" type="button" data-full="${esc(area)}">✅ Đã đủ</button>` : ""}<button class="btn small" type="button" data-more="${esc(area)}">➕ Chưa đủ, bổ sung</button>
    ${B.mgr && f && st !== "back" ? `<button class="btn small ghost" type="button" data-back="${f.id}|roads">↩ Trả lại</button>` : ""}</div>`;
}

function roadRow(r) {
  const s = roadState(r), [cls, label] = STATE[s], c = parseCounts(r.data);
  return `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap">
    <span class="grow" style="min-width:180px">${r.seq ? `<span class="pill mute">${r.seq}</span> ` : ""}<b>${esc(r.data[0])}</b> <span class="pill ${cls}">${label}</span>
      <div class="small muted">${r.checked_at ? esc(compare(r)) : c.v === null && c.d === null ? "chưa có số" : `ước lượng: cột vuông ${c.v ?? "?"} · cột đèn ${c.d ?? "?"} · phướn ${c.pt ?? "?"}`}</div>
      ${r.checked_at ? `<div class="tiny muted">${esc(r.checked_by || "")} nhập ${stamp(r.checked_at)}${r.ok_at ? ` · duyệt: ${esc(r.ok_by || "")}` : ""}</div>` : ""}
      ${r.flag ? `<div class="small">🟠 ${esc(r.flag)}</div>` : ""}</span>
    ${r.geo?.c ? `<a class="btn small ghost" href="${gmap(r.geo.c[0], r.geo.c[1])}" target="_blank" rel="noopener">📍 Chỉ đường</a>` : ""}
    <button class="btn small ${pending(r) ? "primary" : "ghost"}" type="button" data-cnt="${r.id}">📝 ${pending(r) ? "Nhập số đếm" : "Đếm lại"}</button>
    <button class="btn small ghost" type="button" data-sv="${r.id}" title="Sửa đủ 11 cột">✏️</button>
    ${B.mgr && r.checked_at ? `<button class="btn small ghost" type="button" data-back="${r.id}|count">↩ Trả lại</button>` : ""}
    ${B.mgr ? `<button class="btn small ghost danger" type="button" data-svdel="${r.id}">🗑</button>` : ""}</div>`;
}

function zoneBody(area, onlyTodo) {
  const rows = rowsOf(area), t = zoneTotals(rows), list = onlyTodo ? rows.filter(pending) : rows;
  return `${t.roads ? `<div class="small" style="margin-bottom:4px">Đã đếm <b>${t.checked}/${t.roads}</b> tuyến<progress max="${t.roads}" value="${t.checked}" style="width:100%;display:block"></progress></div>` : ""}
    ${gpts(rows).length ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin:6px 0"><button class="btn small primary" type="button" data-zmap="${esc(area)}">🗺️ Bản đồ khu · thứ tự đi</button>${gmulti(rows.filter(pending)) ? `<a class="btn small" href="${gmulti(rows.filter(pending))}" target="_blank" rel="noopener">🧭 Đi 10 tuyến kế tiếp</a>` : ""}</div><div class="tiny muted">Các tuyến đã xếp theo thứ tự đi gần nhất, đi từ trên xuống để khỏi vòng lại.</div>` : ""}
    ${fullLine(area)}${infoLine(area)}${list.map(roadRow).join("") || `<p class="muted small">${rows.length ? "Đã đếm hết các tuyến." : "Chưa có tuyến đường nào."}</p>`}
    ${B.mgr && rows.length ? `<div class="row" style="margin-top:8px"><button class="btn small ghost" type="button" data-svcopy="${esc(area)}">📋 Copy khảo sát</button></div>` : ""}`;
}

// ---------- Quản lý ----------
function checkView() {
  const all = zoneTotals(B.surveys), infos = B.zones.filter(isInfoDone).length, fulls = B.zones.filter((a) => roadsState(checkOf(a)) === "done").length;
  const wait = B.surveys.filter((r) => r.checked_at && !r.ok_at).map((r) => ({ r, w: warns(r, B.surveys) })).sort((a, b) => b.w.length - a.w.length || b.r.checked_at.localeCompare(a.r.checked_at));
  const clean = wait.filter((x) => !x.w.length);
  const people = B.staff.filter((s) => s.areas.length).map((s) => {
    const M = missing(areasOf(s)), rows = M.flatMap((x) => rowsOf(x.area)), last = rows.flatMap((r) => [r.checked_by === s.name ? r.checked_at : "", r.info_by === s.name ? r.info_at : ""]).filter(Boolean).sort().pop();
    return { s, M, rows, last, done: rows.filter((r) => r.checked_at).length, info: M.filter((x) => !x.info).length, full: M.filter((x) => !x.full).length, left: M.reduce((n, x) => n + x.count, 0), job: B.jobs.find((j) => j.staff_id === s.id), w: wait.filter((x) => rows.includes(x.r) && x.w.length).length };
  }).sort((a, b) => b.left - a.left);
  const none = B.zones.filter((a) => !whoOf(a).length);
  const jobTxt = (j, left) => !left ? `<span class="pill ok">đủ</span>` : !j ? `<span class="pill mute">chưa nhắc</span>` : j.status === "todo" ? `<span class="pill ${Date.parse(j.due_at) < Date.now() ? "warn" : "info"}">hạn ${stamp(j.due_at)}</span>` : `<span class="pill warn">${j.status === "missed" ? "bỏ lỡ" : "nhắc lại"}</span>`;
  return `<div class="card" style="margin-bottom:14px"><div class="card-h" style="flex-wrap:wrap;gap:6px"><h2 style="flex:1 1 200px">📊 Tiến độ</h2><button class="btn small primary" type="button" data-xlsx ${all.roads ? "" : "disabled"}>📥 Tải file Excel</button></div>
      <p>Xác nhận đủ tuyến <b>${fulls}/${B.zones.length}</b> khu · đã đếm <b>${all.checked}/${all.roads}</b> tuyến · công ty / chợ / trường / quán <b>${infos}/${B.zones.length}</b> khu · chờ duyệt <b>${wait.length}</b> tuyến${wait.length - clean.length ? ` (⚠️ ${wait.length - clean.length} nên kiểm lại)` : ""}</p>
      ${none.length ? `<div class="banner warn"><div>Khu chưa giao người: ${esc(none.join(", "))}</div></div>` : ""}</div>
    <div class="card" style="margin-bottom:14px"><div class="card-h"><h2>🔔 Giao việc và nhắc</h2></div>
      <p class="small muted">Người còn thiếu nhận thẻ việc ở 🏠 Hôm nay và thông báo trên điện thoại (nhắc lại trước hạn và khi quá hạn). Nhập đủ thì việc tự xong. Bấm lại để nhắc lần nữa.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label>Hạn ngày<input type="date" id="ksD" value="${addDays(vnToday(), 2)}" min="${vnToday()}"></label><label>Giờ<input type="time" id="ksT" value="20:00"></label>
        <button class="btn primary" type="button" data-remind="">🔔 Nhắc tất cả người còn thiếu</button><button class="btn" type="button" data-copyremind>📋 Copy tin nhắc Zalo</button></div>
      <div class="tbl-wrap" style="margin-top:10px"><table class="nosort" style="font-size:13px"><thead><tr><th>Nhân sự · khu</th><th>Đủ tuyến</th><th>Tuyến đã đếm</th><th>Công ty / chợ / trường</th><th>Nhập gần nhất</th><th>Việc nhắc</th><th></th></tr></thead><tbody>
      ${people.map((p) => `<tr><td><b>${esc(p.s.name)}</b><div class="tiny muted">${esc(p.s.areas.join(" + "))}</div></td><td>${p.full}/${p.M.length} khu</td><td>${p.done}/${p.rows.length}${p.w ? ` <span class="pill warn">⚠️ ${p.w}</span>` : ""}</td><td>${p.info}/${p.M.length} khu</td><td>${p.last ? stamp(p.last) : "chưa nhập"}</td><td>${jobTxt(p.job, p.left)}</td><td>${p.left ? `<button class="btn small" type="button" data-remind="${esc(p.s.id)}">🔔</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div></div>
    <div class="card" style="margin-bottom:14px"><div class="card-h" style="flex-wrap:wrap;gap:6px"><h2 style="flex:1 1 200px">🔎 Chờ duyệt (${wait.length})</h2>${clean.length ? `<button class="btn small" type="button" data-okall>✅ Duyệt ${clean.length} tuyến không có cảnh báo</button>` : ""}</div>
      <p class="small muted">Nên đi kiểm thực tế các tuyến có ⚠️ và thêm 1–2 tuyến bất kỳ mỗi người. Sai thì ↩ Trả lại kèm lý do.</p>
      ${wait.map(({ r, w }) => `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;gap:8px;flex-wrap:wrap"><span class="grow" style="min-width:180px"><b>${esc(r.data[0])}</b> <span class="small muted">· ${esc(r.area)}</span><div class="small">${esc(compare(r))}</div><div class="tiny muted">${esc(r.checked_by || "")} · ${stamp(r.checked_at)}</div>${w.length ? `<div class="small">⚠️ ${esc(w.join("; "))}</div>` : ""}</span>
        <button class="btn small primary" type="button" data-ok="${r.id}">✅ Duyệt</button><button class="btn small ghost" type="button" data-back="${r.id}|count">↩ Trả lại</button></div>`).join("") || `<p class="muted">Chưa có tuyến nào chờ duyệt.</p>`}</div>`;
}

function allView() {
  return allAreas().map((a) => { const t = zoneTotals(rowsOf(a)), who = whoOf(a).map((s) => shortName(s.name)).join(", ");
    return `<details class="card" data-zone="${esc(a)}" style="margin-bottom:10px" ${openZone === a ? "open" : ""}><summary><b>${esc(a)}</b> <span class="small muted">· ${who ? esc(who) : "chưa giao"}</span> <span class="pill ${t.roads && t.checked === t.roads ? "ok" : "mute"}">đếm ${t.checked}/${t.roads}</span></summary>${zoneBody(a, false)}</details>`; }).join("");
}

// ---------- Hộp nhập ----------
function countModal(r) {
  openZone = r.area;
  const c = parseCounts(r.data), done = !!r.checked_at;
  const nIn = (name, label, v) => `<label style="flex:1 1 120px">${label}<input name="${name}" type="number" min="0" max="9999" step="1" inputmode="numeric" required value="${done && v !== null ? v : ""}" placeholder="${v !== null ? "cũ " + v : ""}"></label>`;
  const tIn = (name, label, i) => `<label>${label}<input name="${name}" maxlength="300" value="${esc(r.data?.[i] || "")}"></label>`;
  let saved = false;
  return modal(`<h3>📝 ${esc(r.data[0])}</h3><p class="small muted">📍 ${esc(r.area)} · đếm đúng số thực tế, không có thì ghi 0. Chữ mờ là số cũ.</p>${r.flag ? `<div class="banner warn"><div>🟠 ${esc(r.flag)}</div></div>` : ""}
    <form class="stack" id="ksC"><b class="small">Cột đèn</b><div class="row" style="gap:8px;flex-wrap:wrap">${nIn("v", "Cột vuông (bê tông)", c.v)}${nIn("d", "Cột sắt có bóng đèn", c.d)}</div>
    <b class="small">Phướn treo được</b><div class="row" style="gap:8px;flex-wrap:wrap">${nIn("pd", "Trên cột có đèn", c.pd)}${nIn("pv", "Trên cột vuông", c.pv)}</div>
    ${tIn("job", "Dân cư sống bằng nghề gì", 3)}${tIn("pay", "Ngày có lương", 4)}${tIn("income", "Thu nhập khoảng", 8)}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn primary" type="button" id="ksCOk">💾 Lưu &amp; tuyến tiếp ›</button></div>`,
  { onOpen: (b) => { const f = b.querySelector("#ksC"); f.onsubmit = (ev) => ev.preventDefault(); b.querySelector("#ksCOk").onclick = async (ev) => {
    if (!f.reportValidity()) return;
    ev.target.disabled = true;
    const v = Object.fromEntries(new FormData(f));
    try {
      const res = await rpc("mtk_field_save", { p_id: r.id, p_data: countData(r.data, { v: Number(v.v), d: Number(v.d), pd: Number(v.pd), pv: Number(v.pv), job: v.job, pay: v.pay, income: v.income }) });
      toast("✅ " + res.message); saved = true; b.querySelector("[data-v=cancel]").click();
    } catch (x) { err(x); ev.target.disabled = false; }
  }; } }).then(async () => {
    if (!saved) return;
    await ks(host);
    const list = rowsOf(r.area), at = list.findIndex((x) => x.id === r.id), next = [...list.slice(at + 1), ...list.slice(0, at)].find(pending);
    if (next) return countModal(next);
    toast(isInfoDone(r.area) && roadsState(checkOf(r.area)) === "done" ? "🎉 Đã nhập đủ khu này." : "🎉 Đếm hết tuyến. Nhớ xác nhận 🧭 đủ tuyến và 🏢 công ty · chợ · trường · quán.", 6000);
  });
}

// Hộp thoại nhập: giữ lại giá trị khi máy chủ báo lỗi
function form(title, sub, fields, okLabel, save) {
  return modal(`<h3>${title}</h3>${sub ? `<p class="small muted">${sub}</p>` : ""}<form class="stack" id="ksF">${fields}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" type="button" id="ksOk">${okLabel}</button></div>`,
  { onOpen: (b) => { const f = b.querySelector("#ksF"); f.onsubmit = (ev) => ev.preventDefault(); b.querySelector("#ksOk").onclick = async (ev) => {
    if (!f.reportValidity()) return;
    ev.target.disabled = true;
    try { const r = await save(Object.fromEntries(new FormData(f))); toast("✅ " + r.message); b.querySelector("[data-v=cancel]").click(); ks(host); }
    catch (x) { err(x); ev.target.disabled = false; }
  }; } });
}
const PLACE_LABEL = ["Chợ trong khu", "Khu công nghiệp, cụm công ty, tòa nhà văn phòng", "Điểm đông người khác (bệnh viện, cơ quan, chung cư, siêu thị…)"];
const INFO_LABEL = ["Công ty đại diện trong khu (tên + địa chỉ, mỗi dòng 1 công ty)", "Số nhân viên (cùng thứ tự công ty)", "Ngày nhận lương (cùng thứ tự công ty)", "Trường học (ghi đầy đủ tên + địa chỉ)", "Quán trà sữa, ăn vặt đại diện (tên, địa chỉ, nhận diện)"];
function itemRow(sec, x = {}) {
  const fields = IT[sec][1].map(([f, l]) => (f === "k" ? `<label>${l}<select data-f="k">${KINDS.map((k) => `<option ${k === (x.k || "Khác") ? "selected" : ""}>${k}</option>`).join("")}</select></label>`
    : `<label>${l}<input data-f="${f}" maxlength="200" value="${esc(x[f] || "")}"></label>`)).join("");
  return `<div class="ksit" data-sec="${sec}" style="border:1px solid var(--line);border-radius:10px;padding:8px;margin-bottom:8px"><div class="row" style="justify-content:flex-end"><button type="button" class="btn small ghost danger" data-rm>🗑 Xoá</button></div><div class="stack">${fields}</div></div>`;
}
function infoModal(area) {
  openZone = area;
  const c = checkOf(area), note = firstRow(rowsOf(area))?.info_flag, it = c?.items || {}, places = c?.places || [];
  let ok = false;
  return modal(`<h3>🏢 Rà địa điểm trong khu</h3><p class="small muted">📍 ${esc(area)} · đọc từng địa điểm, sửa chỗ sai, bổ sung chỗ thiếu (có dấu *), xoá nơi không còn. Chỉ cần đại diện trong khu.${note ? `<br>🟠 ${esc(note)}` : ""}</p>
    <form class="stack" id="ksP">${["co", "sc", "sh"].map((sec) => `<div><b>${IT[sec][0]}</b><div id="ksL_${sec}" style="margin-top:6px">${(it[sec] || []).map((x) => itemRow(sec, x)).join("")}</div><button type="button" class="btn small" data-add="${sec}">➕ Thêm</button></div>`).join("")}
    ${PLACE_LABEL.map((l, k) => `<label><b>${["🛒", "🏭", "👥"][k]}</b> ${l} *<textarea name="p${k}" rows="3" maxlength="800" required placeholder="Mỗi dòng 1 nơi (tên, địa chỉ). Không có thì ghi: Không có">${esc(places[k] || "")}</textarea></label>`).join("")}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" type="button" id="ksPOk">✔ Lưu & xác nhận đã kiểm tra</button></div>`,
  { onOpen: (b) => {
    const f = b.querySelector("#ksP"); f.onsubmit = (ev) => ev.preventDefault();
    b.addEventListener("click", (ev) => {
      const add = ev.target.closest("[data-add]"), rm = ev.target.closest("[data-rm]");
      if (add) b.querySelector("#ksL_" + add.dataset.add).insertAdjacentHTML("beforeend", itemRow(add.dataset.add));
      if (rm) rm.closest(".ksit").remove();
    });
    b.querySelector("#ksPOk").onclick = async (ev) => {
      if (!f.reportValidity()) return;
      const items = { co: [], sc: [], sh: [] };
      for (const row of b.querySelectorAll(".ksit")) {
        const sec = row.dataset.sec, x = {};
        row.querySelectorAll("[data-f]").forEach((e) => { x[e.dataset.f] = e.value.trim(); });
        if (!IT[sec][1].some(([k]) => k !== "k" && x[k])) continue;
        const miss = lack(sec, x);
        if (miss.length) { toast(`⚠️ ${IT[sec][0].replace(/^\S+ /, "")} "${x.n || "(chưa có tên)"}": còn thiếu ${miss.join(", ")}`, 6000); row.scrollIntoView({ block: "center" }); return; }
        items[sec].push(x);
      }
      ev.target.disabled = true;
      try { toast("✅ " + (await rpc("mtk_zone_items_save", { p_area: area, p_items: items, p_places: PLACE_LABEL.map((_, k) => f["p" + k].value) })).message); ok = true; b.querySelector("[data-v=cancel]").click(); }
      catch (x) { err(x); ev.target.disabled = false; }
    };
  } }).then(() => { if (ok) ks(host); });
}
function moreModal(area) {
  openZone = area;
  return form("➕ Bổ sung tuyến còn thiếu", `📍 ${esc(area)} · đang có: ${esc(rowsOf(area).map((r) => r.data[0]).join(", ") || "chưa có tuyến nào")}`,
    `<label>Tên tuyến còn thiếu (mỗi dòng 1 tuyến, gồm cả kiệt / hẻm) *<textarea name="names" rows="5" maxlength="3000" required placeholder="VD: Kiệt 12 Tiểu La"></textarea></label>
     <label class="row" style="gap:8px"><input type="checkbox" name="full" style="width:auto"> Thêm xong thì khu này đã đủ tuyến</label>`,
    "💾 Thêm tuyến", (v) => rpc("mtk_roads_confirm", { p_area: area, p_full: !!v.full, p_new: v.names.split("\n").map((x) => x.trim()).filter(Boolean) }));
}
function editSurvey(r) {
  openZone = r.area;
  return form("✏️ Tuyến đường", `📍 ${esc(r.area)} · sửa chữ ở đây không tính là đã đếm`,
    SURVEY.map((l, i) => (INFO.includes(i) ? `<input type="hidden" name="c${i}" value="${esc(r.data?.[i] || "")}">` : `<label>${esc(l)}${i ? "" : " *"}<textarea name="c${i}" rows="${i === 1 || i === 2 ? 3 : 1}" maxlength="800" ${i ? "" : "required"}>${esc(r.data?.[i] || "")}</textarea></label>`)).join(""),
    "💾 Lưu", (v) => rpc("mtk_survey_save", { p_id: r.id || null, p_area: r.area, p_data: SURVEY.map((_, i) => v["c" + i] || "") }));
}

// ---------- Bản đồ khu (Leaflet + OpenStreetMap) ----------
let leafP = null;
const leaf = () => leafP ||= new Promise((ok, no) => {
  if (window.L) return ok(window.L);
  const c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.append(c);
  const s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; s.onload = () => ok(window.L); s.onerror = () => { leafP = null; no(new Error("Không tải được bản đồ, kiểm tra mạng.")); }; document.head.append(s);
});
async function mapModal(area) {
  const rows = gpts(rowsOf(area)); if (!rows.length) return;
  let L; try { L = await leaf(); } catch (e) { return err(e); }
  let go = null;
  modal(`<h3>🗺️ ${esc(area)}</h3><div class="small muted">Số trên bản đồ = thứ tự đi. Xanh lá: đã đếm · xanh dương: chưa đếm · cam: bị trả lại. Bấm số để xem tuyến và chỉ đường.</div>
    <div id="ksMap" style="height:60vh;min-height:320px;border-radius:10px;margin:8px 0"></div><div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button></div>`, {
    onOpen: (body) => {
      const map = L.map("ksMap", { zoomControl: true }), grp = [];
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      L.polyline(rows.map((r) => r.geo.c), { color: "#888", weight: 2, dashArray: "4 6" }).addTo(map);
      rows.forEach((r) => {
        const col = r.flag ? "#e8710a" : r.checked_at ? "#1e8e3e" : "#1a73e8";
        (r.geo.p || []).forEach((seg) => L.polyline(seg, { color: col, weight: 4, opacity: 0.8 }).addTo(map));
        const m = L.marker(r.geo.c, { icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13], html: `<div style="width:26px;height:26px;border-radius:50%;background:${col};color:#fff;font:700 12px/26px system-ui;text-align:center;border:2px solid #fff;box-shadow:0 1px 4px #0006">${r.seq || ""}</div>` }) }).addTo(map);
        m.bindPopup(`<b>${r.seq ? r.seq + ". " : ""}${esc(r.data[0])}</b><br><a href="${gmap(r.geo.c[0], r.geo.c[1])}" target="_blank" rel="noopener">📍 Chỉ đường (Google Maps)</a><br><a href="#" data-pcnt="${r.id}">📝 ${pending(r) ? "Nhập số đếm" : "Đếm lại"}</a>`);
        grp.push(r.geo.c);
      });
      map.fitBounds(grp, { padding: [20, 20] });
      map.on("popupopen", (ev) => ev.popup.getElement().querySelector("[data-pcnt]")?.addEventListener("click", (e) => { e.preventDefault(); go = rows.find((x) => x.id == e.target.dataset.pcnt); $("#modal").click(); $("#modalBody").querySelector("[data-v=cancel]")?.click(); }));
      setTimeout(() => map.invalidateSize(), 100);
    },
  }).then(() => { if (go) countModal(go); });
}
async function click(e) {
  const t = e.target.closest("button"); if (!t) return;
  const ds = t.dataset, row = (id) => B.surveys.find((x) => x.id == id);
  try {
    if (ds.tab) { tab = ds.tab; return paint(); }
    if (ds.filter) { filter = ds.filter; return paint(); }
    if (ds.cnt) return countModal(row(ds.cnt));
    if (ds.zmap) return mapModal(ds.zmap);
    if (ds.info) return infoModal(ds.info);
    if (ds.sv) return editSurvey(row(ds.sv));
    if (ds.more) return moreModal(ds.more);
    if (ds.full) {
      if (!(await confirmBox("Khu đã đủ tuyến đường?", `${esc(ds.full)} · ${rowsOf(ds.full).length} tuyến. Chỉ xác nhận khi đã đi rà hết khu, kể cả kiệt / hẻm treo được.`, "✅ Đã đủ"))) return;
      openZone = ds.full; toast("✅ " + (await rpc("mtk_roads_confirm", { p_area: ds.full, p_full: true })).message); return ks(host);
    }
    if (ds.svdel) {
      const r = row(ds.svdel);
      if (!(await confirmBox("Xoá tuyến khảo sát?", `${esc(r.area)} · ${esc(r.data[0])}`, "Xoá", true))) return;
      openZone = r.area; toast((await rpc("mtk_survey_delete", { p_id: r.id })).message); return ks(host);
    }
    if (ds.svcopy) { const c = surveyCopy(rowsOf(ds.svcopy)); return toast((await copyText(c.text)) ? "Đã copy — dán vào sheet khảo sát của khu" : "Không copy được", 5000); }
    if (ds.ok) { toast("✅ " + (await rpc("mtk_ok", { p_ids: [Number(ds.ok)] })).message); return ks(host); }
    if (ds.okall !== undefined) {
      const ids = B.surveys.filter((r) => r.checked_at && !r.ok_at && !warns(r, B.surveys).length).map((r) => r.id);
      if (!(await confirmBox(`Duyệt ${ids.length} tuyến?`, "Các tuyến không có cảnh báo.", "Duyệt"))) return;
      toast("✅ " + (await rpc("mtk_ok", { p_ids: ids })).message); return ks(host);
    }
    if (ds.back) {
      const [id, kind] = ds.back.split("|"), r = row(id);
      return form("↩ Trả lại cho nhân viên", esc(kind === "info" ? `${r.area} · công ty / chợ / trường / quán` : kind === "roads" ? `${r.area} · thiếu tuyến đường` : `${r.area} · ${r.data[0]}`),
        `<label>Cần sửa / bổ sung gì? *<textarea name="note" rows="3" maxlength="300" required placeholder="${kind === "info" ? "VD: ghi thêm 2–3 tên quán trà sữa" : kind === "roads" ? "VD: còn thiếu các kiệt phía sau chợ" : "VD: đếm lại đoạn gần ngã tư"}"></textarea></label>`,
        "↩ Trả lại", (v) => rpc("mtk_return", { p_id: Number(id), p_kind: kind, p_note: v.note }));
    }
    if (ds.remind !== undefined) {
      const d = $("#ksD", host).value, h = $("#ksT", host).value, one = ds.remind, who = one ? B.staff.find((s) => s.id === one)?.name : "tất cả người còn thiếu";
      if (!(await confirmBox("Giao việc và gửi nhắc?", `${esc(who)} · hạn ${esc(h)} ngày ${esc(d.split("-").reverse().join("/"))}`, "Gửi"))) return;
      toast("✅ " + (await rpc("mtk_remind", { p_date: d, p_hm: h, p_staff: one ? [one] : null })).message, 5000); return ks(host);
    }
    if (ds.copyremind !== undefined) {
      const [y, m, d] = $("#ksD", host).value.split("-"), txt = remindText(B.staff.filter((s) => s.areas.length), areasOf, `${$("#ksT", host).value} ngày ${d}/${m}`);
      return toast(!txt ? "Mọi người đã nhập đủ" : (await copyText(txt)) ? "Đã copy tin nhắc, dán vào nhóm" : "Không copy được", 5000);
    }
    if (ds.xlsx !== undefined) {
      t.disabled = true; toast("⏳ Đang tạo file Excel…");
      try {
        const { downloadSurvey } = await import("../lib-mtk-xlsx.js");
        await downloadSurvey(allAreas().filter((a) => rowsOf(a).length).map((a) => ({ ...zoneOf(a), who: whoOf(a).map((s) => s.name).join(", ") })), vnToday());
        toast("✅ Đã tải file Excel");
      } finally { t.disabled = false; }
    }
  } catch (x) { err(x); }
}
