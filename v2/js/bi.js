// B16 Số liệu BI: số AI đọc từ ảnh chụp app BI (thư mục Drive "00 - Nhập doanh thu và thi đua")
//  • doanh thu từng siêu thị + toàn siêu thị: lũy kế / target, dự kiến, còn thiếu, cần bán mỗi ngày còn lại
//  • xếp hạng NV theo thẻ BI; thẻ chỉ tiêu của chính NV (trang Hôm nay)
//  • QL: đọc ảnh mới trong Drive, chọn ảnh từ máy, xem ảnh đọc lỗi / đọc lại
import { esc, fmt, toast, dmy, dm, cardProgs } from "./ui.js";
import { sb, rpc, callFn, errMsg } from "./store.js";
import { compress } from "./photos.js";
import { summaryCells } from "./staff-insight.js";
import { goalRevLine, revGoal, minOf } from "./goal.js";   // D75
import { revDay } from "./week-lib.js";
import { bars } from "./so-lieu.js";   // D163
import { ocrNums, verifyPending } from "./bi-ocr.js";

const COLS = "id,file_id,name,url,kind,channel,staff_id,captured_at,data_through,month,data,status,error,processed_at";
const CH = { TGD: "TGDĐ", AAR: "Topzone" };
const n = (x) => (x === null || x === undefined || x === "" || isNaN(Number(x)) ? null : Number(x));
// D152 Ảnh thi đua chụp ngay trong ngày (trước 22:00): ngày đó chưa xong nên tính số tới hết hôm trước. Máy chủ giống hệt: _shared/phone-lib.ts
export function doneDay(through, capIso) {
  const t = String(through || ""); if (!t) return null;
  const cap = capIso ? new Date(Date.parse(capIso) + 7 * 36e5).toISOString() : "";
  return cap.slice(0, 10) === t && cap.slice(11, 16) < "22:00" && t.slice(8) !== "01" ? new Date(Date.parse(t + "T00:00:00Z") - 864e5).toISOString().slice(0, 10) : t;
}
const newer = (a, b) => (a.data_through || "") > (b.data_through || "") || ((a.data_through || "") === (b.data_through || "") && (a.captured_at || "") > (b.captured_at || ""));

// Số ngày còn lại trong tháng khi không có ảnh BI: tính theo lịch (hôm nay vẫn còn bán)
function calDays() {
  const d = new Date(Date.now() + 7 * 36e5), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const tot = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { el: day - 1, tot };
}

// Chỉ số kế hoạch từ (lũy kế, target, ngày đã qua, tổng ngày)
export function plan(actual, target, el, tot, forecast = null) {
  const left = el && tot ? Math.max(0, tot - el) : null;
  const gap = target ? Math.max(0, target - actual) : null;
  const pace = el ? actual / el : null;
  const fc = forecast ?? (pace !== null && tot ? pace * tot : null);
  return { actual, target, el, tot, left, gap, pace, fc, pct: target ? (actual * 100) / target : null, fcPct: target && fc !== null ? (fc * 100) / target : null, perDay: gap !== null ? (left ? gap / left : gap) : null };
}

