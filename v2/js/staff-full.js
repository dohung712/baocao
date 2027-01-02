// D130 (19/12/2026, chủ quản yêu cầu) Bấm tên nhân viên: mọi số của bạn đó trong 1 trang.
//   Nguồn: thẻ BI (bi_files) · staff_board · staff_sheet (việc, báo cáo ngày) · day_commits · shifts · score_board · violations
//   QL và chính bạn đó xem đủ. NV xem đồng đội: chỉ số chung cả siêu thị vốn đã xem được (staff_board, staff_sheet, ca, điểm), không có thẻ BI, cam kết, vi phạm.
import { esc, fmt, modal, dm, dow, vnToday, addDays, monthStart, shortName } from "./ui.js";
import { sb, S, rpc, rankFilter, staffById, isManager, isHidden, setting } from "./store.js";
import { analyze } from "./staff-insight.js";
import { person, rank } from "./lib-health.js";
import { minOf } from "./goal.js";
import { dayGoal } from "./week-lib.js";
import { tr } from "./bi-brief.js";
import { pct, num } from "./hn.js";
import { slotText } from "./lib-shift.js";
import { loadPeople, zone } from "./pages/health.js";
import { bar, monBars, monZone } from "./mon-bars.js";
import * as SK from "./streak.js";   // D158 phần Theo dõi 7 / 10 / 15 ngày / đầu tháng

const ZN = { g: "Vượt trội", y: "Trung bình", r: "Cảnh báo" };
const VD = { dat: ["ok", "Đạt"], gan: ["warn", "Đạt một phần"], chua: ["bad", "Chưa đạt"] };
const plain = (t) => t.replace(/\p{Extended_Pictographic}\uFE0F?\s*/gu, "");   // bỏ emoji trong câu nhận định
const f1 = (v) => fmt(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 ? 1 : 2);
const read = (p) => p.then(({ data, error }) => { if (error) throw error; return data || []; });
const card = (title, body, note = "", cls = "") => (body ? `<section class="hn-card ${cls}"><div class="hn-h"><h3>${title}</h3>${note ? `<span>${note}</span>` : ""}</div>${body}</section>` : "");

async function load(id, full) {
  const t = vnToday(), m = monthStart(t), none = Promise.resolve([]), score = isManager() || !isHidden("score");
  const keys = ["cards", "people", "sheet", "shifts", "score", "commits", "vio"];
  const r = await Promise.allSettled([
    full ? read(sb.from("bi_files").select("file_id,url,data,data_through,processed_at,month").eq("kind", "staff_card").eq("status", "ok").eq("staff_id", id).order("data_through", { ascending: false, nullsFirst: false }).order("processed_at", { ascending: false }).limit(8)) : none,
    loadPeople(),
    rpc("staff_sheet", { p_staff: id, p_from: m, p_to: t }),
    read(sb.from("shifts").select("d,slots,hours,ranges").eq("staff_id", id).gte("d", t).lte("d", addDays(t, 6)).order("d")),
    score ? rpc("score_board", { p_from: m, p_to: t, p_full: false }).then(rankFilter) : none,
    full ? read(sb.from("day_commits").select("*").eq("staff_id", id).gte("d", m).order("d", { ascending: false })) : none,
    full ? read(sb.from("violations").select("v_date,type,points,note").eq("staff_id", id).gte("v_date", m).lte("v_date", t).order("v_date", { ascending: false })) : none,
    SK.load(),
  ]);
  const o = { bad: [] }, nm = { cards: "thẻ BI", people: "bảng xếp hạng", sheet: "việc và báo cáo", shifts: "ca làm", score: "điểm tháng", commits: "cam kết", vio: "vi phạm" };
  r.forEach((x, i) => { const k = keys[i]; if (!k) return; if (x.status === "fulfilled") o[k] = x.value || []; else { o[k] = []; o.bad.push(nm[k]); console.warn("Trang nhân viên:", k, x.reason); } });
  return o;
}

