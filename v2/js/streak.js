// D151 (24/12/2026, chủ quản chốt) Sức khỏe, phần "7 ngày": chuỗi doanh thu và chuỗi từng môn thi đua của mỗi nhân viên (cách tính: streak-lib.js).
//   Quản lý: xem cả 2 siêu thị, bấm Nhắc là bạn đó nhận thông báo kèm tên môn, số ngày trống, số lần cam kết. NV: xem cả siêu thị như Xếp hạng, số của mình đứng đầu, không có nút Nhắc.
//   health.js tải file này sau (import) nên lỗi ở đây không ảnh hưởng các phần khác của trang.
import { esc, dm, shortName, toast, confirmBox } from "./ui.js";
import { S, rpc, callFn, errMsg } from "./store.js";
import { minOf } from "./goal.js";
import { tr } from "./bi-brief.js";
import { streaks, byItem, brief, cmTxt, dryTxt, nudge, DRY, FC_MAX, PCT_MAX } from "./streak-lib.js";

let L = null, err = "", at = 0, busy = null, day = "", BY = "p", F = ""; const sent = new Set();
// Số đổi 1–2 lần mỗi ngày: giữ 5 phút, lỗi thì 30 giây sau thử lại
export function load(force = false) {
  if (busy) return busy; const now = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  if (day !== now) sent.clear();
  if (!force && day === now && Date.now() - at < (err ? 3e4 : 3e5)) return null;
  return (busy = rpc("streak_board", {}).then((r) => { L = streaks(r || {}, minOf); err = ""; }).catch((e) => { err = errMsg(e); }).finally(() => { at = Date.now(); day = now; busy = null; }));
}

const p0 = (v) => `${Math.round(v)}%`, wd = (d) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][new Date(d + "T00:00:00Z").getUTCDay()];
const heads = (days) => `<span class="sk-c7 sk-hd" aria-hidden="true">${days.map((d) => `<i>${wd(d)}<br>${Number(d.slice(8))}</i>`).join("")}</span>`;
const RT = { ok: "đạt", low: "chưa đạt", off: "OFF", na: "chưa có số" }, IT = { over: "vượt số", sold: "có số", zero: "không ra số", off: "OFF", na: "chưa rõ" };
const cells = (l, T, txt) => `<span class="sk-c7" role="img" aria-label="${esc(l.map((c) => `${dm(c.d)} ${T[c.k]}`).join(", "))}">${l.map((c) => `<i class="${c.k}" title="${dm(c.d)}: ${T[c.k]}">${txt(c)}</i>`).join("")}</span>`;
const revTxt = (c) => (c.k === "off" ? "–" : c.k === "na" ? "?" : Math.round(c.g / c.w)), itTxt = (c) => (c.k === "off" ? "–" : c.k === "na" ? "?" : c.k === "zero" ? "" : Math.round((c.g / c.w) * 10) / 10 >= 10 ? Math.round(c.g / c.w) : String(Math.round((c.g / c.w) * 10) / 10).replace(".", ","));
const seg = (attr, on, l, label) => `<div class="hs-seg" role="group" aria-label="${label}">${l.map(([v, t]) => `<button type="button" ${attr}="${v}" aria-pressed="${v === on}">${t}</button>`).join("")}</div>`;
const lg = (l) => `<p class="sk-lg">${l.map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join("")}</p>`;
const nmOf = (p, me) => `${esc(shortName(p.name))}${p.id === me ? " (bạn)" : ""}`;
const chips = (l, none) => (l.length ? `<span class="sk-ch">${l.slice(0, 3).map(([n, d]) => `<em>${esc(n)} <b>${d}</b></em>`).join("")}${l.length > 3 ? `<em class="mo">+${l.length - 3}</em>` : ""}</span>` : `<small>${none}</small>`);
// 1 dòng chi tiết: tên, 7 ô, lũy kế + dự kiến + cam kết
const line = (title, x) => `<div class="sk-l${x.flag ? " bad" : ""}"><div class="sk-l1"><b>${title}</b>${cells(x.cells, IT, itTxt)}</div>
  <small>${x.dry >= DRY || x.flag ? `<strong>Trống ${dryTxt(x)}</strong>, ` : x.dry ? `Trống ${x.dry} ngày, ` : ""}lũy kế ${p0(x.pct)}, dự kiến ${p0(x.fc)}, ${cmTxt(x)}</small></div>`;