// asOf = "YYYY-MM-DD": xem LỊCH SỬ — số của ngày đó (ảnh có "số tới hết ngày" ≤ asOf, cùng tháng); null = mới nhất
export async function loadBi(asOf = null, recent = 0) {   // recent: chỉ lấy ảnh trong N ngày gần đây (trang Hôm nay — không tải cả kho ảnh cũ)
  let qy = sb.from("bi_files").select(COLS);
  if (recent) qy = qy.gte("processed_at", new Date(Date.now() - recent * 864e5).toISOString());
  const { data, error } = await qy.order("processed_at", { ascending: false }).limit(2000);
  if (error) throw error;
  for (const r of data || []) if (r.month) r.month = String(r.month).slice(0, 7);   // D124: có dòng ghi "2026-12-01" thay vì "2026-12" → trước đây làm cả tháng bị lọc sạch
  const okAll = (data || []).filter((r) => r.status === "ok" && !r.data?._check?.hold);
  // ngày của số: "số tới hết ngày" → không có thì ngày chụp → ngày tool đọc (giờ VN)
  const vd = (iso) => (iso ? new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(0, 10) : null);
  const dk = (r) => r.data_through || vd(r.captured_at) || vd(r.processed_at);
  const dates = [...new Set(okAll.map(dk).filter(Boolean))].sort().reverse();   // các ngày có số BI
  const ok = asOf ? okAll.filter((r) => { const d = dk(r); return d && d <= asOf && d.slice(0, 7) === asOf.slice(0, 7); }) : (data || []).filter((r) => r.status === "ok");
  const month = asOf ? asOf.slice(0, 7) : ok.map((r) => r.month).filter(Boolean).sort().pop() || null;
  const inM = ok.filter((r) => r.month === month);
  const rev = {}, contest = {}, cards = new Map();
  for (const r of inM) {
    if (r.data?._check?.hold) continue;   // số nghi sai: chưa dùng tới khi QL bấm ✅ Số đúng
    // D124: ảnh TRONG NGÀY không được thay số lũy kế · ảnh thi đua đọc ra 0 môn không được đè bản đã đọc đủ
    if (r.kind === "store_revenue" && r.data?.view === "day") continue;
    if (r.kind === "store_contest" && !(r.data?.programs || []).length) continue;
    if (r.kind === "store_revenue" && r.channel && (!rev[r.channel] || newer(r, rev[r.channel]))) rev[r.channel] = r;
    if (r.kind === "store_contest" && r.channel && (!contest[r.channel] || newer(r, contest[r.channel]))) contest[r.channel] = r;
    if (r.kind === "staff_card") { const k = r.staff_id || "?" + (r.data?.staff?.code || r.data?.staff?.name || r.file_id); if (!cards.has(k) || newer(r, cards.get(k))) cards.set(k, r); }
  }
  const P = {};
  for (const [ch, r] of Object.entries(rev)) { const v = r.data?.revenue || {}; P[ch] = { ...plan(n(v.dt_qd) || 0, n(v.target), n(r.data?.days_elapsed), n(r.data?.days_total), n(v.forecast)), row: r, v }; }
  const chs = Object.values(P);
  let total = null;
  if (chs.length) {
    const a = chs.reduce((s, x) => s + x.actual, 0), t = chs.every((x) => x.target) ? chs.reduce((s, x) => s + x.target, 0) : null;
    const fc = chs.every((x) => x.fc !== null) ? chs.reduce((s, x) => s + x.fc, 0) : null;
    total = { ...plan(a, t, chs[0].el, chs[0].tot, fc), parts: chs };
  }
  const days = chs[0] ? { el: chs[0].el, tot: chs[0].tot, left: chs[0].left } : (() => { const c = calDays(); return { el: c.el, tot: c.tot, left: c.tot - c.el }; })();
  const isLive = (r) => doneDay(r.data_through, r.captured_at) !== r.data_through;
  const through = [...Object.values(rev), ...Object.values(contest)].map((r) => (r.kind === "store_contest" ? doneDay(r.data_through, r.captured_at) : r.data_through)).filter(Boolean).sort().pop() || null;
  const maxOf = (rows, k) => rows.map((r) => r[k]).filter(Boolean).sort().pop() || null;
  // 30/11/2026: ảnh số nghi sai (giữ lại, chờ QL xem) · ảnh 3 ngày gần đây chưa so Tesseract
  const held = ok.filter((r) => r.data?._check?.hold);
  // D127: ảnh thi đua đọc ra 0 môn mà chưa có ảnh nào mới hơn thay → đưa vào danh sách lỗi để có nút Đọc lại
  const blank = inM.filter((r) => r.kind === "store_contest" && r.channel && !(r.data?.programs || []).length && (!contest[r.channel] || newer(r, contest[r.channel]))).map((r) => ({ ...r, error: "Chưa đọc được môn nào, bấm Đọc lại" }));
  const since = Date.now() - 3 * 864e5, toVerify = ok.filter((r) => ["store_revenue", "store_contest", "staff_card"].includes(r.kind) && !r.data?._check?.ocr && Date.parse(r.processed_at) > since);
  return { asOf, dates, day: dayFrom(ok, asOf || vd(new Date().toISOString())), contestRows: contestRowsFrom(contest, days), month, rev: P, total, contest: Object.fromEntries(Object.entries(contest).map(([c, r]) => [c, isLive(r) ? { ...r, data_through: doneDay(r.data_through, r.captured_at), live: r.captured_at } : r])), cards: [...cards.values()], errors: [...(data || []).filter((r) => r.status === "error"), ...blank], count: (data || []).length, days, through, held, toVerify,
    last: (data || [])[0]?.processed_at || null,
    // thời gian cập nhật: tool đọc ảnh lúc (processed_at) · BI chụp / cập nhật lúc (captured_at)
    revAt: maxOf(Object.values(rev), "processed_at"), revCap: maxOf(Object.values(rev), "captured_at"),
    contestAt: maxOf(Object.values(contest), "processed_at"), contestCap: maxOf(Object.values(contest), "captured_at"),
    cardAt: maxOf([...cards.values()], "processed_at") };
}

