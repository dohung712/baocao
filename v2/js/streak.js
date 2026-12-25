// D151 (24/12/2026, chủ quản chốt) Sức khỏe, phần "Theo dõi": chuỗi doanh thu và chuỗi từng môn thi đua của mỗi nhân viên (cách tính: streak-lib.js).
// D158 (25/12/2026, chủ quản): chọn 7 / 10 / 15 ngày / từ đầu tháng, 4 ô tổng quan so với kỳ trước, nhắc theo môn, theo dõi nhắc xong có ra số chưa.
//   Quản lý: xem cả 2 siêu thị, có nút Nhắc. NV: xem cả siêu thị như Xếp hạng, số của mình đứng đầu, không có nút Nhắc.
//   Bấm tên bạn (data-insight) mở trang của bạn đó, bấm tên môn (data-mon) mở trang của môn (item-sheet.js).
//   health.js tải file này sau (import) nên lỗi ở đây không ảnh hưởng các phần khác của trang.
import { esc, dm, shortName, toast, confirmBox, vnToday } from "./ui.js";
import { S, rpc, callFn, errMsg, isManager } from "./store.js";
import { minOf } from "./goal.js";
import { tr } from "./bi-brief.js";
import { streaks, byItem, brief, cmTxt, dryTxt, nudge, nudgeItem, after, itemKey, SPANS, DRY, FC_MAX, PCT_MAX } from "./streak-lib.js";

const KEEP = "thidua-v2-span";
let RAW = null, L = null, NUD = [], err = "", at = 0, busy = null, day = "", BY = "p", F = "", SPAN = 7;
try { const v = localStorage.getItem(KEEP); SPAN = SPANS.find(([k]) => String(k) === v)?.[0] ?? 7; } catch { /* máy chặn lưu */ }
const calc = () => { L = RAW ? streaks(RAW, minOf, SPAN) : null; };
// Số đổi 1–2 lần mỗi ngày: giữ 5 phút, lỗi thì 30 giây sau thử lại
export function load(force = false) {
  if (busy) return busy; const now = vnToday();
  if (!force && day === now && Date.now() - at < (err ? 3e4 : 3e5)) return null;
  return (busy = Promise.all([rpc("streak_board", {}), isManager() ? rpc("nudge_list", {}).catch(() => NUD) : []]).then(([r, n]) => { RAW = r || {}; NUD = n || []; calc(); err = ""; }).catch((e) => { err = errMsg(e); }).finally(() => { at = Date.now(); day = now; busy = null; }));
}
export const people = () => L || [], span = () => SPAN, loadErr = () => err;
export const spanTxt = () => (SPAN === "m" ? "từ đầu tháng" : `${SPAN} ngày`);
export function setSpan(v) { SPAN = SPANS.find(([k]) => String(k) === String(v))?.[0] ?? 7; try { localStorage.setItem(KEEP, SPAN); } catch { /* máy chặn lưu */ } calc(); }
// Tên môn ở mọi nơi (ảnh BI siêu thị, thẻ nhân viên) → cùng 1 khoá, theo bảng tên môn của BI
export const keyOf = (name) => itemKey(RAW?.alias?.[itemKey(name)] || name);

