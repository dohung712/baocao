// D166 ⚡ Tạo đợt phát: chọn theo khu hoặc theo tuyến, tool rải người sẵn, quản lý chạm để đổi → xem trước → tạo
import { esc, fmt, toast, modal, addDays, dmy, dm, dow, shortName } from "../ui.js";
import { rpc, visibleStaff, setting } from "../store.js";
import { buildArea, buildRoute, autoArea, autoRoute, isMarket, shares } from "../lib-flyer.js";
import { F, err, km, kmOf, nm, codeTag, areas, routes, owners, payText, mapModal } from "./fl-common.js";

const blank = () => ({ qty: "", start: addDays(F.today, 1), days: 3, hm: F.B.deadline_hm || "20:00", name: "", mode: F.H ? "area" : "route", staff: visibleStaff().map((s) => s.id), on: [], pick: {}, off: {}, auto: true, plan: null });
const M = () => (F.draft ||= blank());
// Kế hoạch → điền sẵn 1 đợt
export function fromBatch(g, month) { const start = g.from < F.today ? F.today : g.from; F.draft = { ...blank(), qty: g.qty, start, days: Math.max(1, Math.min(7, Math.round((Date.parse(g.to) - Date.parse(start)) / 864e5) + 1)), mode: "area", on: [...g.places], plan: { month, ids: g.rows.map((r) => r.id) } }; }

const units = () => [...areas(), ...routes().filter((r) => r.active && isMarket(r.name)).map((r) => ({ place: r.place, name: r.name, market: true, people: Math.max(1, r.people), qty: r.qty, roads: [] }))];
const roadsOn = (a) => a.roads.filter((r) => !(M().off[a.place] || []).includes(r.i));
function fill() {   // tool tự rải khi quản lý chưa sửa tay
  const m = M(); if (!m.auto) return;
  if (m.mode === "area") { const o = autoArea(m.staff, units().filter((u) => m.on.includes(u.place)).map((u) => ({ ...u, roads: roadsOn(u) })), owners()); m.pick = Object.fromEntries(o); }
  else { const a = autoRoute(Number(m.qty) || 0, m.staff, routes()); m.pick = a ? Object.fromEntries(a.picks.map((p) => [p.place, p.staff])) : {}; m.over = a?.over || 0; }
}
export function calc() {
  const m = M(), qty = Math.round(Number(m.qty) || 0);
  const r = m.mode === "area" ? buildArea(qty, units().filter((u) => m.on.includes(u.place)).map((u) => ({ ...u, roads: roadsOn(u), staff: m.pick[u.place] || [] })))
    : buildRoute(qty, routes().filter((x) => m.pick[x.place]?.length).map((x) => ({ place: x.place, name: x.name, qty: x.qty, staff: m.pick[x.place] })));
  if (m.mode === "route" && qty > 0 && m.auto && m.staff.length && !r.tasks.length) r.errors = [`Các tuyến đang bật không đủ cho ${fmt(qty)} tờ và ${m.staff.length} người. Bật thêm tuyến, bớt người hoặc giảm số tờ.`];
  const far = r.people.filter((p) => p.km / m.days > 5); if (far.length) r.warns.push(`${far.map((p) => `${nm(p.s)} ${km(p.km)}`).join(", ")}: đường đi dài cho đợt ${m.days} ngày. Nên bỏ bớt đường, thêm người hoặc thêm ngày.`);
  const used = new Set(r.people.map((p) => p.s)), idle = m.staff.filter((s) => !used.has(s)); if (r.people.length && idle.length) r.warns.push(`Chưa có phần: ${idle.map(nm).join(", ")}.`);
  return r;
}

