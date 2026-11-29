// D33 🤖 AI tra cứu Thống kê: hỏi bằng lời (theo NV, hạng mục, bộ phận, tuần…) → câu trả lời có số + bảng so sánh + danh sách việc (bấm tên việc mở chi tiết)
import { esc } from "./ui.js";
import { callFn, errMsg } from "./store.js";

const EX = ["Tuần này ai trễ nhiều nhất?", "Tháng này Nhân bỏ lỡ việc gì?", "So sánh đúng hạn TGDĐ và Topzone 4 tuần", "Hạng mục nào hay trễ nhất tháng này?", "Tuần trước ai chưa chạy Roadshow?", "So sánh 4 tuần gần đây theo tuần"];
let last = null;

export const statsAiCard = () => `<div class="card sai-card" id="saiBox" style="margin-bottom:14px">
  <div class="card-h"><h3>🤖 Hỏi AI về thống kê</h3><span class="small muted">theo NV, hạng mục, bộ phận, tuần — AI tự chọn khoảng ngày</span></div>
  <div class="row"><input id="saiQ" class="grow" style="width:auto" maxlength="500" placeholder="VD: Tháng này Nhân trễ mấy việc Hình ảnh?"><button class="btn primary" type="button" id="saiGo">Hỏi</button></div>
  <div class="jd-chips" style="margin-top:6px">${EX.map((x) => `<button type="button" class="chip" data-saiq="${esc(x)}">${esc(x)}</button>`).join("")}</div>
  <div id="saiOut">${last ? render(last) : ""}</div></div>`;

const GB = { staff: "Nhân viên", type: "Hạng mục", dept: "Bộ phận", week: "Tuần", day: "Ngày", none: "" };
function render(r) {
  const g = r.groups || [], rows = r.rows || [];
  return `<div class="jd-ai" style="margin-top:10px"><div class="tiny muted">🔎 ${esc(r.explain || "")} · ${esc(r.from)} → ${esc(r.to)} · ${r.total} việc${r.shown !== r.total ? ` (${r.shown} việc đúng điều kiện)` : ""}</div>
    <div style="margin-top:6px">${esc(r.answer || "AI chưa trả lời được, xem bảng bên dưới.").replace(/\n/g, "<br>")}</div></div>
    ${g.length > 1 || r.group_by !== "none" ? `<div class="tbl-wrap" style="margin-top:8px"><table class="nosort"><thead><tr><th>${esc(GB[r.group_by] || "Nhóm")}</th><th class="num">Việc</th><th class="num">Đúng hạn</th><th class="num">Trễ</th><th class="num">Bỏ lỡ</th><th class="num">Quá hạn</th><th class="num">% đúng hạn</th></tr></thead><tbody>
      ${g.map((x) => `<tr><td>${esc(x.nhom)}</td><td class="num">${x.tong}</td><td class="num">${x.ontime}</td><td class="num">${x.late || ""}</td><td class="num" style="color:var(--bad)">${x.missed || ""}</td><td class="num">${x.over || ""}</td><td class="num"><b>${x.dung_han_pct ?? "—"}${x.dung_han_pct !== null ? "%" : ""}</b></td></tr>`).join("")}</tbody></table></div>` : ""}
    ${rows.length ? `<details style="margin-top:8px" ${rows.length <= 15 ? "open" : ""}><summary class="linkish small">📋 ${rows.length} việc${rows.length >= 300 ? " (mới nhất)" : ""}</summary><div class="tbl-wrap"><table class="nosort"><thead><tr><th>Ngày</th><th>Hạn</th><th>Nhân viên</th><th>Việc</th><th>Trạng thái</th><th class="num">Trễ</th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td>${esc(x.ngay.slice(8))}/${esc(x.ngay.slice(5, 7))}</td><td>${esc(x.gio)}</td><td>${esc(x.nv)}</td><td><a href="#" class="linkish" data-mj="${x.id}">${esc(x.viec)}</a><div class="tiny muted">${esc(x.hang_muc)}</div></td><td>${esc(x.trang_thai)}</td><td class="num">${x.tre ? x.tre + "p" : ""}</td></tr>`).join("")}</tbody></table></div></details>` : ""}`;
}

export function bindStatsAi(box) {
  if (!box) return;
  const ask = async (q) => {
    q = String(q || "").trim(); if (!q) return;
    box.querySelector("#saiQ").value = q;
    const out = box.querySelector("#saiOut"), btn = box.querySelector("#saiGo");
    btn.disabled = true; out.innerHTML = `<p class="small muted" style="margin-top:8px">🤖 AI đang tra cứu…</p>`;
    try { last = await callFn("advisor", { mode: "stats_ask", question: q }); out.innerHTML = render(last); }
    catch (e) { out.innerHTML = `<p class="small" style="color:var(--bad);margin-top:8px">${esc(errMsg(e))}</p>`; }
    finally { btn.disabled = false; }
  };
  box.addEventListener("click", (e) => {
    const c = e.target.closest("[data-saiq]"); if (c) { e.stopPropagation(); return ask(c.dataset.saiq); }
    if (e.target.closest("#saiGo")) { e.stopPropagation(); return ask(box.querySelector("#saiQ").value); }
  });
  box.querySelector("#saiQ").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ask(e.target.value); } });
}
