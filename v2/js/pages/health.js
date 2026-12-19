// D128 (19/12/2026, chủ quản chốt) Sức khỏe: gom Doanh thu, Thi đua, Xếp hạng vào 1 trang, mỗi phần có cả siêu thị và cá nhân.
//   1. Doanh thu   2. Thi đua   3. Xếp hạng Top / Bottom (doanh thu · số môn dự kiến từ 100% / tổng số môn)
//   QL: file này tự vẽ. NV: pages/emp.js vẽ (số của mình trước), dùng chung các khối và thanh chọn phần ở đây.
import { esc, vnToday, addDays, dm, shortName } from "../ui.js";
import { rpc, errMsg, onChange, rankFilter, staffById } from "../store.js";
import { loadBi } from "../bi.js";
import { revGoal, minOf } from "../goal.js";
import { tr } from "../bi-brief.js";
import { CHN, pct, storeCard, monRow, monOf, lateNote } from "../hn.js";
import { person, rank, split } from "../lib-health.js";

const CHS = ["TGD", "AAR"], DEPT = { TGD: "TGDĐ", AAR: "Topzone" };
const SECS = [["rev", "Doanh thu"], ["con", "Thi đua"], ["rk", "Xếp hạng"]];

// Số từng bạn từ thẻ BI (staff_board: cả siêu thị cùng xem được), chỉ bạn đang làm và đúng tháng này
export async function loadPeople() {
  const today = vnToday(), ym = today.slice(0, 7), rows = await rankFilter((await rpc("staff_board", {})) || []);
  return rows.filter((r) => Object.values(DEPT).includes(r.dept) && String(r.through || "").slice(0, 7) === ym && !staffById(r.staff_id)?.hidden).map((r) => person(r, today));
}

// ---------- khối dùng chung ----------
const conNote = (m, y) => `<span${m.through < y ? ' class="warn"' : ""}>${lateNote(m.through, y)}</span>`;
const ratio = (ok, total) => `<b>${ok}/${total}</b><small>môn từ 100%</small>`;
export function conStore(c, bi, title = CHN[c]) {
  const today = vnToday(), y = addDays(today, -1), m = monOf(bi, c, today);
  if (!m) return `<section class="hn-card"><div class="hn-h"><h3>${title}</h3></div><p class="hn-none">Chưa đọc được ảnh Thi đua ${CHN[c]} tháng này.</p></section>`;
  const rest = m.xa.length + m.chac.length, block = (t, s, l) => (l.length ? `<h4>${t}<small>${s}</small></h4>${l.map(monRow).join("")}` : "");
  return `<section class="hn-card"><div class="hl-top"><div class="hn-t"><h3>${title}</h3>${conNote(m, y)}</div><div class="hn-n hl-n">${ratio(m.ok, m.total)}</div></div>
    ${block("Giữ trên 100%", "Số tối thiểu hôm nay để mai không rớt", m.giu)}${block("Kéo lên 100%", "Dự kiến 70–99%, số cần bán mỗi ngày", m.keo)}
    ${m.giu.length + m.keo.length ? "" : '<p class="hn-none">Không có môn nào sát mốc 100%.</p>'}
    ${rest ? `<details class="hn-det" data-k="st-${c}"><summary>Để sau: ${rest} môn</summary>${block("Còn xa", "Dự kiến dưới 70%", m.xa)}${block("Chắc đạt", "Hôm nay không bán vẫn trên 100%", m.chac)}</details>` : ""}</section>`;
}

const meter = (v, mark, cls) => `<div class="hn-bar ${cls}" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, (v * 100) / 160))}%"></i><u style="left:${Math.min(100, (mark * 100) / 160)}%"></u></div>`;

