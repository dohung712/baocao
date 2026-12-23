// D116 (17/12/2026, chủ quản): QL nhìn nhanh ai xong / chưa xong việc và nhắc đúng người.
//  • 🔔 Nên nhắc ai (thẻ ở 🏠 Hôm nay của QL): xếp hạng theo số thật (remind_suggest — quá hạn, bỏ lỡ, nộp trễ, cam kết chưa làm / còn xa), nút 🔔 Nhắc gửi thông báo cho NV
//  • 📊 Bảng việc NV: hàng = NV, cột = hạng mục việc hôm nay, ô = đã nộp / tổng tô màu 🟢🟡🔴 → 📸 ảnh gửi LINE (chụp giống bảng cam kết)
import { esc, dm, dow, vnToday, addDays, shortName, toast, modal, confirmBox } from "./ui.js";
import { sb, rpc, callFn, errMsg, staffById, visibleStaff } from "./store.js";
import { loadTypes, typeOf, stateOf, vnAt } from "./jobs-common.js";
import { bindShot } from "./commit-table.js";
import { loadLate, carryOver, carryHtml } from "./jobs-late.js";

const nameOf = (id) => staffById(id)?.name || id;
const vnStart = (d) => `${d}T00:00:00+07:00`;

// ---------- 🔔 Nên nhắc ai ----------
export async function remindCard(box, { go, lite = false, max = 6 } = {}) {   // lite (D124): bản gọn trong trang Hôm nay — không khung thẻ, chỉ tên + lý do + nút Nhắc
  if (!box) return;
  box.innerHTML = lite ? `<div class="hn-h"><h2>Nhắc việc</h2></div><div class="small muted">Đang tính…</div>` : `<div class="card-h"><h2>🔔 Nên nhắc ai</h2></div><div class="row" style="margin-bottom:6px"><button type="button" class="btn small" data-board>📊 Bảng việc NV · 📸 gửi LINE</button></div><div class="small muted">Đang tính…</div>`;
  box.onclick = (e) => { if (e.target.closest("[data-board]")) openBoard(); };
  let list = [];
  try { list = (await rpc("remind_suggest", {})) || []; } catch (e) { if (!box.isConnected) return; box.querySelector(".small.muted").textContent = "Không tải được: " + errMsg(e); return; }
  if (!box.isConnected) return;
  const sent = new Set(), MAX = max;
  let more = false;
  const pill = (n) => (n >= 8 ? "bad" : n >= 4 ? "warn" : "mute");
  const row = (r) => `<div class="qlrow"><div class="t"><b>${esc(shortName(r.name || nameOf(r.staff_id)))}</b> <span class="pill ${pill(r.score)}" title="Điểm cần nhắc">${r.score}</span><small>${(r.reasons || []).map(esc).join("<br>")}</small></div>
    <button type="button" class="btn small${sent.has(r.staff_id) ? "" : " primary"}" data-nudge="${esc(r.staff_id)}" ${sent.has(r.staff_id) ? "disabled" : ""}>${sent.has(r.staff_id) ? "✅ Đã nhắc" : "🔔 Nhắc"}</button></div>`;
  const draw = () => {
    if (!box.isConnected) return;
    const show = more ? list : list.slice(0, MAX), left = list.filter((r) => !sent.has(r.staff_id));
    if (lite) {
      box.innerHTML = `<div class="hn-h"><h2>Nhắc việc</h2><span>${list.length ? `${list.length} bạn còn việc chưa xong` : "Không ai cần nhắc lúc này"}</span></div>
        ${show.map((r) => `<div class="hn-row"><div class="hn-t"><b>${esc(shortName(r.name || nameOf(r.staff_id)))}</b><small>${(r.reasons || []).map(esc).join(" · ")}</small></div><button type="button" class="btn small" data-nudge="${esc(r.staff_id)}" ${sent.has(r.staff_id) ? "disabled" : ""}>${sent.has(r.staff_id) ? "Đã nhắc" : "Nhắc"}</button></div>`).join("")}
        <div class="hn-foot">${list.length > MAX ? `<button type="button" class="hn-link" data-more>${more ? "Thu gọn" : `Xem thêm ${list.length - MAX} bạn`}</button>` : ""}${left.length > 1 ? `<button type="button" class="hn-link" data-all>Nhắc cả ${left.length} bạn</button>` : ""}<button type="button" class="hn-link" data-board>Bảng việc gửi LINE</button></div>`;
      return;
    }
    box.innerHTML = `<div class="card-h"><h2>🔔 Nên nhắc ai</h2>${list.length ? `<span class="pill ${pill(list[0].score)}">${list.length} NV</span>` : ""}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">${left.length > 1 ? `<button type="button" class="btn small" data-all>🔔 Nhắc tất cả (${left.length})</button>` : ""}<button type="button" class="btn small" data-board>📊 Bảng việc NV · 📸 gửi LINE</button></div>
      ${list.length ? show.map(row).join("") + (list.length > MAX ? `<button type="button" class="btn small ghost block" data-more>${more ? "Thu gọn" : `Xem thêm ${list.length - MAX} NV`}</button>` : "")
        : '<div class="small muted">✅ Không ai cần nhắc lúc này — việc đúng hạn, cam kết đều đã làm.</div>'}
      <div class="tiny muted" style="margin-top:6px">Tool tự tính: quá hạn ×3 · bỏ lỡ ×2 · môn chưa cam kết / 🔴 còn xa ×2 · nộp trễ ×1. Bấm 🔔 Nhắc = gửi thông báo tới điện thoại NV.</div>`;
  };
  const nudge = async (r) => {
    const res = await callFn("push", { mode: "send", ids: [r.staff_id], title: "🔔 QL nhắc bạn", body: (r.reasons || []).join("\n").slice(0, 300) + "\nMở tool để xử lý ngay", tag: "ql-remind", jobs: (r.job_ids || []).map(Number) });
    sent.add(r.staff_id);
    return res;
  };
  box.onclick = async (e) => {
    if (e.target.closest("[data-board]")) return openBoard();
    if (e.target.closest("[data-more]")) { more = !more; return draw(); }
    const b = e.target.closest("[data-nudge]");
    if (b) {
      const r = list.find((x) => x.staff_id === b.dataset.nudge); if (!r) return;
      b.disabled = true; b.textContent = "⏳";
      try { const res = await nudge(r); toast(res?.message || "Đã nhắc", 3500); } catch (x) { toast(errMsg(x), 4500); }
      return draw();
    }
    if (e.target.closest("[data-all]")) {
      const left = list.filter((r) => !sent.has(r.staff_id));
      if (!(await confirmBox("Nhắc tất cả?", `Gửi thông báo nhắc cho ${left.length} NV trong danh sách (mỗi người nhận đúng lý do của mình).`, "🔔 Nhắc"))) return;
      let ok = 0;
      for (const r of left) { try { await nudge(r); ok++; } catch { /* bỏ qua người lỗi */ } }
      toast(`Đã nhắc ${ok}/${left.length} NV`, 3500); draw();
    }
  };
  draw();
}