// ---------- đầu trang ----------
function hero(x) {
  if (!x || x.fc === null) return `<article class="hs-st"><p class="hn-none">Chưa có số doanh thu tháng này.</p></article>`;
  const min = minOf(x.id), k = zone(x.fc, min), to = (x.t * min) / 100, gap = Math.max(0, to - x.a), top = min * 1.22, w = (v) => Math.max(0, Math.min(100, (v * 100) / top)).toFixed(1);
  return `<article class="hs-st ${k}"><div class="hs-sh"><b>Doanh thu</b><span>${gap ? ZN[k] : "Đã đạt min"}</span></div>
    <p class="hs-cap">Dự kiến cuối tháng</p><p class="hs-big">${Math.round(x.fc)}<small>%</small></p>
    <div class="hs-goal" aria-hidden="true"><i style="width:${w(x.fc)}%"></i><u style="left:${w(min)}%"></u><em style="left:${w(min)}%">Min ${pct(min)}</em></div>
    <div class="hs-need"><p>Cần <b>${tr(dayGoal(x, min).need)}</b> mỗi ngày</p><p>${x.el ? `Đang bán ${tr(x.a / x.el)}/ngày` : ""}</p></div>
    <p class="hs-day">Cả tháng đã bán ${tr(x.a)} / min ${tr(to)}</p></article>`;
}
function tiles(x, D) {
  const l = [], at = (by) => { const r = rank(D.people, by), i = r.findIndex((p) => p.id === x?.id); return i < 0 ? "" : `Hạng ${i + 1}/${r.length}`; };
  const add = (t, v, n) => l.push(`<div class="nv-k"><span>${t}</span><b>${v}</b><small>${n || "&nbsp;"}</small></div>`);
  if (x) { const p = at("rev"); if (p) add("Hạng doanh thu", p.slice(5).split("/")[0], `trên ${p.split("/")[1]} bạn cả 2 siêu thị`); }
  if (x?.total) add("Thi đua", `${x.ok}/${x.total}`, `môn từ 100%${at("con") ? `, ${at("con").toLowerCase()}` : ""}`);
  const j = (D.sheet.jobs || []).reduce((a, r) => ({ n: a.n + r.total, d: a.d + r.done, l: a.l + r.late, m: a.m + r.missed }), { n: 0, d: 0, l: 0, m: 0 });
  if (j.n) add("Việc đã xong", `${j.d}/${j.n}`, `${j.l} trễ, ${j.m} bỏ lỡ`);
  const g = D.commits.filter((r) => r.verdict); if (g.length) add("Cam kết đạt", `${g.filter((r) => r.verdict === "dat").length}/${g.length}`, "ngày đã chấm tháng này");
  const s = D.score.find((r) => String(r.staff_id) === x?.id); if (s) add("Điểm tháng", f1(Number(s.total)), `hạng ${s.rank}/${D.score.length}`);
  return l.length ? `<div class="nv-ks">${l.join("")}</div>` : "";
}

