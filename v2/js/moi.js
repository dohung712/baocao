// D29c Giao diện mới cho điện thoại (chỉ moi.html nạp) — sắp xếp lại sau khi app vẽ trang, KHÔNG đổi chức năng / dữ liệu.
// Chủ quản chốt 29/11/2026:
//  1. Hôm nay: việc cần làm lên đầu, Doanh thu / Thi đua / Xếp hạng / Lịch ca thành thẻ gọn (bấm mới mở)
//  2. Thanh dưới cho NV: Hôm nay · Việc · Xếp hạng · Lịch ca · Thêm (QL giữ mục cũ, thu gọn cho vừa)
//  3. Nút nổi "📷 Nộp việc": mở ngay việc gần hạn nhất · 4. Đầu trang gọn: logo + tên trang + ảnh đại diện (các nút khác vào menu ảnh)
//  5. Bảng rộng → thẻ dọc trên điện thoại
import { S, sb, setting } from "./store.js";
import { openSubmit } from "./jobs-common.js";

const $ = (s, r = document) => r.querySelector(s);
const mobile = () => matchMedia("(max-width:860px)").matches;
const isEmp = () => S.me && S.me.role === "employee";
const page = () => (location.hash.slice(1).split("?")[0] || "today");
let mode = "all";   // Hôm nay: all · jobs (Việc) · shift (Lịch ca)
try { mode = sessionStorage.getItem("moi-mode") || "all"; } catch { /* bỏ qua */ }
const setMode = (m) => { mode = m; try { sessionStorage.setItem("moi-mode", m); } catch { /* bỏ qua */ } };
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bỏ qua */ } } };
let busy = false;
const quiet = (fn) => { busy = true; try { fn(); } finally { setTimeout(() => { busy = false; }, 0); } };

// ---------- 4. Đầu trang gọn ----------
function header() {
  const top = $(".top"), me = $(".top .me");
  if (!top || !me || !S.me) return;
  if (!$(".moi-title", top)) { const t = document.createElement("div"); t.className = "moi-title"; $(".brand", top)?.after(t); }
  const label = (!isEmp() && document.body.dataset.title) || ($("#tabbar button.on") || $("#nav button.on"))?.textContent.replace(/\d+$/, "").replace(/^[^\p{L}]+/u, "").trim() || "";
  $(".moi-title", top).textContent = isEmp() && page() === "today" ? "Ca của tôi" : mode === "jobs" && page() === "today" ? "Việc của tôi" : mode === "shift" && page() === "today" ? "Lịch ca" : label;
  if (!$(".moi-av", me)) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "moi-av"; b.title = "Tài khoản";
    const name = (S.allStaff || []).find((x) => x.id === S.me.staff_id)?.name || S.me.email || "?";
    b.textContent = name.trim().split(/\s+/).slice(-1)[0].slice(0, 2).toUpperCase();
    b.addEventListener("click", (e) => { e.stopPropagation(); me.classList.toggle("moi-open"); });
    document.addEventListener("click", (e) => { if (!me.contains(e.target)) me.classList.remove("moi-open"); });
    me.prepend(b);
  }
}

// ---------- 2. Thanh dưới cho NV ----------
const NV_TABS = [["today", "all", "🏠", "Hôm nay"], ["today", "jobs", "📌", "Việc"], ["score", "", "🏅", "Xếp hạng"], ["today", "shift", "🗓️", "Lịch ca"]];
function tabbar() {
  const tb = $("#tabbar");
  if (!tb) return;
  tb.classList.toggle("moi-mgr", !isEmp());
  return;   // D69: thanh dưới của NV do app.js vẽ (bố cục "Ca của tôi")
  if ($(".moi-tab", tb) && tb.dataset.moiPage === page() + mode) return;
  const more = $("#btnMore", tb);
  quiet(() => {
    [...tb.children].forEach((b) => { if (b !== more && !b.classList.contains("moi-tab")) b.hidden = true; });
    tb.querySelectorAll(".moi-tab").forEach((b) => b.remove());
    for (const [p, m, ic, l] of NV_TABS) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "moi-tab";
      const on = page() === p && (p !== "today" || m === mode);
      if (on) b.classList.add("on");
      b.innerHTML = `<span>${ic}</span>${l}`;
      b.addEventListener("click", () => { if (m) setMode(m); if (page() === p) { decorate(true); window.scrollTo({ top: 0, behavior: "smooth" }); } else location.hash = "#" + p; });
      tb.insertBefore(b, more || null);
    }
    if (more) more.classList.toggle("on", !NV_TABS.some(([p]) => p === page()) && more.classList.contains("on"));
    tb.dataset.moiPage = page() + mode;
  });
}

