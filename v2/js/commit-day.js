// D77 📅 QL xem cam kết theo ngày: ai xong / gần xong / chưa xong / chưa cam kết, bảng cả tuần, chi tiết từng việc + mục tiêu %
import { esc, vnToday, addDays, weekStart, dm, dow, shortName, cardProgs } from "./ui.js";
import { sb, staffById, errMsg } from "./store.js";
import { LABEL, ORDER, staffDay, targetState, isReportJob } from "./commit-status.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const hm = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(11, 16);
const BG = { xong: "background:#dcf5e3;color:#11632f", gan: "background:#fff1c2;color:#7a5200", chua: "background:#fde2e2;color:#b42318", none: "background:#e9ecf1;color:#475066", cho: "color:var(--muted)", rest: "color:var(--muted)" };
const JOB = { done: "✅ xong", late: "⏰ xong trễ", missed: "❌ bỏ lỡ", overdue: "⚠️ quá hạn", todo: "⏳ chưa làm", excused: "🙅 được miễn" };
const badge = (s, text = LABEL[s]) => `<span class="small" style="${BG[s]};border-radius:999px;padding:2px 8px;white-space:nowrap;font-weight:600">${text}</span>`;
const STICKY = "position:sticky;left:0;z-index:1;background:var(--card,#fff)";   // cột tên đứng yên khi cuộn ngang
const nameOf = (sid) => staffById(sid)?.name || sid;
let D = { day: null, only: null }, seq = 0;

async function load(from, to) {
  const get = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };
  const rounds = await get(sb.from("commit_rounds").select("*").lte("round_date", to).gte("next_date", addDays(from, -1)).order("round_date"));
  if (!rounds.length) return { rounds, rows: [], jobs: [], cards: [] };
  const rows = await get(sb.from("commitments").select("*").in("round_id", rounds.map((r) => r.id)).order("item"));
  const ids = [...new Set(rows.flatMap((r) => r.job_ids || []))], jobs = [];
  for (let i = 0; i < ids.length; i += 150) jobs.push(...await get(sb.from("jobs").select("id,title,status,due_at,late_min,links,excused").in("id", ids.slice(i, i + 150))));
  const sids = [...new Set(rows.map((r) => r.staff_id))], months = [...new Set(rounds.map((r) => r.next_date.slice(0, 7)))];
  const cards = sids.length && months.length ? await get(sb.from("bi_files").select("staff_id,month,data_through,data").eq("kind", "staff_card").eq("status", "ok").in("month", months).in("staff_id", sids).order("data_through", { ascending: false }).limit(600)) : [];
  return { rounds, rows, jobs, cards };
}

