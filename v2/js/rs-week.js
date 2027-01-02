// D184 Đăng ký chạy roadshow cá nhân theo tuần. Chưa đăng ký đủ số ngày thì màn hình này che các chức năng khác (như lịch vệ sinh D153).
//   Luật ở máy chủ: rs_week (ngày, giờ còn chọn được), rs_week_save. D185: tự mở mỗi thứ 7 cho tuần sau, tới khi nào xem cài đặt RS_WEEK. Quản lý, PG và chế độ xem thử không bị che.
//   Dùng chung 1 mẫu chọn ngày giờ cho màn che (nhân viên), hộp Đổi lịch và hộp Đăng ký hộ (quản lý) ở tab Truyền thông → Roadshow.
import { esc, fmt, toast, modal, dow, dm, shortName } from "./ui.js";
import { sb, S, rpc, isManager, errMsg } from "./store.js";

const root = document.documentElement, el = (id) => document.getElementById(id);
const span = (W) => `${dm(W.from)} đến ${dm(W.to)}`;
const dueVN = (W) => new Date(Date.parse(W.due) + 7 * 36e5).toISOString();
const dueText = (W) => { const d = dueVN(W), today = new Date(Date.parse(W.now) + 7 * 36e5).toISOString().slice(0, 10); return `${d.slice(11, 16)} ${d.slice(0, 10) === today ? "hôm nay" : `${dow(d.slice(0, 10))} ${dm(d.slice(0, 10))}`}`; };
const late = (W) => Date.parse(W.now) >= Date.parse(W.due);

// Mẫu chọn ngày giờ. st = { W, sel: Map(ngày → giờ), open: ngày đang mở, msg, busy }
const make = (W) => ({ W, sel: new Map((W.days || []).filter((x) => x.mine).map((x) => [x.d, x.mine])), open: "", msg: "", busy: false });
function refresh(st, W) {   // tải lại số liệu, giữ các ngày đang chọn nếu còn chọn được
  st.W = W;
  for (const [d, t] of [...st.sel]) if (!W.days?.find((x) => x.d === d)?.times.includes(t)) { st.sel.delete(d); st.msg = `Giờ ${t} ${dow(d)} ${dm(d)} vừa có bạn khác lấy, chọn giờ khác nhé.`; }
}
const why = (x) => (x.done ? "Đã chạy" : x.mk ? "Bạn có lượt chạy bù hôm này" : x.left < 1 ? "Đã đủ lượt" : "Hết giờ hợp với ca của bạn");
const work = (x, W) => (!x.known ? "Chưa có lịch ca, tránh giờ bạn sẽ làm" : !Number(x.hours) ? "Bạn nghỉ, chọn giờ nào cũng được" : `Làm ${fmt(x.hours, 1)} tiếng, ${x.inside ? "trong ca cũng được" : "chỉ giờ ngoài ca"}`);
function form(st) {
  const { W, sel } = st, n = W.fix + sel.size, miss = W.req - n;
  return `<div class="rw-l">${W.days.map((x) => {
    const t = sel.get(x.d), ok = x.times.length > 0, on = st.open === x.d;
    return `<div class="rw-d${t ? " on" : ""}"><button type="button" data-rwd="${x.d}" aria-expanded="${on}" ${ok ? "" : "disabled"}><span><b>${dow(x.d)} ${dm(x.d)}</b><small>${ok ? work(x, W) : why(x)}</small></span><em>${t || (ok ? `Còn ${x.left} lượt` : "")}</em></button>
      ${on ? `<div class="rw-t" role="group" aria-label="Giờ chạy ${dow(x.d)} ${dm(x.d)}">${x.times.map((h) => `<button type="button" data-rwt="${x.d}|${h}" aria-pressed="${h === t}">${h}</button>`).join("")}</div>
        ${x.taken.length ? `<p class="small muted">Đã có: ${x.taken.map((o) => `${o.t} ${esc(shortName(o.name))}`).join(", ")}</p>` : ""}${t ? `<button type="button" class="btn small ghost" data-rwx="${x.d}">Bỏ ngày này</button>` : ""}` : ""}</div>`; }).join("")}</div>
    <p class="rw-m" role="status">${esc(st.msg)}</p>
    <button type="button" class="btn primary block" data-rwgo ${st.busy || (miss > 0 && !W.mgr) ? "disabled" : ""}>${st.busy ? "Đang lưu…" : miss > 0 && !W.mgr ? `Chọn thêm ${miss} ngày` : sel.size ? `Đăng ký ${sel.size} ngày` : "Bỏ hết lịch"}</button>`;
}
const rules = (W) => `<ul class="rw-r"><li>Chạy cá nhân, mỗi ngày ${W.per_day} lượt, mỗi lượt 1 bạn</li><li>Mỗi bạn chọn ${W.min} đến ${W.max} ngày, không trùng giờ bạn khác</li><li>Ngày làm dưới ${fmt(W.hours, 1)} tiếng chỉ chọn giờ ngoài ca</li></ul>`;
// Bấm trong mẫu. Trả về true khi đã lưu xong
async function tap(e, st, draw) {
  const q = (k) => e.target.closest(`[data-${k}]`), { W, sel } = st; let b;
  if ((b = q("rwd"))) { const d = b.dataset.rwd;
    if (st.open !== d && !sel.has(d) && !W.mgr && W.fix + sel.size >= W.cap) { st.msg = W.cap < W.max ? `Hết suất ngày thứ ${W.cap + 1}, chừa chỗ cho các bạn chưa đăng ký. Muốn đổi thì bỏ bớt 1 ngày đã chọn.` : `Tối đa ${W.cap} ngày. Muốn đổi thì bỏ bớt 1 ngày đã chọn.`; draw(); return false; }
    st.open = st.open === d ? "" : d; st.msg = ""; draw(); return false; }
  if ((b = q("rwt"))) { const [d, t] = b.dataset.rwt.split("|"); sel.set(d, t); st.open = ""; st.msg = ""; draw(); return false; }
  if ((b = q("rwx"))) { sel.delete(b.dataset.rwx); st.open = ""; st.msg = ""; draw(); return false; }
  if (!q("rwgo") || st.busy) return false;
  st.busy = true; st.msg = ""; draw();
  try { const r = await rpc("rs_week_save", { p_staff: W.staff, p_picks: [...sel].sort().map(([d, t]) => ({ d, t })) }); toast(r.message, 5000); document.dispatchEvent(new Event("remind:refresh")); return true; }
  catch (err) { const m = errMsg(err); try { refresh(st, await rpc("rs_week", W.mgr ? { p_staff: W.staff } : {})); } catch { /* giữ số cũ */ } st.msg = m; return false; }
  finally { st.busy = false; draw(); }
}