// ---------- 1. Hôm nay: việc lên đầu, phần khác thành thẻ gọn ----------
const FOLD = { "td-rev": "💰 Doanh thu siêu thị", "td-ct": "🏁 Thi đua siêu thị", "td-rk": "🏅 Xếp hạng tháng", "moi-shift": "🗓️ Lịch ca 7 ngày" };
function today(force) {
  const v = $("#tdBody");
  if (!v || page() !== "today") return;
  const jobsH = $("#td-jobs", v);
  if (!jobsH) return;
  const done = jobsH.parentElement.classList.contains("moi-blk");   // trang vẽ lại (dữ liệu đổi) → sắp xếp lại
  if (done && !force) { applyMode(v); return; }
  quiet(() => {
    if (!done) {
      // gom từng phần thành khối
      const kids = [...v.children], starts = [];
      kids.forEach((el, i) => { if (el.classList.contains("td-h2") || el.classList.contains("td-h3row") || el.classList.contains("td-allapps") || el.classList.contains("td-mgr")) starts.push(i); });
      const blocks = [];
      starts.forEach((s, k) => { const end = starts[k + 1] ?? kids.length; blocks.push(kids.slice(s, end)); });
      const head = kids.slice(0, starts[0] ?? kids.length);
      const wrap = (els, id) => { const w = document.createElement("section"); w.className = "moi-blk"; w.dataset.blk = id; els[0].before(w); els.forEach((e) => w.appendChild(e)); return w; };
      let jobsBlk = null;
      for (const els of blocks) {
        const f = els[0];
        const id = f.id || (f.classList.contains("td-h3row") ? "moi-shift" : f.classList.contains("td-allapps") ? "moi-apps" : f.classList.contains("td-mgr") ? "moi-mgr" + blocks.indexOf(els) : "x" + blocks.indexOf(els));
        const w = wrap(els, id);
        if (id === "td-jobs") jobsBlk = w;
        if (FOLD[id]) fold(w, id);
      }
      // việc lên đầu: ngay sau thẻ tóm tắt (hero); banner bật thông báo, xem thử giao diện… xuống dưới việc
      const hero = head.find((e) => e.classList.contains("td-hero"));
      if (jobsBlk) {
        if (hero) hero.after(jobsBlk); else v.prepend(jobsBlk);
        let at = jobsBlk;
        // D31: ▦ Tất cả chức năng ngay dưới việc, mở sẵn dạng lưới
        const apps = v.querySelector('[data-blk="moi-apps"]');
        if (apps) { at.after(apps); at = apps; const det = apps.querySelector("details"); if (det) det.open = true; apps.classList.add("moi-apps"); }
        // "✅ Đã xong" thu gọn ở Hôm nay (bấm tiêu đề để mở); mục Việc vẫn hiện đủ
        const dh = jobsBlk.querySelector("h3.td-sec.ok");
        if (dh) { dh.classList.add("moi-done-h"); dh.addEventListener("click", () => jobsBlk.classList.toggle("moi-done-open")); }
        for (const e of head) if (e !== hero && !e.classList.contains("page-h") && !e.classList.contains("td-nav")) { at.after(e); at = e; }
      }
    }
    applyMode(v);
  });
}
function fold(w, id) {
  const open = LS.get("moi-fold", {})[id] === true;
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "moi-fold-h";
  const sum = id === "td-rev" ? (w.querySelector(".bi-big .small")?.textContent || "") : id === "td-ct" ? (w.querySelector(".td-ctop, .td-cnt")?.textContent || "") : "";
  btn.innerHTML = `<b>${FOLD[id]}</b><span class="moi-sum">${sum}</span><i>›</i>`;
  w.classList.add("moi-fold"); w.classList.toggle("open", open);
  btn.addEventListener("click", () => { const o = !w.classList.contains("open"); w.classList.toggle("open", o); const s = LS.get("moi-fold", {}); s[id] = o; LS.set("moi-fold", s); });
  w.prepend(btn);
}
function applyMode(v) {
  v.classList.toggle("moi-m-jobs", mode === "jobs");
  v.classList.toggle("moi-m-shift", mode === "shift");
  if (mode === "shift") { const b = v.querySelector('[data-blk="moi-shift"]'); if (b) { b.classList.add("open"); team(b); } }
}