// ---------- nhắc ----------
const nudOf = (p, x) => NUD.filter((n) => String(n.s) === p.id && keyOf(n.i) === x.k).map((n) => n.d).sort().reverse();
export const asked = (p, x) => nudOf(p, x)[0] === vnToday();
export function nudTxt(p, x) {
  const l = nudOf(p, x); if (!l.length) return "";
  const k = after(x, l[0]); return `<span class="sk-nd ${k}">Nhắc ${l.length > 1 ? `${l.length} lần, gần nhất ` : ""}${dm(l[0])}: ${{ ok: "đã ra số", no: "vẫn chưa ra số", wait: "chờ số BI" }[k]}</span>`;
}
// Gửi cho 1 bạn. items = các môn; one = nhắc riêng 1 môn. Bạn chưa bật thông báo thì không tính là đã nhắc.
export async function remind(p, items, one = false) {
  const n = one ? nudgeItem(items[0]) : nudge(p); if (!n) return { ok: false, message: "Bạn này không có môn cần nhắc" };
  const r = await callFn("push", { mode: "send", ids: [p.id], title: n.title, body: n.body.slice(0, 250) + "\nHôm nay cố gắng ra số nhé", tag: one ? ("ql-mon-" + items[0].k.replace(/ /g, "-")).slice(0, 40) : "ql-remind", jobs: [] });
  if (r?.staff === 0 && !r.held) return { ok: false, message: `${shortName(p.name)} chưa bật thông báo trên điện thoại, nhắc trực tiếp giúp mình` };
  const names = items.map((x) => x.name), d = vnToday(); NUD = [...names.map((i) => ({ s: p.id, i, d })), ...NUD.filter((x) => !(String(x.s) === p.id && x.d === d && names.includes(x.i)))];
  try { await rpc("nudge_save", { p_staff: p.id, p_items: names }); } catch (e) { console.warn("Ghi lần nhắc:", e); return { ok: true, message: "Đã nhắc, nhưng chưa ghi lại được lần nhắc này" }; }
  return { ok: true, message: `Đã nhắc ${shortName(p.name)}` };
}
export async function remindMany(l, one = false) {   // l = [[bạn, các môn]]
  const miss = []; let ok = 0; for (const [p, xs] of l) try { (await remind(p, xs, one)).ok ? ok++ : miss.push(shortName(p.name)); } catch { miss.push(shortName(p.name)); }
  toast(`Đã nhắc ${ok}/${l.length} bạn${miss.length ? `. Chưa tới được: ${miss.join(", ")}, bạn nhắc trực tiếp giúp mình` : ""}`, miss.length ? 7000 : 3500); return ok;
}

