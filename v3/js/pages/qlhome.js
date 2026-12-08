// 08/12/2026 Bước 1 gom trang QL: 🏠 Hôm nay = 1 chỗ duy nhất cho việc trong ngày.
// Gồm: 4 số chính · 📥 chờ duyệt (tách theo loại) · danh sách việc gộp Kế hoạch QL + Giao việc NV (quá hạn / hôm nay / sắp tới, bấm để cập nhật) · lối tắt.
import { esc, fmt, vnToday, dow, dmy } from "../../../v2/js/ui.js";
import { sb, S, isManager, setting, onChange } from "../../../v2/js/store.js";
import { loadBi } from "../../../v2/js/bi.js";
import { buckets } from "../../../v2/js/lib-plan.js";
import { render as dayList } from "./qlday.js";
import { pins, recent, tile, runTool, editPins } from "../../../v2/js/tools.js";

const pctTxt = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : Math.round(v) + "%");
const money = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : v >= 1e9 ? (v / 1e9).toFixed(2).replace(".", ",") + " tỷ" : v >= 1e6 ? Math.round(v / 1e6) + " tr" : fmt(v));
const APPROVE = [["proposals", "⭐", "Đề xuất cộng điểm / sao"], ["changes", "✏️", "Yêu cầu sửa (ca, cam kết, báo cáo)"], ["hot", "🔥", "Thưởng nóng"], ["agent", "🤖", "Agent cần bạn quyết"]];

export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday();
  let disposed = false, stopDay = null;
  view.innerHTML = `<div class="v3-masthead"><div><h1>Hôm nay</h1><p>${esc(setting("STORE_NAME", "Siêu thị"))} · ${dow(today)} ${esc(dmy(today))}</p></div><div class="v3-actions"><button class="btn" type="button" data-page="jobs">📋 Giao việc</button><button class="btn" type="button" data-page="plan">🎯 Kế hoạch</button></div></div>
    <div class="qlk" id="qlK"><div class="empty">Đang tải…</div></div>
    <aside class="qlside">
      <section class="card" id="qlApprove"></section>
      <section class="card qlshortcard"><div class="card-h"><h2>📌 Công cụ ghim</h2><button type="button" class="btn small ghost" data-pin>Sửa</button></div><div id="qlShort" class="mg-grid"></div><button type="button" class="btn small ghost block" data-page="all" style="margin-top:8px">▦ Tất cả công cụ</button></section>
    </aside>
    <div class="qlmain"><div class="card-h" style="margin:2px 2px 8px"><h2>📋 Việc cần làm</h2><span class="small muted">Kế hoạch QL + việc giao NV · bấm để cập nhật</span></div><div id="qlDay"></div></div>`;
  const alive = () => !disposed && view.isConnected;
  const drawPins = () => { const l = [...pins(), ...recent()].filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, 9); view.querySelector("#qlShort").innerHTML = l.map(tile).join("") || '<div class="empty small">Bấm Sửa để ghim công cụ hay dùng.</div>'; };
  drawPins();
  view.querySelector(".qlshortcard").onclick = (e) => { const t = e.target.closest("[data-tool]"); if (t) return runTool(t.dataset.tool, ctx.go); if (e.target.closest("[data-pin]")) editPins(drawPins); };

  const approve = () => {
    const box = view.querySelector("#qlApprove"); if (!box) return;
    const P = S.pending || {}, n = APPROVE.reduce((a, [k]) => a + (P[k] || 0), 0);
    box.innerHTML = `<div class="card-h"><h2>📥 Chờ bạn duyệt</h2>${n ? `<span class="pill warn">${n}</span>` : `<span class="pill ok">Không có</span>`}</div>
      ${n ? APPROVE.filter(([k]) => P[k]).map(([k, ic, t]) => `<div class="qlrow" data-page="duyet" style="cursor:pointer"><span>${ic}</span><div class="t">${t}</div><b>${P[k]}</b><span aria-hidden="true">›</span></div>`).join("") : '<div class="small muted">Đã duyệt hết.</div>'}`;
  };
  approve();
  const off = onChange((w) => { if (w === "pending" && alive()) approve(); });

  stopDay = await dayList(view.querySelector("#qlDay"), null, ctx, { embed: true }).catch(() => null);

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
  const over = b ? b.over.length : null;
  view.querySelector("#qlK").innerHTML =
    tile("Doanh thu tháng · BI", bi?.total ? money(bi.total.actual) : "—", bi?.total?.pct != null ? `đạt ${pctTxt(bi.total.pct)} · dự kiến ${pctTxt(bi.total.fcPct)}` : "Chưa có số BI") +
    tile("Môn thi đua đạt · BI", ct.length ? `${okCt}/${ct.length}` : "—", "lũy kế tháng") +
    tile("Hôm nay · NV tự báo cáo", rev && rev.length ? fmt(dayTotal, 2) + (unit ? " " + esc(unit) : "") : "—", rev ? (rev.length ? `số tạm · ${rev.length} người đã báo` : "chưa ai báo cáo") : "Không đọc được") +
    tile("Việc QL quá hạn", over === null ? "—" : String(over), "trong Kế hoạch", over ? "bad" : "");
  return () => { disposed = true; try { off?.(); } catch { /* bỏ qua */ } try { stopDay?.(); } catch { /* bỏ qua */ } };
}
