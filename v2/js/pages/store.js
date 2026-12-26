// Trang Thi đua siêu thị: dán số liệu realtime, xếp hạng môn, gợi ý sao
import { $, esc, fmt, toast, copyText, sortTh, sorter, applySort, dmy, modal } from "../ui.js";
import { sb, S, rpc, onChange, isManager, setting, errMsg, staffById } from "../store.js";
import * as BI from "../bi.js";
const { loadBi, dayHtml, biStaffHtml, biToolsHtml, bindBiTools } = BI;
import { loadProposals, proposalsHtml, bindProposals } from "../bi-approve.js";
import { openStaffInsight } from "../staff-insight.js";
import { storeHero } from "./health.js";   // D163
import { monBars } from "../mon-bars.js";
import { seg, press } from "../so-lieu.js";
import { goalOf, gapTo, aim, goalNote, revGoal } from "../goal.js";   // D75
import { sameProg } from "../prog-match.js";   // D90

// Bóc tách văn bản báo cáo nội bộ (giữ đúng cách làm của bản cũ)
export function parseStoreText(text) {
  const normalized = text.replace(/TỔNG/g, "\nTỔNG").replace(/AAR_DNA_HCH/g, "\nAAR_DNA_HCH").replace(/TGD_DNA_HCH/g, "\nTGD_DNA_HCH");
  const lines = normalized.split("\n").map((l) => l.trim()).filter(Boolean);
  const out = []; let name = "", type = "DOANH THU";
  for (const line of lines) {
    if (!line.startsWith("TỔNG") && !line.startsWith("AAR_DNA_HCH") && !line.startsWith("TGD_DNA_HCH")) {
      if (line.includes("DOANH THU")) { type = "DOANH THU"; name = line.split("DOANH THU")[0].trim(); }
      else if (line.includes("SỐ LƯỢNG")) { type = "SỐ LƯỢNG"; name = line.split("SỐ LƯỢNG")[0].trim(); }
      else name = line;
      continue;
    }
    const branch = line.includes("AAR_DNA_HCH") ? "AAR" : line.includes("TGD_DNA_HCH") ? "TGD" : "TỔNG";
    const clean = line.replace(/TỔNG|AAR_DNA_HCH\s*-\s*351\s*Nguyễn\s*Hữu\s*Thọ|TGD_DNA_HCH\s*-\s*351\s*Nguyễn\s*Hữu\s*Thọ/g, "").trim();
    const t = clean.match(/([0-9.,]+%?|-)/g);
    if (t && t.length >= 3) {
      const rateMonth = parseFloat(t[2].replace("%", "")) || 0;
      let rank = t[4] || "-"; if (rank !== "-" && isNaN(parseInt(rank))) rank = "-";
      out.push({ name: name || "Chưa đặt tên", type, actual: parseFloat(t[0].replace(/,/g, "")) || 0, target: parseFloat(t[1].replace(/,/g, "")) || 0,
        rateMonth, forecast: t[3] ? (parseFloat(t[3].replace("%", "")) || 0) : rateMonth, rank: String(rank), branch });
    }
  }
  return out;
}

// 4 quy tắc gợi ý sao (giống bản cũ)
export function suggest(c) {
  const f = Number(c.forecast) || 0, r = Number(c.rate_month ?? c.rateMonth) || 0, gap = Math.max(0, c.target - c.actual);
  if (r === 0 || f === 0) return { bonus: 500, penalty: 300, label: "Phá băng", cls: "bad" };
  if (f > 150) return { bonus: 100, penalty: 0, label: "Về số cao", cls: "ok" };
  if (f >= 70 && f <= 100) return { bonus: 300, penalty: 200, label: "Sát nút", cls: "warn" };
  if (gap > 0 && gap <= 5 && f >= 60) return { bonus: 400, penalty: 250, label: "Thiếu ít", cls: "warn" };
  return { bonus: 200, penalty: 100, label: "Tiêu chuẩn", cls: "mute" };
}

