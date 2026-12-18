// 08/12/2026 Bước 1 gom trang QL: 🏠 Hôm nay = 1 chỗ duy nhất cho việc trong ngày.
// Gồm: 4 số chính · 📥 chờ duyệt (tách theo loại) · 🔔 nên nhắc ai (D116) · danh sách việc gộp Kế hoạch QL + Giao việc NV (quá hạn / hôm nay / sắp tới, bấm để cập nhật) · lối tắt.
import { esc, fmt, vnToday, dow, dmy } from "../../../v2/js/ui.js";
import { sb, S, isManager, setting, onChange } from "../../../v2/js/store.js";
import { loadBi } from "../../../v2/js/bi.js";
import { buckets } from "../../../v2/js/lib-plan.js";
import { render as dayList } from "./qlday.js";
import { revGoal } from "../../../v2/js/goal.js";
import { pins, recent, tile, runTool, editPins } from "../../../v2/js/tools.js";

const pctTxt = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : Math.round(v) + "%");
// Số BI tính bằng TRIỆU đồng (3824 = 3,82 tỷ). Trước 10/12 hàm này coi là đồng nên hiện "3.824" không đơn vị.
const money = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : Math.abs(v) >= 1000 ? (v / 1000).toFixed(2).replace(".", ",") + " tỷ" : Math.round(v) + " tr");
const APPROVE = [["proposals", "⭐", "Đề xuất cộng điểm / sao"], ["changes", "✏️", "Yêu cầu sửa (ca, cam kết, báo cáo)"], ["hot", "🔥", "Thưởng nóng"], ["agent", "🤖", "Agent cần bạn quyết"]];

