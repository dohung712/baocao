// D41 / D70 🎯 "Cam kết của tôi" (Ca của tôi, Thi đua, Hôm nay): mục tiêu đã hứa, % đang có theo BI, CÒN THIẾU, mỗi ngày cần bao nhiêu, hành động còn dở
//   Số lấy từ ảnh BI thẻ NV quản lý úp; đạt mức cam kết → tool tự hoàn tất (achieved_at)
import { esc, fmt, vnToday, addDays, dm } from "./ui.js";
import { sb, S } from "./store.js";

const vnISO = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString();
const hm = (iso) => vnISO(iso).slice(11, 16);
const n1 = (x) => fmt(Math.round(x * 10) / 10, Math.abs(x - Math.round(x)) < 0.05 ? 0 : 1);
export const waiting = (r) => r.status === "pending" || r.status === "none";

// Còn thiếu bao nhiêu để đạt mức cam kết; có target BI của môn (base) thì đổi % ra số lượng / triệu
export function needInfo(r, rd) {
  const cur = Number(r.cur_pct ?? r.pct_now ?? 0), tg = Number(r.target_pct) || 0, gap = Math.max(0, tg - cur), base = Number(r.base) || 0;
  const days = Math.max(1, Math.round((Date.parse(rd.next_date) - Date.parse(vnToday())) / 864e5));
  const o = { cur, tg, gap, days, done: !!r.achieved_at, curQ: "", tgQ: "", gapTxt: `${n1(gap)}%`, perTxt: `${n1(gap / days)}%` };
  if (!base) return o;
  const v = (gap * base) / 100;
  if (r.base_sl) {
    const n = gap > 0 ? Math.max(1, Math.ceil(v - 0.05)) : 0, t = Math.max(1, Math.ceil((tg * base) / 100 - 0.05));
    return { ...o, curQ: `≈ ${Math.max(0, t - n)} SL`, tgQ: `≈ ${t} SL`, gapTxt: `${n} SL`, perTxt: !n ? "—" : n >= days ? `${Math.ceil(n / days)} SL` : `1 SL / ${Math.floor(days / n)} ngày` };
  }
  return { ...o, curQ: `≈ ${n1((cur * base) / 100)} tr`, tgQ: `≈ ${n1((tg * base) / 100)} tr`, gapTxt: `${n1(v)} tr`, perTxt: `${n1(v / days)} tr` };
}
// Khối tiến độ 1 môn đã cam kết
export function trackHtml(r, rd) {
  const x = needInfo(r, rd), w = x.done ? 100 : x.tg > 0 ? Math.min(100, (x.cur * 100) / x.tg) : 0;
  return `<span class="cmt ${x.done ? "ok" : ""}"><span class="cmt-h"><b>${esc(r.item)}</b>${x.done ? `<span class="pill ok">🏆 Hoàn tất cam kết</span>` : `<span class="pill warn">còn ${x.gapTxt}</span>`}</span>
    <span class="bar ${x.done ? "" : w >= 70 ? "mid" : "low"}"><i style="width:${Math.max(0, w)}%"></i></span>
    <span class="cmt-k"><span><small>Đang có</small><b>${n1(x.cur)}%</b><small>${x.curQ}</small></span><span><small>Mục tiêu</small><b>${n1(x.tg)}%</b><small>${x.tgQ}</small></span>
      ${x.done ? `<span class="wide"><small>Đạt theo BI</small><b>✅</b><small>${r.cur_through ? "số tới hết " + dm(r.cur_through) : ""}</small></span>` : `<span><small>Còn thiếu</small><b class="neg">${x.gapTxt}</b></span><span><small>Mỗi ngày</small><b class="star">${x.perTxt}</b><small>còn ${x.days} ngày</small></span>`}</span>${r.req && !x.done ? `<span class="small star">↔ Đang chờ quản lý duyệt yêu cầu sửa</span>` : ""}</span>`;
}

