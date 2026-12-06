// 06/12/2026 Mẫu A: Tổng quan cho quản lý trên điện thoại — 4 số chính, việc cần xử lý ngay, lối tắt hay dùng (tự sắp theo mức dùng).
import { esc, fmt, vnToday } from "../../../v2/js/ui.js";
import { sb, S, isManager, setting } from "../../../v2/js/store.js";
import { loadBi } from "../../../v2/js/bi.js";
import { buckets, leftText } from "../../../v2/js/lib-plan.js";

const pctTxt = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : Math.round(v) + "%");
const money = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : v >= 1e9 ? (v / 1e9).toFixed(2).replace(".", ",") + " tỷ" : v >= 1e6 ? Math.round(v / 1e6) + " tr" : fmt(v));

export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday();
  let disposed = false;
  view.innerHTML = `<div class="v3-masthead"><div><h1>Tổng quan</h1><p>${esc(setting("STORE_NAME", "Siêu thị"))} · ${esc(today.split("-").reverse().join("/"))}</p></div></div>
    <div class="qlk" id="qlK"><div class="empty">Đang tải…</div></div>
    <section class="card" style="margin-bottom:12px"><div class="card-h"><h2>🔥 Cần xử lý ngay</h2></div><div id="qlTodo"><div class="empty">Đang tải…</div></div></section>
    <section class="card"><div class="card-h"><h2>⚡ Lối tắt hay dùng</h2><span class="small muted">tự sắp theo mức dùng</span></div><div id="qlShort" class="qlshort"></div></section>`;
  const sc = (ctx.shortcuts?.(8) || []);
  view.querySelector("#qlShort").innerHTML = sc.map((p, i) => `<button type="button" class="btn" data-page="${esc(p.id)}"><span aria-hidden="true">${p.icon}</span><br>${esc(p.label)}${p.used && i < 3 ? ' <b class="ok">▲</b>' : ""}</button>`).join("") || '<div class="empty">Chưa có lối tắt.</div>';
  view.querySelector("#qlShort").onclick = (e) => { const b = e.target.closest("[data-page]"); if (b) ctx.go?.(b.dataset.page); };
  const alive = () => !disposed && view.isConnected;
  const tile = (t, v, s, cls = "") => `<div class="qlkpi"><small>${t}</small><b class="${cls}">${v}</b><i class="small muted">${s}</i></div>`;
  const [biR, revR, planR] = await Promise.allSettled([
    loadBi(today),
    sb.from("revenue_entries").select("amount").eq("entry_date", today).eq("kind", "daily").limit(1000),
    import("../../../v2/js/pages/plan.js").then((m) => m.fetchPlan()),
  ]);
  if (!alive()) return () => {};
  const bi = biR.status === "fulfilled" ? biR.value : null;
  const rev = revR.status === "fulfilled" && !revR.value.error ? revR.value.data || [] : null;
  const dayTotal = rev ? rev.reduce((a, r) => a + (Number(r.amount) || 0), 0) : null;
  const unit = String(setting("REVENUE_UNIT", "") || "");
  const ct = (bi?.contestRows || []).filter((r) => r.branch === "TỔNG" && Number(r.target) > 0);
  const okCt = ct.filter((r) => Number(r.rate_month) >= 100).length;
  const b = planR.status === "fulfilled" ? buckets(planR.value.items, planR.value.done, today) : null;
  const pend = (S.pending?.proposals || 0) + (S.pending?.changes || 0) + (S.pending?.hot || 0) + (S.pending?.agent || 0);
  const over = b ? b.over.length : null;
    view.querySelector("#qlK").innerHTML =
    tile("DT hôm nay (NV báo cáo)", dayTotal === null ? "—" : fmt(dayTotal, 2) + (unit ? " " + esc(unit) : ""), rev ? rev.length + " dòng báo cáo" : "Không đọc được") +
    tile("DT tháng (BI)", bi?.total ? money(bi.total.actual) : "—", bi?.total?.pct != null ? `đạt ${pctTxt(bi.total.pct)} · dự kiến ${pctTxt(bi.total.fcPct)}` : "Chưa có số BI") +
    tile("Môn thi đua đạt", ct.length ? `${okCt}/${ct.length}` : "—", "lũy kế tháng") +
    tile("Việc quá hạn", over === null ? "—" : String(over), pend ? `${pend} mục chờ duyệt` : "kế hoạch QL", over ? "bad" : "");
  const rows = [];
  if (b) {
    for (const o of b.over.slice(0, 4)) rows.push(`<div class="qlrow"><span class="pill bad">Quá hạn</span><div class="t">${esc(o.it.title)}<small>${esc(o.it.pic || "")} · ${esc(leftText(o.at))}</small></div></div>`);
    for (const o of b.today.slice(0, 4)) rows.push(`<div class="qlrow"><span class="pill warn">Hôm nay</span><div class="t">${esc(o.it.title)}<small>${esc(o.it.pic || "")} · ${esc(leftText(o.at))}</small></div></div>`);
  }
  if (pend) rows.push(`<div class="qlrow" data-page="duyet" style="cursor:pointer"><span class="pill warn">Chờ duyệt</span><div class="t">${pend} mục cần duyệt<small>Mở Duyệt</small></div>›</div>`);
  view.querySelector("#qlTodo").innerHTML = rows.join("") || '<div class="empty">Không có việc quá hạn hay đến hạn hôm nay.</div>';
  view.querySelector("#qlTodo").onclick = (e) => { const r = e.target.closest("[data-page]"); if (r) ctx.go?.(r.dataset.page); else if (e.target.closest(".qlrow")) ctx.go?.("plan"); };
  return () => { disposed = true; };
}