// ---------- ô ngày ----------
const p0 = (v) => `${Math.round(v)}%`, one = (v) => String(Math.round(v * 10) / 10).replace(".", ","), wd = (d) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][new Date(d + "T00:00:00Z").getUTCDay()];
// Tới 7 ngày: ô nằm cùng hàng với tên · 8–15 ngày: ô xuống hàng dưới, đủ rộng để ghi số · hơn 15 ngày: chỉ tô màu
const size = (n) => (n > 15 ? " sk-w sk-x" : n > 7 ? " sk-w" : "");
const heads = (days) => `<span class="sk-c7 sk-hd" style="--n:${days.length}" aria-hidden="true">${days.map((d, i) => `<i>${days.length > 15 ? (i % 5 === 0 ? Number(d.slice(8)) : "") : `${wd(d)}<br>${Number(d.slice(8))}`}</i>`).join("")}</span>`;
const RT = { ok: "đạt", low: "chưa đạt", off: "OFF", na: "chưa có số" }, IT = { over: "vượt số", sold: "có số", zero: "không ra số", off: "OFF", na: "chưa rõ" };
const cells = (l, T, txt) => `<span class="sk-c7" style="--n:${l.length}" role="img" aria-label="${esc(l.map((c) => `${dm(c.d)} ${T[c.k]}`).join(", "))}">${l.map((c) => `<i class="${c.k}" title="${dm(c.d)}: ${T[c.k]}${c.g > 0 ? ` ${one(c.g / c.w)}` : ""}">${l.length > 15 ? "" : txt(c)}</i>`).join("")}</span>`;
const revTxt = (c) => (c.k === "off" ? "–" : c.k === "na" ? "?" : Math.round(c.g / c.w)), itTxt = (c) => (c.k === "off" ? "–" : c.k === "na" ? "?" : c.k === "zero" ? "" : Math.round((c.g / c.w) * 10) / 10 >= 10 ? Math.round(c.g / c.w) : one(c.g / c.w));
export const itemCells = (x) => cells(x.cells, IT, itTxt), dayHeads = heads, wide = size;
const seg = (attr, on, l, label) => `<div class="hs-seg" role="group" aria-label="${label}">${l.map(([v, t]) => `<button type="button" ${attr}="${v}" aria-pressed="${v === on}">${t}</button>`).join("")}</div>`;
export const spanSeg = () => seg("data-sks", SPAN, SPANS.map(([k, t]) => [k, k === "m" ? "Đầu tháng" : t]), "Số ngày theo dõi");
const lg = (l) => `<p class="sk-lg">${l.map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join("")}</p>`;
export const itemLegend = () => lg([["over", "Vượt số"], ["sold", "Có số"], ["zero", "Không ra số"], ["off", "OFF"], ["na", "Chưa rõ"]]);
const nmOf = (p, me) => `${esc(shortName(p.name))}${p.id === me ? " (bạn)" : ""}`;
const nmBtn = (p, me) => `<button type="button" class="sk-a" data-insight="${esc(p.id)}">${nmOf(p, me)}</button>`, itBtn = (n) => `<button type="button" class="sk-a" data-mon="${esc(n)}">${esc(brief(n))}</button>`;
const chips = (l, none) => (l.length ? `<span class="sk-ch">${l.slice(0, 3).map(([n, d]) => `<em>${esc(n)} <b>${d}</b></em>`).join("")}${l.length > 3 ? `<em class="mo">+${l.length - 3}</em>` : ""}</span>` : `<small>${none}</small>`);
// Bán được bao nhiêu % target trong kỳ, so với kỳ liền trước cùng số ngày
export const gainTxt = (x) => `${SPAN === "m" ? "từ đầu tháng" : `${SPAN} ngày`} được ${one(x.gain)}%${x.was === null ? "" : `, kỳ trước ${one(x.was)}%`}`;
// 1 dòng chi tiết: tên, các ô ngày, lũy kế + dự kiến + cam kết + kết quả sau khi nhắc
export const line = (title, x, p) => `<div class="sk-l${x.flag ? " bad" : ""}"><div class="sk-l1${size(x.cells.length)}"><b>${title}</b>${itemCells(x)}</div>
  <small>${x.dry >= DRY || x.flag ? `<strong>Trống ${dryTxt(x)}</strong>, ` : x.dry ? `Trống ${x.dry} ngày, ` : ""}lũy kế ${p0(x.pct)}, dự kiến ${p0(x.fc)}, ${gainTxt(x)}, ${cmTxt(x)}${x.need > 0 ? `. Cần ${one(x.need)}% mỗi ngày để đủ tháng` : ""}</small>${nudTxt(p, x)}</div>`;

