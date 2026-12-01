// D46 📥 Dán nhanh + 💵 Quỹ nhập nhanh (01/12/2026, chủ quản: "copy gửi thông tin vào tool → tool tự đọc, nhận diện đủ Tiêu đề · Thông tin quan trọng ·
// Số tiền · Phân loại · Deadline để mọi thứ vận hành đúng và nhanh")
//  • smartParse(text): tách 5 mục + người được nhắc tên + hạng mục việc + gợi ý nơi đưa vào (không AI, chạy ngay trên máy)
//  • 💵 nút đầu trang (mọi người): nhập quỹ nhanh — dán chữ là tự điền số tiền / thu-chi / danh mục; NV ghi thẳng, sửa / xoá được trong 5 phút
//  • 📥 nút đầu trang (QL): dán chữ → xem 5 mục đã tách → 1 bấm đưa vào 💵 Quỹ · 📌 Việc quan trọng QL (nhắc hằng ngày) · 📌 Triển khai · ⚡ Giao việc 1 lần
//    (mở đúng form, điền sẵn, chỉ cần bấm Lưu)
import { $, esc, toast, modal, vnToday, addDays } from "./ui.js";
import { S, rpc, setting, errMsg, isManager, isHidden, visibleStaff } from "./store.js";

export const nv = (s) => String(s || "").replace(/Đ/g, "D").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const pad = (n) => String(n).padStart(2, "0");
let goFn = () => {};

// ---------- Deadline (cùng cách đọc với bot Telegram #quantrong) ----------
export function parseDeadline(text, today = vnToday()) {
  const t = nv(text).replace(/\s+/g, " "), y0 = +today.slice(0, 4), m0 = +today.slice(5, 7), cands = [];
  const mk = (d, m, y) => { const yy = y ? (y < 100 ? 2000 + y : y) : (m < m0 - 6 ? y0 + 1 : y0); return d >= 1 && d <= 31 && m >= 1 && m <= 12 ? `${yy}-${pad(m)}-${pad(d)}` : null; };
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/g)) { const d = mk(+m[1], +m[2], m[3] ? +m[3] : 0); if (d) cands.push({ i: m.index, d }); }
  for (const m of t.matchAll(/\bngay (\d{1,2}) thang (\d{1,2})(?: nam (\d{4}))?/g)) { const d = mk(+m[1], +m[2], m[3] ? +m[3] : 0); if (d) cands.push({ i: m.index, d }); }
  for (const [re, n] of [[/\bhom nay\b/, 0], [/\b(ngay|sang|trua|chieu|toi|truoc) mai\b/, 1], [/\b(ngay mot|ngay kia)\b/, 2]]) { const m = t.match(re); if (m) cands.push({ i: m.index, d: addDays(today, n) }); }
  const dow = new Date(today + "T00:00:00Z").getUTCDay();
  for (const [re, n] of [[/\b(chu nhat|cn)\b/, 0], [/\b(thu 2|thu hai|t2)\b/, 1], [/\b(thu 3|thu ba|t3)\b/, 2], [/\b(thu 4|thu tu|t4)\b/, 3], [/\b(thu 5|thu nam|t5)\b/, 4], [/\b(thu 6|thu sau|t6)\b/, 5], [/\b(thu 7|thu bay|t7)\b/, 6]]) {
    const m = t.match(re); if (m) cands.push({ i: m.index, d: addDays(today, ((n - dow + 7) % 7) || 7) }); }
  if (!cands.length) return null;
  const kw = [...t.matchAll(/\b(han|deadline|truoc|cham nhat|hoan thanh|nop|bao cao)\b/g)].map((m) => m.index);
  const dist = (c) => (kw.length ? Math.min(...kw.map((k) => Math.abs(k - c.i))) : c.i);
  const pick = cands.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  const win = t.slice(Math.max(0, pick.i - 25), pick.i + 30), hm = win.match(/\b(\d{1,2})\s*(?:h|g|gio|:)\s*(\d{2})?\b/);
  let h = 17, mi = 0;
  if (hm && +hm[1] < 24) { h = +hm[1]; mi = hm[2] ? +hm[2] : 0; if (/\b(chieu|toi)\b/.test(win) && h < 12) h += 12; }
  return `${pick.d}T${pad(h)}:${pad(mi)}`;   // giờ VN (dùng thẳng cho ô datetime-local)
}

