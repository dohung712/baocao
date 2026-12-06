// Super App 351 — điều hành trên dữ liệu V2, không tạo thêm cơ sở dữ liệu.
import { esc, fmt, vnToday, addDays } from "../../../v2/js/ui.js";
import { sb, isManager, visibleStaff, setting } from "../../../v2/js/store.js";
import { loadBi, biRevenueHtml } from "../../../v2/js/bi.js";
import { stateOf } from "../../../v2/js/jobs-common.js";
import { shareSummary } from "../share-summary.mjs";

const MAX_ROWS = 5000;
const num = (v) => v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const pct = (v) => num(v) === null ? "—" : fmt(Number(v), 1) + "%";
const money = (v) => num(v) === null ? "—" : fmt(Number(v), 1) + " tr";
const start = (d) => new Date(d + "T00:00:00+07:00").toISOString();
const dateKey = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
async function fetchJobs(day) {
  const out = [];
  for (let offset = 0; offset < MAX_ROWS; offset += 500) {
    const {data,error} = await sb.from("jobs").select("id,staff_id,title,due_at,status,done_at,late_min,note,photos,excused").gte("due_at",start(day)).lt("due_at",start(addDays(day,1))).order("id").range(offset,offset+499);
    if (error) throw error;
    out.push(...(data || [])); if ((data || []).length < 500) return { rows:out, limited:false };
  }
  return {rows:out,limited:true};
}
function tile(label, value, sub, cls="") {
  return '<div class="card super-kpi"><div class="small muted">'+esc(label)+'</div><div class="bi-big '+cls+'" style="margin:5px 0"><b>'+esc(value)+'</b></div><div class="small muted">'+esc(sub)+'</div></div>';
}
const grid = (html) => '<div class="super-grid">'+html+'</div>';
const btn = (page,label) => '<button class="btn small" type="button" data-page="'+page+'">'+label+'</button>';
function table(headers, rows) {
  return '<div class="tbl-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(String(x ?? "—"))+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
}
export async function render(view, _p, ctx={}) {
  if (!isManager()) { view.textContent="Chỉ quản lý được truy cập."; return; }
  let day=vnToday(), serial=0, disposed=false;
  const scope=new Map(visibleStaff().map(s=>[String(s.id),s]));
  view.innerHTML=`<div class="v3-masthead"><div><h1>Điều hành siêu thị</h1><p>Doanh thu, công việc và báo cáo trong ngày</p></div><div class="v3-actions">
    <button class="btn" type="button" data-page="performance">Hiệu quả công việc</button><button class="btn" type="button" id="superFanpage">Quản lý Fanpage</button>
    <button class="btn" type="button" id="superAiLine">AI &amp; LINE</button></div></div>
    <div id="superPlan"></div>
    <div id="super351"><div class="card row v3-toolbar"><label>Ngày báo cáo<input type="date" id="superDate" max="${esc(day)}" value="${esc(day)}"></label>
    <button type="button" class="btn" id="superReload">↻ Làm mới</button></div><div id="superBody" class="empty">Đang tải…</div></div>`;
  import("../../../v2/js/pages/plan.js").then((m) => m.banner(view.querySelector("#superPlan"), (id) => ctx.go?.(id))).catch((e) => console.warn(e));   // nhắc việc kế hoạch QL
  view.querySelector("#superFanpage").onclick = () => ctx.go?.("fanpage", { day });
  view.querySelector("#superAiLine").onclick = () => ctx.go?.("fanpage", { day, panel: "integrations" });
  const host=view.querySelector("#super351"), body=host.querySelector("#superBody");
  const alive=t=>!disposed && t===serial && host.isConnected && view.contains(host);
  const section=(title,html,actions="")=>'<section class="card" style="margin-bottom:14px"><div class="card-h"><h2>'+title+'</h2>'+actions+'</div>'+html+'</section>';
  async function load() {
    const t=++serial; body.innerHTML='<div class="empty">Đang tải dữ liệu V2…</div>';
    const [biRes,jobRes,mediaRes,revRes]=await Promise.allSettled([loadBi(day),fetchJobs(day),sb.from("media_reports").select("staff_id,posts,line_reports").eq("report_date",day).limit(1000),sb.from("revenue_entries").select("staff_id,amount").eq("entry_date",day).eq("kind","daily").limit(1000)]);
    if (!alive(t)) return;
    const bi=biRes.status==="fulfilled"?biRes.value:null;
    const jr=jobRes.status==="fulfilled"?jobRes.value:null;
    const mr=mediaRes.status==="fulfilled"&&!mediaRes.value.error?mediaRes.value.data:null;
    const revenue=revRes.status==="fulfilled"&&!revRes.value.error?(revRes.value.data||[]):null;
    const unit=String(setting("REVENUE_UNIT","")||"đơn vị tool");
    const byRev=new Map();for(const r of revenue||[]){const id=String(r.staff_id);if(scope.has(id)&&num(r.amount)!==null)byRev.set(id,(byRev.get(id)||0)+Number(r.amount));}
    const dailyTotal=[...byRev.values()].reduce((a,b)=>a+b,0);
    const jobs=jr?.rows.filter(j=>scope.has(String(j.staff_id))) || [];
    const active=jobs.filter(j=>!j.excused), now=Date.now(), overdue=active.filter(j=>["over","missed"].includes(stateOf(j,now))).length;
    const shares=shareSummary(jobs,now), full=shares.people.filter(p=>p.done===p.n).length;
    const ct=(bi?.contestRows || []).filter(r=>r.branch==="TỔNG" && num(r.target)>0);
    const achieved=ct.filter(r=>num(r.rate_month)>=100).length;
    const attention=ct.filter(r=>num(r.forecast)!==null&&num(r.forecast)<100).sort((a,b)=>Number(a.forecast)-Number(b.forecast));
    const media=mr?.filter(r=>scope.has(String(r.staff_id))) || [];
    const channels=Object.keys(bi?.rev || {}).length;
    const warnings=[revenue===null?"Không đọc được doanh thu NV ngày.":null,revenue?.length>=1000?"Doanh thu ngày chạm giới hạn.":null,bi?.total&&channels<2?"BI mới có số của "+channels+"/2 kênh; tổng BI chưa đủ.":null,!bi?"Không đọc được dữ liệu BI.":null,!jr?"Không đọc được giao việc.":null,jr?.limited?"Dữ liệu giao việc chạm giới hạn; thống kê có thể chưa đủ.":null,mr===null?"Không đọc được báo cáo truyền thông ngày.":null,mr?.length>=1000?"Báo cáo truyền thông chạm giới hạn.":null].filter(Boolean);
    const counts=grid(tile("DT ngày (NV báo cáo)",revenue===null||!byRev.size?"—":fmt(dailyTotal,2)+" "+unit,byRev.size+"/"+scope.size+" NV có số · không gồm điều chỉnh")+
      tile("DT QĐ lũy kế (BI)",money(bi?.total?.actual),bi?.total?"Kênh có số: "+channels+" · tháng "+(bi.month||"—"):"Chưa có số BI")+
      tile("Dự kiến tháng",pct(bi?.total?.fcPct),"Theo số BI của các kênh hiện có")+
      tile("Môn đã đạt target",ct.length?achieved+"/"+ct.length:"—","Tỷ lệ lũy kế tháng, không phải target ngày")+
      tile("Fanpage đủ bài",jr?full+"/"+shares.people.length:"—","NV có việc Fanpage được giao")+
      tile("Việc quá hạn",jr?String(overdue):"—","Việc có hạn trong ngày đã chọn",overdue?"neg":"")+
      tile("Báo cáo TT ngày",mr===null?"—":String(new Set(media.map(r=>r.staff_id)).size),"Số NV có báo cáo cuối ngày"));
    const biHTML=bi?.total?biRevenueHtml(bi):'<p class="muted">Chưa có ảnh BI đủ điều kiện trong tháng này.</p>';
    const revHTML=revenue===null?'<p class="muted">Không đọc được doanh thu ngày.</p>':'<p class="small muted">Doanh thu QĐ ngày theo báo cáo NV trong V2, đơn vị '+esc(unit)+'. Không phải doanh thu realtime từ BI. Chưa nhập khác với 0.</p>'+table(["Nhân viên","Bộ phận","DT ngày"],[...scope.values()].sort((a,b)=>(byRev.get(String(b.id))??-Infinity)-(byRev.get(String(a.id))??-Infinity)).map(s=>[s.name,s.dept,byRev.has(String(s.id))?fmt(byRev.get(String(s.id)),2):"Chưa nhập"]));
    const ctHTML=attention.length?table(["Môn cần đẩy","Lũy kế %","Dự kiến %","Còn thiếu"],attention.slice(0,12).map(r=>[r.name,pct(r.rate_month),pct(r.forecast),fmt(Math.max(0,Number(r.target)-Number(r.actual)),2)+(r.type==="SỐ LƯỢNG"?" SL":" tr")])):'<p class="muted">'+(ct.length?"Không có môn dự kiến dưới 100% trong dữ liệu hiện có.":"Chưa có số thi đua BI.")+'</p>';
    const legacy=mr===null?"Không đọc được báo cáo cuối ngày.": "NV đã báo cáo: "+new Set(media.map(r=>r.staff_id)).size+" · Lượt truyền thông: "+media.reduce((a,r)=>a+(num(r.posts)||0),0)+" · Báo cáo LINE: "+media.reduce((a,r)=>a+(num(r.line_reports)||0),0);
    body.className=""; body.innerHTML=(warnings.length?'<div class="banner warn" style="margin-bottom:12px"><div>'+warnings.map(esc).join(" · ")+'</div></div>':"")+counts+
      section("📊 Kinh doanh & thi đua",biHTML+ctHTML,btn("store","Chi tiết ›"))+
      section("👥 Doanh thu nhân viên ngày",revHTML)+
      section("📣 Truyền thông Fanpage",'<p class="small muted">'+esc(legacy)+'</p>', '<button class="btn small" type="button" id="superFanpageDetails">Xem Fanpage ›</button>');
    body.querySelector("#superFanpageDetails").onclick = () => ctx.go?.("fanpage", { day });
  }
  host.querySelector("#superDate").addEventListener("change",e=>{const d=e.target.value;if(dateKey(d)&&d<=vnToday()){day=d;load();}});
  host.querySelector("#superReload").addEventListener("click",load);
  await load();
  return ()=>{disposed=true;serial++;};
}