function revCard(l, me) {
  const mins = [...new Map(l.filter((p) => p.rev.min).map((p) => [`${p.dept} ${tr(p.rev.min)}`, p])).values()], same = mins.length <= 2;
  const row = (p) => { const r = p.rev; return `<button type="button" class="sk-r${p.id === me ? " me" : ""}" data-insight="${esc(p.id)}"><span class="sk-n"><b>${nmOf(p, me)}</b><small>${same ? esc(p.dept) : r.min ? `min ${tr(r.min)}` : ""}</small></span>${cells(r.cells, RT, revTxt)}<span class="sk-v"><b>${r.ok}/${r.n}</b><small class="${r.good ? "up" : "dn"}">${r.n ? `${r.good ? "đạt" : "hụt"} liền ${r.run}` : "chưa có số"}</small></span></button>`; };
  const s = [...l].sort((a, b) => Number(b.id === me) - Number(a.id === me) || b.rev.ok / (b.rev.n || 1) - a.rev.ok / (a.rev.n || 1) || b.rev.run * (b.rev.good ? 1 : -1) - a.rev.run * (a.rev.good ? 1 : -1));
  return `<section class="hn-card sk"><div class="hn-h"><h3>Doanh thu 7 ngày</h3><span>Số ngày bán từ mức min trở lên</span></div>
    <div class="sk-r sk-h0"><span class="sk-n"></span>${heads(l[0].days)}<span class="sk-v"><small>Ngày đạt</small></span></div>${s.map(row).join("")}
    ${lg([["ok", "Đạt min"], ["low", "Chưa đạt"], ["off", "OFF"], ["na", "Chưa có số"]])}
    <p class="hn-note">Đơn vị triệu đồng.${same ? ` Min mỗi ngày: ${mins.map((p) => `${esc(p.dept)} ${tr(p.rev.min)}`).join(", ")}.` : ""}</p></section>`;
}
function conCard(l, me, mgr) {
  const own = [...l].sort((a, b) => Number(b.id === me) - Number(a.id === me)), warn = l.filter((p) => p.flags.length), left = warn.filter((p) => !sent.has(p.id));
  const fold = (k, title, sub, ch, n, body, btn = "") => `<div class="sk-p${btn ? " has" : ""}"><details data-k="${esc(k)}"><summary><span class="hn-t"><b>${title}${sub ? ` <small>${sub}</small>` : ""}</b>${ch}</span>${btn ? "" : `<span class="sk-q${n ? " bad" : ""}">${n || ""}</span>`}<i aria-hidden="true">›</i></summary><div class="sk-b"><div class="sk-l1 sk-h0"><b></b>${heads(l[0].days)}</div>${body}</div></details>${btn}</div>`;
  const people = () => own.map((p) => fold("sk-p" + p.id, nmOf(p, me), esc(p.dept), chips(p.flags.map((x) => [brief(x.name), dryTxt(x)]), "Không có môn nào phải nhắc"), p.flags.length,
    `${p.items.map((x) => line(esc(brief(x.name)), x)).join("")}<p class="hn-note">Tháng này đã nhận cam kết sáng ${p.cmDays} ngày. Số BI tới hết ${dm(p.rev.through)}.</p>`,
    mgr && p.flags.length ? `<button type="button" class="btn small" data-skn="${esc(p.id)}" ${sent.has(p.id) ? "disabled" : ""}>${sent.has(p.id) ? "Đã nhắc" : "Nhắc"}</button>` : "")).join("");
  const items = () => byItem(l).map((g) => fold("sk-i" + g.k, esc(brief(g.name)), "", chips(g.rows.filter((r) => r.x.flag).map((r) => [shortName(r.p.name), dryTxt(r.x)]), "Không bạn nào phải nhắc"), g.flags, g.rows.map((r) => line(`${nmOf(r.p, me)}`, r.x)).join(""))).join("");
  return `<section class="hn-card sk"><div class="hn-h"><h3>Thi đua 7 ngày</h3><span>${warn.length ? `${warn.length} bạn có môn trống từ ${DRY} ngày` : "Không bạn nào phải nhắc"}</span></div>
    <div class="sk-bar">${seg("data-skb", BY, [["p", "Theo nhân viên"], ["i", "Theo môn"]], "Xem theo")}</div>${BY === "p" ? people() : items()}
    ${mgr && left.length > 1 ? `<div class="hn-foot"><button type="button" class="hn-link" data-ska>Nhắc cả ${left.length} bạn</button></div>` : ""}
    ${lg([["over", "Vượt số"], ["sold", "Có số"], ["zero", "Không ra số"], ["off", "OFF"], ["na", "Chưa rõ"]])}
    <p class="hn-note">Số trong ô là % target tháng bán được trong ngày. Tên môn kèm số ngày là môn đang trống từ ${DRY} ngày làm việc, dự kiến dưới ${FC_MAX}% và lũy kế dưới ${PCT_MAX}%.</p></section>`;
}
export function html({ mgr = false, me = null } = {}) {
  if (!L) return `<section class="hn-card"><p class="hn-none">${err ? `Chưa tải được chuỗi 7 ngày: ${esc(err)} <button type="button" class="hn-link" data-skr>Tải lại</button>` : "Đang tính chuỗi 7 ngày…"}</p></section>`;
  const l = L.filter((p) => !F || p.dept === F);
  return `<div class="sk-top">${seg("data-skf", F, [["", "Cả 2"], ["TGDĐ", "TGDĐ"], ["Topzone", "Topzone"]], "Siêu thị")}</div>${l.length ? `<div class="sk-2">${revCard(l, me)}${conCard(l, me, mgr)}</div>` : '<section class="hn-card"><p class="hn-none">Chưa có thẻ BI nhân viên nào.</p></section>'}`;
}