// ---------- 4 ô tổng quan ----------
function summary(l, mgr) {
  const n = l.reduce((a, p) => ({ ok: a.ok + p.rev.ok, n: a.n + p.rev.n, po: a.po + (p.rev.pre?.ok || 0), pn: a.pn + (p.rev.pre?.n || 0) }), { ok: 0, n: 0, po: 0, pn: 0 }), r = n.n ? (n.ok * 100) / n.n : null, w = n.pn ? (n.po * 100) / n.pn : null;
  const warn = l.filter((p) => p.flags.length), top = byItem(l)[0], ids = new Set(l.map((p) => p.id)), from = l[0].days[0];
  const nd = NUD.filter((x) => x.d >= from && ids.has(String(x.s))).map((x) => { const p = l.find((q) => q.id === String(x.s)), it = p.items.find((y) => y.k === keyOf(x.i)); return it ? after(it, x.d) : null; }).filter(Boolean), done = nd.filter((k) => k === "ok").length, wait = nd.filter((k) => k === "wait").length;
  const box = (k, cap, big, sub, attr = "") => `<${attr ? `button type="button" ${attr}` : "div"} class="sk-t ${k}"><span>${cap}</span><b>${big}</b><small>${sub}</small></${attr ? "button" : "div"}>`;
  return `<div class="sk-ts">${box(r === null ? "" : r >= 60 ? "g" : r >= 40 ? "y" : "r", "Ngày công đạt min doanh thu", r === null ? "—" : p0(r), `${n.ok}/${n.n} ngày${w === null ? "" : `, kỳ trước ${p0(w)}`}`)}
    ${box(warn.length ? "r" : "g", `Bạn có môn trống từ ${DRY} ngày`, `${warn.length}/${l.length}`, warn.length ? `${warn.reduce((a, p) => a + p.flags.length, 0)} lượt môn cần đẩy` : "Mọi môn đều đang ra số")}
    ${top?.flags ? box("r", "Môn nhiều bạn trống nhất", esc(brief(top.name)), `${top.flags}/${top.rows.length} bạn trống, bấm xem`, `data-mon="${esc(top.name)}"`) : box("g", "Môn nhiều bạn trống nhất", "Không có", "")}
    ${mgr ? box(nd.length ? (done * 2 >= nd.length - wait ? "g" : "y") : "", "Nhắc xong đã ra số", nd.length ? `${done}/${nd.length}` : "—", nd.length ? `lượt nhắc${wait ? `, ${wait} lượt chờ số BI` : ""}` : "Chưa nhắc môn nào") : ""}</div>`;
}

