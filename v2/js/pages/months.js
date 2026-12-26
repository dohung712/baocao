// D165 (26/12/2026, chủ quản yêu cầu) Doanh thu theo tháng: doanh thu quy đổi và target từng tháng của TGDĐ 933 và Topzone 10341, chỉ quản lý.
//   Số chỉ nằm ở Supabase (bảng month_revenue khoá hẳn, đọc / ghi qua month_rev_list / month_rev_save / month_rev_del, máy chủ tự chặn nhân viên). KHÔNG ghi số vào file này.
//   Màu cột theo D129: xanh từ đích, vàng từ 100%, đỏ dưới 100% target; tháng chưa hết thì nhạt màu, chưa xếp loại.
//   Tháng cũ có thể không có target (t = null): cột xám, không tính % đạt, không vào tổng target, vẫn so được với năm sau.
import { esc, fmt, vnToday, dm, addDays, monthLabel, shiftMonth, modal, confirmBox, toast } from "../ui.js";
import { rpc, errMsg, onChange } from "../store.js";
import { revGoal } from "../goal.js";
import { ALL, axis, at, forecast, grow, guess, nextMonth, nextTarget, parse, quarters, series, total, years } from "../lib-months.js";

const NAME = { TGD: "TGDĐ 933", AAR: "Topzone 10341", [ALL]: "Cả hai siêu thị" };
let YEAR = "", MODE = "each", SEL = "";   // năm đang xem · từng siêu thị / cộng cả hai · tháng đang chọn
const pc = (v) => (v === null ? "—" : `${Math.round(v)}%`), yo = (v) => (v === null ? "—" : `${Math.round(v) > 0 ? "+" : Math.round(v) < 0 ? "−" : ""}${Math.abs(Math.round(v))}%`), mil = (v) => (v === null ? "—" : fmt(v));
const zone = (x) => (x.a === null ? "" : x.to ? "p" : x.t === null ? "u" : x.pct >= revGoal() ? "g" : x.pct >= 100 ? "y" : "r");
const word = (x) => ({ g: "vượt trội", y: "đạt target", r: "chưa đạt", p: `mới tới ${dm(x.to)}` })[zone(x)];

function say(x) {
  if (x.t === null && x.a === null) return `<b>Tháng ${x.i + 1}</b> chưa có số.${x.prev === null ? "" : ` Năm trước bán ${mil(x.prev)} tr.`}`;
  if (x.a === null) return `<b>Tháng ${x.i + 1}</b> target ${mil(x.t)} tr, chưa có doanh thu.`;
  return `<b>Tháng ${x.i + 1}: ${mil(x.a)} tr</b>${x.t === null ? `${x.to ? ` (mới tới ${dm(x.to)})` : ""}, không có target` : `, đạt ${pc(x.pct)} target ${mil(x.t)} tr (${word(x)})`}.${x.prev === null ? "" : ` Năm trước ${mil(x.prev)} tr${x.yoy === null ? "" : `, ${yo(x.yoy)}`}.`}`;
}
const plain = (h) => esc(h.replace(/<[^>]+>/g, ""));
const grid = (ax) => ax.map((v) => `<span class="mt-g" style="bottom:${(v * 100) / ax[ax.length - 1]}%"><em>${fmt(v)}</em></span>`).join("");
const cols = (l, inner) => l.map((x) => `<button type="button" class="mt-c${x.m === SEL ? " on" : ""}" data-m="${x.m}" aria-pressed="${x.m === SEL}" aria-label="${plain(say(x))}">${inner(x)}<small>${x.i + 1}</small></button>`).join("");

