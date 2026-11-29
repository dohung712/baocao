// D41 🎯 Thẻ "Cam kết của tôi" ở đầu trang Hôm nay: môn đang yếu, mục tiêu đã hứa, hành động (xong / chưa), hạn cam kết / báo cáo
import { esc, vnToday, addDays, dm } from "./ui.js";
import { sb, S } from "./store.js";

const hm = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(11, 16);
export async function commitCard(el) {
  if (!el || !S.me?.staff_id) return;
  try {
    const { data: rounds } = await sb.from("commit_rounds").select("id,round_date,next_date,deadline,report_at").gte("round_date", addDays(vnToday(), -5)).order("round_date", { ascending: false }).limit(2);
    const rd = (rounds || []).find((r) => Date.now() < Date.parse(r.report_at) + 6 * 3600e3);
    if (!rd) { el.innerHTML = ""; return; }
    const { data: rows } = await sb.from("commitments").select("item,status,pct_now,target_pct,qty,job_ids,verdict").eq("round_id", rd.id).eq("staff_id", S.me.staff_id);
    if (!rows?.length) { el.innerHTML = ""; return; }
    const ids = rows.flatMap((r) => r.job_ids || []);
    const { data: jobs } = ids.length ? await sb.from("jobs").select("id,status,title").in("id", ids) : { data: [] };
    const pend = rows.filter((r) => r.status === "pending" || r.status === "none").length, rep = Date.now() >= Date.parse(rd.report_at) - 3 * 3600e3;
    el.innerHTML = `<a href="#commit" class="card" style="display:block;margin-bottom:12px;text-decoration:none;color:inherit;border-left:5px solid ${pend ? "var(--bad,#b42318)" : "var(--brand,#1d56a6)"}">
      <div class="row" style="justify-content:space-between"><b>🎯 Cam kết của tôi · tới ${dm(rd.next_date)}</b><span class="small ${pend ? "neg" : "muted"}">${pend ? `⚠️ ${pend} môn chưa cam kết — hạn ${hm(rd.deadline)}` : rep ? `📨 Báo cáo kết quả trước ${hm(rd.report_at)}` : "✅ Đã cam kết"}</span></div>
      ${rows.map((r) => { const js = (jobs || []).filter((j) => (r.job_ids || []).includes(j.id) && !/^🎯 Báo cáo/.test(j.title)), ok = js.filter((j) => j.status === "done").length;
        return `<div class="small" style="margin-top:4px">• <b>${esc(r.item)}</b>: đang ${r.pct_now ?? "?"}%${r.target_pct != null && r.status !== "pending" && r.status !== "none" ? ` → cam kết <b>${r.target_pct}%</b>${r.qty ? ` (${esc(r.qty)})` : ""} · hành động ${ok}/${js.length}` : " → <b class=\"neg\">bấm để cam kết</b>"}${r.verdict ? ` · ${r.verdict === "dat" ? "🏆 Đạt" : "⚠️ Chưa đạt"}` : ""}</div>`; }).join("")}</a>`;
  } catch { el.innerHTML = ""; }
}