// Xếp hạng: 1 dòng / bạn, dùng cho cả 2 bảng
function rankRow(x, by, me) {
  const mine = x.id === me, v = by === "rev" ? `<b>${pct(x.fc)}</b><small>dự kiến</small>` : ratio(x.ok, x.total);
  const sub = by === "rev" ? `Đã ${tr(x.a)} / ${tr(x.t)}` : x.near ? `Gần nhất: ${x.near.name} ${pct(x.near.fc)}` : "Đủ hết các môn";
  return `<div class="hn-row${mine ? " hl-me" : ""}"><span class="hl-pos">${x.pos}</span><div class="hn-t"><b>${esc(shortName(x.name))}${mine ? " (bạn)" : ""}</b><small>${esc(x.dept)}. ${esc(sub)}</small></div><div class="hn-n">${v}</div></div>`;
}
let F = "";   // lọc siêu thị của bảng xếp hạng: "" = cả 2
export function rankHtml(people, me = null) {
  if (!people.length) return `<section class="hn-card"><p class="hn-none">Chưa có thẻ BI nhân viên tháng này nên chưa xếp hạng được.</p></section>`;
  const list = people.filter((x) => !F || x.dept === F), last = people.map((x) => x.through).sort(), old = last[0] !== last[last.length - 1];
  const board = (by, title, note) => {
    const s = split(rank(list, by)), rows = (l) => l.map((x) => rankRow(x, by, me)).join("");
    return `<section class="hn-card"><div class="hn-h"><h3>${title}</h3><span>${s.n} bạn</span></div><p class="hn-note">${note}</p>
      ${!s.n ? '<p class="hn-none">Chưa có số để xếp.</p>' : s.top.length ? `<h4 class="hl-h ok">Top ${s.top.length}</h4>${rows(s.top)}
      ${s.mid.length ? `<details class="hn-det" data-k="mid-${by}"${s.mid.some((x) => x.id === me) ? " open" : ""}><summary>Ở giữa: ${s.mid.length} bạn</summary>${rows(s.mid)}</details>` : ""}
      <h4 class="hl-h bad">Bottom ${s.low.length}</h4>${rows(s.low)}` : rows(s.mid)}</section>`;
  };
  return `<div class="seg eseg hl-f">${[["", "Cả 2 siêu thị"], ["TGDĐ", "TGDĐ"], ["Topzone", "Topzone"]].map(([v, l]) => `<button type="button" data-rk="${v}" class="${v === F ? "on" : ""}">${l}</button>`).join("")}</div>
    <div class="hn-2">${board("rev", "Doanh thu", "Theo % target dự kiến cuối tháng")}${board("con", "Thi đua", "Số môn dự kiến từ 100% / tổng số môn thi đua")}</div>
    <p class="hn-note">Số từ thẻ BI tới hết ${dm(last[last.length - 1])}${old ? `, có bạn mới tới ${dm(last[0])}` : ""}.</p>`;
}

// ---------- khung 3 phần + thanh chọn phần ----------
export const shell = ({ rev, con, rk }) => `<nav class="wk-seg hl-nav" aria-label="Chọn phần">${SECS.map(([k, l]) => `<button type="button" data-sec="${k}">${l}</button>`).join("")}</nav>
  ${[["rev", rev], ["con", con], ["rk", rk]].map(([k, h]) => `<section class="hl-sec" id="hl-${k}"><h2>${SECS.find(([x]) => x === k)[1]}</h2>${h}</section>`).join("")}`;

