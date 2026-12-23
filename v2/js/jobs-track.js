// 📊 Theo dõi công việc cho QL (30/11/2026, chủ quản chốt): Tổng quan theo hạng mục · Theo hạng mục · Theo nhân viên · Kết quả báo cáo
//  • % hoàn thành = việc đã nộp / việc đã tới hạn (việc chưa tới hạn không tính; việc được miễn, việc thông báo "bấm Đã nhận" không tính)
//  • Điểm việc (JOB_SCORE, chỉnh ở ⚙️ Thiết lập → Hạng mục & điểm): hàng ngày 1 · hàng tuần 3 · hàng tháng 5 · phát sinh 2;
//    đúng hạn đủ điểm, nộp trễ × 0.5, bỏ lỡ / quá hạn chưa nộp × 0. Điểm % = đạt / tối đa. Chỉ hiển thị, chưa cộng vào xếp hạng.
//  • Loại việc: việc lặp lại mỗi ngày (hoặc ≥ 5 ngày / tuần) = hàng ngày; lặp vài ngày / tuần = hàng tuần; mẫu có freq "monthly" = hàng tháng; giao tay = phát sinh
import { $, esc, toast, modal, vnToday, addDays, dm, dow, dmy, shortName, weekStart, monthStart } from "./ui.js";
import { sb, S, rpc, callFn, setting, staffById, visibleStaff, depts, errMsg } from "./store.js";
import { loadTypes, typeOf, stateOf, xState, STATE, vnAt, whenTxt, nPhotos, thumb, openManage, minsTxt } from "./jobs-common.js";

export const FREQ = { daily: ["📅", "Hàng ngày"], weekly: ["🗓️", "Hàng tuần"], monthly: ["📆", "Hàng tháng"], adhoc: ["⚡", "Phát sinh"] };
// wrong: việc QL từ chối vì báo cáo sai (jobs.rejects > 0) → không đạt, điểm = wrong × điểm việc (mặc định −0.5 = trừ 50%)
export const scoreCfg = () => ({ daily: 1, weekly: 3, monthly: 5, adhoc: 2, late: 0.5, miss: 0, wrong: -0.5, ...(setting("JOB_SCORE", {}) || {}) });
export function freqOf(j, useOv = true) {
  // việc dời lịch / nộp bù: mẫu lặp lại của việc gốc nằm trong src "moved:<id>:t<mẫu>"
  const tid = j.template_id || Number((String(j.src || "").match(/^(?:moved|late):\d+:t(\d+)/) || [])[1]) || null;
  if (!tid) return "adhoc";
  const r = S.jobTpl?.[tid] || {};
  const ov = useOv ? (setting("JOB_FREQ", {}) || {})[tid] : null;
  if (ov && FREQ[ov]) return ov;
  if (r.freq && FREQ[r.freq]) return r.freq;
  if (r.days === "daily" || (Array.isArray(r.days) && r.days.length >= 5)) return "daily";
  return "weekly";
}
// 1 việc → { due, ok (đúng hạn), late, miss, open (chưa tới hạn), max, got }
export function scoreJob(j, C = scoreCfg(), now = Date.now()) {
  const st = stateOf(j, now), pts = Number(C[freqOf(j)]) || 0;
  if (j.info) return { skip: true, st };
  if (j.excused) return { skip: true, st: xState(j), moved: xState(j) === "moved", exc: xState(j) === "excused" };   // dời lịch / được miễn: không tính %, đếm riêng
  if (Number(j.rejects) > 0) return { due: true, wrong: true, st, max: pts, got: pts * (Number(C.wrong) || 0) };   // 🚫 báo cáo sai
  if (st === "todo" || st === "soon") return { open: true, st, max: 0, got: 0 };
  const got = st === "done" ? pts : st === "late" ? pts * (Number(C.late) || 0) : pts * (Number(C.miss) || 0);
  return { due: true, ok: st === "done", late: st === "late", miss: st === "missed" || st === "over", st, max: pts, got };
}
export function agg(list, C = scoreCfg()) {
  const a = { n: 0, due: 0, done: 0, ok: 0, late: 0, miss: 0, open: 0, max: 0, got: 0, ph: 0, moved: 0, exc: 0, wrong: 0 }, now = Date.now();
  for (const j of list) {
    const s = scoreJob(j, C, now); if (s.moved) a.moved++; if (s.exc) a.exc++; if (s.skip) continue;
    a.n++; a.ph += nPhotos(j);
    if (s.open) { a.open++; continue; }
    a.due++; a.max += s.max; a.got += s.got;
    if (s.wrong) a.wrong++; else if (s.ok) { a.ok++; a.done++; } else if (s.late) { a.late++; a.done++; } else a.miss++;
  }
  a.pct = a.due ? Math.round((a.done * 100) / a.due) : null;
  a.pctOk = a.due ? Math.round((a.ok * 100) / a.due) : null;
  a.score = a.max ? Math.round((a.got * 100) / a.max) : null;
  return a;
}
// tên việc gốc (bỏ "↔ " của việc dời lịch, "Nộp bù: " của việc nộp bù) — gộp chung 1 đầu việc
const tkey = (s) => String(s || "").replace(/^(↔\s*|Nộp bù:\s*)+/, "");
const cls = (p) => (p === null ? "mute" : p >= 90 ? "ok" : p >= 70 ? "warn" : "bad");
const pctTxt = (p) => (p === null ? "—" : p + "%");
const bar = (p, w = "100%") => `<div class="bar ${p === null ? "" : p >= 90 ? "" : p >= 70 ? "mid" : "low"}" style="width:${w}"><i style="width:${Math.max(0, Math.min(100, p ?? 0))}%"></i></div>`;
const fmtPt = (x) => (Math.round(x * 10) / 10).toLocaleString("vi-VN");