// ---------- Số tiền ----------
export function parseMoney(text) {
  const t = nv(text), out = [];
  const re = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(trieu|tr|k|nghin|ngan|ng|d|vnd|dong|đ)?(\d{1,3})?(?![\d/:])/g;
  for (const m of t.matchAll(re)) {
    const raw = m[1], unit = m[2] || "", tail = m[3] || "", grouped = /^\d{1,3}([.,]\d{3})+$/.test(raw);
    if (!unit && !grouped) continue;                                   // số trơn (ngày, giờ, số lượng) bỏ qua
    if (/^[/:-]/.test(t.slice(m.index + m[0].length, m.index + m[0].length + 1))) continue;
    let v = grouped ? Number(raw.replace(/[.,]/g, "")) : Number(raw.replace(",", "."));
    if (/^(trieu|tr)$/.test(unit)) v = v * 1e6 + (tail ? Number(tail.padEnd(3, "0").slice(0, 3)) * 1e3 : 0);   // 1tr2 = 1.200.000
    else if (/^(k|nghin|ngan|ng)$/.test(unit)) v *= 1e3;
    if (v >= 1000 && v < 1e11) out.push({ v: Math.round(v), i: m.index });
  }
  if (!out.length) return null;
  const kw = [...t.matchAll(/\b(so tien|tong|thanh tien|chi|thu|gia|phi|nop|thanh toan|tien)\b/g)].map((m) => m.index);
  return (kw.length ? out.reduce((a, b) => (Math.min(...kw.map((k) => Math.abs(k - b.i))) < Math.min(...kw.map((k) => Math.abs(k - a.i))) ? b : a)) : out[0]).v;
}

// ---------- Phân loại quỹ ----------
const CAT_KW = [["ship", /\b(ship|giao hang|grab|be |ahamove|van chuyen|xe om|cuoc)\b/], ["van phong pham", /\b(van phong pham|vpp|giay|but|muc in|bang keo|ghim|file)\b/],
  ["an uong", /\b(an|uong|com|nuoc|tra sua|cafe|ca phe|banh|tiec|lien hoan)\b/], ["trang tri", /\b(trang tri|bong bay|hoa|decor)\b/], ["ho tro khach", /\b(ho tro khach|khach hang|tang khach|qua tang)\b/],
  ["marketing", /\b(marketing|quang cao|banner|standee|to roi|in an|ads)\b/], ["posm", /\bposm\b/], ["khoan", /\bkhoan\b/], ["thi dua", /\b(thi dua|thuong)\b/], ["ve sinh", /\b(ve sinh|lau|nuoc lau|cay lau|don dep)\b/]];
export function fundCats() { const c = setting("FUND_CATEGORIES", []); return Array.isArray(c) && c.length ? c : ["💵 Thu Khác", "💵 Chi Khác"]; }
function fundCat(t, kind) {
  const cats = fundCats();
  for (const [k, re] of CAT_KW) if (re.test(" " + t + " ")) { const c = cats.find((x) => nv(x).includes(k)); if (c) return c; }
  return cats.find((x) => nv(x).includes(kind === "thu" ? "thu khac" : "chi khac")) || cats[0] || "";
}