export async function dayTab(el) {
  const today = vnToday(); D.day ||= today;
  const day = D.day, from = weekStart(day), days = Array.from({ length: 7 }, (_, i) => addDays(from, i)), my = ++seq;
  el.onclick = (e) => {
    const t = e.target.closest("[data-go],[data-only]"); if (!t) return;
    if (t.dataset.go) D.day = t.dataset.go; else D.only = D.only === t.dataset.only ? null : t.dataset.only;
    dayTab(el);
  };
  el.onchange = (e) => { if (e.target.id === "cdDate") { D.day = e.target.value || today; dayTab(el); } };
  let data;
  try { data = await load(from, days[6]); }
  catch (x) { if (my === seq) el.innerHTML = `<div class="banner bad"><div>${esc(errMsg(x))}</div></div>`; return; }
  if (my !== seq) return;
  const sids = [...new Set(data.rows.map((r) => r.staff_id))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "vi"));
  const grid = new Map(sids.map((s) => [s, days.map((d) => staffDay(s, d, today, data))]));
  const idx = days.indexOf(day);
  const list = sids.map((s) => grid.get(s)[idx]).filter(Boolean).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const count = (s) => list.filter((x) => x.status === s).length;
  if (D.only && !count(D.only)) D.only = null;
  const cell = (x, d) => `<td class="num" style="padding:3px">${x ? `<button type="button" data-go="${d}" title="${esc(LABEL[x.status])}" style="${BG[x.status]};border:${d === day ? "2px solid var(--brand,#1d56a6)" : "2px solid transparent"};border-radius:7px;width:100%;min-width:42px;padding:5px 2px;cursor:pointer;font:inherit;font-size:12px;font-weight:600">${x.total ? `${x.done}/${x.total}` : x.status === "none" ? "⚪" : "➖"}</button>` : ""}</td>`;
  const target = (r) => {
    const rd = data.rounds.find((x) => x.id === r.round_id), t = targetState(r, rd, day, data.cards, cardProgs, norm);
    if (t.status === "none") return `<li><b>${esc(r.item)}</b>: chưa cam kết</li>`;
    return `<li><b>${esc(r.item)}</b>: lúc mở vòng ${r.pct_now ?? "?"}% → cam kết <b>${r.target_pct ?? "?"}%</b> tới ${dm(rd.next_date)}${rd.round_date.slice(0, 7) === rd.next_date.slice(0, 7) ? "" : ` (tính trên tháng ${Number(rd.next_date.slice(5, 7))})`} ·${t.pct === null ? '<span class="muted">chưa có số mới</span>' : `đạt <b>${t.pct}%</b>${t.through ? ` (BI tới ${dm(t.through)})` : ""}`} ${t.status ? badge(t.status) : ""}${r.report_text ? `<div class="muted">📨 ${esc(r.report_text)}</div>` : ""}</li>`;
  };
  const card = (x) => {
    const live = new Set(data.rounds.filter((rd) => rd.round_date <= day && day <= rd.next_date).map((rd) => rd.id));
    const mine = data.rows.filter((r) => r.staff_id === x.sid && live.has(r.round_id));
    return `<div class="card" style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><b>${esc(nameOf(x.sid))}</b><span>${x.total ? `<span class="small muted">${x.done}/${x.total} việc${x.late ? ` · ${x.late} trễ` : ""}</span> ` : ""}${badge(x.status)}</span></div>
      ${x.missing.length ? `<div class="small neg" style="margin-top:4px">Chưa cam kết: ${esc(x.missing.join(", "))}</div>` : ""}
      ${x.jobs.length ? `<ul class="small" style="margin:6px 0 0 18px">${x.jobs.map((j) => `<li>${esc(isReportJob(j) ? "📨 Báo cáo kết quả cam kết" : j.title.replace(/ · .*?: /, ": "))} — hạn ${hm(j.due_at)} · ${JOB[j.state]}${j.links?.length ? ` · <a href="${esc(j.links[0])}" target="_blank" rel="noopener">link</a>` : ""}</li>`).join("")}</ul>` : ""}
      ${mine.length ? `<details style="margin-top:6px"><summary class="small">🎯 Mục tiêu % (${mine.length} môn)</summary><ul class="small" style="margin:4px 0 0 18px">${mine.map(target).join("")}</ul></details>` : ""}</div>`;
  };
  const shown = list.filter((x) => !D.only || x.status === D.only);
  el.innerHTML = `<div class="row" style="margin-bottom:8px;flex-wrap:wrap"><button type="button" class="btn small" data-go="${addDays(day, -1)}" aria-label="Ngày trước">◀</button><input type="date" id="cdDate" value="${day}" style="width:auto"><button type="button" class="btn small" data-go="${addDays(day, 1)}" aria-label="Ngày sau">▶</button>${day !== today ? `<button type="button" class="btn small" data-go="${today}">Hôm nay</button>` : ""}<b>${dow(day)} ${dm(day)}</b></div>
    <div class="chips" style="margin-bottom:10px">${["xong", "gan", "chua", "none", "cho", "rest"].filter((s) => count(s) || ["xong", "gan", "chua", "none"].includes(s)).map((s) => `<button type="button" class="chip ${D.only === s ? "on" : ""}" data-only="${s}">${LABEL[s]} <b>${count(s)}</b></button>`).join("")}</div>
    ${!sids.length ? `<p class="small muted">Tuần ${dm(from)} – ${dm(days[6])} không có vòng cam kết nào. Mở vòng ở tab 🚀.</p>` : `<div class="card" style="margin-bottom:12px"><div class="card-h"><h3>🗓️ Tuần ${dm(from)} – ${dm(days[6])}</h3><span class="small muted">số việc xong / tổng việc đến hạn · bấm ô để xem ngày đó</span></div>
      <div class="tbl-wrap"><table class="nosort"><thead><tr><th style="${STICKY}">NV</th>${days.map((d) => `<th class="num">${dow(d)}<div class="tiny">${dm(d)}</div></th>`).join("")}</tr></thead><tbody>
      ${sids.map((s) => `<tr><td style="white-space:nowrap;${STICKY}">${esc(shortName(nameOf(s)))}</td>${grid.get(s).map((x, i) => cell(x, days[i])).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="tiny muted">✅ xong hết · 🟡 xong từ một nửa, hoặc còn môn chưa cam kết · 🔴 dưới một nửa · ⚪ chưa cam kết · mục tiêu %: 🟡 khi đạt từ 80% mức cam kết.</p></div>
    ${shown.length ? shown.map(card).join("") : `<p class="small muted">Ngày ${dm(day)} không có NV nào trong vòng cam kết.</p>`}`}`;
  // Điện thoại: bảng tuần cuộn ngang → đưa cột ngày đang chọn vào tầm nhìn
  const wrap = el.querySelector(".tbl-wrap"), th = wrap?.querySelectorAll("thead th")[idx + 1];
  if (th) wrap.scrollLeft = th.offsetLeft + th.offsetWidth - wrap.clientWidth;
}
