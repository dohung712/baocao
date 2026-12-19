// D128 (19/12/2026, chủ quản chốt) Sức khỏe: gom Doanh thu, Thi đua, Xếp hạng vào 1 trang, mỗi phần có cả siêu thị và cá nhân.
//   1. Doanh thu   2. Xếp hạng Top / Bottom + bảng đủ mọi bạn (doanh thu · số môn dự kiến từ 100% / tổng số môn)   3. Thi đua từng môn
// D129 (19/12/2026, chủ quản duyệt mẫu) Màu số liệu: xanh Điện Máy Xanh = vượt trội (từ đích / min), vàng = trung bình (từ 100%), đỏ = cảnh báo (dưới 100%).
//   QL: file này tự vẽ. NV: pages/emp.js vẽ (số của mình trước), dùng chung các khối và thanh chọn phần ở đây.
import { esc, vnToday, addDays, dm, shortName } from "../ui.js";
import { rpc, errMsg, onChange, rankFilter, staffById } from "../store.js";
import { loadBi } from "../bi.js";
import { revGoal, minOf } from "../goal.js";
import { tr } from "../bi-brief.js";
import { CHN, pct, num, hm, storePlan, monRow, monOf, lateNote } from "../hn.js";
import { person, rank, split } from "../lib-health.js";

const CHS = ["TGD", "AAR"], DEPT = { TGD: "TGDĐ", AAR: "Topzone" };
const SECS = [["rev", "Doanh thu"], ["rk", "Xếp hạng"], ["con", "Thi đua"]];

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
  const rest = m.xa.length + m.chac.length, block = (t, s, l, k = "") => (l.length ? `<h4 class="hs-m ${k}">${t}<small>${s}</small></h4>${l.map(monRow).join("")}` : "");
  return `<section class="hn-card"><div class="hl-top"><div class="hn-t"><h3>${title}</h3>${conNote(m, y)}</div><div class="hn-n hl-n">${ratio(m.ok, m.total)}</div></div>
    ${block("Giữ trên 100%", "Số tối thiểu hôm nay để mai không rớt", m.giu, "g")}${block("Kéo lên 100%", "Dự kiến 70–99%, số cần bán mỗi ngày", m.keo, "y")}
    ${m.giu.length + m.keo.length ? "" : '<p class="hn-none">Không có môn nào sát mốc 100%.</p>'}
    ${rest ? `<details class="hn-det" data-k="st-${c}"><summary>Để sau: ${rest} môn</summary>${block("Còn xa", "Dự kiến dưới 70%", m.xa, "r")}${block("Chắc đạt", "Hôm nay không bán vẫn trên 100%", m.chac, "g")}</details>` : ""}</section>`;
}

// ---------- D129 màu + khối lớn ----------
export const zone = (v, goal) => (v === null || v === undefined ? "" : v >= goal ? "g" : v >= 100 ? "y" : "r");
const ZN = { g: "Vượt trội", y: "Trung bình", r: "Cảnh báo" };
export function storeHero(c, bi, goal) {
  const p = bi.rev?.[c], g = storePlan(p, goal);
  if (!g) return `<article class="hs-st"><div class="hs-sh"><b>${CHN[c]}</b></div><p class="hn-none">Chưa có ảnh Doanh thu tháng này.</p></article>`;
  const k = g.gap ? zone(p.fcPct, goal) : "g", top = goal * 1.22, w = (v) => Math.max(0, Math.min(100, (v * 100) / top)).toFixed(1), day = bi.day?.stores?.[c], sold = num(day?.dt_qd);
  return `<article class="hs-st ${k}"><div class="hs-sh"><b>${CHN[c]}</b><span>${g.gap ? ZN[k] || "" : "Đã về đích"}</span></div>
    <p class="hs-cap">Dự kiến cuối tháng</p><p class="hs-big">${p.fcPct === null ? "—" : `${Math.round(p.fcPct)}<small>%</small>`}</p>
    <div class="hs-goal" aria-hidden="true"><i style="width:${w(p.fcPct || 0)}%"></i><u style="left:${w(goal)}%"></u><em style="left:${w(goal)}%">Đích ${pct(goal)}</em></div>
    <div class="hs-need"><p>${g.gap ? `Hôm nay cần <b>${tr(g.need)}</b>` : `Vượt đích <b>${tr(p.actual - g.to)}</b>`}</p><p>${p.pace === null ? "" : `Đang bán ${tr(p.pace)}/ngày`}</p></div>
    ${sold !== null ? `<p class="hs-day">Hôm nay đã bán <b>${tr(sold)}</b>${day.at ? ` lúc ${hm(day.at)}` : ""}${g.need > sold ? `, còn ${tr(g.need - sold)}` : ", đủ số"}</p>` : ""}
    <p class="hs-day">Cả tháng đã bán ${tr(p.actual)} / đích ${tr(g.to)}</p></article>`;
}