// ---------- Tách đủ 5 mục ----------
export function smartParse(text) {
  const raw = String(text || "").replace(/\r/g, "").trim(), t = nv(raw);
  const lines = raw.split("\n").map((x) => x.trim()).filter(Boolean);
  const clean = (s) => s.replace(/#\S+/g, "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  const title = clean(lines.find((l) => clean(l).length >= 3) || "").slice(0, 120);
  const info = lines.slice(1).filter((l) => /\d/.test(l) || /\b(luu y|quan trong|bat buoc|yeu cau|chu y|han|deadline|can|phai|khong duoc|nghiem cam)\b/.test(nv(l)) || /^[⚠❗‼*•\-+]/.test(l)).slice(0, 6);
  const amount = parseMoney(raw);
  const kind = /\b(thu|nop quy|nhan tien|thuong|hoan tien|khoan)\b/.test(t) && !/\b(chi|mua|tra tien|thanh toan|ship|phi)\b/.test(t) ? "thu" : "chi";
  const deadline = parseDeadline(raw);
  const staff = (S.allStaff || visibleStaff() || []).filter((s) => { const n = nv(s.name).split(" "); return n.length > 1 && t.includes(n.slice(-2).join(" ")); }).map((s) => s.id);
  const type = (S.jobTypes || []).find((x) => nv(x.name).length >= 3 && t.includes(nv(x.name)))?.id || null;
  const fundy = !!amount && /\b(quy|thu|chi|mua|tra|ship|phi|nop tien|hoan|thanh toan|tien)\b/.test(t);
  const dest = fundy ? "fund" : /#\s*quan\s*trong/.test(t) || (deadline && /\b(quan ly|ql|bao cao|nop|gui|hoan thanh)\b/.test(t) && !staff.length) ? "ql" : staff.length ? "job" : deadline ? "ql" : amount ? "fund" : "post";
  const category = amount ? fundCat(t, kind) : (S.jobTypes || []).find((x) => x.id === type)?.name || "";
  return { raw, title, info, amount, kind, category, deadline, staff, type, dest };
}
const money = (v) => (v ? Number(v).toLocaleString("vi-VN") + "đ" : "—");
const dlTxt = (d) => (d ? `${d.slice(11, 16)} ${d.slice(8, 10)}/${d.slice(5, 7)}` : "—");

// ---------- 💵 Quỹ nhập nhanh ----------
export async function openFundQuick(pre = {}) {
  const cats = fundCats();
  const v = await modal(`<div id="fqWrap"><h3>💵 Nhập quỹ nhanh</h3>
    <label>📥 Dán nội dung (tin nhắn, hoá đơn chữ…) — tool tự điền<textarea id="fqPaste" rows="3" placeholder="VD: Chi ship hàng cho khách 35k anh Quân">${esc(pre.raw || "")}</textarea></label>
    <form onsubmit="return false" class="stack">
      <div class="seg" id="fqKind"><button type="button" data-k="chi" class="${pre.kind !== "thu" ? "on" : ""}">➖ Chi</button><button type="button" data-k="thu" class="${pre.kind === "thu" ? "on" : ""}">➕ Thu</button></div>
      <input type="hidden" name="kind" value="${pre.kind === "thu" ? "thu" : "chi"}">
      <label>Tên khoản<input name="title" required value="${esc(pre.title || "")}" placeholder="VD: Ship hàng cho khách"></label>
      <div class="row" style="gap:8px"><label style="flex:1">Số tiền<input name="amount" inputmode="numeric" required value="${pre.amount ? Number(pre.amount).toLocaleString("vi-VN") : ""}" placeholder="35.000"></label>
        <label style="flex:1">Ngày<input type="date" name="date" value="${esc(pre.date || vnToday())}"></label></div>
      <label>Danh mục<select name="cat">${cats.map((c) => `<option ${c === pre.category ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label>Người chuyển / nhận (tuỳ chọn)<input name="person" value="${esc(pre.person || "")}"></label>
      <label>Ghi chú<input name="note" value="${esc(pre.note || "")}"></label></form>
    <p class="tiny muted">Ghi thẳng vào sổ quỹ · ${isManager() ? "QL sửa / xoá được mọi lúc" : "bạn sửa / xoá được trong 5 phút sau khi lưu (trang 💵 Quỹ)"}.</p>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Huỷ</button><button class="btn primary" type="button" data-v="submit">💾 Lưu vào quỹ</button></div></div>`, { onOpen(mb) {
      const w = mb.querySelector("#fqWrap"), f = w.querySelector("form");
      const setKind = (k) => { f.kind.value = k; w.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("on", b.dataset.k === k)); };
      w.querySelector("#fqKind").onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) setKind(b.dataset.k); };
      const fill = () => { const p = smartParse(w.querySelector("#fqPaste").value); if (!p.raw) return;
        if (p.title) f.title.value = p.title; if (p.amount) f.amount.value = p.amount.toLocaleString("vi-VN"); setKind(p.kind);
        if (p.category) f.cat.value = p.category; if (p.info.length && !f.note.value) f.note.value = p.info.join(" · ").slice(0, 200); };
      w.querySelector("#fqPaste").addEventListener("input", fill);
      f.amount.addEventListener("blur", () => { const n = Number(String(f.amount.value).replace(/[^\d]/g, "")); if (n) f.amount.value = n.toLocaleString("vi-VN"); });
      setTimeout(() => (pre.raw ? f.title : w.querySelector("#fqPaste")).focus(), 50);
    } });
  if (!v) return false;
  const amount = Number(String(v.amount || "").replace(/[^\d]/g, ""));
  try {
    const r = await rpc("fund_save", { p_id: null, p_kind: v.kind === "thu" ? "thu" : "chi", p_title: String(v.title || "").trim(), p_amount: amount, p_date: v.date || vnToday(), p_category: v.cat || "", p_person: String(v.person || "").trim(), p_note: String(v.note || "").trim() });
    toast(`${r.message} · ${v.kind === "thu" ? "+" : "−"}${money(amount)}`, 3500); return true;
  } catch (x) { toast(errMsg(x), 5000); return false; }
}

// ---------- 📥 Dán nhanh (QL) ----------
const DEST = { fund: ["💵", "Lưu vào Quỹ"], ql: ["📌", "Việc quan trọng QL — nhắc hằng ngày"], post: ["📌", "Triển khai công việc"], job: ["⚡", "Giao việc 1 lần cho NV"] };
export async function openPaste(text = "") {
  let P = smartParse(text);
  const card = () => `<div class="qk-fields">
      <div><small>Tiêu đề</small><b>${esc(P.title || "—")}</b></div>
      <div><small>Thông tin quan trọng</small>${P.info.length ? `<ul>${P.info.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "<b>—</b>"}</div>
      <div class="qk-row"><div><small>Số tiền</small><b>${money(P.amount)}${P.amount ? ` <span class="pill ${P.kind === "thu" ? "ok" : "bad"}">${P.kind === "thu" ? "Thu" : "Chi"}</span>` : ""}</b></div>
        <div><small>Phân loại</small><b>${esc(P.category || "—")}</b></div><div><small>Deadline</small><b>${dlTxt(P.deadline)}</b></div></div>
      ${P.staff.length ? `<div><small>Nhân viên được nhắc tên</small><b>${P.staff.map((id) => esc((S.allStaff || []).find((s) => s.id === id)?.name || id)).join(", ")}</b></div>` : ""}</div>
    <div class="qk-dest">${Object.entries(DEST).map(([k, [i, l]]) => `<button type="button" class="btn ${k === P.dest ? "primary" : ""}" data-v="${k}">${i} ${esc(l)}${k === P.dest ? " · gợi ý" : ""}</button>`).join("")}</div>`;
  const v = await modal(`<div id="qkWrap"><h3>📥 Dán nhanh — tool tự nhận diện</h3>
    <textarea id="qkIn" rows="6" placeholder="Dán tin nhắn / nội dung triển khai / khoản chi… vào đây">${esc(text)}</textarea>
    <div id="qkOut">${P.raw ? card() : `<p class="small muted">Dán chữ vào ô trên — tool tách Tiêu đề · Thông tin quan trọng · Số tiền · Phân loại · Deadline rồi gợi ý nơi đưa vào.</p>`}</div>
    <div class="modal-actions"><button class="btn" type="button" data-v="cancel">Đóng</button></div></div>`, { onOpen(mb) {
      const w = mb.querySelector("#qkWrap"), inp = w.querySelector("#qkIn");
      inp.addEventListener("input", () => { P = smartParse(inp.value); w.querySelector("#qkOut").innerHTML = P.raw ? card() : ""; });
      setTimeout(() => inp.focus(), 50);
    } });
  if (!v || !DEST[v] || !P.raw) return;
  route(v, P);
}
export function route(dest, P) {
  if (dest === "fund") return openFundQuick({ raw: P.raw, title: P.title, amount: P.amount, kind: P.kind, category: P.category, note: P.info.join(" · ").slice(0, 200) });
  if (dest === "ql" || dest === "post") {
    try { sessionStorage.setItem("qlwork-prefill", JSON.stringify({ body: P.raw, title: P.title, deadline: P.deadline, remind: dest === "ql", prio: dest === "ql" || P.deadline ? 1 : 3 })); } catch { /* bỏ qua */ }
    return goFn("qlwork");
  }
  if (dest === "job") {
    try { sessionStorage.setItem("jobs-prefill", JSON.stringify({ title: P.title, detail: [P.info.join("\n"), P.raw].filter(Boolean).join("\n\n").slice(0, 2000), deadline: P.deadline, staff: P.staff, type: P.type })); localStorage.setItem("thidua-v2-jobs", "assign"); } catch { /* bỏ qua */ }
    return goFn("jobs");
  }
}

// ---------- nút đầu trang ----------
export function initQuick(go) {
  goFn = go;
  const fundOk = () => !isHidden("cv") && !isHidden("cv.fund");
  const b1 = $("#btnFund"); if (b1) { b1.hidden = !fundOk(); if (!b1.dataset.bound) { b1.dataset.bound = "1"; b1.onclick = () => openFundQuick(); } }
  const b2 = $("#btnPaste"); if (b2) { b2.hidden = !isManager(); if (!b2.dataset.bound) { b2.dataset.bound = "1"; b2.onclick = async () => { let t = ""; try { t = await navigator.clipboard.readText(); } catch { /* không cho đọc clipboard */ } openPaste(t || ""); }; } }
}
