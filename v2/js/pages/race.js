// D43 🏁 Agent Nhắc Nhở Thi Đua (30/11/2026): tab trong 🏅 Xếp hạng
//  QL: chọn kỳ (từ ngày A → ngày B) → so đầu kỳ / cuối kỳ từng NV All In One × từng môn (số ảnh BI thẻ NV lưu theo ngày),
//      cam kết trong kỳ (Đạt / Chưa), hành động cam kết đã nộp ảnh báo cáo LINE chưa, NV chưa có số / số cũ, thi đua siêu thị.
//  NV: chỉ thấy phần của chính mình (máy chủ lọc).
import { $, esc, fmt, toast, vnToday, addDays, monthStart, dm, shortName, copyText } from "../ui.js";
import { callFn, setting, errMsg, isManager, staffById } from "../store.js";

const ST = { dat: ["✅", "Đạt", "ok"], kip: ["🟢", "Kịp tiến độ", "ok"], cham: ["🟠", "Chậm", "warn"], dung: ["🔴", "Đứng yên", "bad"], nodata: ["⚪", "Chưa có số", "mute"] };
let st;

export async function render(view) {
  const t = vnToday();
  st = { from: null, to: t, data: null, open: new Set(), only: "" };
  const ql = isManager();
  view.innerHTML = `<div class="page-h"><div><h1>🏁 Agent Nhắc Nhở Thi Đua</h1><p>${ql ? "So sánh kết quả đầu kỳ → cuối kỳ từng NV, từng môn · cam kết · hành động đã báo cáo LINE chưa · ai chưa có số" : "Kết quả thi đua của bạn trong kỳ · cam kết · hành động cần nộp ảnh báo cáo LINE"}</p></div>
      ${ql ? `<button class="btn small" id="rcCopy" type="button">📋 Copy bản tin</button>` : ""}</div>
    <div class="card" style="margin-bottom:12px"><div class="row" style="gap:8px;align-items:flex-end">
      <label class="small">Từ ngày<input type="date" id="rcFrom" style="width:auto"></label>
      <label class="small">Đến ngày<input type="date" id="rcTo" value="${t}" max="${t}" style="width:auto"></label>
      <div class="seg" id="rcQuick"><button type="button" data-q="round" class="on">Từ vòng cam kết</button><button type="button" data-q="7">7 ngày</button><button type="button" data-q="month">Từ đầu tháng</button></div>
      <button class="btn primary" type="button" id="rcGo">🔎 Phân tích</button></div>
      <p class="tiny muted" style="margin:6px 0 0">Số lấy từ ảnh BI thẻ NV đã lưu theo ngày: đầu kỳ = ảnh mới nhất tới ngày "Từ", cuối kỳ = ảnh mới nhất tới ngày "Đến". ${ql ? `Tự gửi Telegram cho QL ${esc(setting("RACE_TIME", "21:00"))} · nhắc từng NV ${esc(setting("RACE_NV_TIME", "20:00"))} · thiếu số → tạo việc QL úp ảnh BI.` : ""}</p></div>
    <div id="rcBody"><p class="small muted">Đang phân tích…</p></div>`;
  const q = (k) => { const to = $("#rcTo").value || t; st.to = to; st.from = k === "7" ? addDays(to, -7) : k === "month" ? monthStart(to) : null; $("#rcFrom").value = st.from || ""; };
  $("#rcQuick").onclick = (e) => { const b = e.target.closest("[data-q]"); if (!b) return; view.querySelectorAll("#rcQuick button").forEach((x) => x.classList.toggle("on", x === b)); q(b.dataset.q); load(); };
  $("#rcGo").onclick = () => { st.from = $("#rcFrom").value || null; st.to = $("#rcTo").value || t; view.querySelectorAll("#rcQuick button").forEach((x) => x.classList.remove("on")); load(); };
  if ($("#rcCopy")) $("#rcCopy").onclick = async () => {
    try { const r = await callFn("advisor", { mode: "race", from: st.data?.from, to: st.data?.to, preview: true }); toast((await copyText(r.text)) ? "Đã copy bản tin Agent" : "Không copy được"); } catch (x) { toast(errMsg(x), 5000); }
  };
  $("#rcBody").onclick = (e) => { const h = e.target.closest("[data-rc]"); if (!h) return; const id = h.dataset.rc; st.open.has(id) ? st.open.delete(id) : st.open.add(id); draw(); };
  await load();
}