// ---------- D129 Xếp hạng: bục Top, khung Bottom, bảng đủ mọi bạn ----------
let F = "", BY = "rev";   // lọc siêu thị ("" = cả 2) · xếp theo doanh thu / thi đua
const ini = (n) => shortName(n).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const needOf = (x) => Math.max(0, (x.t * minOf(x.id)) / 100 - x.a) / x.left;
const val = (x) => (BY === "rev" ? pct(x.fc) : `${x.ok}/${x.total}`);
const nm = (x, me) => `${esc(shortName(x.name))}${x.id === me ? " (bạn)" : ""}`;
function podium(l, me) {
  const col = (x) => `<li class="p${x.pos}"><span class="hs-av" aria-hidden="true">${esc(ini(x.name))}</span><b>${nm(x, me)}</b><small>${esc(x.dept)}</small><div class="hs-blk${BY === "rev" && zone(x.fc, minOf(x.id)) !== "g" ? " mid" : ""}">${val(x)}<small>Hạng ${x.pos}</small></div></li>`;
  return `<section class="hs-top"><h3>Top ${l.length} dẫn đầu</h3><ol class="n${l.length}">${l.map(col).join("")}</ol></section>`;
}
function bottom(l, me) {
  const tip = (x) => { if (BY !== "rev") return x.total - x.ok ? `Còn <b>${x.total - x.ok} môn</b> dưới 100%` : "Đủ hết các môn"; const n = needOf(x); return n ? `Cần <b>${tr(n)}</b> mỗi ngày` : "Đã đủ mức min"; };
  return `<section class="hs-bot"><h3>Bottom ${l.length} cần kèm</h3>${[...l].reverse().map((x) => `<div class="hs-br"><span class="hs-av" aria-hidden="true">${esc(ini(x.name))}</span><div><b>${nm(x, me)}</b> <small>${esc(x.dept)}</small><p>${tip(x)}</p></div><strong>${val(x)}</strong></div>`).join("")}</section>`;
}
function table(l, me) {
  const mins = [...new Set(l.map((x) => minOf(x.id)))], one = mins.length === 1 ? mins[0] : null, top = Math.max(140, Math.min(220, ...[Math.max(...l.map((x) => x.fc || 0))])), w = (v) => Math.max(0, Math.min(100, (v * 100) / top)).toFixed(1);
  const dots = (x) => `<span class="hs-dots" aria-hidden="true">${Array.from({ length: x.total }, (_, i) => `<i${i < x.ok ? ' class="on"' : ""}></i>`).join("")}</span>`;
  const row = (x) => { const k = BY === "rev" ? zone(x.fc, minOf(x.id)) : "", n = needOf(x), tag = me ? "div" : "button";
    return `<${tag} class="hs-row ${k}${x.id === me ? " me" : ""}"${me ? "" : ` type="button" data-insight="${esc(x.id)}"`}><span class="rk">${x.pos}</span><span class="nm"><b>${nm(x, me)}</b><small>${esc(x.dept)}</small></span>${BY === "rev"
      ? `<span class="ln" aria-hidden="true"><i style="width:${w(x.fc)}%"></i><u style="left:${w(minOf(x.id))}%"></u></span><span class="pc">${pct(x.fc)}</span><span class="nd">${n ? tr(n) : "Đã đạt"}</span><span class="md">${x.total ? `${dots(x)}${x.ok}/${x.total}` : "—"}</span>`
      : `<span class="nr">${x.near ? `${esc(x.near.name)} ${pct(x.near.fc)}` : "Đủ hết các môn"}</span><span class="dt">${dots(x)}</span><span class="pc">${x.ok}/${x.total}</span>`}</${tag}>`; };
  const body = BY === "rev" ? ["g", "y", "r"].map((k) => { const z = l.filter((x) => zone(x.fc, minOf(x.id)) === k); if (!z.length) return "";
    return `<h4 class="hs-z ${k}"><span>${ZN[k]}, ${k === "g" ? (one ? `từ ${pct(one)}` : "từ mức min") : k === "y" ? (one ? `100–${Math.ceil(one) - 1}%` : "từ 100% tới mức min") : "dưới 100%"}</span><span>${z.length} bạn</span></h4>${z.map(row).join("")}`; }).join("") : l.map(row).join("");
  const head = BY === "rev" ? '<span></span><span>Nhân viên</span><span class="ln0">Dự kiến cuối tháng</span><span class="r">Dự kiến</span><span class="r">Cần/ngày</span><span class="r md0">Môn đạt</span>' : '<span></span><span>Nhân viên</span><span class="nr0">Môn gần đạt nhất</span><span class="dt0"></span><span class="r">Môn đạt</span>';
  return `<div class="hs-th"><h3>Tất cả nhân viên</h3><span>${BY === "rev" ? `Vạch đậm: ${one ? `đích ${pct(one)}` : "mức min từng bạn"}` : "Số môn dự kiến từ 100%"}${me ? "" : ". Bấm tên xem chi tiết"}</span></div><section class="hs-tb ${BY}"><div class="hs-row hs-hd" aria-hidden="true">${head}</div>${body}</section>`;
}
export function rankHtml(people, me = null) {
  if (!people.length) return `<section class="hn-card"><p class="hn-none">Chưa có thẻ BI nhân viên tháng này nên chưa xếp hạng được.</p></section>`;
  const list = people.filter((x) => !F || x.dept === F), last = people.map((x) => x.through).sort(), old = last[0] !== last[last.length - 1], s = split(rank(list, BY)), all = [...s.top, ...s.mid, ...s.low];
  const seg = (attr, on, l, label) => `<div class="hs-seg" role="group" aria-label="${label}">${l.map(([v, t]) => `<button type="button" ${attr}="${v}" aria-pressed="${v === on}">${t}</button>`).join("")}</div>`;
  return `<div class="hs-bar">${seg("data-rb", BY, [["rev", "Doanh thu"], ["con", "Thi đua"]], "Xếp theo")}${seg("data-rk", F, [["", "Cả 2"], ["TGDĐ", "TGDĐ"], ["Topzone", "Topzone"]], "Siêu thị")}</div>
    ${!s.n ? '<section class="hn-card"><p class="hn-none">Chưa có số để xếp.</p></section>' : `${s.top.length ? `<div class="hs-two st">${podium(s.top, me)}${bottom(s.low, me)}</div>` : ""}${table(all, me)}`}
    <p class="hn-note">Số từ thẻ BI tới hết ${dm(last[last.length - 1])}${old ? `, có bạn mới tới ${dm(last[0])}` : ""}.</p>`;
}