// D63: doanh thu TRONG NGÀY (ảnh có "TARGET NGÀY", 1 hoặc 2 siêu thị) — lấy ảnh mới nhất của mỗi siêu thị trong ngày
function dayFrom(ok, date) {
  const st = {};
  for (const r of ok) {
    if (r.kind !== "store_revenue" || r.data?.view !== "day" || r.data_through !== date || r.data?._check?.hold) continue;
    for (const x of r.data.stores || []) if (x.channel && (!st[x.channel] || (r.captured_at || "") > st[x.channel].at)) st[x.channel] = { ...x, at: r.captured_at || "" };
  }
  return Object.keys(st).length ? { date, stores: st } : null;
}
export function dayHtml(bi) {
  if (!bi?.day) return "";
  const list = ["TGD", "AAR"].filter((c) => bi.day.stores[c]).map((c) => ({ name: CH[c], ...bi.day.stores[c] }));
  const sum = (k) => (list.every((x) => n(x[k]) !== null) ? list.reduce((a, x) => a + n(x[k]), 0) : null);
  if (list.length > 1) list.push({ name: "Tổng 2 siêu thị", dt_qd: sum("dt_qd"), target_day: sum("target_day"), at: list.map((x) => x.at).sort()[0] });
  return `<section class="hn-card" style="margin-bottom:12px"><div class="hn-h"><h3>Trong ngày ${dm(bi.day.date)}</h3><span>DT quy đổi / target ngày, triệu</span></div>
    ${list.map((x) => { const a = n(x.dt_qd), t = n(x.target_day), p = a !== null && t ? (a * 100) / t : null; return `<div class="hn-row"><span class="hn-t"><b>${esc(x.name)}</b><small>${x.at ? "chụp " + upd(x.at) : ""}</small></span><span class="hn-n"><b class="${(p ?? 0) >= 100 ? "pos" : ""}">${pctTxt(p)}</b><small>${money(a)} / ${money(t)}</small></span></div>`; }).join("")}</section>`;
}

// Bảng thi đua từng môn dựng từ ảnh BC Thi đua (giống máy chủ applyContest) — dùng khi xem lịch sử 1 ngày
const nk = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();
const rr1 = (x) => Math.round(x * 10) / 10;
function contestRowsFrom(contest, days) {
  const out = [], sum = new Map(), el = days?.el, tot = days?.tot, live = Object.values(contest).some((r) => doneDay(r.data_through, r.captured_at) !== r.data_through);
  for (const ch of ["TGD", "AAR"]) {
    const r = contest[ch]; if (!r) continue;
    for (const p of r.data?.programs || []) {
      const name = String(p.name || "").replace(/^\s*T\d{1,2}\s*[-–]\s*/i, "").trim(); if (!name || (n(p.target) ?? 0) < 0.05) continue;   // chưa giao target → bỏ
      const type = p.unit === "SL" ? "SỐ LƯỢNG" : "DOANH THU", actual = n(p.actual) ?? 0, target = n(p.target) ?? 0;
      const rate = n(p.pct) ?? (target ? (actual * 100) / target : 0), fc = n(p.forecast) ?? (el && tot ? (rate * tot) / el : rate);
      out.push({ name, type, actual, target, rate_month: rr1(rate), forecast: rr1(fc), rank: p.rank ? String(p.rank) : "-", branch: ch, updated_at: r.processed_at });
      const k = nk(name) + "|" + type, s = sum.get(k) || { name, type, actual: 0, target: 0, fc: [], fw: 0 };
      s.actual += actual; s.target += target; s.fc.push(fc); s.fw += fc * target; sum.set(k, s);
    }
  }
  for (const s of sum.values()) {
    const rate = s.target ? (s.actual * 100) / s.target : 0, fc = s.target ? (live ? s.fw / s.target : el && tot ? (rate * tot) / el : s.fc.reduce((a, b) => a + b, 0) / s.fc.length) : 0;
    out.push({ name: s.name, type: s.type, actual: Math.round(s.actual * 100) / 100, target: Math.round(s.target * 100) / 100, rate_month: rr1(rate), forecast: rr1(fc), rank: "-", branch: "TỔNG" });
  }
  return out;
}