// D89: hành động đã chọn mà chưa làm / chưa báo cáo ở các vòng trước — hiện tới khi NV báo cáo kết quả môn, QL miễn, hoặc BI đạt cam kết (tự hoàn tất)
async function leftover(curId) {
  let q = sb.from("commitments").select("item,job_ids").eq("staff_id", S.me.staff_id).eq("status", "committed").is("achieved_at", null);
  if (curId) q = q.neq("round_id", curId);
  const { data: rows } = await q.order("round_id", { ascending: false }).limit(20);
  const ids = (rows || []).flatMap((r) => r.job_ids || []);
  if (!ids.length) return "";
  const { data: jobs } = await sb.from("jobs").select("id,title,due_at").in("id", ids).eq("status", "todo");
  const L = [];
  for (const r of rows) for (const j of (jobs || []).filter((x) => (r.job_ids || []).includes(x.id) && !/^🎯 Báo cáo/.test(x.title))) L.push(j);
  if (!L.length) return "";
  L.sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  return `<a href="#commit" class="card cmt-card bad"><span class="cmt-h"><b>⏳ Hành động cam kết chưa xong</b><span class="small neg">${L.length} việc</span></span>
    ${L.slice(0, 6).map((j) => `<span class="small cmt-a">• ${esc(j.title.replace(/ · .*?(: |$)/, "$1"))} — hạn ${hm(j.due_at)} ${dm(vnISO(j.due_at).slice(0, 10))}${Date.parse(j.due_at) < Date.now() ? ' · <b class="neg">quá hạn</b>' : ""}</span>`).join("")}${L.length > 6 ? `<span class="tiny muted">… và ${L.length - 6} việc nữa</span>` : ""}
    <span class="tiny muted">Làm xong thì hết hiện. Tới kỳ, tool tự chấm theo BI và đóng hành động còn dở (quản lý có thể miễn) ›</span></a>`;
}

export async function commitCard(el) {
  if (!el || !S.me?.staff_id) return;
  try {
    const { data: rounds } = await sb.from("commit_rounds").select("id,round_date,next_date,deadline,report_at").gte("round_date", addDays(vnToday(), -5)).order("round_date", { ascending: false }).limit(2);
    const rd = (rounds || []).find((r) => Date.now() < Date.parse(r.report_at) + 6 * 3600e3);
    const lo = await leftover(rd?.id).catch(() => "");
    if (!rd) { el.innerHTML = lo; return; }
    const { data: rows } = await sb.from("commitments").select("*").eq("round_id", rd.id).eq("staff_id", S.me.staff_id).order("item");
    if (!rows?.length) { el.innerHTML = lo; return; }
    const ids = rows.flatMap((r) => r.job_ids || []);
    const { data: jobs } = ids.length ? await sb.from("jobs").select("id,status,title,due_at").in("id", ids) : { data: [] };
    const pend = rows.filter(waiting), live = rows.filter((r) => !waiting(r) && !r.achieved_at), won = rows.filter((r) => r.achieved_at);
    const rep = Date.now() >= Date.parse(rd.report_at) - 3 * 3600e3 && live.some((r) => r.status === "committed");
    const when = (iso) => { const d = vnISO(iso).slice(0, 10); return `${hm(iso)} ${d === vnToday() ? "hôm nay" : dm(d)}`; };
    const acts = (r) => (jobs || []).filter((j) => (r.job_ids || []).includes(j.id) && j.status === "todo" && !/^🎯 Báo cáo/.test(j.title)).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
    const head = pend.length ? `<span class="small neg">⚠️ ${pend.length} môn chưa cam kết — hạn ${hm(rd.deadline)}</span>` : rep ? `<span class="small muted">🤖 Tool tự chấm theo BI ngày ${dm(rd.next_date)}</span>` : !live.length ? `<span class="small pos">🏆 Đã hoàn tất tất cả</span>` : `<span class="small muted">đạt ${won.length}/${rows.length} môn</span>`;
    const through = rows.map((r) => r.cur_through || r.data_through).filter(Boolean).sort().pop();
    el.innerHTML = `<a href="#commit" class="card cmt-card ${pend.length ? "bad" : !live.length ? "ok" : ""}">
      <span class="cmt-h"><b>🎯 Cam kết của tôi · tới ${dm(rd.next_date)}</b>${head}</span>
      ${live.map((r) => { const a = acts(r); return `${trackHtml(r, rd)}${a.length ? `<span class="small cmt-a">⏳ ${esc(a[0].title.replace(/ · .*?(: |$)/, "$1"))} — ${Date.parse(a[0].due_at) < Date.now() ? '<b class="neg">quá hạn</b>' : "trước " + when(a[0].due_at)}${a.length > 1 ? ` · còn ${a.length - 1} hành động` : ""}</span>` : ""}`; }).join("")}
      ${pend.map((r) => `<span class="small cmt-a">• <b>${esc(r.item)}</b>: đang ${r.cur_pct ?? r.pct_now ?? "?"}% → <b class="neg">bấm để cam kết</b></span>`).join("")}
      ${won.map((r) => trackHtml(r, rd)).join("")}
      <span class="tiny muted">Số theo BI${through ? " tới hết " + dm(through) : ""} · BI đạt mức cam kết là tự hoàn tất ›</span></a>${lo}`;
  } catch { el.innerHTML = ""; }
}