function chartTarget(l) {
  const ax = axis(Math.max(...l.flatMap((x) => [x.t || 0, x.a || 0]))), h = (v) => ((v * 100) / ax[2]).toFixed(1);
  return `<div class="mt-ch"><div class="mt-pl">${grid(ax)}</div><div class="mt-cs">${cols(l, (x) => `<span class="mt-b" aria-hidden="true">${x.a === null ? "" : `<i class="${zone(x)}" style="height:${h(x.a)}%"></i>`}${x.t === null ? "" : `<u style="bottom:${h(x.t)}%"></u>`}</span>`)}</div></div>`;
}
function chartYear(l) {
  const ax = axis(Math.max(...l.flatMap((x) => [x.prev || 0, x.a || 0]))), X = (i) => (i + 0.5) * 10, Y = (v) => 100 - (v * 100) / ax[2];
  // tháng thiếu số thì đứt đường, không nối bừa
  const path = (f) => { let d = "", pen = false; for (const x of l) { const v = f(x); if (v === null) { pen = false; continue; } d += `${pen ? "L" : "M"}${X(x.i)} ${Y(v).toFixed(2)}`; pen = true; } return d; };
  const dot = (v, k) => (v === null ? "" : `<i class="${k}" style="bottom:${((v * 100) / ax[2]).toFixed(1)}%"></i>`);
  return `<div class="mt-ch ln"><div class="mt-pl">${grid(ax)}<svg viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true"><path class="o" d="${path((x) => x.prev)}"/><path class="n" d="${path((x) => (x.to ? null : x.a))}"/></svg></div><div class="mt-cs">${cols(l, (x) => `<span class="mt-b" aria-hidden="true">${dot(x.prev, "o")}${dot(x.a, x.to ? "n p" : "n")}</span>`)}</div></div>`;
}
const lg = (l) => `<p class="mt-lg">${l.map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join("")}</p>`;

// Mức tăng của tháng đang chọn: target đặt cạnh doanh thu
function growBox(rows, c, m) {
  const g = grow(rows, c, m), row = (t, a, b) => `<tr><th scope="row">${t}</th><td>${yo(a)}</td><td>${yo(b)}</td></tr>`;
  return `<table class="mt-gr"><thead><tr><th>Mức tăng tháng ${Number(m.slice(5))}</th><th>Target</th><th>Doanh thu</th></tr></thead><tbody>${row("So tháng trước", g.tm, g.am)}${row("So cùng kỳ", g.ty, g.ay)}</tbody></table>`;
}
// Dự kiến tháng đang chạy và ước target tháng sau: chỉ ở năm đang có target mới nhất
const about = (v) => fmt(Math.round(v / 100) * 100), WHY = { tet: "Tháng mua sắm trước Tết, target các lần trước đều cao hẳn", near: "Tháng quanh Tết, target hay lên xuống mạnh", norm: "Tính theo doanh thu cùng kỳ" };
function ahead(rows, c) {
  const run = rows.filter((r) => r.to && r.a !== null && r.m.startsWith(YEAR)).map((r) => r.m).sort().pop(), f = run ? forecast(rows, c, run) : null, nt = nextTarget(rows), g = nt && shiftMonth(nt, -1).startsWith(YEAR) ? guess(rows, c, nt) : null, box = (h, b, t) => `<div><p>${h}</p><b>${b}</b><small>${t}</small></div>`;
  if (!f && !g) return "";
  return `<div class="mt-ah">${f ? box(`Dự kiến hết tháng ${Number(run.slice(5))}`, `${mil(f.a)} tr`, `${f.pct === null ? "" : `${pc(f.pct)} target. `}${f.yoy === null ? "" : `${Math.round(f.yoy) ? `${yo(f.yoy)} so` : "Ngang"} cùng kỳ. `}Tính theo mức bán tới ${dm(f.to)}`) : ""}
    ${g ? box(`Ước target ${monthLabel(nt).toLowerCase()}`, `${about(g.lo)} – ${about(g.hi)} tr`, `Khoảng giữa ${about(g.mid)} tr. ${WHY[g.kind]}. ${g.err !== null ? `Đoán lại ${g.tests} tháng đã qua, lệch trung bình ${Math.round(g.err)}%.` : c === ALL ? "Cộng số ước của 2 siêu thị." : `Mới có ${g.n} tháng cùng loại để so.`}${g.weak ? " <strong>Chỉ để tham khảo.</strong>" : ""}`) : ""}</div>`;
}
// Tăng so cùng kỳ theo quý
function quarterBox(rows, c) {
  const l = quarters(rows, c, Number(YEAR)), h = l.filter((x) => x.yoy !== null); if (!h.length) return "";
  const z = h[h.length - 1], p = h[h.length - 2], d = p ? z.yoy - p.yoy : 0, note = !p || z.n < 3 || p.n < 3 || Math.abs(d) < 10 ? "" : `Đà tăng quý ${z.q} ${d < 0 ? "chậm lại" : "nhanh hơn"}: ${yo(p.yoy)} → ${yo(z.yoy)}.`;
  return `<h4>Doanh thu tăng so với cùng kỳ, theo quý</h4><div class="mt-q">${l.map((x) => `<div><small>Quý ${x.q}</small><b>${yo(x.yoy)}</b><small>${x.yoy === null ? "" : x.est ? "ước tính" : x.n < 3 ? `${x.n} tháng` : x.pct === null ? "" : `đạt ${pc(x.pct)}`}</small></div>`).join("")}</div>${note ? `<p class="mt-nt">${note}</p>` : ""}`;
}