// "06:32 23/11" theo giờ Việt Nam
const upd = (iso) => { if (!iso) return ""; const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return `${p.hour}:${p.minute} ${p.day}/${p.month}`; };
const money = (x) => (x === null ? "—" : fmt(x, x >= 100 ? 0 : 1));
const pctTxt = (x) => (x === null ? "—" : fmt(x, 1) + "%");
const barCls = (p) => (p >= revGoal() ? "" : p >= 100 ? "mid" : "low");   // D163: xanh từ đích, vàng từ 100%, đỏ dưới 100%
// D162: đích trên 100% thì không hiện còn thiếu và cần bán / ngày theo mốc 100%, chỉ còn số theo đích ở goalRevLine
const need100 = (p) => (revGoal() > 100 && p.target ? "" : `<span><small>Còn thiếu</small><b>${p.gap === null ? "—" : p.gap ? money(p.gap) + " tr" : "✅ Đạt"}</b></span>
      <span><small>Cần bán / ngày${p.left !== null ? ` (${p.left} ngày)` : ""}</small><b class="star">${p.gap ? money(p.perDay) + " tr" : "—"}</b></span>`);
function revCard(title, p, sub = "") {
  if (!p) return "";
  return `<div class="card bi-rev"><div class="bi-rev-h"><b>${esc(title)}</b>${sub ? `<span class="tiny muted">${sub}</span>` : ""}</div>
    <div class="bi-big"><b>${money(p.actual)}</b><span class="muted"> / ${money(p.target)} tr</span></div>
    <div class="row" style="gap:6px;flex-wrap:nowrap"><div class="bar ${barCls(p.fcPct ?? 0)}" style="flex:1"><i style="width:${Math.min(100, p.pct ?? 0)}%"></i></div><b class="small">${pctTxt(p.pct)}</b></div>
    <div class="bi-kv">
      <span><small>Dự kiến cả tháng</small><b class="${(p.fcPct ?? 0) >= 100 ? "pos" : "neg"}">${money(p.fc)} tr · ${pctTxt(p.fcPct)}</b></span>
      ${need100(p)}
      <span><small>Đang bán / ngày</small><b>${p.pace === null ? "—" : money(p.pace) + " tr"}</b></span>
    </div>${goalRevLine(p)}</div>`;
}

// Khối doanh thu & mục tiêu (trang 🏢 Siêu thị)
export function biRevenueHtml(bi) {
  if (!bi.total) return dayHtml(bi);
  const sub = (p) => { const v = p.v || {}; return [v.ssg_pct !== null && v.ssg_pct !== undefined ? `SSG ${fmt(v.ssg_pct, 1)}%` : "", v.bills ? `${fmt(v.bills)} bill` : "", v.installment_pct ? `trả chậm ${fmt(v.installment_pct, 1)}%` : ""].filter(Boolean).join(" · "); };
  return `${dayHtml(bi)}<h3 class="td-sec">Doanh thu quy đổi & mục tiêu tháng ${esc((bi.month || "").slice(5, 7))} <span class="tiny muted">· số BI tới hết ${bi.through ? dmy(bi.through) : "?"} · ngày ${bi.days.el ?? "?"}/${bi.days.tot ?? "?"}</span></h3>
    <p class="tiny muted bi-upd">🕒 Cập nhật lúc <b>${upd(bi.revAt) || "—"}</b>${bi.revCap ? ` · BI chụp ${upd(bi.revCap)}` : ""}</p>
    <div class="bi-grid">${revCard("Toàn siêu thị", bi.total)}${["TGD", "AAR"].map((ch) => bi.rev[ch] ? revCard(CH[ch], bi.rev[ch], esc(sub(bi.rev[ch]))) : "").join("")}</div>`;
}