// ---------- 📊 Bảng việc NV (ảnh gửi LINE) ----------
const C = {
  ok: { bg: "#d9f2e0", bd: "#2e9e4f", fg: "#14672f" },
  warn: { bg: "#fff4bf", bd: "#e0a800", fg: "#7a5600" },
  bad: { bg: "#ffd9d3", bd: "#d93a2b", fg: "#a3170b" },
  wait: { bg: "#ffffff", bd: "#d9dde5", fg: "#444" },
};
const TD = "border:1px solid #d9dde5;padding:3px 5px;text-align:center;font-size:12px;vertical-align:middle;white-space:nowrap";
const TH = "border:1px solid #c9cfda;padding:4px 5px;background:#f1f4f9;font-size:11px;text-align:center;vertical-align:middle";
const short = (n) => (String(n).length > 12 ? String(n).slice(0, 11) + "…" : String(n));

// màu 1 nhóm việc: 🔴 có bỏ lỡ / quá hạn chưa nộp · 🟡 có nộp trễ · 🟢 đã nộp hết · trắng = còn việc chưa tới hạn
function tone(l, now) {
  const st = l.map((j) => stateOf(j, now)), n = (k) => st.filter((x) => x === k).length;
  const done = n("done") + n("late"), bad = n("missed") + n("over");
  const k = bad ? "bad" : n("late") ? "warn" : done === l.length ? "ok" : "wait";
  const sub = [n("over") ? `⚠️${n("over")}` : "", n("missed") ? `❌${n("missed")}` : "", n("late") ? `⏰${n("late")}` : "", n("todo") + n("soon") ? `⏳${n("todo") + n("soon")}` : ""].filter(Boolean).join(" ");
  return { k, done, bad, late: n("late"), sub };
}