// ---------- màn che ----------
let G = null, busy = false, timer = null, last = 0;
function close() { clearInterval(timer); timer = null; G = null; el("rsGate")?.remove(); root.classList.remove("rw-on"); }
function paint() {
  let b = el("rsGate"); if (!G) return;
  if (!b) { b = document.createElement("div"); b.id = "rsGate"; b.setAttribute("role", "dialog"); b.setAttribute("aria-modal", "true"); b.setAttribute("aria-labelledby", "rwT"); document.body.appendChild(b); root.classList.add("rw-on");
    b.onclick = async (e) => { if (e.target.closest("[data-out]")) { await sb.auth.signOut().catch(() => {}); location.reload(); return; } if (G && await tap(e, G, paint)) { close(); checkRsWeek(); } };
    timer ||= setInterval(() => { if (!document.hidden && G && !G.busy) checkRsWeek(); }, 20000); }   // thấy ngay lượt bạn khác vừa lấy
  const W = G.W, html = `<div class="rw-box"><h2 id="rwT">Đăng ký chạy roadshow tuần ${span(W)}</h2>
    <p class="rw-due${late(W) ? " bad" : ""}">${late(W) ? `Đã quá hạn ${dueText(W)}. Đăng ký ngay` : `Đăng ký trước ${dueText(W)}. Đăng ký xong`} để dùng các chức năng khác.</p>${rules(W)}${form(G)}
    <button type="button" class="btn ghost small" data-out>Đăng xuất</button></div>`;
  if (b._h !== html) { b._h = html; b.innerHTML = html; }
}
export async function checkRsWeek() {
  if (!S.me?.staff_id || isManager() || S.me.viewAs) return close();
  if (busy) return; busy = true; last = Date.now();
  try {
    const W = await rpc("rs_week");
    if (!W?.on || !W.need) { if (G) close(); return; }
    const m = el("modal"); if (!G && m && !m.hidden) { setTimeout(checkRsWeek, 1e4); return; }   // đang điền dở trong hộp thoại: chờ đóng rồi mới che
    if (G) refresh(G, W); else G = make(W);
    paint();
  } catch { /* mất mạng: giữ nguyên tình trạng đang có */ } finally { busy = false; }
}
export function initRsWeek() {
  checkRsWeek();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !el("app").hidden && (G || Date.now() - last > 18e5)) checkRsWeek(); });
}