// Bảng xếp hạng NV theo thẻ BI (QL thấy hết; NV chỉ thấy thẻ của mình theo quyền)
export function biStaffHtml(bi, nameOf) {
  if (!bi.cards.length) return "";
  const rows = bi.cards.map((r) => {
    const s = r.data?.staff || {}, el = n(r.data?.days_elapsed) ?? bi.days.el, tot = n(r.data?.days_total) ?? bi.days.tot;
    return { r, s, p: plan(n(s.revenue_qd) || 0, n(s.revenue_target), el, tot), name: (r.staff_id && nameOf(r.staff_id)) || s.name || "?", c: summaryCells(r) };
  }).sort((a, b) => (b.p.fcPct ?? -1) - (a.p.fcPct ?? -1));
  // D163: thanh dự kiến theo mức min của từng bạn, giống phần Xếp hạng ở Sức khỏe; cột đầy đủ nằm trong mục mở thêm
  const need = (x) => (x.p.target ? Math.max(0, (x.p.target * x.m) / 100 - x.p.actual) : null), day = (x) => revDay(x.p, x.m)?.need ?? null;   // D177
  rows.forEach((x) => { x.m = x.r.staff_id ? minOf(x.r.staff_id) : revGoal(); });
  const zn = (x) => (x.p.fcPct === null ? "" : x.p.fcPct >= x.m ? "g" : x.p.fcPct >= 100 ? "y" : "r"), top = Math.max(140, Math.min(220, Math.max(...rows.map((x) => x.p.fcPct || 0))));
  const tag = (r) => `${r.staff_id ? "" : ' · <span class="neg">chưa khớp mã</span>'}${r.data?._check?.hold ? ' · <span class="neg">số nghi sai, chờ QL xem</span>' : ""}`;
  return `<div class="hl-col sl-top"><div class="hs-th"><h3>Nhân viên theo BI</h3><span>${rows.length} bạn, cập nhật ${upd(bi.cardAt) || "—"}. Bấm tên xem phân tích</span></div>
    ${bars(rows.map((x, i) => ({ pos: i + 1, name: x.name, sub: esc(x.s.dept || "") + tag(x.r), k: zn(x), w: ((x.p.fcPct || 0) * 100) / top, mark: (x.m * 100) / top, pc: x.p.fcPct === null ? "—" : `${Math.round(x.p.fcPct)}%`, nd: day(x) === null ? "—" : `${money(day(x))} tr`, md: x.s.contest_total ? `${x.s.contest_passed ?? 0}/${x.s.contest_total} môn` : "—", attr: x.r.staff_id ? `data-insight="${esc(x.r.staff_id)}"` : "" })), ["Dự kiến cuối tháng", "Dự kiến", "Cần/ngày", "Môn đạt"])}
    <p class="hn-note">Vạch đậm: mức min của từng bạn. Xanh từ mức min, vàng từ 100%, đỏ dưới 100%.</p>
    <details class="hn-det" data-k="staff"><summary>Bảng đầy đủ từng cột</summary><div class="tbl-wrap"><table><thead><tr><th>#</th><th>Nhân viên</th><th class="num">DT QĐ</th><th class="num">MT</th><th>% dự kiến</th><th class="num">Thiếu tới min</th><th class="num">Cần/ngày</th><th>Đang tập trung</th><th class="num">Trả chậm</th><th class="num">Thi đua / TB</th><th class="num">So T. trước</th><th class="num">Bill</th><th class="num">Bán kèm</th><th class="num">Thi đua đạt</th><th class="num">Hạng nhóm</th></tr></thead><tbody>
    ${rows.map((x, i) => { const { r, s, p, name, c } = x; return `<tr class="click" ${r.staff_id ? `data-insight="${esc(r.staff_id)}"` : ""}><td class="muted">${i + 1}</td><td><b>${esc(name)}</b><div class="tiny muted">${esc(r.staff_id || s.code || "")}${s.dept ? " · " + esc(s.dept) : ""}${tag(r)}</div></td>
      <td class="num">${money(p.actual)}</td><td class="num">${money(p.target)}</td>
      <td class="num"><b>${pctTxt(p.fcPct)}</b></td>
      <td class="num">${need(x) === null ? "—" : need(x) ? money(need(x)) : "Đủ"}</td><td class="num">${day(x) ? money(day(x)) : "—"}</td>
      <td class="small">${esc(c.focus)}</td><td class="num">${esc(c.inst)}</td><td class="num ${c.contestCls}">${esc(c.contest)}</td><td class="num ${c.vsLast === null ? "" : c.vsLast >= 0 ? "pos" : "neg"}">${c.vsLast === null ? "—" : (c.vsLast >= 0 ? "+" : "−") + fmt(Math.abs(c.vsLast), 1) + "%"}</td>
      <td class="num">${s.bills ?? "—"}</td><td class="num">${s.attach_pct === null || s.attach_pct === undefined ? "—" : fmt(s.attach_pct, 1) + "%"}</td>
      <td class="num">${s.contest_total ? `${s.contest_passed ?? 0}/${s.contest_total}` : "—"}</td><td class="num">${s.group_rank ? `${s.group_rank}/${s.group_size ?? "?"}` : "—"}</td></tr>`; }).join("")}
    </tbody></table></div><p class="tiny muted">Tiền tính bằng triệu đồng. % dự kiến = tốc độ bán hiện tại kéo tới hết tháng so với MT. So T. trước = DT dự kiến tháng này so với DT tháng trước. </p></details></div>`;
}

