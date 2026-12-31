// D169 Việc phải báo cáo quá hạn 60 phút: màn hình khoá, chỉ còn Báo cáo hoặc Dời lịch. Trong 60 phút đầu (và cả ngày chạy thử) chỉ có dòng cảnh báo.
//   Luật ở máy chủ: work_gate (danh sách nợ + việc có hạn trong ngày), move_options, job_move (TikTok), clean_move (trực vệ sinh).
//   Mất mạng thì giữ nguyên tình trạng đang có, không tự khoá. Không áp cho quản lý và chế độ xem thử. Nợ truyền thông (D167) xử lý trước, xong mới tới màn này.
import { esc, toast, modal, dow, dm, vnToday } from "./ui.js";
import { sb, S, rpc, isManager, errMsg, onChange } from "./store.js";
import { owes } from "./media-gate.js";

let G = null, skew = 0, go = null, page = "", peek = false, bound = false, asked = null, wasLocked = false;
const root = document.documentElement, el = (id) => document.getElementById(id);
const now = () => Date.now() + skew, me = () => S.me?.staff_id && !isManager() && !S.me.viewAs;
const items = () => (G?.on ? G.items : []), hard = () => vnToday() >= G.from;
const isLock = (x) => hard() && now() >= Date.parse(x.lock_at), locked = () => items().some(isLock);
const mins = (t) => Math.max(1, Math.ceil((Date.parse(t) - now()) / 6e4)), at = (t) => { const d = new Date(Date.parse(t) + 7 * 3600e3).toISOString(); return `${d.slice(11, 16)}${d.slice(0, 10) === vnToday() ? "" : ` ${dow(d.slice(0, 10))} ${dm(d.slice(0, 10))}`}`; };

export const workPage = () => page;   // đang khoá mà mở trang nộp báo cáo: chỉ ở được trang này
export function workRelease() { if (page) { page = ""; paint(); } }
export const dayCards = () => (G?.on ? G.cards : []);
// Tải lại danh sách. Nhiều nơi cùng gọi thì dùng chung 1 lượt hỏi
export function loadGate() {
  if (!me()) { G = null; paint(); return Promise.resolve(null); }
  return asked ||= rpc("work_gate").then((r) => { G = r; if (r?.now) skew = Date.parse(r.now) - Date.now(); if (page && !items().some((x) => x.t === page)) { page = ""; toast("Đã nhận báo cáo", 3000); } paint(); return r; }).finally(() => { asked = null; });
}
const check = () => loadGate().catch(() => {});