// ---------- bộ lọc chung (khoảng ngày + bộ phận) ----------
export const T = { from: weekStart(vnToday()), to: vnToday(), dept: "", type: "", staff: "", rf: "", rs: "done", rq: "" };
const vnStart = (d) => new Date(`${d}T00:00:00+07:00`).toISOString();
const RANGES = () => ({ today: ["Hôm nay", vnToday(), vnToday()], yday: ["Hôm qua", addDays(vnToday(), -1), addDays(vnToday(), -1)], week: ["Tuần này", weekStart(vnToday()), vnToday()],
  lastweek: ["Tuần trước", addDays(weekStart(vnToday()), -7), addDays(weekStart(vnToday()), -1)], month: ["Tháng này", monthStart(vnToday()), vnToday()] });
function filterBar(extra = "") {
  const R = RANGES(), on = Object.entries(R).find(([, [, a, b]]) => a === T.from && b === T.to)?.[0];
  return `<div class="jt-filter card">
    <div class="row" style="gap:6px"><div class="seg">${Object.entries(R).map(([k, [l]]) => `<button type="button" data-rg="${k}" class="${k === on ? "on" : ""}">${l}</button>`).join("")}</div>
      <input type="date" id="tFrom" value="${T.from}" style="width:auto"> – <input type="date" id="tTo" value="${T.to}" style="width:auto">
      ${depts().length > 1 ? `<select id="tDept" style="width:auto"><option value="">Mọi bộ phận</option>${depts().map((d) => `<option ${T.dept === d ? "selected" : ""}>${esc(d)}</option>`).join("")}</select>` : ""}${extra}</div></div>`;
}
function bindFilter(body, redraw) {
  const R = RANGES();
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-rg]"); if (b) { [, T.from, T.to] = R[b.dataset.rg]; redraw(); } });
  body.addEventListener("change", (e) => {
    if (e.target.id === "tFrom" || e.target.id === "tTo") { T.from = $("#tFrom").value || T.from; T.to = $("#tTo").value || T.to; if (T.to < T.from) T.to = T.from; redraw(); }
    if (e.target.id === "tDept") { T.dept = e.target.value; redraw(); }
  });
}
async function loadJobs() {
  await loadTypes().catch(() => {});
  const { data, error } = await sb.from("jobs").select("id,type_id,template_id,staff_id,title,due_at,status,done_at,done_staff,late_min,penalty,photos,checks,checklist,note,excused,info,proof,links,src,rejects,reject_note")
    .gte("due_at", vnStart(T.from)).lt("due_at", vnStart(addDays(T.to, 1))).order("due_at", { ascending: false }).limit(6000);
  if (error) throw error;
  const staff = visibleStaff().filter((s) => !T.dept || s.dept === T.dept), ids = new Set(staff.map((s) => s.id));
  return { staff, jobs: (data || []).filter((j) => ids.has(j.staff_id)) };
}
const typesOf = (jobs) => {
  const ids = [...new Set(jobs.map((j) => j.type_id || 0))];
  const order = (id) => { const t = typeOf(id); return t ? t.sort * 1e6 + t.id : 9e12; };
  return ids.sort((a, b) => order(a) - order(b)).map((id) => ({ id, t: typeOf(id) || { icon: "📌", name: "Việc khác" }, l: jobs.filter((j) => (j.type_id || 0) === id) }));
};
const kpis = (a) => `<div class="stats jt-kpi">
  <div class="stat"><small>% hoàn thành</small><b class="c-${cls(a.pct)}">${pctTxt(a.pct)}</b><span class="tiny muted">${a.done}/${a.due} việc tới hạn</span></div>
  <div class="stat"><small>Điểm việc</small><b class="c-${cls(a.score)}">${pctTxt(a.score)}</b><span class="tiny muted">${fmtPt(a.got)}/${fmtPt(a.max)} điểm</span></div>
  <div class="stat"><small>Đúng hạn</small><b style="color:var(--ok)">${a.ok}</b><span class="tiny muted">${pctTxt(a.pctOk)}</span></div>
  <div class="stat"><small>Nộp trễ</small><b style="color:var(--warn)">${a.late}</b></div>
  <div class="stat"><small>Bỏ lỡ / quá hạn</small><b style="color:var(--bad)">${a.miss}</b>${a.miss ? '<button type="button" class="hn-link" data-golate>Xem việc trễ</button>' : ""}</div>
  <div class="stat"><small>🚫 Báo cáo sai</small><b style="color:var(--bad)">${a.wrong}</b><span class="tiny muted">QL từ chối · trừ ${Math.round(-scoreCfg().wrong * 100)}% điểm</span></div>
  <div class="stat"><small>Chưa tới hạn</small><b>${a.open}</b></div>
  <div class="stat"><small>↔ Dời lịch</small><b style="color:var(--info)">${a.moved}</b><span class="tiny muted">${a.exc ? a.exc + " được miễn · " : ""}không tính %</span></div></div>`;