function revCard(l, me) {
  const mins = [...new Map(l.filter((p) => p.rev.min).map((p) => [`${p.dept} ${tr(p.rev.min)}`, p])).values()], same = mins.length <= 2, sz = size(l[0].days.length);
  const row = (p) => { const r = p.rev, up = r.pre && r.n ? r.ok / r.n - r.pre.ok / r.pre.n : 0; return `<button type="button" class="sk-r${sz}${p.id === me ? " me" : ""}" data-insight="${esc(p.id)}"><span class="sk-n"><b>${nmOf(p, me)}</b><small>${same ? esc(p.dept) : r.min ? `min ${tr(r.min)}` : ""}${sz && r.n ? `, bán ${tr(r.sum)}` : ""}</small></span>${cells(r.cells, RT, revTxt)}<span class="sk-v"><b>${r.ok}/${r.n}${Math.abs(up) >= 0.1 ? `<em class="${up > 0 ? "up" : "dn"}" title="So với kỳ trước">${up > 0 ? "▲" : "▼"}</em>` : ""}</b><small class="${r.good ? "up" : "dn"}">${r.n ? `${r.good ? "đạt" : "hụt"} liền ${r.run}` : "chưa có số"}</small></span></button>`; };
  const s = [...l].sort((a, b) => Number(b.id === me) - Number(a.id === me) || b.rev.ok / (b.rev.n || 1) - a.rev.ok / (a.rev.n || 1) || b.rev.run * (b.rev.good ? 1 : -1) - a.rev.run * (a.rev.good ? 1 : -1));
  return `<section class="hn-card sk"><div class="hn-h"><h3>Doanh thu ${spanTxt()}</h3><span>Số ngày bán từ mức min trở lên</span></div>
    <div class="sk-r sk-h0${sz}"><span class="sk-n"></span>${heads(l[0].days)}<span class="sk-v"><small>Ngày đạt</small></span></div>${s.map(row).join("")}
    ${lg([["ok", "Đạt min"], ["low", "Chưa đạt"], ["off", "OFF"], ["na", "Chưa có số"]])}
    <p class="hn-note">Đơn vị triệu đồng.${same ? ` Min mỗi ngày: ${mins.map((p) => `${esc(p.dept)} ${tr(p.rev.min)}`).join(", ")}.` : ""}${l.some((p) => p.rev.pre) ? ` ▲ ▼ là tỷ lệ ngày đạt so với ${SPAN} ngày liền trước.` : ""}</p></section>`;
}
function conCard(l, me, mgr) {
  const own = [...l].sort((a, b) => Number(b.id === me) - Number(a.id === me)), warn = l.filter((p) => p.flags.length), rest = (p) => p.flags.filter((x) => !asked(p, x)), left = warn.filter((p) => rest(p).length), sz = size(l[0].days.length);
  const fold = (k, title, sub, ch, n, body, btn = "") => `<div class="sk-p${btn ? " has" : ""}"><details data-k="${esc(k)}"><summary><span class="hn-t"><b>${title}${sub ? ` <small>${sub}</small>` : ""}</b>${ch}</span>${btn ? "" : `<span class="sk-q${n ? " bad" : ""}">${n || ""}</span>`}<i aria-hidden="true">›</i></summary><div class="sk-b"><div class="sk-l1 sk-h0${sz}"><b></b>${heads(l[0].days)}</div>${body}</div></details>${btn}</div>`;
  const persons = () => own.map((p) => fold("sk-p" + p.id, nmBtn(p, me), esc(p.dept), chips(p.flags.map((x) => [brief(x.name), dryTxt(x)]), "Không có môn nào phải nhắc"), p.flags.length,
    `${p.items.map((x) => line(itBtn(x.name), x, p)).join("")}<p class="hn-note">Tháng này đã nhận cam kết sáng ${p.cmDays} ngày. Số BI tới hết ${dm(p.rev.through)}.</p>`,
    mgr && p.flags.length ? `<button type="button" class="btn small" data-skn="${esc(p.id)}" ${rest(p).length ? "" : "disabled"}>${rest(p).length ? "Nhắc" : "Đã nhắc"}</button>` : "")).join("");
  const items = () => byItem(l).map((g) => { const f = g.rows.filter((r) => r.x.flag), todo = f.filter((r) => !asked(r.p, r.x)).length;
    return fold("sk-i" + g.k, itBtn(g.name), `${g.rows.filter((r) => r.x.sold).length}/${g.rows.length} bạn có số`, chips(f.map((r) => [shortName(r.p.name), dryTxt(r.x)]), "Không bạn nào phải nhắc"), g.flags, g.rows.map((r) => line(nmBtn(r.p, me), r.x, r.p)).join(""),
      mgr && f.length ? `<button type="button" class="btn small" data-skm="${esc(g.k)}" ${todo ? "" : "disabled"}>${todo ? `Nhắc ${todo}` : "Đã nhắc"}</button>` : ""); }).join("");
  return `<section class="hn-card sk"><div class="hn-h"><h3>Thi đua ${spanTxt()}</h3><span>${warn.length ? `${warn.length} bạn có môn trống từ ${DRY} ngày` : "Không bạn nào phải nhắc"}</span></div>
    <div class="sk-bar">${seg("data-skb", BY, [["p", "Theo nhân viên"], ["i", "Theo môn"]], "Xem theo")}</div>${BY === "p" ? persons() : items()}
    ${mgr && left.length > 1 ? `<div class="hn-foot"><button type="button" class="hn-link" data-ska>Nhắc cả ${left.length} bạn</button></div>` : ""}
    ${itemLegend()}
    <p class="hn-note">Số trong ô là % target tháng bán được trong ngày. Tên môn kèm số ngày là môn đang trống từ ${DRY} ngày làm việc, dự kiến dưới ${FC_MAX}% và lũy kế dưới ${PCT_MAX}%.</p></section>`;
}
export function html({ mgr = false, me = null } = {}) {
  if (!L) return `<section class="hn-card"><p class="hn-none">${err ? `Chưa tải được phần theo dõi: ${esc(err)} <button type="button" class="hn-link" data-skr>Tải lại</button>` : "Đang tính số theo dõi…"}</p></section>`;
  const l = L.filter((p) => !F || p.dept === F);
  return `<div class="sk-top">${spanSeg()}${seg("data-skf", F, [["", "Cả 2"], ["TGDĐ", "TGDĐ"], ["Topzone", "Topzone"]], "Siêu thị")}</div>${l.length ? `${summary(l, mgr)}<div class="sk-2">${revCard(l, me)}${conCard(l, me, mgr)}</div>` : '<section class="hn-card"><p class="hn-none">Chưa có thẻ BI nhân viên nào.</p></section>'}`;
}
// Khối của 1 bạn, dùng trong trang đầy đủ của nhân viên (staff-full.js)
export function personHtml(id) {
  const p = L?.find((x) => x.id === String(id)); if (!p) return "";
  const r = p.rev, sz = size(p.days.length);
  return `<section class="hn-card sk nv-sk"><div class="hn-h"><h3>Theo dõi ${spanTxt()}</h3><span>${p.flags.length ? `${p.flags.length} môn trống từ ${DRY} ngày` : "Không môn nào trống lâu"}</span></div>${spanSeg()}
    <div class="sk-l1 sk-h0${sz}"><b></b>${heads(p.days)}</div>
    <div class="sk-l"><div class="sk-l1${sz}"><b>Doanh thu (tr)</b>${cells(r.cells, RT, revTxt)}</div><small>Đạt min ${r.ok}/${r.n} ngày${r.pre ? `, kỳ trước ${r.pre.ok}/${r.pre.n}` : ""}${r.min ? `. Min mỗi ngày ${tr(r.min)}` : ""}</small></div>
    ${p.items.map((x) => line(itBtn(x.name), x, p)).join("")}</section>`;
}

