// 06/12/2026 Mẫu B: Doanh thu & Thi đua cho QL trên điện thoại — vòng tiến độ tháng, từng kênh, top nhân viên hôm nay, môn thi đua cần đẩy.
import { esc, fmt, vnToday } from "../../../v2/js/ui.js";
import { sb, S, isManager, setting, visibleStaff } from "../../../v2/js/store.js";
import { loadBi } from "../../../v2/js/bi.js";

const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const pc = (v) => (n(v) === null ? "—" : Math.round(Number(v)) + "%");
const money = (v) => (n(v) === null ? "—" : Math.abs(v) >= 1000 ? (v / 1000).toFixed(2).replace(".", ",") + " tỷ" : Math.round(v) + " tr");   // số BI tính bằng TRIỆU đồng
export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday(); let disposed = false;
  view.innerHTML = `<div class="v3-masthead"><div><h1>Doanh thu</h1><p>Tiến độ tháng, từng kênh và thi đua</p></div><div class="v3-actions"><button class="btn" type="button" data-page="super">Điều hành chi tiết</button><button class="btn" type="button" data-page="score">Xếp hạng</button></div></div><div id="qrBody"><div class="empty">Đang tải…</div></div>`;
  const body = view.querySelector("#qrBody");
  const [biR, revR] = await Promise.allSettled([loadBi(today), sb.from("revenue_entries").select("staff_id,amount").eq("entry_date", today).eq("kind", "daily").limit(1000)]);
  if (disposed || !view.isConnected) return () => {};
  const bi = biR.status === "fulfilled" ? biR.value : null, T = bi?.total;
  const rev = revR.status === "fulfilled" && !revR.value.error ? revR.value.data || [] : null;
  const unit = String(setting("REVENUE_UNIT", "") || "");
  const staff = new Map(visibleStaff().map((s) => [String(s.id), s]));
  const by = new Map(); for (const r of rev || []) { const id = String(r.staff_id); if (staff.has(id) && n(r.amount) !== null) by.set(id, (by.get(id) || 0) + Number(r.amount)); }
  const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const p = T?.pct == null ? 0 : Math.max(0, Math.min(100, T.pct));
  const chans = Object.entries(bi?.rev || {});
  const ct = (bi?.contestRows || []).filter((r) => r.branch === "TỔNG" && Number(r.target) > 0);
  const need = ct.filter((r) => n(r.forecast) !== null && Number(r.forecast) < 100).sort((a, b) => Number(a.forecast) - Number(b.forecast)).slice(0, 5);
  const okc = ct.filter((r) => Number(r.rate_month) >= 100).length;
  body.innerHTML = `<section class="card" style="margin-bottom:12px"><div class="qlring" style="--p:${p}"><div><b>${pc(T?.pct)}</b>đạt target</div></div>
      <div class="qlrow"><div class="t">Doanh thu lũy kế<small>${T ? "dự kiến " + pc(T.fcPct) : "Chưa có số BI"}</small></div><b>${money(T?.actual)}</b></div>
      <div class="qlrow"><div class="t">Còn thiếu<small>cần mỗi ngày (còn ${T?.left ?? "—"} ngày)</small></div><b>${T?.gap != null ? money(T.gap) : "—"} · ${T?.perDay != null ? money(T.perDay) + "/ngày" : "—"}</b></div></section>
    <section class="card" style="margin-bottom:12px"><div class="card-h"><h2>Theo kênh</h2></div>${chans.map(([ch, x]) => `<div style="margin-bottom:8px"><small>${esc(ch)} · ${pc(x.pct)} · ${money(x.actual)}</small><div class="qlprog"><i style="width:${Math.max(0, Math.min(100, x.pct || 0))}%"></i></div></div>`).join("") || '<div class="empty">Chưa có số theo kênh.</div>'}</section>
    <section class="card" style="margin-bottom:12px"><div class="card-h"><h2>Top nhân viên hôm nay</h2><span class="small muted">${by.size}/${staff.size} NV có số</span></div>${top.map(([id, v], i) => `<div class="qlrow"><b>${i + 1}</b><div class="t">${esc(staff.get(id)?.name || id)}<small>${esc(staff.get(id)?.dept || "")}</small></div><b>${fmt(v, 2)}${unit ? " " + esc(unit) : ""}</b></div>`).join("") || `<div class="empty">${rev === null ? "Không đọc được doanh thu ngày." : "Chưa có báo cáo hôm nay."}</div>`}</section>
    <section class="card"><div class="card-h"><h2>Thi đua cần đẩy</h2><span class="small muted">${ct.length ? okc + "/" + ct.length + " môn đạt" : ""}</span></div>${need.map((r) => `<div class="qlrow"><div class="t">${esc(r.name)}<small>lũy kế ${pc(r.rate_month)} · dự kiến ${pc(r.forecast)}</small></div><span class="pill bad">Còn ${fmt(Math.max(0, Number(r.target) - Number(r.actual)), 2)}</span></div>`).join("") || '<div class="empty">Chưa có môn nào cần đẩy.</div>'}</section>`;
  return () => { disposed = true; };
}
