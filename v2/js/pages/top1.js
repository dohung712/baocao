// D30 🏆 Trợ Lý top 1: bản tổng kết 22:00 của từng NV — NV xem bản của mình (và các ngày trước); QL / Admin xem mọi NV, soạn lại ngay.
import { $, esc, toast, vnToday, addDays, dow, dmy } from "../ui.js";
import { sb, S, callFn, errMsg, isManager, visibleStaff } from "../store.js";

const V = { d: "", who: "" };
const fmt = (t) => esc(t).split("\n").map((l) => {
  if (!l.trim()) return `<div class="t1-gap"></div>`;
  if (/^•/.test(l)) return `<div class="t1-li">${l}</div>`;
  if (/^(🏆|✅|📊|⭐|🎯|📅|🕑)/u.test(l)) return `<div class="t1-h">${l}</div>`;
  return `<div>${l}</div>`;
}).join("");

export async function render(view) {
  const mgr = isManager(), me = S.me?.staff_id || "";
  if (!V.who) V.who = mgr ? "" : me;
  view.innerHTML = `<div class="page-h"><div><h1>🏆 Trợ Lý top 1</h1><p>Trợ lý riêng của bạn — 22:00 mỗi ngày tổng kết việc đã làm, kết quả, đánh giá và việc quan trọng ngày mai.</p></div></div><div id="t1Body"><div class="empty">Đang tải…</div></div>`;
  await draw(view);
}

async function draw(view) {
  const box = $("#t1Body"); if (!box) return;
  const mgr = isManager(), me = S.me?.staff_id || "";
  if (!V.d) {   // ngày gần nhất có bản tổng kết
    let q = sb.from("top1_reports").select("d").order("d", { ascending: false }).limit(1);
    if (!mgr || V.who) q = q.eq("staff_id", V.who || me);
    const { data } = await q; V.d = data?.[0]?.d || vnToday();
  }
  const nav = `<div class="row t1-nav"><button class="btn small" type="button" data-dd="-1">‹</button><b>${dow(V.d)} ${dmy(V.d)}</b><button class="btn small" type="button" data-dd="1" ${V.d >= vnToday() ? "disabled" : ""}>›</button>
    ${mgr ? `<select id="t1Who" style="width:auto"><option value="">👥 Cả đội</option>${visibleStaff().map((s) => `<option value="${esc(s.id)}" ${V.who === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>` : ""}</div>`;
  if (mgr && !V.who) {
    const { data, error } = await sb.from("top1_reports").select("staff_id,summary,pushed_at,data").eq("d", V.d);
    if (error) { box.innerHTML = nav + `<div class="banner bad"><div>${esc(errMsg(error))}</div></div>`; return; }
    const rows = (data || []).sort((a, b) => (b.data?.bo_lo || 0) - (a.data?.bo_lo || 0) || (b.data?.tre || 0) - (a.data?.tre || 0));
    const nm = (id) => visibleStaff().find((s) => s.id === id)?.name || id;
    box.innerHTML = nav + (rows.length ? `<p class="small muted">${rows.length} bản tổng kết · ${rows.filter((r) => r.pushed_at).length} đã gửi thông báo · bấm tên để xem chi tiết</p>
      <div class="t1-list">${rows.map((r) => { const f = r.data || {}, bad = f.bo_lo || f.tre;
        return `<button type="button" class="card t1-row ${bad ? "warn" : ""}" data-who="${esc(r.staff_id)}"><b>${esc(nm(r.staff_id))}</b><span class="small">${esc(r.summary || "")}</span>${r.pushed_at ? "" : `<span class="tiny muted">chưa nhận thông báo (chưa bật trên điện thoại)</span>`}</button>`; }).join("")}</div>`
      : `<div class="empty">Chưa có bản tổng kết ngày này. Trợ Lý top 1 soạn lúc 22:00.</div>`);
  } else {
    const sid = V.who || me;
    if (!sid) { box.innerHTML = nav + `<div class="banner info"><div>Tài khoản chưa gắn mã nhân viên.</div></div>`; return; }
    const { data } = await sb.from("top1_reports").select("text,summary,created_at,pushed_at").eq("staff_id", sid).eq("d", V.d).maybeSingle();
    box.innerHTML = nav + (data ? `<div class="card t1-card">${fmt(data.text)}<p class="tiny muted" style="margin-top:10px">Soạn lúc ${new Date(data.created_at).toLocaleString("vi-VN")}</p></div>`
      : `<div class="empty">Chưa có bản tổng kết ngày này${V.d === vnToday() ? " — Trợ Lý top 1 gửi lúc 22:00" : ""}.</div>`)
      + (mgr ? `<div class="row" style="margin-top:10px"><button class="btn small" type="button" id="t1Run">🔄 Soạn lại bản hôm nay (không gửi thông báo)</button><button class="btn small ghost" type="button" data-who="">← Cả đội</button></div>` : "");
  }
  box.onclick = async (e) => {
    const dd = e.target.closest("[data-dd]"); if (dd) { V.d = addDays(V.d, Number(dd.dataset.dd)); return draw(view); }
    const w = e.target.closest("[data-who]"); if (w) { V.who = w.dataset.who; return draw(view); }
    if (e.target.closest("#t1Run")) {
      const b = e.target.closest("#t1Run"); b.disabled = true; b.textContent = "⏳ Đang soạn…";
      try { await callFn("advisor", { mode: "top1", staff: V.who || me }); V.d = vnToday(); toast("Đã soạn lại"); return draw(view); }
      catch (x) { toast(errMsg(x), 6000); b.disabled = false; b.textContent = "🔄 Soạn lại bản hôm nay (không gửi thông báo)"; }
    }
  };
  box.onchange = (e) => { if (e.target.id === "t1Who") { V.who = e.target.value; draw(view); } };
}