export function makeCard(open) {
  const m = M();
  return `<details class="card" id="flMake" style="margin-bottom:14px" ${open ? "open" : ""}><summary><b>⚡ Tạo đợt phát tờ rơi</b> <span class="small muted">· chọn khu hoặc tuyến, chọn người, tool chia đều</span></summary>
    <form id="flGen" class="stack" style="margin-top:12px;gap:14px">
      <div class="fields">
        <label>Số tờ rơi cần phát *<input name="qty" type="number" inputmode="numeric" min="1" step="1" required placeholder="vd 1000" value="${esc(m.qty)}"></label>
        <label>Ngày bắt đầu<input name="start" type="date" value="${m.start}" min="${F.today}"></label>
        <label>Số ngày của đợt<select name="days">${[1, 2, 3, 4, 5, 6, 7].map((k) => `<option ${k === m.days ? "selected" : ""}>${k}</option>`).join("")}</select></label>
        <label>Giờ hạn (ngày cuối đợt)<input name="hm" type="time" value="${esc(m.hm)}"></label>
        <label class="grow">Tên đợt<input name="name" maxlength="80" value="${esc(m.name)}" placeholder="Đợt phát tờ rơi ${dm(m.start)}"></label>
      </div>
      <div class="fl-pick" style="max-width:420px">${[["area", "📍 Theo khu"], ["route", "🛣️ Theo tuyến"]].map(([k, t]) => `<button type="button" data-mode="${k}" class="${k === m.mode ? "on" : ""}" ${k === "area" && !F.H ? "disabled" : ""}>${t}</button>`).join("")}</div>
      <details ${m.plan ? "" : "open"}><summary class="small"><b>👥 Người phát đợt này:</b> <span id="flNp">${m.staff.length}</span>/${visibleStaff().length} người. Bỏ tick người không phát</summary>
        <div class="fl-chips" style="margin-top:8px">${visibleStaff().map((s) => `<label class="chip inline"><input type="checkbox" name="fl_st" value="${esc(s.id)}" ${m.staff.includes(s.id) ? "checked" : ""}> ${esc(shortName(s.name))}</label>`).join("")}</div></details>
      <div id="flPlan"></div>
      <p class="tiny muted" style="margin:0">Tạo xong: Telegram báo lịch vào nhóm trong khoảng 5 phút, nhân viên thấy nhắc khi mở app. Trước giờ hạn ${esc(String(setting("FLYER_REMIND_BEFORE_MIN", 120)))} phút nhắc người chưa nộp ảnh.</p>
    </form></details>`;
}
const areaRow = (u) => {
  const m = M(), on = m.on.includes(u.place), got = m.pick[u.place] || [], rs = roadsOn(u), own = owners()[u.name] || [], pay = payText(u.roads);
  return `<div class="fl-row ${on ? "on" : ""}" data-u="${esc(u.place)}"><label class="fl-h" style="flex-direction:row;color:var(--ink);font-size:15px;cursor:pointer"><input type="checkbox" data-on="${esc(u.place)}" ${on ? "checked" : ""}>${codeTag(u.place)}
      <span class="grow"><b>${esc(u.name)}</b><span class="fl-sub" style="display:block;font-weight:500">${u.market ? `Chợ · tới ${u.people} người đi chung` : `${u.roads.length} đường · ${km(kmOf(u.roads))}${pay ? ` · lương ngày ${pay}` : ""}${own.length ? ` · phụ trách ${esc(own.map(nm).join(", "))}` : ""}`}</span></span></label>
    ${on ? `<div class="fl-sub">Chạm tên để thêm hoặc bớt người${u.market ? "" : ", mỗi người 1 đoạn đường riêng"}:</div>
      <div class="fl-chips">${m.staff.map((s) => `<button type="button" class="chip ${got.includes(s) ? "on" : ""}" aria-pressed="${got.includes(s)}" data-who="${esc(s)}">${esc(nm(s))}</button>`).join("")}</div>
      ${u.market ? "" : `<div class="fl-act"><button type="button" class="btn small ghost" data-map>🗺️ Bản đồ chia</button><button type="button" class="btn small ghost" data-roads>🛣️ Chọn đường (${rs.length}/${u.roads.length})</button></div>`}` : ""}</div>`;
};
const routeBox = () => {
  const m = M(), R = routes().filter((r) => r.active), S = shares(Math.max(0, Math.round(Number(m.qty) || 0)), m.staff.length ? m.staff : [""]);
  return `<div class="fl-list">${m.staff.map((s) => { const mine = R.filter((r) => m.pick[r.place]?.includes(s));
    return `<div class="fl-row ${mine.length ? "on" : ""}" data-s="${esc(s)}"><div class="fl-h"><b class="grow">${esc(nm(s))}</b><span class="small muted">${fmt(S.get(s) || 0)} tờ</span></div>
      <div class="fl-chips">${mine.map((r) => `<button type="button" class="chip on" data-del="${r.place}" aria-label="Bỏ ${esc(r.name)}">${esc(r.name)} ✕</button>`).join("") || '<span class="fl-sub">Chưa có tuyến</span>'}</div>
      <select data-add aria-label="Thêm tuyến cho ${esc(nm(s))}"><option value="">➕ Thêm tuyến…</option>${R.filter((r) => !mine.includes(r) && (isMarket(r.name) ? (m.pick[r.place] || []).length < 4 : true)).map((r) => { const o = m.pick[r.place] || []; return `<option value="${r.place}">${esc(r.name)} · ${r.qty} tờ${o.length ? ` (${isMarket(r.name) ? "đi chung" : "đổi từ"} ${esc(o.map(nm).join(", "))})` : ""}</option>`; }).join("")}</select></div>`; }).join("")}</div>`;
};
export function paint(host) {
  const box = host.querySelector("#flPlan"), m = M(); if (!box) return;
  const y = box.querySelector(".fl-sum") ? scrollY : null; fill(); const r = calc(), each = r.people.map((p) => p.q), lo = Math.min(...each), hi = Math.max(...each), U = units();
  box.innerHTML = `<div class="fl-act" style="margin-bottom:10px"><b class="grow">${m.mode === "area" ? "📍 Chọn khu và người" : "🛣️ Tuyến của từng người"}</b>${m.auto ? '<span class="pill info">Tool đang rải người</span>' : '<button type="button" class="btn small" data-auto>🪄 Tool rải lại</button>'}</div>
    ${m.mode === "area" ? `<div class="fl-list">${U.filter((u) => !u.market).map(areaRow).join("")}</div><details ${U.some((u) => u.market && m.on.includes(u.place)) ? "open" : ""} style="margin-top:10px"><summary><b>Thêm chợ vào đợt này</b></summary><div class="fl-list" style="margin-top:8px">${U.filter((u) => u.market).map(areaRow).join("")}</div></details>` : routeBox()}
    <div class="fl-sum" style="margin-top:12px">${r.errors.length ? r.errors.slice(0, 3).map((e) => `<div class="fl-err">${esc(e)}</div>`).join("") : `<div><b>${r.people.length} người, mỗi người ${lo === hi ? lo : `${lo}–${hi}`} tờ</b> <span class="small muted">${m.mode === "area" ? `· xa nhất ${km(Math.max(...r.people.map((p) => p.km)))} ` : ""}· ${r.tasks.length} ${m.mode === "area" ? "phần" : "tuyến"} · hạn chung ${dow(addDays(m.start, m.days - 1))} ${dm(addDays(m.start, m.days - 1))} ${esc(m.hm)}</span></div>${r.warns.slice(0, 2).map((w) => `<div class="fl-warn">${esc(w)}</div>`).join("")}${m.mode === "route" && m.auto && m.over ? `<div class="fl-warn">Không đủ tuyến, nên một số tuyến phát vượt ${m.over}% mức danh mục.</div>` : ""}`}
      <button class="btn primary block" type="submit" ${r.errors.length ? "disabled" : ""}>👀 Xem trước cách chia</button></div>`;
  const np = host.querySelector("#flNp"); if (np) np.textContent = m.staff.length;
  if (y !== null) scrollTo(scrollX, y);
}
export function bindMake(host, done) {
  const f = host.querySelector("#flGen"); if (!f) return; const m = M(), draw = () => paint(host); draw();
  f.addEventListener("submit", (e) => { e.preventDefault(); preview(f, done); });
  f.addEventListener("input", (e) => { const n = e.target.name; if (["start", "hm", "name"].includes(n)) m[n] = e.target.value || (n === "start" ? F.today : ""); if (n === "qty") { m.qty = e.target.value; draw(); } });
  f.addEventListener("change", (e) => {
    const t = e.target;
    if (t.name === "days") m.days = Number(t.value);
    if (t.name === "fl_st") { m.staff = [...f.querySelectorAll("[name=fl_st]:checked")].map((x) => x.value); for (const k of Object.keys(m.pick)) m.pick[k] = m.pick[k].filter((s) => m.staff.includes(s)); }
    if (t.dataset.on) { m.on = t.checked ? [...m.on, t.dataset.on] : m.on.filter((x) => x !== t.dataset.on); if (!t.checked) delete m.pick[t.dataset.on]; }
    if (t.dataset.add !== undefined && t.value) { const s = t.closest("[data-s]").dataset.s, r = routes().find((x) => x.place === t.value); m.auto = false; m.pick[r.place] = isMarket(r.name) ? [...(m.pick[r.place] || []), s] : [s]; }
    if (t.name !== "qty") draw();
  });
  f.addEventListener("click", (e) => {
    const b = e.target.closest("button[type=button]"); if (!b) return; const d = b.dataset, u = b.closest("[data-u]")?.dataset.u, U = u && units().find((x) => x.place === u);
    if (d.mode) { m.mode = d.mode; m.auto = true; m.pick = {}; f.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x === b)); return draw(); }
    if (d.auto !== undefined) { m.auto = true; return draw(); }
    if (d.who) { const l = m.pick[u] || []; m.auto = false; m.pick[u] = l.includes(d.who) ? l.filter((x) => x !== d.who) : [...l, d.who]; return draw(); }
    if (d.del) { const s = b.closest("[data-s]").dataset.s; m.auto = false; m.pick[d.del] = m.pick[d.del].filter((x) => x !== s); return draw(); }
    if (d.map !== undefined) { const T = calc().tasks.filter((t) => t.place === u); return mapModal(U.name, T.length ? T.map((t) => ({ label: `${nm(t.assigns[0].s)} · ${t.q} tờ`, roads: t.roadList })) : [{ label: U.name, roads: roadsOn(U) }], "Số trên bản đồ là thứ tự đi. Chạm tên đường để mở chỉ đường."); }
    if (d.roads !== undefined) return pickRoads(U).then(draw);
  });
}
async function pickRoads(u) {
  const m = M(), off = new Set(m.off[u.place] || []); let v = null;
  const ok = await modal(`<h3>🛣️ ${esc(u.name)}</h3><p class="small muted">Bỏ tick đường không phát đợt này.</p><div class="fl-act" style="margin-bottom:8px"><button type="button" class="btn small" data-all="1">Chọn hết</button><button type="button" class="btn small" data-all="">Bỏ hết</button></div>
    <div class="fl-f" style="gap:10px">${u.roads.map((r) => `<label class="inline"><input type="checkbox" value="${r.i}" ${off.has(r.i) ? "" : "checked"}> <span>${esc(r.n)}</span></label>`).join("")}</div>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="ok">Xong</button></div>`, { onOpen: (b) => { b.querySelectorAll("[data-all]").forEach((x) => { x.onclick = () => b.querySelectorAll("input").forEach((i) => { i.checked = !!x.dataset.all; }); }); b.querySelector("[data-v=ok]").addEventListener("click", () => { v = [...b.querySelectorAll("input:not(:checked)")].map((i) => Number(i.value)); }, true); } });
  if (ok === "ok" && v) m.off[u.place] = v;
}
async function preview(f, done) {
  const m = M(), r = calc(); if (r.errors.length) return toast(r.errors[0], 4500);
  if (!f.reportValidity()) return; const end = addDays(m.start, m.days - 1), name = m.name.trim() || `Đợt phát tờ rơi ${dm(m.start)}`;
  const what = (t, p) => { const a = t.assigns.find((x) => x.s === p.s), o = t.assigns.filter((x) => x.s !== p.s); return `${esc(t.name)}${t.of > 1 ? ` · phần ${t.part}/${t.of}` : ""}${t.roadList ? ` · ${t.roadList.length} đường, ${km(kmOf(t.roadList))}` : ""} (${a.q} tờ)${o.length ? ` <span class="muted">👥 đi chung ${o.map((x) => esc(nm(x.s))).join(", ")}</span>` : ""}`; };
  const ok = await modal(`<h3>👀 Xem trước · ${esc(name)}</h3>
    <p class="small">${fmt(m.qty)} tờ · <b>${r.people.length} người</b> · phát từ <b>${dow(m.start)} ${dm(m.start)}</b> tới hạn chung <b>${dow(end)} ${dmy(end)} ${esc(m.hm)}</b></p>
    ${r.warns.map((w) => `<div class="fl-warn">${esc(w)}</div>`).join("")}
    <div class="tbl-wrap" style="margin-top:8px"><table class="nosort"><thead><tr><th>Nhân sự</th><th class="num">Số tờ</th><th>Phần việc</th></tr></thead><tbody>
      ${r.people.map((p) => `<tr><td>${esc(nm(p.s))}</td><td class="num"><b>${p.q}</b></td><td class="small">${p.tasks.map((t) => what(t, p)).join("<br>")}</td></tr>`).join("")}</tbody></table></div>
    <p class="tiny muted">Chưa lưu gì. Bấm Huỷ để sửa tiếp.</p>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="go">✅ Tạo đợt</button></div>`);
  if (ok !== "go") return;
  const btn = f.querySelector("[type=submit]"); btn.disabled = true;
  try {
    const x = await rpc("flyer_campaign_save", { p: { name, mode: m.mode, start: m.start, days: m.days, hm: m.hm, total: Math.round(Number(m.qty)), tasks: r.tasks.map((t) => ({ place: t.place, roads: (t.roadList || []).map((q) => q.i), assigns: t.assigns })) } });
    if (m.plan) { const p = F.H.plans.find((q) => q.month === m.plan.month); if (p) await rpc("flyer_plan_save", { p_month: p.month, p_total: p.total, p_rows: p.rows.map((q) => (m.plan.ids.includes(q.id) ? { ...q, camp: x.campaign_id } : q)) }).catch(err); }
    F.draft = null; toast("✅ " + x.message, 6500); done(x.campaign_id);
  } catch (e) { err(e); btn.disabled = false; }
}