// ---------- các phần ----------
const contest = (x) => (!x?.total ? "" : card("Thi đua từng môn", monBars(x.items, (m) => ({ sub: `Đang ${pct(m.actual)}`, act: m.actual >= 100 ? ["Đủ", "cả tháng"] : [pct(100 - m.actual), "còn thiếu"] })), "Dự kiến cuối tháng, vạch đậm là 100%"));
function versus(a) {
  const s = a.s, rows = [["Doanh thu quy đổi", s.revenue_qd, s.revenue_avg, " tr"], ["% target", s.pct_target, s.pct_target_avg, "%"], ["Số bill", s.bills, s.bills_avg, ""], ["Bán kèm", s.attach_pct, s.attach_avg, "%"], ["Trả chậm", s.installment_pct, s.installment_avg, "%"], ["Quy đổi", s.conversion_pct, null, "%"],
    ["Điểm thưởng ERP", s.erp_points, s.erp_avg, ""], ["Điểm thưởng mỗi giờ công", s.erp_per_hour, s.erp_per_hour_avg, ""], ["Doanh thu mỗi giờ công", s.dtqd_per_hour, s.dtqd_per_hour_avg, " tr"], ...(a.d.unit_prices || []).map((u) => [`Đơn giá ${u.name}`, u.value, u.avg, " tr"])].filter((r) => num(r[1]) !== null);
  return card("So với trung bình nhóm", rows.map(([n, v, g, u]) => { const x = num(v), y = num(g), p = y ? (x * 100) / y : null, k = p === null ? "" : monZone(p);
    return `<div class="nv-v ${k}"><span>${esc(n)}</span><b>${f1(x)}${u}</b><small>${y === null ? "" : `TB ${f1(y)}${u}`}</small><em>${p === null ? "" : `${p >= 100 ? "+" : "−"}${fmt(Math.abs(p - 100))}%`}</em></div>`; }).join(""), "Xanh: từ mức trung bình trở lên");
}
function months(a) {
  if (!a.mon.length) return "";
  const l = a.mon.slice(-6), max = Math.max(1, ...l.map((m) => Number(m.value)), a.fc || 0), h = (v) => ((v * 100) / max).toFixed(1);
  const say = [a.vsLast === null ? "" : `${a.vsLast >= 0 ? "tăng" : "giảm"} ${f1(Math.abs(a.vsLast))}% so với tháng trước`, a.vs3 === null ? "" : `${a.vs3 >= 0 ? "cao hơn" : "thấp hơn"} trung bình 3 tháng ${f1(Math.abs(a.vs3))}%`].filter(Boolean).join(", ");
  return card("Doanh thu từng tháng", `<div class="nv-m">${l.map((m) => { const cur = m.month === a.curM && a.fc; return `<div><b>${f1(cur ? a.fc : Number(m.value))}</b><span class="${cur ? "cur" : ""}" style="height:${h(cur ? a.fc : Number(m.value))}%">${cur ? `<i style="height:${((Number(m.value) * 100) / a.fc).toFixed(1)}%"></i>` : ""}</span><small>${cur ? "dự kiến" : `T${Number(m.month.slice(5))}`}</small></div>`; }).join("")}</div>${say ? `<p class="hn-note">Dự kiến tháng này ${say}.</p>` : ""}`, "Triệu đồng");
}
const eff = (a) => (a.eff.length ? card("Hiệu quả khai thác", `<div class="mb">${[...a.eff].filter((x) => x.pct !== null).sort((x, y) => y.pct - x.pct).map((x) => bar({ name: x.name, fc: x.pct })).join("")}</div>`, "Vạch đậm: trung bình nhóm") : "");
const mix = (a) => (a.mix.length ? card("Đang bán ngành hàng nào", `<div class="mb">${a.mix.map((x) => bar({ name: x.name, fc: Number(x.pct), k: "n" }, 100, 0)).join("")}</div>`, "Tỷ trọng doanh thu") : "");
const says = (a) => card("Đánh giá nhanh", `<ul class="nv-s">${a.say.map((x) => `<li class="${x.lv}">${plain(x.t)}</li>`).join("")}</ul>${(a.d.notes || []).length ? `<p class="hn-note">BI nhận xét: ${a.d.notes.map(esc).join(". ")}</p>` : ""}`);
function commits(D) {
  const v = (x, sl) => (sl ? String(Math.round(x)) : x > 0 && x < 1 ? Math.round(x * 1000) + "k" : tr(x)), today = vnToday();
  return card("Cam kết từng ngày", more(D.commits.map((r) => { const [k, t] = r.verdict ? VD[r.verdict] || ["", ""] : ["", r.d !== today ? (r.accepted_at ? "Chờ số BI" : "Chưa nhận") : r.accepted_at ? "Đã nhận" : "Chưa nhận"];
    const its = r.got_items?.length ? r.got_items.map((x) => `${x.n} ${x.got === null ? "chưa có số" : `${v(x.got, x.sl)} / ${v(x.q, x.sl)}`}`) : ((r.accepted_at ? r.pick : r.items) || []).map((x) => `${x.n} ${v(x.q, x.sl)}`);
    return `<div class="hn-row"><div class="hn-t"><b>${dow(r.d)} ${dm(r.d)}</b><small>${esc([`Doanh thu ${r.verdict ? `${v(Math.max(0, r.got_rev))} / ` : ""}${v(r.rev ?? r.rev_need)}`, ...its].join(", "))}</small></div><span class="hn-st ${k}">${t}</span></div>`; }), "cam", 5));
}
const stars = (v) => `${v > 0 ? "+" : "−"}${fmt(Math.abs(v))} sao`;
// Chỉ nêu môn có bán; môn bằng 0 gom thành 1 số đếm
function sold(res) { const on = res.filter((r) => Number(r.actual) > 0), z = res.length - on.length; return [...on.map((r) => `${r.item} ${f1(Number(r.actual))}${num(r.pct) === null ? "" : ` (${pct(r.pct)})`}`), z ? `${on.length ? `${z} môn` : `cả ${z} môn báo cáo`} chưa bán` : ""].filter(Boolean).join(", ").replace(/^c/, "C"); }
function work(D) {
  const by = new Map(), get = (d) => by.get(d) || (by.set(d, { d, res: [], job: null }), by.get(d));
  for (const r of D.sheet.results || []) get(r.d).res.push(r);
  for (const j of D.sheet.jobs || []) get(j.d).job = j;
  const l = [...by.values()].sort((a, b) => (a.d < b.d ? 1 : -1)), star = (D.sheet.results || []).reduce((a, r) => a + (Number(r.star) || 0), 0);
  return card("Việc và báo cáo từng ngày", more(l.map((x) => { const j = x.job, s = x.res.reduce((a, r) => a + (Number(r.star) || 0), 0), k = !j ? "" : j.missed ? "bad" : j.late || j.open ? "warn" : "ok";
    const t = [j ? [j.late ? `${j.late} trễ` : "", j.missed ? `${j.missed} bỏ lỡ` : "", j.open ? `${j.open} chưa làm` : ""].filter(Boolean).join(", ") : "", sold(x.res), s ? stars(s) : ""].filter(Boolean).join(". ");
    return `<div class="hn-row"><div class="hn-t"><b>${dow(x.d)} ${dm(x.d)}</b>${t ? `<small>${esc(t)}</small>` : ""}</div>${j ? `<span class="hn-st ${k}">${j.done}/${j.total} việc</span>` : ""}</div>`; }), "viec", 5), star ? `Sao báo cáo cả tháng: ${stars(star)}` : "");
}
const shifts = (D) => card("Ca 7 ngày tới", D.shifts.length ? `<div class="nv-c">${D.shifts.map((r) => { const off = !(r.slots || []).length && !(r.ranges || []).length, [a, b] = slotText(r.slots, setting("SHIFT_SLOTS", []), r.ranges).split(" · "); return `<div class="${off ? "off" : ""}"><small>${dow(r.d)} ${dm(r.d)}</small><b>${esc(off ? "Nghỉ" : a)}</b>${!off && b ? `<small>${esc(b)}</small>` : ""}</div>`; }).join("")}</div>` : "");
function score(D, id, full) {
  const s = D.score.find((r) => String(r.staff_id) === id); if (!s) return "";
  const W = (k, d) => Number(setting(k, d)), r = (n, v, max, note) => `<div class="hn-row"><div class="hn-t"><b>${n}</b>${note ? `<small>${esc(note)}</small>` : ""}</div><div class="hn-n"><b>${f1(Number(v) || 0)}</b>${max ? `<small>trên ${max}</small>` : ""}</div></div>`;
  const st = [[5, s.s5], [4, s.s4], [3, s.s3], [2, s.s2], [1, s.s1]].filter(([, n]) => n).map(([k, n]) => `${n} lượt ${k} sao`).join(", ");
  return card("Điểm thưởng tháng", r("Doanh thu", s.rev_score, W("W_REVENUE", 40)) + r("Thi đua", s.contest_score, W("W_CONTEST", 40)) + r("Phục vụ", s.service_score, W("W_SERVICE", 20), [st || "Chưa có đánh giá", s.complaints ? `${s.complaints} khiếu nại` : ""].filter(Boolean).join(", "))
    + (full ? r("Vi phạm", -(Number(s.violation_points) || 0), 0, D.vio.length ? D.vio.map((v) => `${dm(v.v_date)} ${v.type}${v.note ? ` (${v.note})` : ""}`).join(", ") : s.violations ? `${s.violations} lỗi` : "Không có lỗi") : ""), `Tổng ${f1(Number(s.total))}, hạng ${s.rank}/${D.score.length}`);
}
function delta(a) {
  const x = a.delta; if (!x) return "";
  const sg = (v, u) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}${u}`, row = (n, v, u) => (v === null ? "" : `<div class="nv-v ${v > 0 ? "g" : v < 0 ? "r" : ""}"><span>${esc(n)}</span><em>${sg(v, u)}</em></div>`);
  return card("So với lần đọc trước", row("Doanh thu quy đổi", x.dt, " tr") + row("% target", x.target, " điểm") + row("Thi đua", x.contest, " điểm") + [...x.up, ...x.down].map((m) => row(m.name, m.d, " điểm")).join(""), `Số tới ${dm(x.from)}`);
}
// 5 dòng đầu, còn lại gập
const more = (rows, key, n) => (rows.length <= n + 1 ? rows.join("") : `${rows.slice(0, n).join("")}<details class="hn-det" data-k="${key}"><summary>Xem thêm ${rows.length - n} ngày</summary>${rows.slice(n).join("")}</details>`);

function html(D, id, full) {
  const cur = D.cards.find((c) => !c.data?._check?.hold) || D.cards[0] || null, prev = cur && D.cards.find((c) => c.data_through && cur.data_through && c.data_through < cur.data_through);
  const a = cur ? analyze(cur, prev || null) : null, today = vnToday();
  const x = D.people.find((p) => p.id === id) || (cur && String(cur.data_through || "").slice(0, 7) === today.slice(0, 7) ? person({ staff_id: id, name: staffById(id)?.name, through: cur.data_through, el: cur.data?.days_elapsed, tot: cur.data?.days_total, s: cur.data?.staff, programs: cur.data?.programs, nodata: cur.data?.nodata_programs }, today) : null);
  const thr = x?.through || cur?.data_through, url = /^https:\/\//.test(cur?.url || "") ? cur.url : "";
  const parts = [
    a ? says(a) : "", `<div data-k="sk">${SK.personHtml(id)}</div>`, contest(x), a ? versus(a) : "", a ? months(a) : "", a ? eff(a) : "", a ? mix(a) : "", a ? delta(a) : "",
    commits(D), work(D), shifts(D), score(D, id, full)].filter(Boolean);
  return `${D.bad.length ? `<div class="banner bad"><div>Chưa đọc được: ${D.bad.join(", ")}. Đóng rồi mở lại để thử.</div></div>` : ""}
    <p class="nv-src">${thr ? `Số BI tới hết ${dm(thr)}` : "Chưa có thẻ BI tháng này"}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">Xem ảnh gốc</a>` : ""}</p>
    <div class="nv-top">${hero(x)}${tiles(x || { id }, D)}</div><div class="nv-g">${parts.join("")}</div>
    ${full ? "" : '<p class="hn-note">Đây là số chung cả siêu thị cùng xem. Thẻ BI chi tiết và cam kết chỉ bạn đó và quản lý xem được.</p>'}`;
}

export async function openStaffFull(staffId) {
  const id = String(staffId), st = staffById(id), full = isManager() || id === String(S.me?.staff_id || ""), name = st?.name || id;
  const initials = (n) => shortName(n).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(), ini = st ? initials(name) : "";
  const r = await modal(`<div class="hn hl nv"><header class="nv-h"><span class="hs-av" aria-hidden="true">${esc(ini)}</span><div><h3>${esc(st ? name : "Nhân viên")}</h3><p>${esc([st?.dept, id].filter(Boolean).join(" · "))}</p></div><button type="button" class="btn" data-v="ok">Đóng</button></header>
    <div class="hl-body" data-k="body"><p class="hn-none">Đang gom số${st ? ` của ${esc(shortName(name))}` : ""}…</p></div></div>`, {
    onOpen: async (box) => {
      const el = box.querySelector('[data-k="body"]'), D = await load(id, full);
      if (!el.isConnected) return;   // đã đóng
      const p = D.people.find((x) => x.id === id) || SK.people().find((x) => x.id === id);   // NV không đọc được danh sách nhân viên: lấy tên đồng đội từ bảng xếp hạng
      if (!st && p) { box.querySelector(".nv-h h3").textContent = p.name; box.querySelector(".nv-h p").textContent = [p.dept, id].filter(Boolean).join(" · "); box.querySelector(".nv-h .hs-av").textContent = initials(p.name); }
      el.addEventListener("click", (e) => { const s = e.target.closest("[data-sks]"); if (!s) return; SK.setSpan(s.dataset.sks); const b = el.querySelector('[data-k="sk"]'); b.innerHTML = SK.personHtml(id); b.querySelector(`[data-sks="${SK.span()}"]`)?.focus({ preventScroll: true }); });
      try { el.innerHTML = html(D, id, full); } catch (e) { console.error(e); el.innerHTML = `<div class="banner bad"><div>Chưa hiện được số của bạn này. Đóng rồi mở lại để thử.</div></div>`; }
    },
  });
  document.dispatchEvent(new CustomEvent("mon-closed")); return r;   // trang Sức khỏe vẽ lại nếu đã đổi số ngày
}