// Thanh công cụ QL + danh sách ảnh đọc lỗi
export function biToolsHtml(bi) {
  return `<details class="card" id="biTools" style="margin-bottom:14px"><summary><b>Số liệu BI từ ảnh chụp</b> <span class="muted small">— ${bi.count} ảnh đã đọc${bi.held.length ? ` · <span class="neg">⚠️ ${bi.held.length} cần xem lại</span>` : ""}${bi.errors.length ? ` · <span class="neg">${bi.errors.length} lỗi</span>` : ""}${bi.last ? ` · lần cuối ${new Date(bi.last).toLocaleString("vi-VN")}` : ""}</span></summary>
    <p class="small muted" style="margin:8px 0">Chụp màn hình app BI (Doanh thu hợp nhất, BC Thi đua lũy kế, thẻ nhân viên) bỏ vào thư mục Drive <b>Tool Báo Cáo / 00 - Nhập doanh thu và thi đua</b>. Tool tự xem thư mục mỗi 5 phút (06:00–23:00) và <b>chỉ đọc ảnh úp trong ngày</b> (ảnh cũ bỏ qua cho nhanh); ảnh đọc lỗi tự đọc lại sau vài phút, tối đa 4 lần; <b>AI hết lượt miễn phí → tự đọc lại sau khoảng 20 phút</b>. Ảnh BC Thi đua mới nhất sẽ thay bảng thi đua bên dưới. <b>Ảnh đã đọc xong + úp số lên tool</b> tự chuyển vào thư mục con <b>Đã úp lên tool / &lt;ngày số liệu&gt;</b> và đổi tên (vd "2026-11-30 09h15 Doanh thu TGDĐ", "… Thẻ NV 29649 Tên NV") — ảnh còn lại trong thư mục chính là ảnh chưa xong (đang đọc / lỗi / số nghi sai).</p>
    <p class="tiny muted" style="margin:0 0 8px">🔎 Kiểm tra 2 lớp: tool tự so % = thực hiện / mục tiêu, và máy anh/chị đọc lại số trên ảnh bằng Tesseract (miễn phí) để so với số AI. Số không khớp → <b>giữ lại, chưa ghi vào lũy kế</b>, hiện ở mục ⚠️ bên dưới: xem ảnh rồi bấm ✅ Số đúng hoặc Đọc lại.</p>
    <div class="row"><button class="btn primary" id="biSync" type="button">Đọc ảnh mới trong Drive</button><label class="btn" for="biFile">📷 Chọn ảnh từ máy</label><input type="file" id="biFile" accept="image/*" multiple hidden><button class="btn ghost small" id="biAi" type="button">Kiểm tra AI</button><span class="small muted" id="biMsg">${esc(biBusy.last || "")}</span></div>
    ${bi.held.length ? `<div style="margin-top:10px">${bi.held.map((r) => { const c = r.data._check || {}; const why = [...(c.issues || []), ...((c.ocr && !c.ocr.skip && c.ocr.miss?.length) ? ["không thấy trên ảnh: " + c.ocr.miss.slice(0, 4).join(", ")] : [])].slice(0, 4).join(" · ");
      return `<div class="row small" style="gap:6px;margin-top:4px"><span class="pill warn">⚠️ Cần xem</span><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a><span class="muted">${esc(why)}</span><button class="btn small primary" type="button" data-biaccept="${esc(r.file_id)}">Số đúng</button><button class="btn ghost small" type="button" data-biforget="${esc(r.file_id)}">Đọc lại</button></div>`; }).join("")}</div>` : ""}
    ${bi.errors.length ? `<div style="margin-top:10px">${bi.errors.map((r) => `<div class="row small" style="gap:6px;margin-top:4px"><span class="pill bad">Lỗi</span><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a><span class="muted">${esc(r.error)}${r.data?.busy ? ` · chờ AI lần ${r.data.busy}` : r.data?.tries ? ` · đã thử ${r.data.tries}/4` : ""}</span><button class="btn ghost small" type="button" data-biforget="${esc(r.file_id)}">Đọc lại</button></div>`).join("")}</div>` : ""}
  </details>`;
}

const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(new Error("Không đọc được ảnh")); r.readAsDataURL(blob); });

// Đang đọc ảnh → trang không vẽ lại thanh công cụ (giữ dòng tiến độ)
export const biBusy = { on: false };