// ---------- D31 Lịch ca: ca cả nhóm ngay trong trang (NV thấy ca mọi NV, trừ Quản lý / Trưởng ca) ----------
const TS = { rows: null, day: "", at: 0 };
const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
async function team(blk) {
  let box = blk.querySelector(".moi-team");
  if (!box) { box = document.createElement("div"); box.className = "moi-team"; quiet(() => blk.appendChild(box)); }
  if (!TS.rows || Date.now() - TS.at > 120000) {
    box.innerHTML = `<p class="small muted">Đang tải ca cả nhóm…</p>`;
    const { data, error } = await sb.rpc("shift_team", { p_from: vnDay(0), p_to: vnDay(6) });
    if (error) { box.innerHTML = `<p class="small" style="color:var(--bad)">${error.message}</p>`; return; }
    TS.rows = Array.isArray(data) ? data : []; TS.at = Date.now();
  }
  if (!TS.day) TS.day = vnDay(0);
  const days = [0, 1, 2, 3, 4, 5, 6].map(vnDay), DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const slots = setting("SHIFT_SLOTS", []) || [];
  const on = TS.rows.filter((r) => r.d === TS.day), me = S.me?.staff_id;
  const nm = (r) => `<span class="ts-p ${r.staff_id === me ? "me" : ""}">${String(r.name || r.staff_id).trim().split(/\s+/).slice(-2).join(" ")}</span>`;
  const html = `<h3 class="td-sec" style="margin-top:12px">👥 Ca cả nhóm</h3>
    <div class="seg ts-days">${days.map((d) => `<button type="button" data-moid="${d}" class="${d === TS.day ? "on" : ""}">${DOW[new Date(d + "T12:00:00Z").getUTCDay()]}<small>${d.slice(8)}/${d.slice(5, 7)}</small></button>`).join("")}</div>
    ${on.length ? `<div class="ts-list">${[1, 2, 3, 4, 5, 6].map((i) => { const l = on.filter((r) => (r.slots || []).includes(i)); return `<div class="ts-ca"><div><b>Ca ${i}</b><small>${slots[i - 1] || ""}</small></div><div class="ts-ps">${l.length ? l.map(nm).join("") : `<span class="muted tiny">—</span>`}</div><span class="ts-n">${l.length}</span></div>`; }).join("")}
      ${on.filter((r) => !(r.slots || []).length).length ? `<div class="ts-ca off"><div><b>OFF</b></div><div class="ts-ps">${on.filter((r) => !(r.slots || []).length).map(nm).join("")}</div></div>` : ""}</div>`
    : `<div class="empty small">Chưa có lịch ca ngày này.</div>`}
    <p class="tiny muted">${isMgr() ? "Quản lý thấy cả ca Quản lý / Trưởng ca." : "Hiện ca của mọi nhân viên (không gồm Quản lý, Trưởng ca)."}</p>`;
  quiet(() => { box.innerHTML = html; });
  box.onclick = (e) => { const b = e.target.closest("[data-moid]"); if (b) { TS.day = b.dataset.moid; team(blk); } };
}
const isMgr = () => S.me && ["owner", "manager"].includes(S.me.role);