const freqRow = (jobs, C) => `<div class="jt-freq">${Object.entries(FREQ).map(([k, [ic, l]]) => { const a = agg(jobs.filter((j) => freqOf(j) === k), C); return a.n ? `<span class="pill ${cls(a.score)}" title="${a.done}/${a.due} việc tới hạn · ${fmtPt(a.got)}/${fmtPt(a.max)} điểm">${ic} ${l} ${pctTxt(a.score)}</span>` : ""; }).join("")}</div>`;
const empty = (t) => `<div class="empty">${t}</div>`;
// Mỗi lần vẽ: khung mới (sự kiện gắn vào khung này, không bị cộng dồn qua các lần vẽ lại)
const fresh = (b) => { const d = document.createElement("div"); b.replaceChildren(d); return d; };

// =================== Tổng quan: thẻ từng hạng mục ===================
export async function overviewTab(body, alive, go) {
  const { staff, jobs } = await loadJobs(); if (!alive()) return;
  body = fresh(body);
  const C = scoreCfg(), A = agg(jobs, C), types = typesOf(jobs);
  const per = staff.map((s) => ({ s, a: agg(jobs.filter((j) => j.staff_id === s.id), C) })).filter((x) => x.a.n).sort((a, b) => (b.a.score ?? -1) - (a.a.score ?? -1));
  body.innerHTML = `${filterBar()}${kpis(A)}${freqRow(jobs, C)}
    <h3 class="td-sec">🗂️ Theo hạng mục <span class="tiny muted">· bấm thẻ để xem từng NV</span></h3>
    ${!types.length ? empty("Không có việc trong khoảng này.") : `<div class="jt-cards">${types.map(({ id, t, l }) => { const a = agg(l, C);
      return `<button type="button" class="jt-card" data-cat="${id}"><div class="jt-card-h"><span class="jt-ic">${esc(t.icon)}</span><b>${esc(t.name)}</b><span class="pill ${cls(a.pct)}">${pctTxt(a.pct)}</span></div>
        ${bar(a.pct)}<div class="jt-card-k"><span>✅ ${a.done}/${a.due}</span><span>⭐ ${pctTxt(a.score)}</span>${a.late ? `<span class="c-warn">⏰ ${a.late}</span>` : ""}${a.miss ? `<span class="c-bad">❌ ${a.miss}</span>` : ""}${a.wrong ? `<span class="c-bad">🚫 ${a.wrong}</span>` : ""}${a.open ? `<span class="muted">⏳ ${a.open}</span>` : ""}${a.moved ? `<span style="color:var(--info)">↔ ${a.moved}</span>` : ""}</div></button>`; }).join("")}</div>`}
    ${per.length ? `<h3 class="td-sec">👥 Theo nhân viên <span class="tiny muted">· xếp theo điểm việc · bấm tên xem chi tiết</span></h3>
    <div class="tbl-wrap"><table class="nosort"><thead><tr><th>#</th><th>Nhân viên</th><th>% hoàn thành</th><th class="num">Điểm việc</th><th class="num">Đúng hạn</th><th class="num">Trễ</th><th class="num">Bỏ lỡ</th><th class="num">🚫 Sai</th><th class="num">↔ Dời</th><th class="num">Chưa tới hạn</th></tr></thead><tbody>
      ${per.map(({ s, a }, i) => `<tr class="click" data-st="${esc(s.id)}"><td class="muted">${i + 1}</td><td><b>${esc(s.name)}</b><div class="tiny muted">${esc(s.dept)}</div></td>
        <td><div class="row" style="gap:6px;flex-wrap:nowrap">${bar(a.pct, "80px")}<b class="small">${pctTxt(a.pct)}</b></div></td><td class="num"><b class="c-${cls(a.score)}">${pctTxt(a.score)}</b><div class="tiny muted">${fmtPt(a.got)}/${fmtPt(a.max)}</div></td>
        <td class="num">${a.ok}</td><td class="num ${a.late ? "c-warn" : ""}">${a.late || ""}</td><td class="num ${a.miss ? "c-bad" : ""}">${a.miss || ""}</td><td class="num ${a.wrong ? "c-bad" : ""}">${a.wrong || ""}</td><td class="num" style="color:var(--info)">${a.moved || ""}</td><td class="num muted">${a.open || ""}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  bindFilter(body, () => go("overview"));
  body.addEventListener("click", (e) => {
    const c = e.target.closest("[data-cat]"); if (c) { T.type = c.dataset.cat; return go("cat"); }
    const s = e.target.closest("[data-st]"); if (s) { T.staff = s.dataset.st; return go("staff"); }
  });
}

// =================== Theo hạng mục: 1 hạng mục → từng NV + từng đầu việc ===================
export async function catTab(body, alive, go) {
  const { staff, jobs } = await loadJobs(); if (!alive()) return;
  body = fresh(body);
  const C = scoreCfg(), types = typesOf(jobs);
  if (!types.some((x) => String(x.id) === String(T.type))) T.type = types[0] ? String(types[0].id) : "";
  const cur = types.find((x) => String(x.id) === String(T.type)), l = cur?.l || [], A = agg(l, C);
  const per = staff.map((s) => ({ s, a: agg(l.filter((j) => j.staff_id === s.id), C) })).filter((x) => x.a.n).sort((a, b) => (b.a.pct ?? -1) - (a.a.pct ?? -1));
  const titles = [...new Set(l.map((j) => tkey(j.title)))].map((t) => ({ t, a: agg(l.filter((j) => tkey(j.title) === t), C), f: freqOf(l.find((j) => tkey(j.title) === t)) })).sort((a, b) => (a.a.pct ?? 101) - (b.a.pct ?? 101));
  const sel = `<select id="tCat" style="width:auto">${types.map(({ id, t, l: x }) => `<option value="${id}" ${String(id) === String(T.type) ? "selected" : ""}>${esc(t.icon)} ${esc(t.name)} (${x.length})</option>`).join("")}</select>`;
  body.innerHTML = `${filterBar(sel)}
    ${!cur ? empty("Không có việc trong khoảng này.") : `<h3 class="td-sec">${esc(cur.t.icon)} ${esc(cur.t.name)} <span class="tiny muted">· ${dm(T.from)}–${dm(T.to)}</span></h3>${kpis(A)}${freqRow(l, C)}
    <div class="grid2">
      <div class="card"><div class="card-h"><h3>👥 Nhân viên</h3><span class="tiny muted">bấm tên xem chi tiết</span></div>
        <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Nhân viên</th><th>% hoàn thành</th><th class="num">Điểm</th><th class="num">Trễ</th><th class="num">Bỏ lỡ</th><th class="num">🚫 Sai</th><th class="num">↔ Dời</th></tr></thead><tbody>
        ${per.map(({ s, a }) => `<tr class="click" data-st="${esc(s.id)}"><td><b>${esc(shortName(s.name))}</b></td><td><div class="row" style="gap:6px;flex-wrap:nowrap">${bar(a.pct, "70px")}<span class="small">${pctTxt(a.pct)} <span class="muted">(${a.done}/${a.due})</span></span></div></td>
          <td class="num c-${cls(a.score)}"><b>${pctTxt(a.score)}</b></td><td class="num ${a.late ? "c-warn" : ""}">${a.late || ""}</td><td class="num ${a.miss ? "c-bad" : ""}">${a.miss || ""}</td><td class="num ${a.wrong ? "c-bad" : ""}">${a.wrong || ""}</td><td class="num" style="color:var(--info)">${a.moved || ""}</td></tr>`).join("")}</tbody></table></div></div>
      <div class="card"><div class="card-h"><h3>📋 Từng đầu việc</h3><span class="tiny muted">thấp nhất lên đầu · bấm xem ảnh nộp</span></div>
        <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Việc</th><th>Loại</th><th>% xong</th><th class="num">Bỏ lỡ</th><th class="num">🚫 Sai</th><th class="num">↔ Dời</th></tr></thead><tbody>
        ${titles.map(({ t, a, f }) => `<tr class="click" data-title="${esc(t)}"><td>${esc(t)}</td><td class="small">${FREQ[f][0]} ${FREQ[f][1]}</td><td><span class="pill ${cls(a.pct)}">${pctTxt(a.pct)}</span> <span class="tiny muted">${a.done}/${a.due}</span></td><td class="num ${a.miss ? "c-bad" : ""}">${a.miss || ""}</td><td class="num ${a.wrong ? "c-bad" : ""}">${a.wrong || ""}</td><td class="num" style="color:var(--info)">${a.moved || ""}</td></tr>`).join("")}</tbody></table></div></div>
    </div>`}`;
  bindFilter(body, () => go("cat"));
  body.addEventListener("change", (e) => { if (e.target.id === "tCat") { T.type = e.target.value; go("cat"); } });
  body.addEventListener("click", (e) => {
    const s = e.target.closest("[data-st]"); if (s) { T.staff = s.dataset.st; return go("staff"); }
    const t = e.target.closest("[data-title]"); if (t) { T.rf = String(T.type); T.rq = t.dataset.title; T.rs = ""; return go("results"); }
  });
}

// =================== Theo nhân viên ===================
export async function staffTab(body, alive, go) {
  const { staff, jobs } = await loadJobs(); if (!alive()) return;
  body = fresh(body);
  const C = scoreCfg(), withJobs = staff.filter((s) => jobs.some((j) => j.staff_id === s.id));
  if (!withJobs.some((s) => s.id === T.staff)) T.staff = withJobs[0]?.id || "";
  const s = staffById(T.staff), l = jobs.filter((j) => j.staff_id === T.staff), A = agg(l, C), types = typesOf(l);
  const team = agg(jobs, C);
  const days = []; for (let d = T.from; d <= T.to && days.length < 31; d = addDays(d, 1)) days.push(d);
  const sel = `<select id="tStaff" style="width:auto">${withJobs.map((x) => `<option value="${esc(x.id)}" ${x.id === T.staff ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>`;
  const recent = l.filter((j) => j.status !== "todo").slice(0, 12);
  body.innerHTML = `${filterBar(sel)}
    ${!s ? empty("Không có nhân viên nào có việc trong khoảng này.") : `<h3 class="td-sec">🧑 ${esc(s.name)} <span class="tiny muted">· ${esc(s.dept)} · cả đội: hoàn thành ${pctTxt(team.pct)}, điểm ${pctTxt(team.score)}</span></h3>${kpis(A)}${freqRow(l, C)}
    <div class="grid2">
      <div class="card"><div class="card-h"><h3>🗂️ Theo hạng mục</h3></div>
        <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Hạng mục</th><th>% hoàn thành</th><th class="num">Điểm</th><th class="num">Trễ</th><th class="num">Bỏ lỡ</th><th class="num">🚫 Sai</th><th class="num">↔ Dời</th></tr></thead><tbody>
        ${types.map(({ id, t, l: x }) => { const a = agg(x, C); return `<tr class="click" data-cat="${id}"><td>${esc(t.icon)} ${esc(t.name)}</td><td><div class="row" style="gap:6px;flex-wrap:nowrap">${bar(a.pct, "70px")}<span class="small">${pctTxt(a.pct)} <span class="muted">(${a.done}/${a.due})</span></span></div></td><td class="num c-${cls(a.score)}"><b>${pctTxt(a.score)}</b></td><td class="num ${a.late ? "c-warn" : ""}">${a.late || ""}</td><td class="num ${a.miss ? "c-bad" : ""}">${a.miss || ""}</td><td class="num ${a.wrong ? "c-bad" : ""}">${a.wrong || ""}</td><td class="num" style="color:var(--info)">${a.moved || ""}</td></tr>`; }).join("")}</tbody></table></div></div>
      <div class="card"><div class="card-h"><h3>📅 Từng ngày</h3><span class="tiny muted">% hoàn thành việc tới hạn</span></div>
        <div class="jt-days">${days.map((d) => { const a = agg(l.filter((j) => vnAt(j.due_at).date === d), C); return `<div class="jt-day ${a.n ? "c-" + cls(a.pct) : "muted"}" title="${a.done}/${a.due} việc tới hạn${a.miss ? ` · ${a.miss} bỏ lỡ` : ""}"><small>${dow(d)} ${dm(d)}</small><b>${a.n ? pctTxt(a.pct) : "·"}</b></div>`; }).join("")}</div></div>
    </div>
    <div class="card" style="margin-top:14px"><div class="card-h"><h3>📸 Báo cáo gần đây</h3><button class="btn small ghost" type="button" data-allres>Xem tất cả ›</button></div>${resultList(recent)}</div>`}`;
  bindFilter(body, () => go("staff"));
  body.addEventListener("change", (e) => { if (e.target.id === "tStaff") { T.staff = e.target.value; go("staff"); } });
  body.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-cat]"); if (c) { T.type = c.dataset.cat; return go("cat"); }
    if (e.target.closest("[data-allres]")) { T.rf = ""; T.rq = ""; T.rs = ""; return go("results", { staff: T.staff }); }
    const rj = e.target.closest("[data-rej]"); if (rj) { const j = l.find((x) => String(x.id) === rj.dataset.rej); if (j && (await rejectJob(j))) go("staff"); return; }
    const mj = e.target.closest("[data-mj]"); if (mj) { const j = l.find((x) => String(x.id) === mj.dataset.mj); if (j && (await openManage(j, {}))) go("staff"); }
  });
}

// =================== Kết quả báo cáo: ảnh + ghi chú NV nộp ===================
function resultList(list) {
  if (!list.length) return empty("Chưa có báo cáo.");
  return `<div class="jt-res">${list.map((j) => { const x = xState(j), t = typeOf(j.type_id), s = staffById(j.done_staff || j.staff_id);
    const checks = Array.isArray(j.checklist) && j.checklist.length ? `<div class="tiny">☑️ ${(j.checks || []).filter(Boolean).length}/${j.checklist.length} mục</div>` : "";
    return `<div class="jt-r st-${x}"><div class="jt-r-h"><span class="pill ${STATE[x][2]}">${STATE[x][0]} ${STATE[x][1]}</span><span class="tiny muted">${esc(t?.icon || "📌")} ${esc(t?.name || "Việc khác")} · ${FREQ[freqOf(j)][1]}</span></div>
      <a href="#" class="linkish jt-r-t" data-mj="${j.id}">${esc(j.title)}</a>${/^moved:/.test(j.src || "") ? `<span class="tiny" style="color:var(--info)">↔ việc đã dời lịch sang ngày này</span>` : /^late:/.test(j.src || "") ? `<span class="tiny c-warn">⏰ nộp bù</span>` : ""}
      <div class="tiny muted">${esc(shortName(s?.name || j.staff_id))} · hạn ${esc(whenTxt(j.due_at))}${j.done_at ? " · nộp " + esc(whenTxt(j.done_at)) : ""}${j.late_min ? " · trễ " + minsTxt(j.late_min) : ""}</div>
      ${nPhotos(j) ? `<div class="jb-photos">${j.photos.slice(0, 4).map((f, i) => `<span class="jb-th"><a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${thumb(f, 300)}" alt="Ảnh ${i + 1}" loading="lazy"></a></span>`).join("")}${nPhotos(j) > 4 ? `<span class="tiny muted">+${nPhotos(j) - 4}</span>` : ""}</div>` : ""}
      ${(j.links || []).length ? `<div class="tiny">🔗 ${(j.links || []).slice(0, 2).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(String(u).replace(/^https?:\/\//, "").slice(0, 38))}</a>`).join(" · ")}</div>` : ""}
      ${checks}${j.note ? `<div class="small">📝 ${esc(j.note)}</div>` : ""}
      ${Number(j.rejects) > 0 ? `<div class="small c-bad">🚫 Báo cáo sai${j.rejects > 1 ? ` (${j.rejects} lần)` : ""}${j.reject_note ? " — " + esc(String(j.reject_note).replace(/^QL yêu cầu nộp lại:\s*/, "")) : ""}</div>` : ""}
      ${j.status === "done" && !j.excused ? `<div><button class="btn small ghost danger" type="button" data-rej="${j.id}">🚫 Báo cáo sai — bắt nộp lại</button></div>` : ""}</div>`; }).join("")}</div>`;
}
export async function resultsTab(body, alive, go, opt = {}) {
  const { staff, jobs } = await loadJobs(); if (!alive()) return;
  body = fresh(body);
  if (opt.staff) T.staff = opt.staff;
  const types = typesOf(jobs), stF = { done: ["✅ Đã nộp", (x) => x === "done" || x === "late"], late: ["⏰ Nộp trễ", (x) => x === "late"], miss: ["❌ Bỏ lỡ / quá hạn", (x) => x === "missed" || x === "over"], moved: ["↔ Dời lịch", (x) => x === "moved"], wrong: ["🚫 Báo cáo sai", () => true], "": ["Tất cả", () => true] };
  const rsStaff = opt.staff || T.rsStaff || "";
  T.rsStaff = rsStaff;
  let list = jobs.filter((j) => !j.info && (!T.rf || String(j.type_id || 0) === T.rf) && (!rsStaff || j.staff_id === rsStaff) && (!T.rq || tkey(j.title) === T.rq) && (T.rs === "wrong" ? Number(j.rejects) > 0 : stF[T.rs][1](xState(j))));
  const total = list.length; list = list.slice(0, 80);
  const sel = `<select id="rType" style="width:auto"><option value="">Mọi hạng mục</option>${types.map(({ id, t }) => `<option value="${id}" ${String(id) === T.rf ? "selected" : ""}>${esc(t.icon)} ${esc(t.name)}</option>`).join("")}</select>
    <select id="rStaff" style="width:auto"><option value="">Mọi NV</option>${staff.filter((s) => jobs.some((j) => j.staff_id === s.id)).map((s) => `<option value="${esc(s.id)}" ${s.id === rsStaff ? "selected" : ""}>${esc(shortName(s.name))}</option>`).join("")}</select>
    <div class="seg">${Object.entries(stF).map(([k, [l]]) => `<button type="button" data-rs="${k}" class="${k === T.rs ? "on" : ""}">${l}</button>`).join("")}</div>`;
  body.innerHTML = `${filterBar(sel)}${T.rq ? `<p class="small">Đang lọc việc: <b>${esc(T.rq)}</b> <a href="#" class="linkish" data-rqx>✕ bỏ lọc</a></p>` : ""}
    <p class="tiny muted" style="margin:0 0 8px">${total} báo cáo${total > 80 ? " · hiện 80 mới nhất, thu hẹp ngày / hạng mục để xem thêm" : ""} · bấm tên việc để xem đủ ảnh, duyệt / bắt làm lại</p>${resultList(list)}`;
  bindFilter(body, () => go("results"));
  body.addEventListener("change", (e) => {
    if (e.target.id === "rType") { T.rf = e.target.value; T.rq = ""; go("results"); }
    if (e.target.id === "rStaff") { T.rsStaff = e.target.value; go("results"); }
  });
  body.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-rs]"); if (b) { T.rs = b.dataset.rs; return go("results"); }
    if (e.target.closest("[data-rqx]")) { e.preventDefault(); T.rq = ""; return go("results"); }
    const rj = e.target.closest("[data-rej]"); if (rj) { const j = jobs.find((x) => String(x.id) === rj.dataset.rej); if (j && (await rejectJob(j))) go("results"); return; }
    const mj = e.target.closest("[data-mj]"); if (mj) { e.preventDefault(); const j = jobs.find((x) => String(x.id) === mj.dataset.mj); if (j && (await openManage(j, {}))) go("results"); }
  });
}

// 🚫 QL đánh dấu báo cáo sai → NV nộp lại (hạn mới), việc tính báo cáo sai (−50% điểm)
async function rejectJob(j) {
  const v = await modal(`<h3>🚫 Báo cáo sai: “${esc(j.title)}”</h3><p class="small muted">NV phải nộp lại. Việc này <b>không được tính điểm và bị trừ ${Math.round(-scoreCfg().wrong * 100)}% điểm</b>, hiện ở thống kê "Báo cáo sai".</p>
    <form onsubmit="return false"><label>Lý do (NV sẽ thấy)<input name="note" placeholder="VD: ảnh không đúng khu vực, thiếu ảnh kệ…"></label></form>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn danger" type="button" data-v="submit">🚫 Báo cáo sai — bắt nộp lại</button></div>`, { onOpen(b) { b.querySelector("[name=note]")?.focus(); } });
  if (!v) return false;
  const note = String(v.note || "").trim();
  try {
    const r = await rpc("job_reject", { p_id: j.id, p_note: note });
    callFn("push", { mode: "send", ids: [r.staff_id], title: "🚫 Báo cáo chưa đạt: " + r.title, body: (note ? note + "\n" : "") + "Nộp lại trên tool trước hạn mới", tag: "job-" + j.id, jobs: [j.id] }).catch(() => {});
    toast(r.message, 4000); return true;
  } catch (x) { toast(errMsg(x), 5000); return false; }
}