const modalOpen = () => { const m = el("modal"); return !!m && !m.hidden; };
const close = () => { el("workGate")?.remove(); root.classList.remove("wg-on"); };
export function paint() {
  const l = items(), lk = locked(), w = el("workWarn");
  if (!l.length) { peek = false; page = ""; }
  root.classList.toggle("wg-page", !!page);
  if (w) {
    const soon = l.filter((x) => !isLock(x)), first = soon[0];
    w.hidden = !(page || (first && !lk && !owes()));
    if (!w.hidden) w.innerHTML = page ? `<span>Nộp xong báo cáo này là dùng lại được các chức năng khác.</span><button type="button" class="btn small" data-wg="back">Quay lại</button>`
      : `<span><b>${soon.length > 1 ? `${soon.length} việc quá hạn chưa báo cáo.` : `${esc(first.title.split(":")[0])} đã quá hạn.`}</b> ${hard() ? `Bạn còn ${mins(first.lock_at)} phút, sau đó tool tạm khoá.` : `Từ ngày ${dm(G.from)}, quá hạn ${G.grace} phút chưa báo cáo thì tool tạm khoá.`}</span><button type="button" class="btn small primary" data-wg="open">Làm ngay</button>`;
  }
  if (!((lk || peek) && !page && !owes())) { wasLocked = lk; return close(); }
  if (lk && !wasLocked && !el("workGate") && modalOpen()) return;   // đang điền dở trong hộp thoại: chờ đóng rồi mới khoá (vòng lặp 15 giây gọi lại)
  wasLocked = lk; draw(l, lk);
}
function draw(l, lk) {
  let b = el("workGate");
  if (!b) { b = document.createElement("div"); b.id = "workGate"; b.setAttribute("role", "dialog"); b.setAttribute("aria-modal", "true"); b.setAttribute("aria-labelledby", "wgT"); document.body.appendChild(b); root.classList.add("wg-on"); b.onclick = click; }
  const html = `<div class="cg-box wg-box"><h2 id="wgT">${lk ? "Bạn còn việc chưa báo cáo" : "Việc quá hạn chưa báo cáo"}</h2>
    <p>${lk ? "Các chức năng khác đang tạm khoá. Báo cáo hoặc dời lịch xong là dùng lại được ngay." : hard() ? "Làm ngay để tool không bị khoá." : `Hôm nay chỉ nhắc. Từ ngày ${dm(G.from)} quá hạn ${G.grace} phút thì tool tạm khoá.`}</p>
    ${l.map((x, i) => `<div class="wg-i${isLock(x) ? " on" : ""}"><b>${esc(x.title)}</b><small>Hạn ${at(x.due)}${isLock(x) ? "" : hard() ? `, còn ${mins(x.lock_at)} phút` : ""}</small>
      <div class="wg-b"><button type="button" class="btn primary" data-wg="do" data-i="${i}">${x.t === "commit" ? "Nhận cam kết" : "Báo cáo"}</button>${x.move ? `<button type="button" class="btn" data-wg="move" data-i="${i}">Dời lịch</button>` : ""}</div></div>`).join("")}
    ${lk ? `<button type="button" class="btn ghost small" data-wg="out">Đăng xuất</button>` : `<button type="button" class="btn block" data-wg="later">Để sau</button>`}</div>`;
  if (b._h !== html) { b._h = html; b.innerHTML = html; }
}
async function click(e) {
  const t = e.target.closest("[data-wg]"); if (!t) return;
  const k = t.dataset.wg, x = items()[Number(t.dataset.i)];
  if (k === "out") { await sb.auth.signOut().catch(() => {}); location.reload(); return; }
  if (k === "later") { peek = false; return paint(); }
  if (k === "open") { peek = true; return paint(); }
  if (k === "back") { page = ""; peek = true; return paint(); }
  if (!x) return;
  t.disabled = true;
  try {
    if (k === "move") await moveJob(x.id);
    else if (x.t === "report") { peek = false; page = locked() ? "report" : ""; paint(); go?.("report", { date: x.d }); return; }
    else if (x.t === "commit") await (await import("./day-commit.js")).commitGate();
    else await openJob(x);
  } catch (err) { toast(errMsg(err), 5000); } finally { t.disabled = false; }
  await check();
}
async function openJob(x) {
  const day = [`${x.d}T00:00:00+07:00`, `${x.d}T23:59:59+07:00`], q = sb.from("jobs").select("*").eq("staff_id", S.me.staff_id);
  const card = ["cuoi", "vscn"].includes(x.t), { data, error } = await (card ? q.gte("due_at", day[0]).lte("due_at", day[1]) : q.eq("id", x.id));
  if (error) throw error;
  if (!data?.length) throw new Error("Việc này vừa thay đổi, tool đang tải lại.");
  if (card) { const m = await import("./combo.js"), c = m.splitCombo(data).cards.find((y) => y.k === x.t); return c && m.openCombo(c); }
  return (await import("./jobs-common.js")).openSubmit(data[0]);
}