// true = đã xử lý cú bấm này. repaint = vẽ lại trang (giữ mục đang mở)
export function click(e, repaint, view) {
  const t = (s) => e.target.closest(s), back = (s) => { repaint(); view.querySelector(s)?.focus({ preventScroll: true }); };
  const s = t("[data-sks]"); if (s) { if (s.dataset.sks !== String(SPAN)) { setSpan(s.dataset.sks); back(`[data-sks="${SPAN}"]`); } return true; }
  const f = t("[data-skf]"); if (f) { if (f.dataset.skf !== F) { F = f.dataset.skf; back(`[data-skf="${F}"]`); } return true; }
  const b = t("[data-skb]"); if (b) { if (b.dataset.skb !== BY) { BY = b.dataset.skb; back(`[data-skb="${BY}"]`); } return true; }
  const r = t("[data-skr]"); if (r) { r.disabled = true; load(true)?.then(repaint); return true; }
  const n = t("[data-skn]"), m = t("[data-skm]"), a = t("[data-ska]"); if (!n && !m && !a) return false;
  if (S.me?.viewAs) { toast("Đang xem thử vai khác nên không gửi nhắc", 3500); return true; }
  const l = (L || []).filter((p) => !F || p.dept === F), rest = (p) => p.flags.filter((x) => !asked(p, x));
  if (n) {
    const p = l.find((x) => x.id === n.dataset.skn); if (!p) return true; n.disabled = true;
    remind(p, p.flags).then((x) => { toast(x.message, x.ok ? 3500 : 6000); repaint(); }).catch((x) => { n.disabled = false; toast(errMsg(x), 4500); }); return true;
  }
  (async () => {
    const g = m && byItem(l).find((x) => x.k === m.dataset.skm), who = m ? (g?.rows || []).filter((x) => x.x.flag && !asked(x.p, x.x)).map((x) => [x.p, [x.x]]) : l.filter((p) => rest(p).length).map((p) => [p, p.flags]); if (!who.length) return;
    if (!(await confirmBox(m ? `Nhắc môn ${brief(g.name)}?` : "Nhắc tất cả?", `Gửi thông báo cho ${who.length} bạn: ${esc(who.map(([p]) => shortName(p.name)).join(", "))}. Mỗi bạn nhận đúng số của mình.`, "Nhắc"))) return;
    (m || a).disabled = true; await remindMany(who, !!m); repaint();
  })();
  return true;
}