// ---------- tab Truyền thông → Roadshow ----------
export const loadWeek = () => rpc("rs_week").then((W) => (W?.on ? W : null)).catch(() => null);
export function weekCard(W) {
  if (!W) return "";
  const today = new Date(Date.parse(W.now) + 7 * 36e5).toISOString().slice(0, 10), mine = W.plan.filter((p) => p.d >= today).flatMap((p) => p.l.filter((x) => x.staff === W.staff && !x.done).map((x) => ({ d: p.d, t: x.t }))), picked = (W.days || []).some((x) => x.mine), nm = (x) => esc(shortName(x.name));
  const all = W.plan.map((p) => `<div class="md-7 r"><b>${dow(p.d)} ${dm(p.d)}</b><span><span class="${p.l.length >= W.per_day ? "pos" : ""}">${p.l.length}/${W.per_day} lượt</span><small>${p.l.map((x) => `${x.t} ${nm(x)}${x.done ? " ✓" : ""}`).join(", ") || "Chưa ai đăng ký"}</small></span></div>`).join("");
  if (!W.mgr) return `<section class="hn-card md-c"><h3>Roadshow tuần ${span(W)}</h3>${W.days ? (mine.length ? `<p class="md-plan">Bạn chạy: ${mine.map((x) => `${x.t} ${dow(x.d)} ${dm(x.d)}`).join(", ")}</p>` : `<p class="muted">Bạn chưa có lượt nào sắp tới.</p>`) : ""}
    ${W.days && W.edit ? `<button type="button" class="btn block" data-rw="me">${picked ? "Đổi lịch" : "Đăng ký"}</button>` : ""}<details class="rw-all"><summary>Lịch cả nhóm</summary>${all}</details></section>`;
  const miss = W.who.filter((x) => x.n < W.min);
  return `<section class="hn-card md-c"><h3>Đăng ký roadshow tuần ${span(W)}</h3>${W.hold ? `<p class="neg">Tuần ${dm(W.hold)} chưa mở đăng ký vì chưa có lịch ca. Tới ${esc(W.force_hm)} hôm nay tool vẫn mở.</p>` : ""}<p class="${miss.length ? "neg" : "pos"}">${miss.length ? `Còn ${miss.length} bạn chưa đăng ký đủ ${W.min} ngày` : `Cả ${W.who.length} bạn đã đăng ký đủ`}</p>${all}
    <p class="small muted">Bấm tên để đăng ký hộ hoặc đổi lịch.</p><div class="rw-w">${W.who.map((x) => `<button type="button" class="btn small" data-rw="${esc(x.id)}">${nm(x)} <b class="${x.n < W.min ? "neg" : "pos"}">${x.n}</b></button>`).join("")}</div></section>`;
}
// Hộp Đổi lịch / Đăng ký hộ. Trả về true nếu đã lưu
export async function openWeek(id) {
  const W = await rpc("rs_week", id === "me" ? {} : { p_staff: id }); if (!W.on || !W.days) { toast("Tuần này chưa mở đăng ký."); return false; }
  const st = make(W), name = W.who.find((x) => x.id === W.staff)?.name;
  return (await modal(`<h3>${W.mgr ? `Roadshow của ${esc(shortName(name))}` : "Đổi lịch roadshow"}</h3><div id="rwBox"></div><div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn" data-v="ok" id="rwOk" hidden>ok</button></div>`, { onOpen(b) {
    const box = b.querySelector("#rwBox"), draw = () => { box.innerHTML = form(st); }; draw();
    box.onclick = async (e) => { if (await tap(e, st, draw)) b.querySelector("#rwOk").click(); };
  } })) === "ok";
}