// Gắn 1 lần cho mỗi lần mở trang; gọi painted() sau mỗi lần vẽ. sec = phần cần nhảy tới (mở từ trang Hôm nay / địa chỉ cũ)
export function bindNav(view, repaint, sec = "") {
  let want = sec, lock = 0;
  const head = () => document.querySelector("header.top")?.offsetHeight || 0, get = (k) => view.querySelector("#hl-" + k);
  const mark = (k) => view.querySelectorAll("[data-sec]").forEach((b) => { const on = b.dataset.sec === k; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
  const size = () => view.style.setProperty("--hl-top", head() + "px");
  const spy = () => {
    if (Date.now() < lock) return;
    const line = head() + 90, end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && window.scrollY > 0;
    mark(end ? "rk" : SECS.map(([k]) => k).filter((k) => (get(k)?.getBoundingClientRect().top ?? 1e9) <= line).pop() || "rev");
  };
  const jump = (k, smooth) => { const el = get(k); if (!el) return; lock = Date.now() + 700; mark(k); el.scrollIntoView({ block: "start", behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" }); };
  const click = (e) => {
    const s = e.target.closest("[data-sec]"); if (s) return jump(s.dataset.sec, true);
    const f = e.target.closest("[data-rk]"); if (f && f.dataset.rk !== F) { F = f.dataset.rk; repaint(); view.querySelector(`[data-rk="${F}"]`)?.focus({ preventScroll: true }); }
  };
  view.addEventListener("click", click); window.addEventListener("scroll", spy, { passive: true }); window.addEventListener("resize", size);
  return {
    painted() { size(); spy(); if (want && get(want)) { const k = want; want = ""; setTimeout(() => jump(k, false), 60); } },   // sau khi app.js đưa trang về đầu
    stop() { view.removeEventListener("click", click); window.removeEventListener("scroll", spy); window.removeEventListener("resize", size); view.style.removeProperty("--hl-top"); },
  };
}
// Vẽ lại mà giữ nguyên các mục đang mở
export function repaintKeep(box, html) {
  const op = new Map([...box.querySelectorAll("details[data-k]")].map((d) => [d.dataset.k, d.open]));
  box.innerHTML = html; box.querySelectorAll("details[data-k]").forEach((d) => { if (op.has(d.dataset.k)) d.open = op.get(d.dataset.k); });
}

// ---------- trang của quản lý ----------
function revPeople(c, people) {
  const l = rank(people.filter((x) => x.dept === DEPT[c]), "rev"); if (!l.length) return "";
  const low = l.filter((x) => x.fc < minOf(x.id)).length;
  return `<section class="hn-card"><div class="hn-h"><h3>Nhân viên ${CHN[c]}</h3><span>${low ? `${low}/${l.length} bạn dưới min` : "Tất cả đạt min"}</span></div>
    ${l.map((x) => { const min = minOf(x.id), gap = Math.max(0, (x.t * min) / 100 - x.a), cls = x.fc >= min ? "ok" : x.fc >= min * 0.9 ? "warn" : "bad";
      return `<button type="button" class="hn-row hn-nav" data-insight="${esc(x.id)}"><span class="hn-t"><b>${esc(shortName(x.name))}</b>${meter(x.fc, min, cls)}<small>Đã ${tr(x.a)} / ${tr(x.t)}. ${gap ? `Cần ${tr(gap / x.left)}/ngày để về min ${pct(min)}` : `Đã đủ min ${pct(min)}`}</small></span><span class="hn-n"><b>${pct(x.fc)}</b><small>dự kiến</small></span></button>`; }).join("")}</section>`;
}
function conPeople(c, people) {
  const l = rank(people.filter((x) => x.dept === DEPT[c]), "con"); if (!l.length) return "";
  return `<section class="hn-card"><div class="hn-h"><h3>Nhân viên ${CHN[c]}</h3><span>Bấm tên để xem từng môn</span></div>
    ${l.map((x) => `<details class="hl-p" data-k="nv-${esc(x.id)}"><summary class="hn-row"><span class="hn-t"><b>${esc(shortName(x.name))}</b><small>${x.near ? `Gần nhất: ${esc(x.near.name)} ${pct(x.near.fc)}` : "Đủ hết các môn"}</small></span><span class="hn-n">${ratio(x.ok, x.total)}</span><i aria-hidden="true">›</i></summary>
      <ul>${x.items.map((m) => `<li class="${m.fc >= 100 ? "ok" : m.fc >= 70 ? "warn" : "bad"}"><span>${esc(m.name)}</span><b>${pct(m.fc)}</b></li>`).join("")}</ul></details>`).join("")}</section>`;
}
export const make = (sec) => ({
  async render(view) {
    const today = vnToday(); let dead = false, bi = null, people = [], err = "";
    view.innerHTML = `<div class="hn hl"><header class="hn-top"><div><h1>Sức khỏe</h1><p data-k="src">Đang đọc số BI…</p></div></header><div class="hl-body"><div class="hn-goal hn-skel"></div></div></div>`;
    const box = view.querySelector(".hl-body"), alive = () => !dead && box.isConnected;
    const paint = () => {
      if (!alive()) return;
      const goal = revGoal(), links = (l) => `<div class="hl-links">${l.map(([p, t]) => `<button type="button" class="hn-link" data-page="${p}">${t}</button>`).join("")}</div>`;
      view.querySelector('[data-k="src"]').textContent = bi?.through ? `Số BI tới hết ${dm(bi.through)}${bi.days?.left != null ? `, còn ${bi.days.left} ngày bán` : ""}` : err || "Chưa có số BI tháng này";
      const cols = (f) => `<div class="hn-2">${CHS.map((c) => `<div class="hl-col">${f(c)}</div>`).join("")}</div>`;
      repaintKeep(box, (err ? `<div class="banner bad"><div>${esc(err)}</div></div>` : "") + shell({
        rev: cols((c) => storeCard(c, bi || {}, goal) + revPeople(c, people)) + links([["minset", "Đặt mức min"], ["store", "Số BI đầy đủ, xem lại từng ngày"]]),
        con: cols((c) => conStore(c, bi || {}) + conPeople(c, people)) + links([["nvtrack", "Bảng nhân viên × môn"]]),
        rk: rankHtml(people),
      }));
      nav.painted();
    };
    const nav = bindNav(view, paint, sec);
    const load = async () => {
      const [b, p] = await Promise.allSettled([loadBi(today, Number(today.slice(8)) + 1), loadPeople()]); if (!alive()) return;
      if (b.status === "fulfilled") bi = b.value; if (p.status === "fulfilled") people = p.value;
      const bad = [b, p].find((x) => x.status === "rejected"); err = bad ? errMsg(bad.reason) : ""; paint();
    };
    const insight = async (e) => { const b = e.target.closest("[data-insight]"); if (b) (await import("../staff-insight.js")).openStaffInsight(b.dataset.insight); };
    view.addEventListener("click", insight);
    const off = onChange((w) => { if (w === "contest") load(); if (w === "settings") paint(); });
    await load();
    return () => { dead = true; off(); nav.stop(); view.removeEventListener("click", insight); };
  },
});