// Hộp dời lịch. Trả về true nếu đã dời
export async function moveJob(id) {
  const o = await rpc("move_options", { p_job: id });
  if (!o.ok) { toast(o.why, 5000); return false; }
  const clean = o.k === "clean", pick = new Set(clean ? [] : o.at.length === 1 ? [o.at[0]] : []), opts = clean ? o.days : o.at;
  if (!opts.length || (clean && !o.n)) { toast("Chưa còn ngày nào để dời. Bạn nộp báo cáo hoặc báo quản lý nhé.", 5000); return false; }
  const v = await modal(`<h3>${clean ? "Dời trực vệ sinh" : "Dời hạn TikTok"}</h3>
    <p class="wg-note">${clean ? `Trừ <b>${o.star} sao</b> (không xuống dưới 0). Chọn <b>${o.n} ngày</b> trực bù, ngày trực bù không dời được nữa.` : `Chỉ dời được <b>1 lần</b>. Tới hạn mới mà chưa nộp thì chỉ còn cách báo cáo.${o.late ? " Dời sau hạn vẫn tính là trễ." : ""}`} Tool báo quản lý trên LINE.</p>
    <div class="cg-days wg-days">${opts.map((x) => { const k = clean ? x.d : x; return `<button type="button" class="btn" data-p="${esc(k)}" aria-pressed="${pick.has(k)}"><b>${clean ? `${dow(x.d)} ${dm(x.d)}` : at(x)}</b>${clean ? `<small>${x.on === true ? "Bạn có ca" : x.on === false ? "Bạn nghỉ" : "Chưa có lịch ca"}</small>` : ""}</button>`; }).join("")}</div>
    <label>Lý do<textarea id="wgWhy" maxlength="300" rows="2" placeholder="VD: hôm nay đông khách, chưa quay kịp video"></textarea></label>
    <p class="small neg" id="wgMsg" role="status"></p>
    <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn" data-v="ok" hidden id="wgOk">ok</button><button class="btn primary" type="button" id="wgSend">Dời lịch</button></div>`, { onOpen(b) {
    const msg = (t) => { b.querySelector("#wgMsg").textContent = t; };
    b.querySelector(".wg-days").onclick = (e) => { const t = e.target.closest("[data-p]"); if (!t) return; const k = t.dataset.p;
      if (pick.has(k)) pick.delete(k); else { if (!clean) pick.clear(); else if (pick.size >= o.n) return msg(`Chỉ chọn ${o.n} ngày. Bấm lại ngày đã chọn để bỏ.`); pick.add(k); }
      msg(""); b.querySelectorAll("[data-p]").forEach((y) => y.setAttribute("aria-pressed", pick.has(y.dataset.p))); };
    b.querySelector("#wgSend").onclick = async (e) => {
      const why = b.querySelector("#wgWhy").value.trim(), s = e.currentTarget;
      if (pick.size !== (clean ? o.n : 1)) return msg(clean ? `Chọn đủ ${o.n} ngày trực bù.` : "Chọn hạn mới.");
      if (why.length < 5) return msg("Ghi rõ lý do, ít nhất 5 chữ cái.");
      s.disabled = true;
      try { const r = clean ? await rpc("clean_move", { p_job: id, p_days: [...pick].sort(), p_reason: why }) : await rpc("job_move", { p_job: id, p_due: [...pick][0], p_reason: why }); toast(r.message, 6000); b.querySelector("#wgOk").click(); }
      catch (err) { msg(errMsg(err)); s.disabled = false; }
    };
  } });
  if (v === "ok") { check(); document.dispatchEvent(new Event("remind:refresh")); }
  return v === "ok";
}

export function initWork(fn) {
  go = fn; page = ""; peek = false; check();
  if (bound) return; bound = true;
  let t = null; const later = () => { clearTimeout(t); t = setTimeout(check, 900); };
  el("workWarn").onclick = click;
  onChange((w) => { if (["jobs", "cv", "results", "wake"].includes(w)) later(); });
  for (const n of ["work:done", "remind:refresh"]) document.addEventListener(n, later);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !el("app").hidden) check(); });
  let asks = Date.now();
  setInterval(() => {
    if (document.hidden || el("app").hidden || !me()) return;
    const due = dayCards().some((x) => Date.parse(x.due) <= now() && Date.parse(x.due) > now() - 15e3);
    if (due || Date.now() - asks > 3e5) { asks = Date.now(); check(); } else paint();
  }, 15e3);
}