// Tải ảnh lên thư mục BI trên Drive + đọc số (dùng chung: trang Siêu thị và hộp 📊 Cập nhật số hôm nay)
// wantOf(file) = loại ảnh QL đã chọn (store_revenue / store_contest / staff_card; "" = tool tự nhận)
export async function uploadBi(files, msg = () => {}, wantOf = () => "") {
  const out = []; biBusy.on = true;
  try {
    for (let i = 0; i < files.length; i += 2) {
      const to = Math.min(files.length, i + 2), part = [];
      for (const f of files.slice(i, i + 2)) {
        msg(`Đang chuẩn bị ảnh ${to}/${files.length}…`);
        const b = await compress(f, 2800, 0.9), ocr = await ocrNums(b).catch(() => undefined);
        part.push({ name: f.name.replace(/\.\w+$/, "") + ".jpg", mime: "image/jpeg", data: await b64(b), ocr, want: wantOf(f) });
      }
      msg(`Đang tải lên Drive và đọc số ${to}/${files.length}…`);
      try { out.push(...(await callFn("bi", { mode: "upload", files: part })).files); }
      catch (e) { out.push(...part.map((x) => ({ name: x.name, error: errMsg(e), lost: true }))); }
      out.forEach((x, k) => { x.src = files[k]; });
    }
  } finally { biBusy.on = false; }
  return { files: out, done: out.filter((x) => !x.error).length, saved: out.filter((x) => !x.lost && x.saved !== false).length, held: out.filter((x) => x.hold).length };
}

// Gắn sự kiện cho thanh công cụ QL (gọi sau khi chèn biToolsHtml)
export function bindBiTools(box, reload, bi = null) {
  // So Tesseract ngầm cho ảnh bỏ thẳng vào Drive (máy QL, sau khi trang đã hiện)
  if (bi?.toVerify?.length && !biBusy.on && !biBusy.verifying) {
    biBusy.verifying = true;
    setTimeout(() => verifyPending(bi.toVerify, callFn, 3).then((r) => { biBusy.verifying = false; if (r.held) { toast(`⚠️ ${r.held} ảnh BI có số nghi sai — xem mục 📥 Số liệu BI`, 5000); reload(true); } }).catch(() => { biBusy.verifying = false; }), 2500);
  }
  const msg = (t) => { biBusy.last = t; const m = box.querySelector("#biMsg"); if (m) m.textContent = t; };
  const btn = box.querySelector("#biSync");
  if (btn) btn.onclick = async () => {
    btn.disabled = true; biBusy.on = true; let read = 0, err = 0, rows = null, moved = 0, need = "";
    try {
      for (let i = 0; i < 25; i++) {
        msg(`Đang đọc… (${read} ảnh xong)`);
        const r = await callFn("bi", { mode: "sync" });
        read += r.read; err += r.errors; rows = r.contestRows ?? rows; moved += r.moved || 0; need = r.moveNeed || need;
        if (!r.remaining || (!r.read && !r.errors)) { msg(`${r.today ?? r.total} ảnh úp hôm nay · đọc mới ${read}${err ? ` · ${err} lỗi` : ""}${rows ? ` · cập nhật ${rows} dòng thi đua` : ""}${moved ? ` · 📁 chuyển ${moved} ảnh vào "Đã úp lên tool"` : ""}${need ? ` · ⚠️ chuyển ảnh cần ${need}` : ""}${r.stopped ? ` · ${r.stopped}` : ""}`); break; }
      }
      toast(read ? `Đã đọc ${read} ảnh BI` : "Không có ảnh mới hôm nay");
    } catch (e) { msg(""); toast(errMsg(e), 5000); }
    btn.disabled = false; biBusy.on = false; reload(true);
  };
  const inp = box.querySelector("#biFile");
  if (inp) inp.onchange = async () => {
    const files = [...inp.files].slice(0, 12); inp.value = ""; if (!files.length) return;
    try {
      const r = await uploadBi(files, msg), bad = r.files.filter((x) => x.error);
      if (bad.length) toast(bad.map((x) => `${x.name}: ${x.error}`).join(" · "), 5000);
      msg(`Đã đọc ${r.done}/${files.length} ảnh${r.held ? ` · ⚠️ ${r.held} ảnh số nghi sai, xem mục ⚠️` : ""}`);
    } catch (e) { msg(""); toast(errMsg(e), 5000); }
    biBusy.on = false; reload(true);
  };
  box.onclick = async (e) => {
    const a = e.target.closest("[data-biaccept]");
    if (a) {
      a.disabled = true;
      try { const r = await callFn("bi", { mode: "accept", file_id: a.dataset.biaccept }); toast(`✅ Đã dùng số ảnh này${r.proposals ? " · đã ghi thẻ NV" : ""}${r.contestRows ? " · cập nhật bảng thi đua" : ""}`, 3000); reload(true); }
      catch (x) { toast(errMsg(x), 5000); a.disabled = false; }
      return;
    }
    const b = e.target.closest("[data-biforget]"); if (!b) return;
    b.disabled = true; msg("Đang đọc lại…");
    try {   // đọc lại đúng ảnh này (kể cả ảnh cũ không phải hôm nay)
      const r = await callFn("bi", { mode: "sync", force: [b.dataset.biforget], limit: 1 });
      msg(r.read ? "✅ Đã đọc lại" : r.stopped || "Vẫn lỗi — xem dòng lỗi"); toast(r.read ? "Đã đọc lại ảnh" : "Vẫn lỗi", 3000); reload(true);
    } catch (x) { msg(""); toast(errMsg(x), 5000); b.disabled = false; }
  };
  const ai = box.querySelector("#biAi");
  if (ai) ai.onclick = async () => {   // 🤖 Kiểm tra AI: model nào đang chạy được
    ai.disabled = true; msg("Đang kiểm tra AI…");
    try { const r = await callFn("bi", { mode: "ai_check" }); msg(r.ok ? `✅ AI chạy tốt · model ${r.model}` : `⛔ ${r.error}`); }
    catch (x) { msg(""); toast(errMsg(x), 5000); }
    ai.disabled = false;
  };
}

