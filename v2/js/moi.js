// D29c Giao diện mới cho điện thoại (chỉ moi.html nạp) — sắp xếp lại sau khi app vẽ trang, KHÔNG đổi chức năng / dữ liệu.
// Chủ quản chốt 29/11/2026:
//  1. Hôm nay: việc cần làm lên đầu, Doanh thu / Thi đua / Xếp hạng / Lịch ca thành thẻ gọn (bấm mới mở)
//  2. Thanh dưới cho NV: Hôm nay · Việc · Xếp hạng · Lịch ca · Thêm (QL giữ mục cũ, thu gọn cho vừa)
//  3. Nút nổi "📷 Nộp việc": mở ngay việc gần hạn nhất · 4. Đầu trang gọn: logo + tên trang + ảnh đại diện (các nút khác vào menu ảnh)
//  5. Bảng rộng → thẻ dọc trên điện thoại
import { S, sb } from "./store.js";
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
  const label = ($("#tabbar button.on") || $("#nav button.on"))?.textContent.replace(/\d+$/, "").replace(/^[^\p{L}]+/u, "").trim() || "";
  $(".moi-title", top).textContent = mode === "jobs" && page() === "today" ? "Việc của tôi" : mode === "shift" && page() === "today" ? "Lịch ca" : label;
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
  if (!isEmp()) return;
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
  if (mode === "shift") v.querySelector('[data-blk="moi-shift"]')?.classList.add("open");
}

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
  if (!S.me?.staff_id) { if (fab) fab.hidden = true; return; }
  if (!fab) {
    fab = document.createElement("button");
    fab.type = "button"; fab.className = "moi-fab"; fab.hidden = true;
    fab.addEventListener("click", async () => { if (nextJob && (await openSubmit(nextJob))) { refreshFab(true); if (page() === "today") location.reload(); } });
    document.body.appendChild(fab);
  }
  if (!force && Date.now() - lastQ < 60000) return;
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