// "06:32 23/11" theo giờ Việt Nam
const upd = (iso) => { if (!iso) return ""; const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${p.hour}:${p.minute} ${p.day}/${p.month}`; };
let st, agent = null;
export async function render(view) {
  st = { rows: [], branch: "TỔNG", filter: "", sort: { key: "forecast", dir: -1 }, draft: null, updated: null, asOf: null, open: false };
  view.innerHTML = `
    <div class="hn hl"><div class="page-h"><div><h1>Số BI đầy đủ</h1><p>${esc(setting("STORE_NAME", ""))}</p></div>
      <div class="row"><button class="btn small" id="sCopy" type="button">Copy báo cáo</button><button class="btn small" id="sCopy70" type="button">Copy môn 70–100%</button></div></div>
    <div class="hl-body" style="gap:14px"><div class="row" id="sHist"></div>
    <div id="sBi"><p class="hn-none">Đang tải số BI…</p></div>
    ${isManager() ? `<div id="sBiQuick"></div><div id="sBiTools"></div>` : ""}
    <div class="hl-sh"><h2>Thi đua từng môn</h2></div>
    <div id="sGoal"></div>
    <div class="hs-bar">
      ${seg("sBranch", "data-b", "TỔNG", [["TỔNG", "Cả 2"], ["TGD", "TGDĐ"], ["AAR", "Topzone"]], "Siêu thị")}
      ${seg("sFilter", "data-f", "", [["", "Tất cả"], ["near", "70–100%"], ["high", "Trên 150%"], ["zero", "0%"]], "Lọc môn")}
    </div>
    <span class="hn-note" id="sUpdated"></span>
    <div id="sTable"></div>
    ${isManager() ? `<div id="sBiApprove"></div>` : ""}
    <div id="sBiStaff"></div>
    ${isManager() ? `<details class="card" id="sPaste" style="margin-top:18px"><summary class="small"><b>Nhập tay thi đua</b> <span class="muted">— chỉ dùng khi chưa có ảnh BI: dán báo cáo nội bộ, xem trước ở bảng phía trên</span></summary>
      <textarea id="sText" style="margin-top:10px;min-height:120px" placeholder="Dán nguyên văn bảng báo cáo (có các dòng TỔNG, TGD_DNA_HCH, AAR_DNA_HCH)…"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn" id="sParse" type="button">Bóc tách</button><button class="btn primary" id="sSave" type="button" disabled>Lưu cho mọi người</button><span class="muted small" id="sParseMsg"></span></div></details>` : ""}</div></div>`;
  $("#sBranch").onclick = (e) => { const b = e.target.closest("[data-b]"); if (!b) return; press($("#sBranch"), b); st.branch = b.dataset.b; draw(); };
  $("#sFilter").onclick = (e) => { const b = e.target.closest("[data-f]"); if (!b) return; press($("#sFilter"), b); st.filter = b.dataset.f; draw(); };
  $("#sTable").addEventListener("toggle", (e) => { if (e.target.dataset?.k === "full") st.open = e.target.open; }, true);
  $("#sTable").addEventListener("click", (e) => { const mb = e.target.closest("[data-mon]"); if (mb) { e.stopPropagation(); return progWho(mb.dataset.mon); } const pr = e.target.closest("tr[data-prog]"); if (pr && !e.target.closest("th")) return progWho(pr.dataset.prog); const th = e.target.closest("th[data-sort]"); if (th) { sorter(st.sort, th.dataset.sort); draw(); } });
  $("#sCopy").onclick = () => copyReport(false);
  $("#sCopy70").onclick = () => copyReport(true);
  if (isManager()) {
    $("#sParse").onclick = () => {
      const parsed = parseStoreText($("#sText").value);
      if (!parsed.length) { $("#sParseMsg").textContent = "Không nhận ra dữ liệu — kiểm tra lại đoạn dán."; return; }
      st.draft = parsed; $("#sSave").disabled = false;
      $("#sParseMsg").textContent = `Bóc tách được ${parsed.length} dòng — xem trước bên dưới, bấm Lưu để cập nhật cho mọi người.`;
      draw();
    };
    $("#sSave").onclick = async () => {
      try { const r = await rpc("save_store_contest", { p_rows: st.draft }); toast(`Đã lưu ${r.rows} dòng`); st.draft = null; $("#sSave").disabled = true; $("#sText").value = ""; $("#sParseMsg").textContent = ""; load(); }
      catch (e) { toast(errMsg(e), 4000); }
    };
  }
  // D53 + 10/12: 📸 Agent Số liệu trực tiếp thay thẻ "Cập nhật số hôm nay" (giữ nguyên: ảnh hôm nay, úp ảnh, bảng kiểm; thêm bản tin nhanh)
  if (isManager()) import("../bi-live.js").then((m) => { if ($("#sBiQuick")) agent = m.liveAgentCard($("#sBiQuick"), { onChange: () => load() }); if (st.bi && !st.asOf) agent?.update(st.bi); else if (!st.bi && st.loaded) agent?.refresh(); }).catch(() => {});
  await load();
  const off = onChange((w) => { if (w === "contest") load(); });
  return () => { off(); agent?.stop(); agent = null; };
}

async function load() {
  if (!$("#sTable")) return;
  const [{ data, error }, bi, props] = await Promise.all([sb.from("store_contest").select("*").order("sort"), loadBi(st.asOf).catch(() => null),
    isManager() ? loadProposals().catch(() => null) : null]);
  if (error) { $("#sTable").innerHTML = `<div class="banner bad"><div>${esc(errMsg(error))}</div></div>`; return; }
  if (!$("#sTable")) return;
  // 📅 Lịch sử: xem số của 1 ngày đã cập nhật (bảng thi đua dựng lại từ ảnh BC Thi đua của ngày đó)
  const hist = st.asOf && bi ? bi.contestRows : null;
  st.rows = hist || data; st.updated = st.rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), "");
  st.bi = bi; st.loaded = true;
  if (agent) { if (bi && !st.asOf) agent.update(bi); else if (!bi) agent.refresh(); }
  const hb = $("#sHist");
  if (hb && bi?.dates?.length) {
    hb.innerHTML = `<label class="small" style="display:flex;align-items:center;gap:6px">Xem số ngày <select id="sAsOf" style="width:auto"><option value="">Mới nhất</option>${bi.dates.map((d) => `<option value="${d}" ${d === st.asOf ? "selected" : ""}>${dmy(d)}</option>`).join("")}</select></label>
      ${st.asOf ? `<span class="pill warn">Đang xem ngày cũ, số tới hết ${dmy(st.asOf)}</span><button class="btn small" type="button" id="sAsOfNow">Về mới nhất</button>` : `<span class="tiny muted">Chọn ngày để xem lại số hôm đó</span>`}`;
    $("#sAsOf").onchange = (e) => { st.asOf = e.target.value || null; load(); };
    if ($("#sAsOfNow")) $("#sAsOfNow").onclick = () => { st.asOf = null; load(); };
  }
  if (!bi) $("#sBi").innerHTML = "";
  if (bi) {
    $("#sBi").innerHTML = revHtml(bi);
    $("#sBiStaff").innerHTML = biStaffHtml(bi, (id) => staffById(id)?.name);
    $("#sBiStaff").onclick = (e) => { const r = e.target.closest("[data-insight]"); if (r) openStaffInsight(r.dataset.insight); };   // B16d phân tích NV
    const tools = $("#sBiTools");
    const ap = $("#sBiApprove");
    if (ap && props) { const sel = new Set([...ap.querySelectorAll(".bi-prop")].filter((c) => !c.querySelector(".bp-sel")?.checked).map((c) => c.dataset.pid));
      ap.innerHTML = proposalsHtml(props); sel.forEach((id) => { const c = ap.querySelector(`.bi-prop[data-pid="${id}"] .bp-sel`); if (c) c.checked = false; }); bindProposals(ap, load); }
    if (tools && !BI.biBusy?.on) { const open = tools.querySelector("details")?.open; tools.innerHTML = biToolsHtml(bi); if (open) tools.querySelector("details").open = true; bindBiTools(tools, load, bi); }
  }
  draw();
}

// D163: 3 khối lớn như Sức khỏe, kèm SSG, bill, trả chậm của từng siêu thị
function revHtml(bi) {
  if (!bi.total) return `<section class="hn-card"><p class="hn-none">Chưa có ảnh Doanh thu ${st.asOf ? `tới ngày ${dmy(st.asOf)}` : "tháng này"}.</p></section>${dayHtml(bi)}`;
  const g = revGoal(), hist = !!st.asOf, ex = (p) => { const v = p?.v || {}; return [p?.fc != null ? `Dự kiến ${fmt(p.fc, 0)} tr` : "", v.ssg_pct != null ? `SSG ${fmt(v.ssg_pct, 1)}%` : "", v.bills ? `${fmt(v.bills)} bill` : "", v.installment_pct ? `trả chậm ${fmt(v.installment_pct, 1)}%` : ""].filter(Boolean).join(" · "); };
  return `<div class="hl-col"><div class="hl-sh"><h2>Doanh thu tháng ${esc((bi.month || "").slice(5, 7))}</h2></div><p class="hn-note" style="margin:0!important">Số BI tới hết ${bi.through ? dmy(bi.through) : "?"}, ngày ${bi.days.el ?? "?"}/${bi.days.tot ?? "?"}. Cập nhật ${upd(bi.revAt) || "—"}${bi.revCap ? `, BI chụp ${upd(bi.revCap)}` : ""}</p>
    ${storeHero("ALL", bi, g, { hist, extra: ex(bi.total) })}<div class="hs-two">${["TGD", "AAR"].filter((c) => bi.rev[c]).map((c) => storeHero(c, bi, g, { hist, extra: ex(bi.rev[c]) })).join("")}</div>${dayHtml(bi)}</div>`;
}

function current() {
  const src = st.draft ? st.draft.map((r) => ({ ...r, rate_month: r.rateMonth })) : st.rows;
  return src.filter((r) => r.branch === st.branch).filter((r) => {
    const f = Number(r.forecast) || 0;
    if (st.filter === "near") return f >= 70 && f <= 100;
    if (st.filter === "high") return f > 150;
    if (st.filter === "zero") return f === 0;
    return true;
  }).map((r) => {
    const gap = Number(r.target) ? gapTo(r.actual, r.target, goalOf(r.name)) : 0;   // D75: còn thiếu tới mục tiêu siêu thị
    return { ...r, rankNum: parseInt(r.rank) || 9999, sug: suggest(r), gap, perDay: gap ? gap / Math.max(1, daysLeft()) : 0 };
  });
}
// Số ngày còn lại để bán: theo ảnh BI (21/30 → 9 ngày), không có thì theo lịch (tính cả hôm nay)
function daysLeft() {
  if (st.bi?.days?.left !== null && st.bi?.days?.left !== undefined) return st.bi.days.left;
  const d = new Date(Date.now() + 7 * 36e5), tot = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return tot - d.getUTCDate() + 1;
}

function draw() {
  if (!$("#sTable")) return;
  $("#sGoal").innerHTML = goalNote();
  const all = (st.draft ? st.draft : st.rows).filter((r) => r.branch === st.branch);
  const zero = all.filter((r) => !Number(r.forecast)).length;
  $("#sUpdated").innerHTML = st.draft ? '<span class="pill warn">Bản xem trước — chưa lưu</span>' : st.updated ? `${all.length} môn${zero ? `, ${zero} môn chưa phát sinh` : ""}. Cập nhật ${upd(st.updated)}${st.bi?.contestCap ? `, BI chụp ${upd(st.bi.contestCap)}` : ""}` : "";
  const list = applySort(current(), st.sort);
  if (!list.length) { $("#sTable").innerHTML = `<section class="hn-card"><p class="hn-none">${all.length ? "Không có môn nào trong nhóm này" : "Chưa có số liệu"}.</p></section>`; return; }
  const u = (r, v) => fmt(v, r.type === "SỐ LƯỢNG" ? 1 : 2);
  $("#sTable").innerHTML = `<section class="hn-card">${monBars(list.map((r) => ({ ...r, fc: Number(r.forecast) || 0 })), (r) => ({ sub: `Đạt ${fmt(r.actual, 2)} / ${fmt(r.target, 2)}${r.rank === "-" ? "" : `, hạng vùng ${r.rank}`}`, act: !Number(r.target) ? ["—", "chưa có target"] : r.gap ? [u(r, r.perDay), "cần mỗi ngày"] : ["Đủ", "đã tới đích"] }))}
    <p class="hn-note">Thanh là dự kiến cuối tháng, vạch đậm là 100%. Bấm tên môn để xem ai bán.</p></section>
    <details class="hn-det" data-k="full" ${st.open ? "open" : ""}><summary>Bảng đầy đủ: thiếu tới đích, % tháng, gợi ý sao</summary><div class="tbl-wrap"><table><thead><tr><th>#</th>${sortTh(st.sort, "name", "Môn thi đua")}${sortTh(st.sort, "actual", "Đạt", "num")}${sortTh(st.sort, "target", "Target", "num")}${sortTh(st.sort, "gap", "Thiếu tới đích", "num")}${sortTh(st.sort, "perDay", `Cần/ngày (${daysLeft()}n)`, "num")}${sortTh(st.sort, "rate_month", "% HT tháng", "num")}${sortTh(st.sort, "forecast", "% Dự báo")}${sortTh(st.sort, "rankNum", "Hạng vùng", "num")}<th>Gợi ý sao</th></tr></thead><tbody>
    ${list.map((r, i) => { const f = Number(r.forecast) || 0; return `<tr class="click" data-prog="${esc(r.name)}" title="Bấm xem ai bán môn này"><td class="muted">${i + 1}</td><td><b>${esc(r.name)}</b><div class="tiny muted">${esc(r.type)}</div></td>
      <td class="num">${fmt(r.actual, 2)}</td><td class="num">${fmt(r.target, 2)}${Number(r.target) && goalOf(r.name) > 100 ? `<div class="tiny muted">đích ${fmt(aim(r.target, goalOf(r.name)), 2)}</div>` : ""}</td>
      <td class="num">${!Number(r.target) ? '<span class="muted">—</span>' : r.gap ? fmt(r.gap, 2) : '<span class="pos">Đủ</span>'}</td><td class="num">${r.gap ? `<b>${fmt(r.perDay, r.type === "SỐ LƯỢNG" ? 1 : 2)}</b>` : '<span class="muted">—</span>'}</td><td class="num">${fmt(r.rate_month, 1)}%</td>
      <td><div class="row" style="gap:6px;flex-wrap:nowrap"><div class="bar ${f >= 100 ? "" : f >= 70 ? "mid" : "low"}" style="width:80px"><i style="width:${Math.min(100, f)}%"></i></div><b class="small">${fmt(f, 1)}%</b></div></td>
      <td class="num">${r.rank === "-" ? '<span class="muted">—</span>' : esc(r.rank)}</td>
      <td><span class="pill ${r.sug.cls}">${r.sug.label}</span> <span class="small">+${r.sug.bonus} / −${r.sug.penalty}</span></td></tr>`; }).join("")}
    </tbody></table></div></details>`;
}

async function copyReport(onlyNear) {
  const list = current().filter((r) => !onlyNear || (r.forecast >= 70 && r.forecast <= 100)).sort((a, b) => b.forecast - a.forecast);
  const label = { TỔNG: "TOÀN SIÊU THỊ", TGD: "TGDĐ", AAR: "TOPZONE" }[st.branch];
  const text = [`📊 TIẾN ĐỘ THI ĐUA ${label}${onlyNear ? " – MÔN 70–100%" : ""}`, `${setting("STORE_NAME", "")} · ${dmy(new Date().toISOString().slice(0, 10))}`, `🚩 Mục tiêu chung siêu thị: ${goalOf("")}%`, "",
    ...list.map((r, i) => `${i + 1}. ${r.name} (${r.type})\n   • Đạt ${fmt(r.actual, 2)} / ${fmt(r.target, 2)} · Tháng ${fmt(r.rate_month, 1)}% · Dự báo ${fmt(r.forecast, 1)}%${r.rank !== "-" ? " · Hạng " + r.rank : ""}${r.gap ? `\n   • Còn thiếu tới đích ${fmt(r.gap, 2)} → cần ${fmt(r.perDay, 2)}/ngày (${daysLeft()} ngày)` : ""}`)].join("\n");
  toast((await copyText(text)) ? "Đã copy" : "Không copy được");
}

// D90: bấm 1 môn thi đua → xem NV nào bán (map từ thẻ BI từng NV: % của NV ở môn đó; môn "chưa có số" = chưa bán)
async function progWho(name) {
  let cards; try { cards = (await rpc("staff_board", {})) || []; } catch (e) { return toast(errMsg(e), 4000); }   // mọi thành viên xem được (NV không đọc trực tiếp thẻ người khác)
  if (!cards.length) return toast("Chưa có thẻ BI nhân viên để biết ai bán — úp ảnh thẻ NV ở 📥 Số liệu BI", 4500);
  const list = [];
  for (const c of cards) {
    const nm = staffById(c.staff_id)?.name || c.name || "?", p = (c.programs || []).find((x) => sameProg(x.name, name));
    if (p) list.push({ nm, id: c.staff_id, pct: Number(p.pct) || 0, has: true });
    else if ((c.nodata || []).some((x) => sameProg(x, name))) list.push({ nm, id: c.staff_id, pct: 0, has: false });
  }
  list.sort((a, b) => b.pct - a.pct);
  const sold = list.filter((x) => x.pct > 0).length, st1 = (p) => (p >= 100 ? ["đạt", "pos"] : p >= 70 ? ["sát nút", ""] : p > 0 ? ["đang bán", ""] : ["chưa bán", "neg"]);
  await modal(`<h3>${esc(name)} — ai bán?</h3>
    <p class="small"><b>${sold}</b>/${cards.length} NV đã có số · <b>${list.filter((x) => x.pct >= 100).length}</b> NV đạt 100% · <b>${cards.length - sold}</b> NV chưa bán${list.length < cards.length ? ` <span class="muted">(${cards.length - list.length} thẻ không có môn này)</span>` : ""}</p>
    ${list.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Nhân viên</th><th>% môn của NV</th><th>Trạng thái</th></tr></thead><tbody>${list.map((x, i) => { const [lb, cl] = st1(x.pct); return `<tr><td class="muted">${i + 1}</td><td><b>${esc(x.nm)}</b><div class="tiny muted">${esc(x.id)}</div></td><td><div class="row" style="gap:6px;flex-wrap:nowrap"><div class="bar ${x.pct >= 100 ? "" : x.pct >= 70 ? "mid" : "low"}" style="width:80px"><i style="width:${Math.min(100, x.pct)}%"></i></div><b class="small">${fmt(x.pct, 1)}%</b></div></td><td class="${cl}">${lb}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="muted">Chưa thẻ NV nào có môn này.</p>`}
    <p class="tiny muted">Số từ thẻ BI từng NV (% theo target riêng của NV), tới hết ${(() => { const th = cards.map((c) => c.through).filter(Boolean).sort().pop(); return th ? dmy(th) : "?"; })()}.</p>
    <div class="modal-actions"><button class="btn primary" data-v="ok">Đóng</button></div>`);
}