// Thẻ chỉ tiêu của chính NV (trang 🏠 Hôm nay)
export async function myBiHtml(staffId) {
  if (!staffId) return "";
  const { data } = await sb.from("bi_files").select("data,data_through,captured_at,month,processed_at").eq("kind", "staff_card").eq("status", "ok").eq("staff_id", staffId)
    .order("month", { ascending: false }).order("data_through", { ascending: false, nullsFirst: false }).limit(1);
  const r = data?.[0]; if (!r) return "";
  const s = r.data?.staff || {}, el = n(r.data?.days_elapsed), tot = n(r.data?.days_total);
  const p = plan(n(s.revenue_qd) || 0, n(s.revenue_target), el, tot);
  const all = cardProgs(r.data).filter((x) => n(x.pct) !== null), zero = all.filter((x) => n(x.pct) === 0);
  const weak = all.filter((x) => n(x.pct) > 0).sort((a, b) => a.pct - b.pct).slice(0, 4);
  return `<div class="card bi-me"><div class="bi-rev-h"><b>🎯 Chỉ tiêu tháng ${esc((r.month || "").slice(5, 7))} (BI)</b><span class="tiny muted">tới hết ${r.data_through ? dm(r.data_through) : "?"}${s.group_rank ? ` · hạng ${s.group_rank}/${s.group_size ?? "?"}` : ""} · 🕒 ${upd(r.processed_at)}</span></div>
    <div class="bi-big"><b>${money(p.actual)}</b><span class="muted"> / ${money(p.target)} tr DT QĐ</span></div>
    <div class="row" style="gap:6px;flex-wrap:nowrap"><div class="bar ${barCls(p.fcPct ?? 0)}" style="flex:1"><i style="width:${Math.min(100, p.pct ?? 0)}%"></i></div><b class="small">${pctTxt(p.pct)}</b></div>
    <div class="bi-kv"><span><small>Dự kiến</small><b class="${(p.fcPct ?? 0) >= 100 ? "pos" : "neg"}">${pctTxt(p.fcPct)}</b></span>
      ${need100(p)}
      <span><small>Thi đua đạt</small><b>${s.contest_total ? `${s.contest_passed ?? 0}/${s.contest_total}` : "—"}</b></span></div>${goalRevLine(p, minOf(staffId))}
    <button class="btn small" type="button" data-insight="${esc(staffId)}" style="align-self:flex-start">Xem phân tích</button>
    ${zero.length ? `<p class="small" style="margin:8px 0 0">⚠️ Chưa bán (0%): ${zero.map((x) => `<span class="pill bad">${esc(x.name)}</span>`).join(" ")}</p>` : ""}
    ${weak.length ? `<p class="small" style="margin:8px 0 0">Cần đẩy: ${weak.map((x) => `<span class="pill ${x.pct < 50 ? "bad" : "warn"}">${esc(x.name)} ${fmt(x.pct, 0)}%</span>`).join(" ")}</p>` : ""}
  </div>`;
}