function card(rows, c) {
  const y = Number(YEAR), l = series(rows, c, y), s = total(l), sel = l.find((x) => x.m === SEL) || l[0], old = l.some((x) => x.prev !== null), run = l.some((x) => x.a !== null && x.to), goal = Math.round(revGoal()), tg = l.some((x) => x.t !== null), no = l.some((x) => zone(x) === "u");
  const st = (v, t) => `<div><b>${v}</b><small>${t}</small></div>`;
  return `<section class="hn-card mt" data-c="${c}"><div class="hn-h"><h3>${NAME[c]}</h3><span>${s.n ? `${s.n} tháng đủ số của ${y}` : `Năm ${y} chưa có tháng nào đủ số`}</span></div>
    ${s.n ? `<div class="mt-k">${s.tn ? st(pc(s.pct), s.tn < s.n ? `đạt target, tính ${s.tn} tháng có target` : "đạt target") : ""}${st(`${mil(s.a)} tr`, s.tn === s.n ? `target ${mil(s.t)} tr` : `doanh thu ${s.n} tháng`)}${s.tn ? st(`${s.hit}/${s.tn}`, "tháng từ 100%") : ""}${s.yoy === null ? "" : st(yo(s.yoy), `so với ${y - 1}${s.yn < s.n ? `, ${s.yn} tháng` : ""}`)}</div>` : ""}
    ${ahead(rows, c)}
    <p class="mt-say" aria-live="polite">${say(sel)}</p>
    <h4>${tg ? "Doanh thu so với target (triệu)" : "Doanh thu từng tháng (triệu)"}</h4>${chartTarget(l)}
    ${lg([...(tg ? [["g", `Từ ${goal}%`], ["y", goal > 101 ? `100–${goal - 1}%` : "Từ 100%"], ["r", "Dưới 100%"]] : []), ...(no ? [["u", "Không có target"]] : []), ...(run ? [["p", "Chưa hết tháng"]] : []), ...(tg ? [["t", "Target"]] : [])])}
    ${old ? `<h4>Doanh thu ${y} so với ${y - 1} (triệu)</h4>${chartYear(l)}${lg([["n", y], ["o", y - 1]])}` : `<p class="hn-note">Chưa có số năm ${y - 1} để so.</p>`}
    <div class="mt-gb">${growBox(rows, c, sel.m)}</div>${quarterBox(rows, c)}
    <details class="hn-det" data-k="tb-${c}"><summary>Bảng số từng tháng</summary><table class="mt-tb"><thead><tr><th>Tháng</th><th>Target</th><th>Doanh thu</th><th>Đạt</th><th>So ${y - 1}</th></tr></thead><tbody>
      ${l.filter((x) => x.t !== null || x.a !== null).map((x) => `<tr><td><button type="button" class="hn-link" data-edit="${x.m}" aria-label="Sửa số tháng ${x.i + 1}">Tháng ${x.i + 1}</button></td><td>${mil(x.t)}</td><td>${mil(x.a)}${x.to ? `<small>tới ${dm(x.to)}</small>` : ""}</td><td><span class="mt-p ${zone(x)}">${pc(x.pct)}</span></td><td>${yo(x.yoy)}</td></tr>`).join("")}</tbody></table></details>
    <details class="hn-det" data-k="gr-${c}"><summary>Mức tăng từng tháng</summary><table class="mt-tb mt-g2"><thead><tr><th rowspan="2">Tháng</th><th colspan="2">Target tăng so</th><th colspan="2">Doanh thu tăng so</th></tr><tr><th>Tháng trước</th><th>Cùng kỳ</th><th>Tháng trước</th><th>Cùng kỳ</th></tr></thead><tbody>
      ${l.filter((x) => x.t !== null || x.a !== null).map((x) => { const g = grow(rows, c, x.m); return `<tr><td>${x.i + 1}</td><td>${yo(g.tm)}</td><td>${yo(g.ty)}</td><td>${yo(g.am)}</td><td>${yo(g.ay)}</td></tr>`; }).join("")}</tbody></table></details></section>`;
}

