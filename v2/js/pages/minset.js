// D125 (19/12/2026) Nhân viên → Mức min: QL đặt mức tối thiểu (% target BI) cho từng NV, từng tháng.
// Ô để trống = theo mức chung của tháng; tháng chưa đặt gì = đích doanh thu của tháng đó (D177). Lưu ở cài đặt STAFF_MIN = { "2026-12": { all: 115, "<mã NV>": 120 } }.
import { esc, vnToday, shortName, toast } from "../ui.js";
import { sb, S, errMsg, isOwner, loadSettings, setting, visibleStaff } from "../store.js";
import { loadBi } from "../bi.js";
import { goalCfg } from "../goal.js";
import { dayGoal } from "../week-lib.js";
import { staffGaps } from "./qlhome.js";
import { tr } from "../bi-brief.js";

const LO = 50, HI = 300, DEPTS = ["TGDĐ", "Topzone"];
const nextYm = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
const label = (ym) => `Tháng ${Number(ym.slice(5))}/${ym.slice(0, 4)}`;
// "" = để trống · null = sai khoảng · số = hợp lệ
export const readPct = (v) => { const s = String(v ?? "").trim().replace(",", "."); if (!s) return ""; const n = Number(s); return Number.isFinite(n) && n >= LO && n <= HI ? n : null; };

export async function render(view) {
  const today = vnToday(), cur = today.slice(0, 7), months = [cur, nextYm(cur)], can = isOwner();
  let ym = cur, bi = null, dead = false;
  try { bi = await loadBi(today, Number(today.slice(8)) + 1); } catch (e) { toast(errMsg(e), 4500); }
  if (dead || !view.isConnected) return;

  const def = () => goalCfg(ym).rev;
  const saved = () => (setting("STAFF_MIN", {}) || {})[ym] || {};
  function rows() {
    const gaps = new Map(ym === cur ? staffGaps(bi, ym).map((x) => [String(x.id), x]) : []);
    return visibleStaff().filter((s) => DEPTS.includes(s.dept) || gaps.has(String(s.id))).map((s) => ({ s, g: gaps.get(String(s.id)) || null }))
      .sort((a, b) => DEPTS.indexOf(a.s.dept) - DEPTS.indexOf(b.s.dept) || String(a.s.name).localeCompare(String(b.s.name), "vi"));
  }
  const needTxt = (g, min) => { return g ? `${tr(dayGoal({ a: g.actual, t: g.target, el: g.el, tot: g.tot }, min).need)}/ngày` : ""; };

  function draw() {
    const own = saved(), list = rows();
    view.innerHTML = `<form class="hn" novalidate><section class="hn-card">
      <div class="hn-h"><h2>Mức min của nhân viên</h2></div>
      <div class="wk-seg hn-seg">${months.map((m) => `<button type="button" data-ym="${m}" class="${m === ym ? "on" : ""}">${label(m)}</button>`).join("")}</div>
      <div class="hn-row hn-set"><div class="hn-t"><b>Mức chung</b><small>Dùng cho người để trống. Chưa đặt thì theo đích siêu thị ${def()}%</small></div>
        <span class="hn-in"><input name="all" type="number" inputmode="numeric" min="${LO}" max="${HI}" step="1" value="${own.all ?? ""}" placeholder="${def()}" ${can ? "" : "disabled"} aria-label="Mức min chung"><i>%</i></span></div></section>
      ${DEPTS.map((d) => { const l = list.filter((x) => x.s.dept === d || (d === DEPTS[0] && !DEPTS.includes(x.s.dept))); return l.length ? `<section class="hn-card"><div class="hn-h"><h3>${d}</h3><span>${l.length} bạn</span></div>${l.map(({ s, g }) => `<div class="hn-row hn-set" data-id="${esc(s.id)}"><div class="hn-t"><b>${esc(shortName(s.name))}</b><small>${g ? `Target ${tr(g.target)}, dự kiến ${Math.round(g.fc)}%` : ym === cur ? "Chưa có thẻ BI tháng này" : "Tính khi có target tháng mới"}</small></div>
        <span class="hn-n"><b data-need></b></span><span class="hn-in"><input name="${esc(s.id)}" type="number" inputmode="numeric" min="${LO}" max="${HI}" step="1" value="${own[s.id] ?? ""}" ${can ? "" : "disabled"} aria-label="Mức min của ${esc(s.name)}"><i>%</i></span></div>`).join("")}</section>` : ""; }).join("")}
      ${can ? `<button type="submit" class="btn primary block">Lưu ${label(ym).toLowerCase()}</button>` : '<p class="hn-none">Chỉ chủ quản đổi được mức min.</p>'}</form>`;
    recalc();
  }
  // gõ tới đâu số cần bán mỗi ngày đổi tới đó
  function recalc() {
    const f = view.querySelector("form"), all = readPct(f.elements.all.value), base = all || def(), by = new Map(rows().map((x) => [String(x.s.id), x.g]));
    for (const r of f.querySelectorAll("[data-id]")) {
      const inp = r.querySelector("input"), v = readPct(inp.value);
      inp.placeholder = base; inp.setAttribute("aria-invalid", v === null);
      r.querySelector("[data-need]").textContent = needTxt(by.get(r.dataset.id), v || base);
    }
    f.elements.all.setAttribute("aria-invalid", all === null);
  }
  async function save(f) {
    const out = {};
    for (const inp of f.querySelectorAll("input")) {
      const v = readPct(inp.value);
      if (v === null) { inp.focus(); toast(`Mức min phải từ ${LO} đến ${HI}%`, 4000); return; }
      if (v !== "") out[inp.name] = v;
    }
    await loadSettings();   // lấy bản mới nhất để không đè tháng khác
    const value = { ...(setting("STAFF_MIN", {}) || {}), [ym]: out };
    const { error } = await sb.from("settings").upsert({ key: "STAFF_MIN", value, updated_by: S.me.email, updated_at: new Date().toISOString() });
    if (error) throw error;
    await loadSettings(); toast(`Đã lưu mức min ${label(ym).toLowerCase()}`); draw();
  }
  view.oninput = (e) => { if (e.target.matches("input")) recalc(); };
  view.onclick = (e) => { const b = e.target.closest("[data-ym]"); if (b && b.dataset.ym !== ym) { ym = b.dataset.ym; draw(); } };
  view.onsubmit = async (e) => {
    e.preventDefault(); const b = e.target.querySelector("[type=submit]"); if (!b || b.disabled) return;
    b.disabled = true; try { await save(e.target); } catch (x) { toast(errMsg(x), 4500); } b.disabled = false;
  };
  draw();
  return () => { dead = true; view.oninput = view.onclick = view.onsubmit = null; };
}
