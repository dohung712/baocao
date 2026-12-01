// D45 🔎 Tìm kiếm toàn tool (01/12/2026, chủ quản chốt): chỉ tra dữ liệu có trong cơ sở dữ liệu, không AI, miễn phí.
//  • Gõ câu thường ngày → tool tự nhận NGÀY (hôm nay, mai, thứ 7, tuần này / sau / trước, tháng này / trước, 12/12) + NGƯỜI / BỘ PHẬN
//    (tên, mã NV, PG, Topzone, TGDĐ, "tôi") + CHỦ ĐỀ (lịch ca, bận / OFF, việc, trễ / bỏ lỡ / báo cáo sai / làm tốt, biên bản, thi đua)
//  • Phân quyền ở máy chủ (search_q): NV tìm được lịch ca + lịch bận đồng nghiệp, việc + điểm của mình; không thấy thông tin chủ sở hữu,
//    biên bản, quỹ, cài đặt. Chủ sở hữu / QL tìm được tất cả.
import { $, esc, vnToday, addDays, weekStart, monthStart, dm, dow, dmy, shortName } from "./ui.js";
import { S, rpc, setting, errMsg, isManager } from "./store.js";
import { slotText } from "./lib-shift.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9/:\- ]+/g, " ").replace(/\s+/g, " ").trim();
const has = (q, re) => re.test(" " + q + " ");
const monthEnd = (d) => { const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)); return x.toISOString().slice(0, 10); };
let STAFF = null, CONTEST = null, getPages = () => [], goFn = () => {}, seq = 0;