// =================== ⚙️ Điểm việc (trong Thiết lập → Hạng mục & điểm) ===================
export function scoreCardHtml(owner) {
  const C = scoreCfg(), dis = owner ? "" : "disabled";
  return `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>⭐ Điểm cho từng công việc</h3>${owner ? `<button class="btn small primary" type="button" id="scSave">💾 Lưu</button>` : `<span class="tiny muted">Chủ quản chỉnh</span>`}</div>
    <p class="small muted" style="margin-top:0">Mỗi việc tới hạn: <b>đúng hạn</b> được đủ điểm theo loại, <b>nộp trễ</b> × hệ số trễ, <b>bỏ lỡ / quá hạn</b> × hệ số bỏ lỡ, <b>báo cáo sai</b> (QL từ chối) × hệ số báo cáo sai (−0.5 = trừ 50%, kể cả khi nộp lại). Điểm % = điểm đạt / điểm tối đa. Hiện <b>chỉ hiển thị</b> ở 📊 Theo dõi (chưa cộng vào Bảng xếp hạng).</p>
    <div class="jt-score">${Object.entries(FREQ).map(([k, [ic, l]]) => `<label>${ic} ${l}<input type="number" step="0.5" min="0" max="100" data-sc="${k}" value="${esc(C[k])}" ${dis}></label>`).join("")}
      <label>⏰ Hệ số nộp trễ<input type="number" step="0.1" min="0" max="1" data-sc="late" value="${esc(C.late)}" ${dis}></label>
      <label>❌ Hệ số bỏ lỡ<input type="number" step="0.1" min="-5" max="1" data-sc="miss" value="${esc(C.miss)}" ${dis}></label>
      <label>🚫 Hệ số báo cáo sai<input type="number" step="0.1" min="-5" max="1" data-sc="wrong" value="${esc(C.wrong)}" ${dis}></label></div>
    <p class="tiny muted">Loại việc tự nhận: việc lặp lại mỗi ngày (hoặc ≥ 5 ngày / tuần) = <b>hàng ngày</b>; lặp vài ngày trong tuần = <b>hàng tuần</b>; việc giao tay 1 lần = <b>phát sinh</b>. Đổi loại cho từng việc lặp lại ở bảng dưới.</p></div>`;
}
export function freqTableHtml(owner) {
  const tpl = Object.entries(S.jobTpl || {});
  if (!tpl.length) return "";
  const ov = setting("JOB_FREQ", {}) || {}, auto = (id) => freqOf({ template_id: Number(id) }, false);
  return `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>🔁 Loại của từng việc lặp lại</h3>${owner ? `<button class="btn small primary" type="button" id="fqSave">💾 Lưu</button>` : ""}</div>
    <div class="tbl-wrap"><table class="nosort"><thead><tr><th>Việc lặp lại</th><th>Lịch</th><th>Loại tính điểm</th></tr></thead><tbody>
    ${(S.jobTplList || []).map((t) => { const r = S.jobTpl[t.id] || {}; const days = r.days === "daily" ? "Mỗi ngày" : Array.isArray(r.days) ? r.days.map((d) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d] || d).join(", ") : "—";
      return `<tr><td>${esc(t.title || "#" + t.id)}${t.active === false ? ' <span class="pill mute">đã tắt</span>' : ""}</td><td class="small">${esc(days)}</td><td><select data-fq="${t.id}" ${owner ? "" : "disabled"} style="width:auto"><option value="">Tự nhận (${FREQ[auto(t.id)]?.[1] || ""})</option>${Object.entries(FREQ).filter(([k]) => k !== "adhoc").map(([k, [ic, l]]) => `<option value="${k}" ${ov[t.id] === k ? "selected" : ""}>${ic} ${l}</option>`).join("")}</select></td></tr>`; }).join("")}
    </tbody></table></div></div>`;
}