export async function render(view, _p, ctx = {}) {
  if (!isManager()) { view.textContent = "Chỉ quản lý được truy cập."; return; }
  const today = vnToday();
  let disposed = false, stopDay = null;
  view.innerHTML = `<div class="v3-masthead"><div><h1>Hôm nay</h1><p>${esc(setting("STORE_NAME", "Siêu thị"))} · ${dow(today)} ${esc(dmy(today))}</p></div><div class="v3-actions"><button class="btn" type="button" data-page="jobs">📋 Giao việc</button><button class="btn" type="button" data-page="plan">🗂️ CV Quản lý</button></div></div>
    <div class="qlk" id="qlK"><div class="empty">Đang tải…</div></div>
    <section id="qlLive"></section>
    <section class="qlgoal" id="qlGoal"><div class="empty">Đang tính mục tiêu hôm nay…</div></section>
    <aside class="qlside">
      <section class="card" id="qlApprove"></section>
      <section class="card" id="qlRemind"></section>
      <section id="qlShot" hidden></section>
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

  let drawBi = () => {}, agent = null, biNow;   // biNow: chưa tải xong = undefined · không có số BI = null
  // 📸 Agent Số liệu trực tiếp: úp ảnh BI → số hôm nay cập nhật ngay. Nạp RIÊNG (không import tĩnh): file lệch bản / lỗi mạng thì chỉ thiếu thẻ này,
  // trang Hôm nay vẫn lên đủ (10/12: file cũ trong lưu đệm lệch file mới làm trắng cả trang).
  import("../../../v2/js/bi-live.js").then((m) => {
    if (!alive()) return;
    agent = m.liveAgentCard(view.querySelector("#qlLive"), { onChange: (b) => drawBi(b) });
    if (biNow) agent.update(biNow); else if (biNow === null) agent.refresh();
  }).catch((e) => { console.warn("Agent Số liệu trực tiếp:", e); const box = view.querySelector("#qlLive"); if (box) box.hidden = true; });

  // D116 🔔 Nên nhắc ai + 📊 Bảng việc NV — nạp riêng như thẻ Agent: lỗi thì chỉ ẩn thẻ này
  import("../../../v2/js/job-board.js").then((m) => { if (alive()) return m.remindCard(view.querySelector("#qlRemind"), ctx); })
    .catch((e) => { console.warn("Nên nhắc ai:", e); const box = view.querySelector("#qlRemind"); if (box) box.hidden = true; });

  // D122 🖼️ Ảnh tổng kết 22:00 mỗi siêu thị (chuyển LINE)
  import("../../../v2/js/dayshot.js").then((m) => { if (alive()) return m.mountDayShot(view.querySelector("#qlShot")); }).catch((e) => console.warn("Ảnh tổng kết:", e));

  stopDay = await dayList(view.querySelector("#qlDay"), null, ctx, { embed: true }).catch(() => null);

  const kpi = (t, v, s, cls = "") => `<div class="qlkpi"><small>${t}</small><b class="${cls}">${v}</b><i class="small muted">${s}</i></div>`;
  const [biR, revR, planR] = await Promise.allSettled([
    loadBi(today),
    sb.from("revenue_entries").select("amount").eq("entry_date", today).eq("kind", "daily").limit(1000),
    import("../../../v2/js/pages/plan.js").then((m) => m.fetchPlan()),
  ]);
  if (!alive()) { try { agent?.stop(); } catch { /* bỏ qua */ } return () => {}; }
  const bi = biR.status === "fulfilled" ? biR.value : null;
  const rev = revR.status === "fulfilled" && !revR.value.error ? revR.value.data || [] : null;
  const dayTotal = rev ? rev.reduce((a, r) => a + (Number(r.amount) || 0), 0) : null;
  const unit = String(setting("REVENUE_UNIT", "") || "");
  const b = planR.status === "fulfilled" ? buckets(planR.value.items, planR.value.done, today) : null;
  const over = b ? b.over.length : null;
  // vẽ lại phần dùng số BI (4 số chính + mục tiêu hôm nay) — gọi lúc tải trang và mỗi khi Agent lấy số mới
  drawBi = (bi) => {
    if (!alive()) return;
    const ct = (bi?.contestRows || []).filter((r) => r.branch === "TỔNG" && Number(r.target) > 0);
    const okCt = ct.filter((r) => Number(r.rate_month) >= 100).length;
    view.querySelector("#qlK").innerHTML =
      kpi("Doanh thu tháng · BI", bi?.total ? money(bi.total.actual) : "—", bi?.total?.pct != null ? `đạt ${pctTxt(bi.total.pct)} · dự kiến ${pctTxt(bi.total.fcPct)}` : "Chưa có số BI") +
      kpi("Môn thi đua đạt · BI", ct.length ? `${okCt}/${ct.length}` : "—", "lũy kế tháng") +
      kpi("Hôm nay · NV tự báo cáo", rev && rev.length ? fmt(dayTotal, 2) + (unit ? " " + esc(unit) : "") : "—", rev ? (rev.length ? `số tạm · ${rev.length} người đã báo` : "chưa ai báo cáo") : "Không đọc được") +
      kpi("Việc QL quá hạn", over === null ? "—" : String(over), "trong Kế hoạch", over ? "bad" : "");
    view.querySelector("#qlGoal").innerHTML = goalHtml(bi);
  };
  biNow = bi;
  drawBi(bi);
  if (agent) { if (bi) agent.update(bi); else agent.refresh(); }   // thẻ nạp xong trước → đưa số vào; nạp sau → tự lấy số ở bước .then phía trên
  return () => { disposed = true; try { off?.(); } catch { /* bỏ qua */ } try { stopDay?.(); } catch { /* bỏ qua */ } try { agent?.stop(); } catch { /* bỏ qua */ } };
}

// 08/12/2026 🎯 Mục tiêu hôm nay (số BI): mỗi siêu thị cần bán bao nhiêu / ngày để doanh thu về mục tiêu (mặc định 120%),
// và để hơn 50% số môn thi đua có DỰ KIẾN ≥ 100% thì phải tập trung môn nào (môn gần 100% nhất trước, dễ kéo nhất).
const CHN = { TGD: "TGDĐ", AAR: "Topzone" };
const num = (v, d = 1) => (v === null || v === undefined || !isFinite(v) ? "—" : fmt(Math.round(v * 10 ** d) / 10 ** d));
const tr = (v) => (v === null || v === undefined || !isFinite(v) ? "—" : v >= 1000 ? fmt(Math.round(v / 10) / 100) + " tỷ" : num(v) + " tr");
function goalHtml(bi) {
  if (!bi || (!bi.total && !(bi.contestRows || []).length)) return `<div class="card"><div class="small muted">Chưa có số BI tháng này: úp ảnh BI ở 📊 Số liệu để tool tính doanh thu và thi đua cần chạy hôm nay.</div></div>`;
  const G = revGoal(), days = bi.days || {}, left = days.left || null, el = days.el || null;
  const chs = ["TGD", "AAR"].filter((c) => bi.rev?.[c]);
  const revLine = (name, p, dayNow) => {
    if (!p?.target) return `<div class="qlrow"><div class="t"><b>${name}</b><small>chưa có target</small></div></div>`;
    const aim = (p.target * G) / 100, need = Math.max(0, aim - p.actual), per = left ? need / left : need;
    const fcAim = p.fc !== null ? (p.fc * 100) / p.target : null;
    // D103: quy ra % chỉ tiêu ngày (target tháng / số ngày trong tháng) — mỗi ngày cần đạt bao nhiêu % để về đích G%
    const plan = days.tot ? p.target / days.tot : null, pctOf = (v) => (plan && v !== null && v !== undefined ? (v * 100) / plan : null);
    return `<div class="qlrow"><div class="t"><b>${name}</b><small>đã ${tr(p.actual)} / đích ${G}% ${tr(aim)} · dự kiến ${num(fcAim, 0)}% · đang bán TB ${tr(p.pace)}/ngày${pctOf(p.pace) !== null ? ` (${num(pctOf(p.pace), 0)}% chỉ tiêu ngày)` : ""}${dayNow !== null && dayNow !== undefined ? ` · hôm nay đã ${tr(dayNow)}${pctOf(dayNow) !== null ? ` (${num(pctOf(dayNow), 0)}%)` : ""}` : ""}</small></div>
      ${need > 0 ? `<div style="text-align:right"><b class="${p.pace !== null && per > p.pace * 1.15 ? "bad" : ""}">${pctOf(per) !== null ? `${num(pctOf(per), 0)}%` : tr(per)}</b><small class="muted" style="display:block;font-size:11px">${pctOf(per) !== null ? `chỉ tiêu ngày mỗi ngày · ${tr(per)}` : "cần mỗi ngày"}</small></div>` : `<span class="pill ok">Đã đủ ${G}%</span>`}</div>`;
  };
  const revBox = `<div class="card"><div class="card-h"><h2>💰 Doanh thu cần mỗi ngày để về ${G}%</h2><span class="small muted">còn ${left ?? "?"} ngày · số BI${bi.through ? " tới " + dmy(bi.through) : ""}</span></div>
    ${chs.map((c) => revLine(CHN[c], bi.rev[c], bi.day?.stores?.[c]?.dt_qd ?? null)).join("")}${chs.length > 1 && bi.total ? revLine("Tổng 2 siêu thị", bi.total, null) : ""}
    ${chs.length ? "" : '<div class="small muted">Chưa có ảnh doanh thu tháng.</div>'}</div>`;
  const contestBox = (c) => {
    const rows = (bi.contestRows || []).filter((r) => r.branch === c && Number(r.target) > 0);
    if (!rows.length) return "";
    const K = rows.length, needOk = Math.floor(K / 2) + 1, ok = rows.filter((r) => r.forecast >= 100), miss = Math.max(0, needOk - ok.length);
    const cand = rows.filter((r) => r.forecast < 100).sort((a, b) => b.forecast - a.forecast);
    const unitOf = (r) => (r.type === "SỐ LƯỢNG" ? "" : " tr");
    const line = (r, main) => { const gap = Math.max(0, r.target - r.actual), per = left ? gap / left : gap, pace = el ? r.actual / el : null;
      return `<div class="qlrow"${main ? "" : ' style="opacity:.7"'}><div class="t"><b>${esc(r.name)}</b><small>dự kiến ${num(r.forecast, 0)}% · đã ${num(r.actual)}/${num(r.target)}${unitOf(r)} · đang ${num(pace)}${unitOf(r)}/ngày</small></div><div style="text-align:right"><b>${num(per)}${unitOf(r)}</b><small class="muted" style="display:block;font-size:11px">cần mỗi ngày</small></div></div>`; };
    return `<div class="card"><div class="card-h"><h2>🏁 Thi đua ${CHN[c]}</h2><span class="pill ${miss ? "warn" : "ok"}">${ok.length}/${K} môn dự kiến ≥100%</span></div>
      <div class="small" style="margin-bottom:4px">${miss ? `Cần thêm <b>${miss} môn</b> để quá nửa (${needOk}/${K}). Tập trung các môn gần 100% nhất:` : `Đã quá nửa (cần ${needOk}/${K}). Giữ các môn đang đạt, đẩy thêm môn gần 100%:`}</div>
      ${cand.slice(0, miss).map((r) => line(r, true)).join("")}${cand.slice(miss, miss + (miss ? 2 : 3)).map((r) => line(r, !miss)).join("")}
      ${cand.length > miss + 2 && miss ? `<div class="tiny muted" style="margin-top:4px">Mờ = môn dự phòng nếu môn chính không kịp.</div>` : ""}</div>`;
  };
  return revBox + ["TGD", "AAR"].map(contestBox).join("");
}