// ---------- khung 3 phần + thanh chọn phần ----------
export const shell = ({ rev, rk, con }) => `<nav class="wk-seg hl-nav" aria-label="Chọn phần">${SECS.map(([k, l]) => `<button type="button" data-sec="${k}">${l}</button>`).join("")}</nav>
  ${[["rev", rev], ["rk", rk], ["con", con]].map(([k, h]) => `<section class="hl-sec" id="hl-${k}"><h2>${SECS.find(([x]) => x === k)[1]}</h2>${h}</section>`).join("")}`;

// Gắn 1 lần cho mỗi lần mở trang; gọi painted() sau mỗi lần vẽ. sec = phần cần nhảy tới (mở từ trang Hôm nay / địa chỉ cũ)
export function bindNav(view, repaint, sec = "") {
  let want = sec, lock = 0, cur = "rev";
  const head = () => document.querySelector("header.top")?.offsetHeight || 0, get = (k) => view.querySelector("#hl-" + k);
  const mark = (k) => { cur = k; view.querySelectorAll("[data-sec]").forEach((b) => { const on = b.dataset.sec === k; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); }); };
  const size = () => view.style.setProperty("--hl-top", head() + "px");
  const spy = () => {
    if (Date.now() < lock) return;
    const line = head() + 90, end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4 && window.scrollY > 0;
    mark(end ? "con" : SECS.map(([k]) => k).filter((k) => (get(k)?.getBoundingClientRect().top ?? 1e9) <= line).pop() || "rev");
  };
  const jump = (k, smooth) => { const el = get(k); if (!el) return; lock = Date.now() + 700; mark(k); el.scrollIntoView({ block: "start", behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" }); };
  const click = (e) => {
    const s = e.target.closest("[data-sec]"); if (s) return jump(s.dataset.sec, true);
    const f = e.target.closest("[data-rk]"); if (f && f.dataset.rk !== F) { F = f.dataset.rk; repaint(); view.querySelector(`[data-rk="${F}"]`)?.focus({ preventScroll: true }); }
    const y = e.target.closest("[data-rb]"); if (y && y.dataset.rb !== BY) { BY = y.dataset.rb; repaint(); view.querySelector(`[data-rb="${BY}"]`)?.focus({ preventScroll: true }); }
  };
  view.addEventListener("click", click); window.addEventListener("scroll", spy, { passive: true }); window.addEventListener("resize", size);
  return {
    painted() { size(); mark(cur); spy(); if (want && get(want)) { const k = want; want = ""; setTimeout(() => jump(k, false), 60); } },   // sau khi app.js đưa trang về đầu
    stop() { view.removeEventListener("click", click); window.removeEventListener("scroll", spy); window.removeEventListener("resize", size); view.style.removeProperty("--hl-top"); },
  };
}
// Vẽ lại mà giữ nguyên các mục đang mở
export function repaintKeep(box, html) {
  const op = new Map([...box.querySelectorAll("details[data-k]")].map((d) => [d.dataset.k, d.open]));
  box.innerHTML = html; box.querySelectorAll("details[data-k]").forEach((d) => { if (op.has(d.dataset.k)) d.open = op.get(d.dataset.k); });
}

// ---------- trang của quản lý ----------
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
        rev: `<div class="hs-two">${CHS.map((c) => storeHero(c, bi || {}, goal)).join("")}</div>` + links([["minset", "Đặt mức min"], ["store", "Số BI đầy đủ, xem lại từng ngày"]]),
        rk: rankHtml(people),
        con: cols((c) => conStore(c, bi || {}) + conPeople(c, people)) + links([["nvtrack", "Bảng nhân viên × môn"]]),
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