// Hộp nhập / sửa 1 tháng, cả 2 siêu thị cùng lúc
async function edit(rows, month) {
  const today = vnToday(), cur = today.slice(0, 7);
  const v = await modal(`<h3>Số tháng của 2 siêu thị</h3><form class="mt-f" novalidate>
    <label>Tháng<input type="month" name="m" min="2020-01" max="${shiftMonth(cur, 3)}" value="${month}" required></label>
    ${["TGD", "AAR"].map((s) => `<fieldset><legend>${NAME[s]}</legend><label>Target (triệu)<input name="${s}t" inputmode="decimal" autocomplete="off"></label><label>Doanh thu (triệu)<input name="${s}a" inputmode="decimal" autocomplete="off"></label></fieldset>`).join("")}
    <label data-to>Số tính tới hết ngày<input type="date" name="to"></label><p class="hn-note" data-hint></p><p class="mt-err" role="alert"></p>
    <div class="modal-actions"><button type="button" class="btn danger" data-del hidden>Xoá tháng</button><button type="button" class="btn" data-v="cancel">Huỷ</button><button type="submit" class="btn primary">Lưu</button></div><button type="button" data-v="ok" hidden></button><button type="button" data-v="del" hidden></button></form>`, {
    onOpen(body) {
      const f = body.querySelector("form"), g = (n) => f.elements[n], err = body.querySelector(".mt-err"), show = (n) => (n === null ? "" : String(n).replace(".", ","));
      let fresh = ""; const fill = () => {
        const m = g("m").value, l = { TGD: at(rows, "TGD", m), AAR: at(rows, "AAR", m) }; err.textContent = "";
        for (const s of ["TGD", "AAR"]) { g(s + "t").value = show(l[s]?.t ?? null); g(s + "a").value = show(l[s]?.a ?? null); g(s + "a").disabled = m > cur; }
        const end = m ? addDays(shiftMonth(m, 1) + "-01", -1) : "", to = l.TGD?.to || l.AAR?.to || "";
        // tháng đã qua: mặc định đủ tháng. Tháng này: tới hết hôm qua (ngày 1 thì hôm nay). Đang lưu dở thì giữ ngày cũ, sửa doanh thu mới đổi ngày
        body.querySelector("[data-to]").hidden = !m || m > cur; g("to").min = m ? m + "-01" : ""; g("to").max = m === cur ? today : end;
        fresh = m === cur ? (today.slice(8) === "01" ? today : addDays(today, -1)) : m && m < cur ? end : ""; g("to").value = to || fresh;
        body.querySelector("[data-hint]").textContent = m > cur ? "Tháng chưa tới: nhập target trước, doanh thu để sau." : m && m < cur && !to ? "Tháng cũ không có target thì để trống ô Target." : to ? `Số đang lưu mới tính tới ${dm(to)}. Sửa doanh thu thì ngày tự đổi, xem lại trước khi lưu.` : "";
        body.querySelector("[data-del]").hidden = !l.TGD && !l.AAR;
      };
      g("m").addEventListener("change", fill); fill();
      f.addEventListener("input", (e) => { if (/^(TGD|AAR)a$/.test(e.target.name)) g("to").value = fresh; });
      body.querySelector("[data-del]").onclick = () => body.querySelector('[data-v="del"]').click();
      f.addEventListener("submit", async (e) => {
        e.preventDefault(); const m = g("m").value, p = {}; let bad = m ? "" : "Chọn tháng cần nhập.";
        for (const s of ["TGD", "AAR"]) { const t = parse(g(s + "t").value), a = m > cur ? null : parse(g(s + "a").value);
          if (!bad && t === null && m < cur && a === null) { bad = `${NAME[s]}: tháng không có target thì phải nhập doanh thu.`; g(s + "a").focus(); } if (!bad && !(t > 0) && !(t === null && m < cur)) { bad = `${NAME[s]}: nhập target là số triệu, ví dụ 1.000.`; g(s + "t").focus(); } if (!bad && Number.isNaN(a)) { bad = `${NAME[s]}: doanh thu phải là số triệu, ví dụ 1.000.`; g(s + "a").focus(); }
          p[s] = { t, a }; }
        const to = g("to").value, has = p.TGD.a !== null || p.AAR.a !== null; if (!bad && has && m <= cur && !to) bad = "Chọn ngày số liệu tính tới.";
        err.textContent = bad; if (bad) return;
        const b = f.querySelector('[type="submit"]'); b.disabled = true; b.textContent = "Đang lưu…";
        try { await rpc("month_rev_save", { p_month: m, p_through: has ? to : null, p_rows: p }); if (f.isConnected) { SEL = m; YEAR = m.slice(0, 4); body.querySelector('[data-v="ok"]').click(); } }
        catch (x) { err.textContent = errMsg(x); b.disabled = false; b.textContent = "Lưu"; }
      });
      body.querySelector('[data-v="del"]').addEventListener("click", () => { month = g("m").value; });
    },
  });
  if (v === "ok") { toast("Đã lưu"); return true; }
  if (v === "del" && (await confirmBox(`Xoá số ${monthLabel(month).toLowerCase()}?`, "Xoá cả target và doanh thu của 2 siêu thị trong tháng này. Không khôi phục được, muốn có lại phải nhập lại.", "Xoá", true))) {
    try { await rpc("month_rev_del", { p_month: month }); toast("Đã xoá"); return true; } catch (x) { toast(errMsg(x), 4000); }
  }
  return false;
}