// ---------- Hiểu câu gõ ----------
const WD = [[/\b(chu nhat|cn)\b/, 0], [/\b(thu 2|thu hai|t2)\b/, 1], [/\b(thu 3|thu ba|t3)\b/, 2], [/\b(thu 4|thu tu|t4)\b/, 3], [/\b(thu 5|thu nam|t5)\b/, 4], [/\b(thu 6|thu sau|t6)\b/, 5], [/\b(thu 7|thu bay|t7)\b/, 6]];
const STOP = new Set(["ca", "lich", "ban", "off", "tre", "tot", "viec", "nay", "tuan", "thang", "ngay", "hom", "ai", "nao", "la", "cua", "toi", "minh", "lam", "nghi", "sai", "top", "thi", "dua", "mon", "pg", "ban", "nhat", "viec"]);
function parseDate(q) {
  const t = vnToday(), wk = weekStart(t);
  let m = q.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*(?:-|den|toi)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  const ymd = (d, mo, y) => `${y || t.slice(0, 4)}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (m) return { from: ymd(m[1], m[2], m[3]), to: ymd(m[4], m[5], m[6]), label: `${m[1]}/${m[2]} – ${m[4]}/${m[5]}` };
  m = q.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (m) { const d = ymd(m[1], m[2], m[3]); return { from: d, to: d, label: `${dow(d)} ${dm(d)}` }; }
  const next = has(q, /\b(tuan sau|tuan toi)\b/), prev = has(q, /\btuan truoc\b/);
  for (const [re, n] of WD) if (re.test(q)) {
    const base = next ? addDays(wk, 7) : prev ? addDays(wk, -7) : wk;
    let d = addDays(base, (n + 6) % 7);
    if (!next && !prev && !has(q, /\btuan nay\b/) && d < t) d = addDays(d, 7);   // "thứ 7" đã qua → thứ 7 tới
    return { from: d, to: d, label: `${dow(d)} ${dm(d)}` };
  }
  if (has(q, /\bhom nay\b/)) return { from: t, to: t, label: "hôm nay" };
  if (has(q, /\bhom qua\b/)) return { from: addDays(t, -1), to: addDays(t, -1), label: "hôm qua" };
  if (has(q, /\b(ngay mai)\b/)) return { from: addDays(t, 1), to: addDays(t, 1), label: "ngày mai" };
  if (has(q, /\b(ngay mot|ngay kia|mot)\b/)) return { from: addDays(t, 2), to: addDays(t, 2), label: `${dow(addDays(t, 2))} ${dm(addDays(t, 2))}` };
  if (next) return { from: addDays(wk, 7), to: addDays(wk, 13), label: "tuần sau" };
  if (prev) return { from: addDays(wk, -7), to: addDays(wk, -1), label: "tuần trước" };
  if (has(q, /\btuan nay\b/)) return { from: wk, to: addDays(wk, 6), label: "tuần này" };
  if (has(q, /\bthang truoc\b/)) { const p = monthStart(addDays(monthStart(t), -1)); return { from: p, to: monthEnd(p), label: "tháng trước" }; }
  if (has(q, /\bthang nay\b/)) return { from: monthStart(t), to: monthEnd(t), label: "tháng này" };
  return null;
}
function parseWho(q, raw) {
  const out = new Set(); let dept = null, me = false;
  if (has(q, /\b(toi|cua toi|minh|cua minh|em)\b/) && S.me?.staff_id) { out.add(S.me.staff_id); me = true; }
  if (has(q, /\bpg\b/)) dept = "PG";
  else if (has(q, /\b(topzone|aar|tz)\b/)) dept = "Topzone";
  else if (has(q, /\b(tgdd|tgd|the gioi di dong)\b/)) dept = "TGDĐ";
  const mai = has(q, /\bngay mai\b/);
  for (const s of STAFF || []) {
    const n = norm(s.name), parts = n.split(" "), last = parts[parts.length - 1], two = parts.slice(-2).join(" ");
    if (q.includes(n) || (parts.length > 1 && q.includes(two)) || new RegExp(`\\b${s.id}\\b`).test(raw)) { out.add(s.id); continue; }
    if (last.length >= 2 && !STOP.has(last) && !(last === "mai" && mai) && has(q, new RegExp(`\\b${last}\\b`))) out.add(s.id);
  }
  return { ids: [...out], dept, me };
}
export function parse(raw) {
  const q = norm(raw), date = parseDate(q), who = parseWho(q, raw);
  let kind = null, sort = null;
  // "bạn" và "bận" bỏ dấu đều là "ban" → xét chủ đề làm việc (tốt / trễ / sai…) TRƯỚC lịch bận; "chủ nhật" không phải "nhất"
  if (has(q, /\b(bien ban|vi pham)\b/)) kind = "viol";
  else if (has(q, /\b(bao cao sai|bc sai|sai|bi tu choi)\b/)) { kind = "perf"; sort = "wrong"; }
  else if (has(q, /\b(tre|muon|cham tre)\b/)) { kind = "perf"; sort = "late"; }
  else if (has(q, /\b(bo lo|bo viec|khong nop|qua han)\b/)) { kind = "perf"; sort = "miss"; }
  else if (has(q, /\b(kem|yeu)\b/)) { kind = "perf"; sort = "bad"; }
  else if (has(q, /\b(tot|gioi|cham chi|xuat sac|hieu qua|top|diem|xep hang|hoan thanh|lam tot)\b/)) { kind = "perf"; sort = "good"; }
  else if (has(q, /\b(off|nghi|xin nghi|vang|lich ban|ai ban|ban viec|ban ca|dang ky ban)\b/) || (has(q, /\bban\b/) && !has(q, /\bban nao\b/))) kind = "busy";
  else if (has(q, /\b(lich|ca|ca lam|lam ca|ai lam|truc|di lam)\b/)) kind = "shift";
  else if (has(q, /\b(viec|cong viec|chua nop|nop|bao cao)\b/)) kind = "jobs";
  else if (has(q, /\b(thi dua|mon)\b/)) kind = "contest";
  if (!kind && who.ids.length) kind = "person";
  const t = vnToday(), wk = weekStart(t);
  const def = { shift: [wk, addDays(wk, 6), "tuần này"], busy: [t, addDays(t, 13), "14 ngày tới"], perf: [addDays(t, -29), t, "30 ngày qua"], jobs: [t, t, "hôm nay"],
    viol: [monthStart(t), t, "tháng này"], person: [wk, addDays(wk, 6), "tuần này"] }[kind] || [t, t, ""];
  const from = date?.from || def[0], to = date?.to || def[1];
  return { raw, q, kind, sort, from, to: kind === "perf" && to > t && !date ? t : to, label: date?.label || def[2], ids: who.ids, dept: who.dept, me: who.me, open: has(q, /\bchua nop\b/) };
}

// ---------- Giao diện ----------
const nameOf = (id) => (STAFF || []).find((s) => s.id === id)?.name || id;
const staffBy = (p) => (STAFF || []).filter((s) => (!p.ids.length || p.ids.includes(s.id)) && (!p.dept || s.dept === p.dept)).map((s) => s.id);
const days = (a, b) => { const l = []; for (let d = a; d <= b && l.length < 31; d = addDays(d, 1)) l.push(d); return l; };
const card = (title, body, foot = "") => `<div class="card sr-card"><div class="card-h"><h3>${title}</h3></div>${body}${foot ? `<p class="tiny muted" style="margin:8px 0 0">${foot}</p>` : ""}</div>`;
const empty = (t) => `<p class="small muted">${t}</p>`;
const scopeTxt = (p) => [p.ids.length ? p.ids.map((id) => shortName(nameOf(id))).join(", ") : p.dept || "cả đội", p.label || `${dm(p.from)}–${dm(p.to)}`].join(" · ");

async function q(kind, p, staff) { return rpc("search_q", { p_kind: kind, p_from: p.from, p_to: p.to, p_staff: staff && staff.length ? staff : null }); }

function shiftGrid(p, sh, busy) {
  const ds = days(p.from, p.to), slots = setting("SHIFT_SLOTS", []);
  let ids = staffBy(p); const seen = new Set([...sh.map((r) => r.staff_id), ...busy.map((r) => r.staff_id)]);
  if (!p.ids.length && !p.dept) ids = ids.filter((id) => seen.has(id));
  if (!ids.length) return empty("Không có lịch ca trong khoảng này.");
  const cell = (id, d) => { const r = sh.find((x) => x.staff_id === id && x.d === d), b = busy.find((x) => x.staff_id === id && x.d === d);
    const txt = r ? (r.slots?.length ? esc(slotText(r.slots, slots)) : "OFF") : "·";
    return `<td class="num ${r && !r.slots?.length ? "muted" : ""}" style="white-space:nowrap">${txt}${b ? `<div class="tiny" style="color:var(--warn)">${b.type === "OFF" ? "🛌 xin OFF" : "⏳ bận"}</div>` : ""}</td>`; };
  return `<div class="tbl-wrap"><table class="nosort"><thead><tr><th>NV</th>${ds.map((d) => `<th class="num">${dow(d)}<br>${dm(d)}</th>`).join("")}</tr></thead><tbody>
    ${ids.map((id) => `<tr><td style="white-space:nowrap"><b>${esc(shortName(nameOf(id)))}</b></td>${ds.map((d) => cell(id, d)).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function busyList(p, busy) {
  const ids = new Set(staffBy(p)), l = busy.filter((b) => ids.has(b.staff_id)), slots = setting("SHIFT_SLOTS", []);
  if (!l.length) return empty("Không ai đăng ký bận / OFF trong khoảng này.");
  const byD = new Map(); for (const b of l) byD.set(b.d, [...(byD.get(b.d) || []), b]);
  return [...byD.entries()].map(([d, xs]) => `<div class="sr-day"><b>${dow(d)} ${dm(d)}</b> <span class="tiny muted">${xs.length} người</span><div class="chips" style="margin-top:4px">
    ${xs.map((b) => `<span class="pill ${b.type === "OFF" ? (b.off_ok === false ? "bad" : b.off_ok ? "ok" : "warn") : "info"}">${esc(shortName(nameOf(b.staff_id)))} · ${b.type === "OFF" ? `OFF${b.off_ok ? " ✅" : b.off_ok === false ? " ⛔" : " ⏳"}` : `bận ${b.shifts?.length ? esc(slotText(b.shifts, slots)) : "cả ngày"}`}</span>`).join("")}</div></div>`).join("");
}
async function perfTable(p, rows, res) {
  const { agg, scoreCfg } = await import("./jobs-track.js");
  const { loadTypes } = await import("./jobs-common.js"); await loadTypes().catch(() => {});
  const C = scoreCfg(), ids = staffBy(p);
  let per = ids.map((id) => ({ id, a: agg(rows.filter((j) => j.staff_id === id), C) })).filter((x) => x.a.n);
  const key = { good: (x) => -((x.a.score ?? -999) * 1000 + (x.a.pct ?? 0)), late: (x) => -x.a.late, miss: (x) => -x.a.miss, wrong: (x) => -x.a.wrong, bad: (x) => (x.a.score ?? 999) }[p.sort || "good"];
  per.sort((a, b) => key(a) - key(b));
  if (p.sort && p.sort !== "good" && p.sort !== "bad") per = per.filter((x) => x.a[p.sort] > 0);   // trễ / bỏ lỡ / sai: chỉ người có ghi nhận
  const note = !res.mgr && !res.lb ? "Bạn chỉ xem được số của chính mình (chủ quản chưa mở cho NV xem xếp hạng cả đội)." : "";
  if (!per.length) return empty(p.sort && p.sort !== "good" ? "Không ai bị ghi nhận trong khoảng này 👍" : "Chưa có việc tới hạn trong khoảng này.") + (note ? `<p class="tiny muted">${note}</p>` : "");
  const pc = (v) => (v === null ? "—" : v + "%");
  return `<div class="tbl-wrap"><table class="nosort"><thead><tr><th>#</th><th>NV</th><th class="num">% hoàn thành</th><th class="num">Điểm việc</th><th class="num">Trễ</th><th class="num">Bỏ lỡ</th><th class="num">🚫 Sai</th><th class="num">↔ Dời</th></tr></thead><tbody>
    ${per.map((x, i) => `<tr><td class="muted">${i + 1}</td><td><b>${esc(shortName(nameOf(x.id)))}</b></td><td class="num">${pc(x.a.pct)} <span class="tiny muted">${x.a.done}/${x.a.due}</span></td><td class="num"><b>${pc(x.a.score)}</b></td>
      <td class="num ${x.a.late ? "c-warn" : ""}">${x.a.late || ""}</td><td class="num" style="${x.a.miss ? "color:var(--bad)" : ""}">${x.a.miss || ""}</td><td class="num" style="${x.a.wrong ? "color:var(--bad)" : ""}">${x.a.wrong || ""}</td><td class="num" style="color:var(--info)">${x.a.moved || ""}</td></tr>`).join("")}
    </tbody></table></div>${note ? `<p class="tiny muted">${note}</p>` : ""}`;
}
async function jobList(p, rows, res) {
  const { xState, STATE } = await import("./jobs-common.js");
  const ids = new Set(staffBy(p)); let l = rows.filter((j) => ids.has(j.staff_id) && !j.info);
  if (p.open) l = l.filter((j) => j.status === "todo");
  const kw = norm(p.raw).replace(/\b(viec|cong viec|chua nop|nop|bao cao|hom nay|hom qua|ngay mai|tuan nay|tuan sau|tuan truoc|thang nay|cua|toi|minh|ai|nao)\b/g, " ").split(" ").filter((w) => w.length >= 3 && !STOP.has(w));
  const byName = new Set(p.ids.flatMap((id) => norm(nameOf(id)).split(" ")));
  const words = kw.filter((w) => !byName.has(w) && !["pg", "topzone", "tgdd", "tgd"].includes(w));
  if (words.length) { const f = l.filter((j) => words.every((w) => norm(j.title).includes(w))); if (f.length) l = f; }
  if (!l.length) return empty(res.mgr ? "Không có việc nào khớp." : "Không có việc nào của bạn khớp.");
  return `<div class="sr-jobs">${l.slice(0, 40).map((j) => { const x = xState(j); return `<div class="sr-job"><span class="pill ${STATE[x][2]}">${STATE[x][0]} ${STATE[x][1]}</span>
    <b>${esc(j.title || "")}</b><span class="tiny muted">${esc(shortName(nameOf(j.staff_id)))} · hạn ${dow(new Date(Date.parse(j.due_at) + 7 * 36e5).toISOString().slice(0, 10))} ${new Date(Date.parse(j.due_at) + 7 * 36e5).toISOString().slice(11, 16)}${j.nph ? ` · ${j.nph}📷` : ""}${Number(j.rejects) ? " · 🚫 báo cáo sai" : ""}</span></div>`; }).join("")}</div>${l.length > 40 ? `<p class="tiny muted">Hiện 40 / ${l.length} việc — thu hẹp ngày hoặc thêm tên NV.</p>` : ""}`;
}
function violList(p, rows) {
  const ids = new Set(staffBy(p)), l = rows.filter((v) => ids.has(v.staff_id));
  if (!l.length) return empty("Không có biên bản trong khoảng này.");
  const cnt = new Map(); for (const v of l) cnt.set(v.staff_id, (cnt.get(v.staff_id) || 0) + 1);
  return `<p class="small">${[...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => `<span class="pill bad">${esc(shortName(nameOf(id)))} ${n}</span>`).join(" ")}</p>
    <div class="sr-jobs">${l.slice(0, 30).map((v) => `<div class="sr-job"><b>${esc(v.type || "Vi phạm")}</b><span class="tiny muted">${esc(shortName(nameOf(v.staff_id)))} · ${dow(v.d)} ${dm(v.d)}${v.time ? " " + String(v.time).slice(0, 5) : ""}${v.points ? ` · −${v.points}` : ""}</span>${v.note ? `<span class="small">${esc(v.note)}</span>` : ""}</div>`).join("")}</div>`;
}
function contestList(p, rows) {
  const words = norm(p.raw).replace(/\b(thi dua|mon|tuan nay|thang nay|hom nay)\b/g, " ").split(" ").filter((w) => w.length >= 2);
  let l = rows.filter((r) => r.branch === "TỔNG");
  if (words.length) { const f = rows.filter((r) => words.every((w) => norm(r.name).includes(w))); if (f.length) l = f; }
  if (!l.length) return empty("Chưa có số thi đua.");
  return `<div class="tbl-wrap"><table class="nosort"><thead><tr><th>Môn</th><th>Kênh</th><th class="num">Đạt / Target</th><th class="num">% tháng</th><th class="num">% dự báo</th></tr></thead><tbody>
    ${l.slice(0, 40).map((r) => `<tr><td>${esc(r.name)}</td><td class="small">${esc(r.branch)}</td><td class="num">${esc(r.actual ?? "")} / ${esc(r.target ?? "")}</td><td class="num">${esc(r.rate ?? "")}%</td><td class="num"><b class="${Number(r.forecast) >= 100 ? "pos" : Number(r.forecast) >= 70 ? "" : "neg"}">${esc(r.forecast ?? "")}%</b></td></tr>`).join("")}</tbody></table></div>`;
}
function quick(raw) {   // không nhận ra chủ đề: NV · chức năng · môn thi đua khớp chữ gõ
  const q = norm(raw); if (q.length < 2) return "";
  const st = (STAFF || []).filter((s) => norm(s.name).includes(q) || s.id.includes(q) || norm(s.dept).includes(q)).slice(0, 12);
  const pages = getPages().filter((p) => norm(p.label).includes(q) || norm(p.id).includes(q));
  const feats = isManager() ? (FEATS || []).filter((f) => norm(f.t + " " + f.k + " " + f.w).includes(q)).slice(0, 6) : [];
  const ct = (CONTEST || []).filter((r) => r.branch === "TỔNG" && norm(r.name).includes(q)).slice(0, 8);
  const parts = [];
  if (st.length) parts.push(card("👤 Nhân viên", `<div class="chips">${st.map((s) => `<button type="button" class="chip" data-sq="${esc(s.name)} tuần này">${esc(s.name)} <span class="tiny muted">${esc(s.dept)}</span></button>`).join("")}</div>`, "Bấm tên để xem lịch ca, lịch bận, việc tuần này"));
  if (pages.length || feats.length) parts.push(card("⚡ Chức năng", `<div class="chips">${pages.map((p) => `<button type="button" class="chip" data-go="${p.id}">${p.icon} ${esc(p.label)}</button>`).join("")}${feats.map((f) => `<button type="button" class="chip" data-go="${esc(f.go?.page || "")}" title="${esc(f.w)}">${esc(f.t.slice(0, 60))}</button>`).join("")}</div>`));
  if (ct.length) parts.push(card("🏁 Môn thi đua", contestList({ raw }, ct.concat())));
  return parts.join("");
}
let FEATS = null;

async function run(raw, box) {
  const my = ++seq;
  if (!norm(raw)) { box.innerHTML = hints(); return; }
  if (!STAFF) { try { STAFF = (await rpc("search_q", { p_kind: "staff" })).rows || []; } catch (e) { box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; } }
  if (isManager() && !FEATS) FEATS = await import("./pages/admin-home.js").then((m) => m.FEATURES || []).catch(() => []);
  const p = parse(raw);
  box.innerHTML = `<div class="empty"><div class="spinner" style="margin:0 auto 8px"></div>Đang tìm…</div>`;
  try {
    let html = "";
    if (p.kind === "shift") { const [a, b] = await Promise.all([q("shift", p), q("busy", p)]); html = card(`🗓️ Lịch ca · ${esc(scopeTxt(p))}`, shiftGrid(p, a.rows, b.rows), "Ca theo lịch ca đã lưu · ⏳ bận / 🛌 xin OFF theo Lịch bận"); }
    else if (p.kind === "busy") { const b = await q("busy", p); html = card(`🛌 Lịch bận / OFF · ${esc(scopeTxt(p))}`, busyList(p, b.rows), "OFF ✅ đã duyệt · ⏳ chờ duyệt · ⛔ không duyệt"); }
    else if (p.kind === "perf") { const r = await q("perf", p, p.ids); const t = { good: "⭐ Làm tốt nhất", late: "⏰ Hay nộp trễ", miss: "❌ Hay bỏ lỡ", wrong: "🚫 Báo cáo sai", bad: "📉 Cần cố gắng" }[p.sort || "good"]; html = card(`${t} · ${esc(scopeTxt(p))}`, await perfTable(p, r.rows, r), "Điểm việc: hàng ngày 1 · tuần 3 · tháng 5 · phát sinh 2 · trễ ×0.5 · bỏ lỡ 0 · báo cáo sai −50%"); }
    else if (p.kind === "jobs") { const r = await q("jobs", p, p.ids); html = card(`📋 Công việc · ${esc(scopeTxt(p))}${p.open ? " · chưa nộp" : ""}`, await jobList(p, r.rows, r)); }
    else if (p.kind === "viol") { if (!isManager()) html = card("📄 Biên bản", empty("Biên bản chỉ quản lý tìm được.")); else { const r = await q("viol", p, p.ids); html = card(`📄 Biên bản · ${esc(scopeTxt(p))}`, violList(p, r.rows)); } }
    else if (p.kind === "contest") { if (!CONTEST) CONTEST = (await q("contest", p)).rows || []; html = card("🏁 Thi đua siêu thị", contestList(p, CONTEST)); }
    else if (p.kind === "person") {
      const [a, b, r] = await Promise.all([q("shift", p, p.ids), q("busy", p, p.ids), q("perf", { ...p, from: monthStart(vnToday()), to: vnToday() }, p.ids)]);
      const pm = { ...p, sort: "good", label: "tháng này" };
      html = card(`🗓️ Lịch ca · ${esc(scopeTxt(p))}`, shiftGrid(p, a.rows, b.rows)) + card(`🛌 Lịch bận / OFF · ${esc(scopeTxt(p))}`, busyList(p, b.rows))
        + card(`⭐ Công việc · ${esc(p.ids.map((id) => shortName(nameOf(id))).join(", "))} · tháng này`, await perfTable(pm, r.rows, r));
    } else {
      if (!CONTEST) CONTEST = (await q("contest", p).catch(() => ({ rows: [] }))).rows || [];
      html = quick(raw) || card("🔎 Chưa tìm thấy", empty("Thử gõ: “lịch PG tuần này”, “ai bận thứ 7”, “ai làm tốt tháng này”, “ai hay trễ”, “Quân tuần sau”, “việc chưa nộp hôm nay”."));
    }
    // Câu gõ trùng tên chức năng (vd "xếp ca", "giao việc") → thêm nút mở chức năng lên đầu
    const nq = norm(raw), fx = [...getPages().filter((pg) => norm(pg.label).length >= 3 && (nq === norm(pg.label) || nq.includes(norm(pg.label)))).map((pg) => ({ go: pg.id, l: `${pg.icon} ${pg.label}` })),
      ...(isManager() && nq.length >= 4 ? (FEATS || []).filter((f) => norm(f.t).startsWith(nq) || norm(f.w).includes(nq)).slice(0, 3).map((f) => ({ go: f.go?.page || "", l: f.t.slice(0, 50), w: f.w })) : [])].filter((x) => x.go);
    if (fx.length && p.kind) html = card("⚡ Mở chức năng", `<div class="chips">${fx.map((x) => `<button type="button" class="chip" data-go="${esc(x.go)}"${x.w ? ` title="${esc(x.w)}"` : ""}>${esc(x.l)}</button>`).join("")}</div>`) + html;
    if (my === seq) box.innerHTML = html;
  } catch (e) { if (my === seq) box.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; }
}
function hints() {
  const H = ["lịch PG tuần này", "ai bận thứ 7", "ai làm tốt tháng này", "ai hay trễ tuần này", "lịch của tôi tuần sau", "ai OFF tuần sau"];
  if (isManager()) H.push("việc chưa nộp hôm nay", "báo cáo sai tháng này", "biên bản tháng này", "Topzone ai bỏ lỡ tuần này");
  return `<p class="small muted" style="margin:4px 2px 8px">Gõ như nói chuyện — tool tự hiểu ngày, người, chủ đề. Ví dụ:</p><div class="chips">${H.map((h) => `<button type="button" class="chip" data-sq="${esc(h)}">${esc(h)}</button>`).join("")}</div>
    <p class="tiny muted" style="margin-top:12px">${isManager() ? "Quản lý / chủ sở hữu tìm được tất cả." : "Bạn tìm được: lịch ca, lịch bận của mọi người · việc và điểm của bạn · môn thi đua · chức năng."}</p>`;
}

export function openSearch(text = "") {
  let ov = $("#srOv");
  if (!ov) {
    ov = document.createElement("div"); ov.id = "srOv"; ov.className = "sr-ov";
    ov.innerHTML = `<div class="sr-box"><div class="sr-bar"><span>🔎</span><input id="srIn" type="search" enterkeyhint="search" autocomplete="off" placeholder="Tìm: lịch PG tuần này, ai bận thứ 7, ai hay trễ…"><button type="button" class="btn small ghost" id="srX" aria-label="Đóng">✕</button></div><div id="srRes" class="sr-res"></div></div>`;
    document.body.appendChild(ov);
    const inp = $("#srIn"), res = $("#srRes"); let tm = null;
    inp.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(() => run(inp.value, res), 350); });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(tm); run(inp.value, res); } if (e.key === "Escape") close(); });
    const close = () => { ov.hidden = true; document.body.classList.remove("sr-lock"); };
    $("#srX").onclick = close;
    ov.addEventListener("click", (e) => {
      if (e.target === ov) return close();
      const s = e.target.closest("[data-sq]"); if (s) { inp.value = s.dataset.sq; run(inp.value, res); return; }
      const g = e.target.closest("[data-go]"); if (g && g.dataset.go) { close(); goFn(g.dataset.go); }
    });
  }
  ov.hidden = false; document.body.classList.add("sr-lock");
  const inp = $("#srIn"); inp.value = text || inp.value; inp.focus(); inp.select();
  run(inp.value, $("#srRes"));
}
// pages: () => danh sách trang người dùng đang được mở · go: mở trang
export function initSearch(pages, go) {
  getPages = pages; goFn = go;
  const btn = $("#btnSearch"); if (btn && !btn.dataset.bound) { btn.dataset.bound = "1"; btn.onclick = () => openSearch(); }
  if (!document.body.dataset.srKey) {
    document.body.dataset.srKey = "1";
    document.addEventListener("keydown", (e) => { if ((e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); openSearch(); } });
  }
}
export const _resetSearchCache = () => { STAFF = null; CONTEST = null; };