export function boardHtml(jobs, date, now = Date.now(), old = []) {   // old (D136): việc hôm trước còn chưa nộp
  if (!jobs.length) return `<p class="small muted">Hôm nay chưa có việc nào giao cho NV.</p>${carryHtml(old)}`;
  const tids = [...new Set(jobs.map((j) => j.type_id || 0))];
  const ord = (id) => { const t = typeOf(id); return t ? t.sort * 1e6 + t.id : 9e12; };
  const types = tids.sort((a, b) => ord(a) - ord(b)).map((id) => ({ id, t: typeOf(id) || { icon: "📌", name: "Việc khác" } }));
  const by = new Map(); for (const j of jobs) by.set(j.staff_id, [...(by.get(j.staff_id) || []), j]);
  const rows = [...by.entries()].map(([sid, l]) => ({ sid, l, s: tone(l, now) }))
    .sort((a, b) => b.s.bad - a.s.bad || b.s.late - a.s.late || (a.s.done / a.l.length) - (b.s.done / b.l.length) || String(nameOf(a.sid)).localeCompare(String(nameOf(b.sid)), "vi"));
  const cell = (l) => {
    if (!l.length) return `<td style="${TD};color:#ccc">·</td>`;
    const s = tone(l, now), c = C[s.k];
    return `<td style="${TD};background:${c.bg};border:2px solid ${c.bd};color:${c.fg};${s.k === "bad" || s.k === "warn" ? "font-weight:800" : ""}">${s.done}/${l.length}${s.sub ? `<div style="font-size:10px;font-weight:600">${s.sub}</div>` : ""}</td>`;
  };
  const pct = (s, l) => Math.round((s.done * 100) / l.length);
  const pctCol = (p) => (p >= 90 ? "#14672f" : p >= 60 ? "#7a5600" : "#a3170b");
  const all = tone(jobs, now), cnt = { ok: 0, warn: 0, bad: 0, wait: 0 }; for (const r of rows) cnt[r.s.k]++;
  const hm = vnAt(new Date(now).toISOString()).hm;
  return `<div id="jbTbl" style="background:#fff;color:#111;padding:8px;display:inline-block;width:max-content;max-width:100%;box-sizing:border-box">
    <div style="font-size:13px;font-weight:800;margin-bottom:2px">📋 VIỆC NHÂN VIÊN · ${esc(dow(date))} ${esc(dm(date))} · lúc ${esc(hm)}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:4px;font-size:11px">${[["ok", "🟢 Xong hết"], ["warn", "🟡 Có nộp trễ"], ["bad", "🔴 Bỏ lỡ / quá hạn"], ["wait", "⏳ Chưa tới hạn"]].map(([k, t]) => `<span style="background:${C[k].bg};border:2px solid ${C[k].bd};color:${C[k].fg};border-radius:8px;padding:1px 7px;font-weight:800">${t} ${cnt[k]}</span>`).join("")}</div>
    <table style="border-collapse:collapse"><thead><tr><th style="${TH};text-align:left">Nhân viên</th>${types.map((x) => `<th style="${TH}">${esc(x.t.icon || "📌")}<br>${esc(short(x.t.name))}</th>`).join("")}<th style="${TH}">Đã nộp</th><th style="${TH}">Tỉ lệ</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td style="${TD};text-align:left;font-weight:700;background:#fafbfd">${esc(shortName(nameOf(r.sid)))}</td>${types.map((x) => cell(r.l.filter((j) => (j.type_id || 0) === x.id))).join("")}<td style="${TD};font-weight:800">${r.s.done}/${r.l.length}</td><td style="${TD};font-weight:800;color:${pctCol(pct(r.s, r.l))}">${pct(r.s, r.l)}%</td></tr>`).join("")}
    <tr style="background:#f1f4f9"><td style="${TD};text-align:left;font-weight:800">Cả nhóm</td>${types.map((x) => { const l = jobs.filter((j) => (j.type_id || 0) === x.id), s = tone(l, now); return `<td style="${TD};font-weight:800">${s.done}/${l.length}</td>`; }).join("")}<td style="${TD};font-weight:800">${all.done}/${jobs.length}</td><td style="${TD};font-weight:800;color:${pctCol(pct(all, jobs))}">${pct(all, jobs)}%</td></tr></tbody></table>${carryHtml(old)}
    <div style="font-size:10px;color:#555;margin-top:4px;width:0;min-width:100%">Ô = đã nộp / tổng việc · ⚠️ quá hạn chưa nộp · ❌ bỏ lỡ · ⏰ nộp trễ · ⏳ chưa tới hạn. <b>Ai còn ô đỏ: nộp ảnh trên tool ngay.</b></div></div>`;
}

async function loadToday(date) {
  await loadTypes().catch(() => {});
  const { data, error } = await sb.from("jobs").select("id,type_id,staff_id,title,due_at,status,late_min,excused,info")
    .gte("due_at", vnStart(date)).lt("due_at", vnStart(addDays(date, 1))).eq("excused", false).eq("info", false).limit(5000);
  if (error) throw error;
  const ids = new Set(visibleStaff().map((s) => s.id));
  return (data || []).filter((j) => ids.has(j.staff_id));
}

export async function openBoard(date = vnToday()) {
  modal(`<h3>📊 Bảng việc NV hôm nay</h3><div class="row" style="margin-bottom:8px;gap:8px"><button class="btn primary" type="button" data-tblshare>📸 Ảnh gửi LINE</button><button class="btn" type="button" data-tblcopy>📋 Chép ảnh</button></div>
    <div id="jbWrap" style="overflow-x:auto"><div class="small muted">Đang tải…</div></div><div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button></div>`, {
    onOpen: async (body) => {
      try {
        const [jobs, lt] = await Promise.all([loadToday(date), loadLate().catch(() => ({ over: [] }))]);
        const w = body.querySelector("#jbWrap"); if (!w) return;
        w.innerHTML = boardHtml(jobs, date, Date.now(), carryOver(lt.over, date));
        bindShot(body, "#jbTbl", `viec-nv-${date}.png`);
      } catch (e) { const w = body.querySelector("#jbWrap"); if (w) w.innerHTML = `<p class="small">⚠️ ${esc(errMsg(e))}</p>`; }
    },
  });
}