export async function render(view) {
  let rows = [], dead = false, err = "", ready = false;
  view.innerHTML = `<div class="hn hl"><header class="hn-top"><div><h1>Doanh thu theo tháng</h1><p>Doanh thu quy đổi, đơn vị triệu. Chỉ quản lý xem được</p></div><button type="button" class="btn primary" data-edit>Nhập số</button></header><div class="hl-body"><div class="hn-goal hn-skel"></div></div></div>`;
  const box = view.querySelector(".hl-body");
  const paint = () => {
    if (dead || !box.isConnected) return;
    const op = [...box.querySelectorAll("details[open]")].map((d) => d.dataset.k), ys = years(rows), cur = vnToday().slice(0, 7);
    if (err) { box.innerHTML = `<div class="banner bad"><div>${esc(err)}</div></div>`; return; }
    if (!ys.length) { box.innerHTML = `<section class="hn-card"><p class="hn-none">Chưa có số tháng nào. Bấm Nhập số để thêm tháng đầu tiên.</p></section>`; return; }
    if (!ys.includes(YEAR)) YEAR = ys.find((y) => y <= cur.slice(0, 4)) || ys[0];
    if (SEL.slice(0, 4) !== YEAR) SEL = rows.filter((r) => r.m.startsWith(YEAR) && r.a !== null).map((r) => r.m).sort().pop() || `${YEAR}-01`;
    const late = [...new Set(rows.filter((r) => r.m < cur && (r.a === null || r.to)).map((r) => r.m))].sort(), seg = (attr, on, l, label) => `<div class="hs-seg" role="group" aria-label="${label}">${l.map(([v, t]) => `<button type="button" ${attr}="${v}" aria-pressed="${v === on}">${t}</button>`).join("")}</div>`;
    box.innerHTML = `${late.length ? `<div class="hn-warn">${monthLabel(late[0])} chưa đủ số cả tháng. <button type="button" class="hn-link" data-edit="${late[0]}">Cập nhật</button></div>` : ""}
      <div class="hs-bar">${seg("data-y", YEAR, ys.map((y) => [y, y]), "Năm")}${seg("data-mode", MODE, [["each", "Từng siêu thị"], ["all", "Cộng cả hai"]], "Cách xem")}</div>
      <div class="${MODE === "each" ? "hn-2" : ""}">${(MODE === "each" ? ["TGD", "AAR"] : [ALL]).map((c) => card(rows, c)).join("")}</div>`;
    box.querySelectorAll("details").forEach((d) => { d.open = op.includes(d.dataset.k); });
  };
  const load = async () => { try { rows = (await rpc("month_rev_list", {})) || []; err = ""; ready = true; } catch (e) { if (!ready) err = errMsg(e); else toast(errMsg(e), 4000); } paint(); };
  // chọn tháng: chỉ đổi dòng chữ và cột đang chọn, không vẽ lại cả trang (giữ chỗ đang trỏ)
  const pick = (m) => { if (!m || m === SEL) return; SEL = m; box.querySelectorAll(".mt-c").forEach((b) => { const on = b.dataset.m === m; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    box.querySelectorAll(".mt[data-c]").forEach((k) => { k.querySelector(".mt-say").innerHTML = say(series(rows, k.dataset.c, Number(YEAR)).find((x) => x.m === m)); k.querySelector(".mt-gb").innerHTML = growBox(rows, k.dataset.c, m); }); };
  const click = async (e) => {
    const y = e.target.closest("[data-y]"), k = e.target.closest("[data-mode]"), c = e.target.closest(".mt-c"), d = e.target.closest("[data-edit]");
    if (y) { YEAR = y.dataset.y; paint(); box.querySelector(`[data-y="${YEAR}"]`)?.focus({ preventScroll: true }); }
    else if (k) { MODE = k.dataset.mode; paint(); box.querySelector(`[data-mode="${MODE}"]`)?.focus({ preventScroll: true }); }
    else if (c) pick(c.dataset.m);
    else if (d && ready && (await edit(rows, d.dataset.edit || nextMonth(rows, vnToday().slice(0, 7))))) await load();
  };
  const over = (e) => { if (e.pointerType === "mouse") pick(e.target.closest?.(".mt-c")?.dataset.m); };
  view.addEventListener("click", click); view.addEventListener("pointerover", over);
  const off = onChange((w) => { if (w === "wake") load(); if (w === "settings") paint(); });
  await load();
  return () => { dead = true; off(); view.removeEventListener("click", click); view.removeEventListener("pointerover", over); };
}