async function load() {
  const box = $("#rcBody"); if (!box) return;
  box.innerHTML = `<p class="small muted">Đang phân tích…</p>`;
  try { st.data = await callFn("advisor", { mode: "race", from: st.from, to: st.to }); }
  catch (e) { box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
  if ($("#rcFrom")) $("#rcFrom").value = st.data.from;
  if (st.data.role === "nv" && st.data.staff[0]) st.open.add(st.data.staff[0].id);
  draw();
}

const pct = (x) => (x === null || x === undefined ? "—" : fmt(x, 1) + "%");
const dl = (x) => (x === null || x === undefined ? "" : `<b class="${x > 0 ? "pos" : x < 0 ? "neg" : "muted"}">${x > 0 ? "+" : ""}${fmt(x, 1)}</b>`);
const nm = (s) => shortName(staffById(s.id)?.name || s.name || s.id);

function draw() {
  const box = $("#rcBody"), a = st.data; if (!box || !a) return;
  const ql = a.role === "ql";
  const staff = a.staff;
  const sum = { nodata: a.noData.length, stale: a.stale.length, slow: staff.filter((s) => s.programs.some((p) => p.focus && (p.status === "cham" || p.status === "dung"))).length,
    notCommit: staff.filter((s) => s.commit.none).length, noPhoto: staff.reduce((n, s) => n + s.actions.overdue + s.actions.noPhoto, 0) };
  const head = ql ? `<div class="stats" style="margin-bottom:12px">
      <div class="stat"><small>Kỳ so sánh</small><b>${dm(a.from)} → ${dm(a.to)}</b></div>
      <div class="stat"><small>⚪ Chưa có số / ⏳ số cũ</small><b class="${sum.nodata + sum.stale ? "neg" : "pos"}">${sum.nodata} / ${sum.stale}</b></div>
      <div class="stat"><small>Môn trọng tâm chậm</small><b class="${sum.slow ? "neg" : "pos"}">${sum.slow} NV</b></div>
      <div class="stat"><small>❌ Chưa cam kết</small><b class="${sum.notCommit ? "neg" : "pos"}">${sum.notCommit} NV</b></div>
      <div class="stat"><small>📷 Hành động chưa nộp ảnh LINE</small><b class="${sum.noPhoto ? "neg" : "pos"}">${sum.noPhoto}</b></div></div>
    ${a.noData.length || a.stale.length ? `<div class="banner warn" style="margin-bottom:12px"><div><b>Agent cần thêm số liệu</b>${a.noData.length ? `Chưa có ảnh thẻ BI: ${a.noData.map((id) => esc(shortName(staffById(id)?.name || id))).join(", ")}. ` : ""}${a.stale.length ? `Số cũ quá ${a.staleDays} ngày: ${a.stale.map((id) => esc(shortName(staffById(id)?.name || id))).join(", ")}. ` : ""}QL chụp thẻ BI các NV này → bỏ vào Drive "00 - Nhập doanh thu và thi đua" hoặc 🏢 Siêu thị → 📷 Chọn ảnh từ máy (Agent đã tạo việc nhắc QL).</div></div>` : ""}` : "";
  const rows = staff.map((s) => {
    const open = st.open.has(s.id), e = s.end, c = s.commit, ac = s.actions;
    const foc = s.programs.filter((p) => p.focus), bad = (foc.length ? foc : s.programs).filter((p) => p.status === "cham" || p.status === "dung");
    const chips = !e ? `<span class="pill mute">⚪ Chưa có số</span>` : [s.flags.includes("stale") ? `<span class="pill warn">⏳ số tới ${dm(e.d)}</span>` : "",
      bad.length ? `<span class="pill warn">🟠 ${bad.length} môn${foc.length ? " trọng tâm" : ""} chậm</span>` : `<span class="pill ok">Không có môn chậm</span>`,
      c.total ? `<span class="pill ${c.none ? "bad" : "ok"}">🎯 ${c.committed}/${c.total} cam kết${c.dat + c.chua ? ` · ${c.dat} đạt` : ""}</span>` : "",
      ac.total ? `<span class="pill ${ac.overdue + ac.noPhoto ? "bad" : "ok"}">📷 ${ac.reported}/${ac.total} đã báo cáo</span>` : ""].join(" ");
    const sum1 = e ? `DT ${fmt(e.rev, 1)} tr · ${pct(e.pct)}${s.revDelta !== null && s.revDelta !== undefined ? ` · ${dl(s.revDelta)} tr từ ${dm(s.start?.d)}` : ""}${e.passed !== null ? ` · thi đua ${e.passed ?? 0}/${e.total ?? "?"} đạt` : ""}` : "Chưa có ảnh BI thẻ NV trong kỳ";
    return `<div class="card" style="margin-bottom:8px"><div class="row click" data-rc="${esc(s.id)}" style="justify-content:space-between;gap:8px">
        <div><b>${open ? "▾" : "▸"} ${esc(nm(s))}</b> <span class="tiny muted">${esc(s.id)} · ${esc(s.dept || "")}${e ? ` · số ${s.start ? dm(s.start.d) + " → " : ""}${dm(e.d)}` : ""}</span><div class="small">${sum1}</div></div>
        <div class="row" style="gap:4px;justify-content:flex-end">${chips}</div></div>
      ${open ? detail(s) : ""}</div>`;
  }).join("");
  const store = ql && a.store.length ? `<h3 class="td-sec">🏢 Thi đua siêu thị đầu kỳ → cuối kỳ</h3>${a.store.map((x) => `<div class="card" style="margin-bottom:8px"><b>${x.channel === "TGD" ? "TGDĐ" : "Topzone"}</b> <span class="tiny muted">${x.start ? dm(x.start) + " → " : ""}${dm(x.end)}</span>
      <div class="tbl-wrap"><table><thead><tr><th>Môn</th><th class="num">Đầu kỳ</th><th class="num">Cuối kỳ</th><th class="num">Tăng</th><th class="num">Dự kiến</th></tr></thead><tbody>
      ${x.programs.sort((p, q) => (q.delta ?? -999) - (p.delta ?? -999)).map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${pct(p.start)}</td><td class="num">${pct(p.end)}</td><td class="num">${dl(p.delta)}</td><td class="num">${pct(p.forecast)}</td></tr>`).join("")}</tbody></table></div></div>`).join("")}` : "";
  box.innerHTML = head + (ql ? `<h3 class="td-sec">👥 Từng nhân sự · ${staff.length} NV All In One <span class="tiny muted">· bấm tên để xem từng môn</span></h3>` : "") + (rows || `<div class="empty">Chưa có dữ liệu.</div>`) + store
    + `<p class="tiny muted">✅ đạt ≥ 100% · 🟢 kịp tiến độ (≥ ngày đã qua / số ngày tháng) · 🟠 chậm · 🔴 đứng yên (tăng ≤ 0,5 điểm % sau ≥ 2 ngày) · ⚪ chưa có số. ⭐ = môn trọng tâm QL chọn.</p>`;
}

function detail(s) {
  if (!s.end && !s.commit.total && !s.actions.total) return `<p class="small muted" style="margin:8px 0 0">Chưa có ảnh BI thẻ NV — QL cần úp ảnh để Agent phân tích.</p>`;
  const progs = s.programs.length ? `<div class="tbl-wrap" style="margin-top:8px"><table><thead><tr><th>Môn thi đua</th><th class="num">Đầu kỳ</th><th class="num">Cuối kỳ</th><th class="num">Tăng</th><th class="num">/ngày</th><th class="num">Cần /ngày</th><th>Đánh giá</th></tr></thead><tbody>
    ${s.programs.map((p) => { const [ic, lb, cls] = ST[p.status]; return `<tr><td>${p.focus ? "⭐ " : ""}${esc(p.name)}</td><td class="num">${pct(p.start)}</td><td class="num"><b>${pct(p.end)}</b></td><td class="num">${dl(p.delta)}</td><td class="num">${p.perDay ?? "—"}</td><td class="num">${p.needPerDay ? "+" + p.needPerDay : "—"}</td><td><span class="pill ${cls}">${ic} ${lb}</span></td></tr>`; }).join("")}
    </tbody></table></div><p class="tiny muted" style="margin:4px 0 0">Tiến độ chuẩn hôm số liệu: ${pct(s.expect)}${s.daysLeft !== null && s.daysLeft !== undefined ? ` · còn ${s.daysLeft} ngày` : ""}. "Cần /ngày" = điểm % phải tăng mỗi ngày để đạt 100%.</p>` : "";
  const c = s.commit, cm = c.items.length ? `<div style="margin-top:10px"><b class="small">🎯 Cam kết trong kỳ</b>${c.items.map((i) => `<div class="small" style="margin-top:3px">• ${dm(i.round)} · ${esc(i.item)}: ${i.status === "pending" || i.status === "none" ? '<span class="pill bad">❌ chưa cam kết</span>' : `đang ${pct(i.now)} → cam kết ${pct(i.target)}${i.next !== null ? ` · kết quả ${pct(i.next)}` : ""} ${i.verdict === "dat" ? '<span class="pill ok">✅ Đạt</span>' : i.verdict === "chua" ? '<span class="pill bad">Chưa đạt</span>' : '<span class="pill mute">chờ chấm</span>'}`}</div>`).join("")}</div>` : "";
  const ac = s.actions, act = ac.total ? `<div style="margin-top:10px"><b class="small">📷 Hành động cam kết — báo cáo LINE + chụp màn hình nộp lên tool</b>
    <div class="small">${ac.reported}/${ac.total} đã nộp ảnh · ${ac.todo} đang làm${ac.overdue ? ` · <b class="neg">${ac.overdue} quá hạn</b>` : ""}${ac.noPhoto ? ` · <b class="neg">${ac.noPhoto} bấm xong mà thiếu ảnh</b>` : ""}</div>
    ${ac.pending.map((j) => `<div class="small" style="margin-top:3px">• ${esc(j.title)} <span class="tiny muted">hạn ${dm(j.due?.slice(0, 10))}</span> ${j.overdue ? '<span class="pill bad">quá hạn</span>' : j.noPhoto ? '<span class="pill warn">thiếu ảnh LINE</span>' : '<span class="pill mute">đang làm</span>'}</div>`).join("")}</div>` : "";
  return progs + cm + act;
}