// ---------- 5. Bảng rộng → thẻ dọc ----------
function tables() {
  const v = $("#view"); if (!v) return;
  quiet(() => {
    for (const t of v.querySelectorAll(".tbl-wrap table:not(.moi-cards):not(.jb-grid):not(.tg-sched)")) {
      const ths = [...t.querySelectorAll("thead th")];
      if (!ths.length || ths.length > 10 || t.querySelector("thead [colspan]")) continue;
      const labels = ths.map((th) => th.textContent.trim());
      for (const tr of t.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => { if (labels[i]) td.dataset.label = labels[i]; });
      t.classList.add("moi-cards");
    }
  });
}

// ---------- 3. Nút nổi 📷 Nộp việc ----------
let fab = null, nextJob = null, lastQ = 0;
async function refreshFab(force) {
  if (!S.me?.staff_id || isEmp() || page() !== "mine") { if (fab) fab.hidden = true; return; }   // D74: QL có nút ＋ giữa thanh dưới; việc cá nhân ở Điều hành   // D69: NV có nút ➕ giữa thanh dưới
  if (!fab) {
    fab = document.createElement("button");
    fab.type = "button"; fab.className = "moi-fab"; fab.hidden = true;
    fab.addEventListener("click", async () => { if (nextJob && (await openSubmit(nextJob))) { refreshFab(true); if (page() === "mine") location.reload(); } });
    document.body.appendChild(fab);
  }
  // Trang có thanh gửi báo cáo riêng (Báo cáo, Báo cáo PG: .sumbar) → ẩn nút nổi để không đè nút 🚀 Gửi báo cáo
  const bar = !!document.querySelector(".sumbar");
  if (bar) { fab.hidden = true; return; }
  if (!force && Date.now() - lastQ < 60000) { fab.hidden = !nextJob; return; }
  lastQ = Date.now();
  const now = new Date().toISOString();
  const { data } = await sb.from("jobs").select("*").eq("staff_id", S.me.staff_id).eq("status", "todo").eq("excused", false)
    .lte("due_at", new Date(Date.now() + 36 * 3600e3).toISOString()).order("due_at").limit(20);
  const open = (data || []).filter((j) => (!j.start_at || j.start_at <= now) && !(j.lock_at && j.lock_at < now));
  nextJob = open[0] || null;
  fab.hidden = !nextJob;
  if (nextJob) fab.innerHTML = `<span>📷</span><b>Nộp việc</b>${open.length > 1 ? `<i>${open.length}</i>` : ""}`;
  if (nextJob) fab.title = nextJob.title;
}

function decorate(force) {
  if (busy || !S.me || $("#app")?.hidden) return;
  document.documentElement.classList.add("moi-ui");
  header(); tabbar();
  if (page() !== "today" && mode !== "all") setMode("all");
  today(force); tables(); refreshFab(force === true);
}
window.addEventListener("hashchange", () => { if (page() !== "today") setMode("all"); setTimeout(() => decorate(), 60); });
const mo = new MutationObserver(() => { if (!busy) { clearTimeout(mo.t); mo.t = setTimeout(() => decorate(), 80); } });
const boot = setInterval(() => {
  if (!S.me || $("#app")?.hidden) return;
  clearInterval(boot);
  for (const id of ["view", "tabbar", "nav"]) { const el = document.getElementById(id); if (el) mo.observe(el, { childList: true, subtree: id === "view" }); }
  decorate(true);
  setInterval(() => refreshFab(true), 120000);
}, 300);