async function send(p) {
  const n = nudge(p); if (!n) return null;
  const r = await callFn("push", { mode: "send", ids: [p.id], title: n.title, body: n.body.slice(0, 380) + "\nHôm nay cố gắng ra số nhé", tag: "ql-remind", jobs: [] }); sent.add(p.id); return r;
}
// true = đã xử lý cú bấm này. repaint = vẽ lại trang (giữ mục đang mở)
export function click(e, repaint, view) {
  const t = (s) => e.target.closest(s), back = (s) => { repaint(); view.querySelector(s)?.focus({ preventScroll: true }); };
  const f = t("[data-skf]"); if (f) { if (f.dataset.skf !== F) { F = f.dataset.skf; back(`[data-skf="${F}"]`); } return true; }
  const b = t("[data-skb]"); if (b) { if (b.dataset.skb !== BY) { BY = b.dataset.skb; back(`[data-skb="${BY}"]`); } return true; }
  const r = t("[data-skr]"); if (r) { r.disabled = true; load(true)?.then(repaint); return true; }
  const n = t("[data-skn]"), a = t("[data-ska]"); if (!n && !a) return false;
  if (S.me?.viewAs) { toast("Đang xem thử vai khác nên không gửi nhắc", 3500); return true; }
  if (n) {
    const p = L?.find((x) => x.id === n.dataset.skn); if (!p) return true; n.disabled = true;
    send(p).then((x) => { toast(x?.message || "Đã nhắc", 3500); repaint(); }).catch((x) => { n.disabled = false; toast(errMsg(x), 4500); }); return true;
  }
  (async () => {
    const l = (L || []).filter((p) => (!F || p.dept === F) && p.flags.length && !sent.has(p.id)); if (!l.length) return;
    if (!(await confirmBox("Nhắc tất cả?", `Gửi thông báo cho ${l.length} bạn, mỗi bạn nhận đúng môn đang trống của mình.`, "Nhắc"))) return;
    a.disabled = true; let ok = 0; for (const p of l) try { await send(p); ok++; } catch { /* bỏ qua bạn lỗi */ }
    toast(`Đã nhắc ${ok}/${l.length} bạn`, 3500); repaint();
  })();
  return true;
}
