// D101 📊 Số liệu → 👥 NV tự báo (số tạm): doanh thu NV tự nhập cuối ngày (revenue_entries), so với số BI ngày cùng ngày.
// Số chính thức luôn là BI (phần 📊 BI chính thức); phần này chỉ để biết ai đã báo, ai chưa, lệch BI bao nhiêu.
import { esc, fmt, vnToday, addDays, dmy, dow } from "../ui.js";
import { sb, isManager, visibleStaff, errMsg } from "../store.js";
import { loadBi } from "../bi.js";

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const tr = (v) => (num(v) === null ? "—" : fmt(Number(v), Math.abs(v) >= 100 ? 0 : 1) + " tr");
const CH = { TGD: "TGDĐ", AAR: "Topzone" };
const chOf = (dept) => (/top/i.test(dept || "") ? "AAR" : /tgd/i.test(dept || "") ? "TGD" : "");

export async function render(view) {
  if (!isManager()) { view.innerHTML = `<div class="empty">Chỉ quản lý xem được.</div>`; return; }
  let day = vnToday(), serial = 0, dead = false;
  view.innerHTML = `<div class="card row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <button class="btn small" type="button" data-sd="-1" aria-label="Ngày trước">‹</button>
      <input type="date" id="srDay" max="${day}" value="${day}" style="width:auto">
      <button class="btn small" type="button" data-sd="1" aria-label="Ngày sau">›</button>
      <button class="btn small ghost" type="button" data-sd="0">Hôm nay</button>
      <span class="tiny muted" style="flex:1 1 220px">Số NV tự báo là <b>số tạm</b>, dùng để nhắc người chưa báo. Doanh thu, % target, xếp hạng chính thức lấy theo <b>BI</b>.</span></div>
    <div id="srBody"><div class="empty">Đang tải…</div></div>`;
  const body = view.querySelector("#srBody");
  view.onclick = (e) => { const b = e.target.closest("[data-sd]"); if (!b) return; const s = Number(b.dataset.sd); const d = s ? addDays(day, s) : vnToday(); if (d > vnToday()) return; day = d; view.querySelector("#srDay").value = d; load(); };
  view.querySelector("#srDay").onchange = (e) => { const d = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= vnToday()) { day = d; load(); } };
  async function load() {
    const t = ++serial; body.innerHTML = `<div class="empty">Đang tải…</div>`;
    const [r, b] = await Promise.allSettled([sb.from("revenue_entries").select("staff_id,amount,kind").eq("entry_date", day).limit(3000), loadBi(day === vnToday() ? null : day)]);
    if (dead || t !== serial) return;
    if (r.status !== "fulfilled" || r.value.error) { body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(r.value?.error || r.reason))}</div></div>`; return; }
    const staff = visibleStaff().filter((s) => chOf(s.dept)), by = new Map();
    for (const x of r.value.data || []) { const o = by.get(String(x.staff_id)) || { d: null, a: 0 }; if (x.kind === "daily") o.d = (o.d || 0) + (num(x.amount) || 0); else o.a += num(x.amount) || 0; by.set(String(x.staff_id), o); }
    const bi = b.status === "fulfilled" ? b.value : null, biDay = bi?.day?.date === day ? bi.day.stores : null;
    const sec = ["TGD", "AAR"].map((c) => {
      const list = staff.filter((s) => chOf(s.dept) === c).map((s) => ({ s, o: by.get(String(s.id)) })).sort((x, y) => ((y.o?.d ?? -1e9) + (y.o?.a || 0)) - ((x.o?.d ?? -1e9) + (x.o?.a || 0)));
      const has = list.filter((x) => x.o?.d != null), miss = list.filter((x) => x.o?.d == null);
      const sum = has.reduce((m, x) => m + x.o.d + x.o.a, 0), bd = num(biDay?.[c]?.dt_qd), gap = bd !== null ? sum - bd : null;
      return `<section class="card" style="margin-bottom:12px"><div class="card-h"><h2>${CH[c]}</h2><span class="small muted">${has.length}/${list.length} NV đã báo</span></div>
        <div class="super-grid" style="margin-bottom:10px">
          <div class="card super-kpi"><div class="small muted">NV tự báo (sau điều chỉnh)</div><div class="bi-big"><b>${tr(sum)}</b></div></div>
          <div class="card super-kpi"><div class="small muted">BI ngày ${dmy(day)}</div><div class="bi-big"><b>${tr(bd)}</b></div><div class="small muted">${bd === null ? "chưa có ảnh BI ngày này" : "target ngày " + tr(biDay[c].target_day)}</div></div>
          <div class="card super-kpi"><div class="small muted">Lệch so với BI</div><div class="bi-big ${gap === null ? "" : Math.abs(gap) > Math.max(5, (bd || 0) * 0.1) ? "neg" : "pos"}"><b>${gap === null ? "—" : (gap > 0 ? "+" : "") + tr(gap)}</b></div><div class="small muted">${gap === null ? "" : Math.abs(gap) > Math.max(5, (bd || 0) * 0.1) ? "lệch nhiều — kiểm tra lại số NV báo" : "khớp gần đúng"}</div></div></div>
        ${miss.length ? `<div class="banner warn" style="margin-bottom:8px"><div><b>Chưa báo (${miss.length}):</b> ${miss.map((x) => esc(x.s.name)).join(", ")}</div></div>` : ""}
        <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Nhân viên</th><th style="text-align:right">Báo cuối ngày</th><th style="text-align:right">Điều chỉnh</th><th style="text-align:right">Tổng</th></tr></thead><tbody>
        ${has.map((x) => `<tr><td>${esc(x.s.name)}</td><td class="num">${tr(x.o.d)}</td><td class="num">${x.o.a ? (x.o.a > 0 ? "+" : "") + tr(x.o.a) : "—"}</td><td class="num"><b>${tr(x.o.d + x.o.a)}</b></td></tr>`).join("") || `<tr><td colspan="4" class="muted">Chưa ai báo.</td></tr>`}
        </tbody></table></div></section>`;
    }).join("");
    body.innerHTML = `<p class="small" style="margin:0 0 10px"><b>${dow(day)} ${dmy(day)}</b></p>${sec}`;
  }
  await load();
  return () => { dead = true; serial++; view.onclick = null; };
}
