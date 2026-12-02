// Super App 351 — điều hành trên dữ liệu V2, không tạo thêm cơ sở dữ liệu.
import { esc, fmt, vnToday, addDays, dmy, toast, copyText } from "../ui.js";
import { sb, S, isManager, visibleStaff, errMsg } from "../store.js";
import { loadBi, biRevenueHtml } from "../bi.js";
import { nPhotos, stateOf, vnAt } from "../jobs-common.js";

const PREFIX = "[Fanpage]";
const MAX_ROWS = 5000;
const num = (v) => v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const pct = (v) => num(v) === null ? "—" : fmt(Number(v), 1) + "%";
const money = (v) => num(v) === null ? "—" : fmt(Number(v), 1) + " tr";
const start = (d) => new Date(d + "T00:00:00+07:00").toISOString();
const dateKey = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const groups = (note) => {
  const m = String(note || "").match(/^\s*Số nhóm\s*:\s*(\d{1,4})\s*$/im);
  return m ? Number(m[1]) : null;
};
export function shareSummary(jobs, now = Date.now()) {
  const posts = new Map(), people = new Map();
  for (const j of jobs) {
    if (j.excused || !String(j.title || "").toLowerCase().startsWith(PREFIX.toLowerCase())) continue;
    // Một bài = tên việc + hạn; cùng người và bài chỉ lấy một lần.
    const key = JSON.stringify([String(j.title).trim(), j.due_at]);
    if (!posts.has(key)) posts.set(key, { title: j.title, due: j.due_at, by: new Map() });
    const by = posts.get(key).by, old = by.get(j.staff_id);
    const done = (x) => x?.status === "done" && nPhotos(x) > 0;
    if (!old || (done(j) && !done(old)) || (done(j) === done(old) && String(j.done_at || "") > String(old.done_at || ""))) by.set(j.staff_id, j);
  }
  let totalGroups = 0, known = 0, completed = 0, assigned = 0, late = 0;
  const items = [...posts.values()].sort((a,b) => String(a.due).localeCompare(String(b.due))).map(p => {
    let n = 0, g = 0, k = 0, l = 0, o = 0;
    for (const j of p.by.values()) {
      const ok = j.status === "done" && nPhotos(j) > 0;
      const isLate = ok && stateOf(j, now) === "late";
      const count = ok ? groups(j.note) : null;
      const person = people.get(j.staff_id) || { id: j.staff_id, n: 0, done: 0, groups: 0, known: 0, late: 0 };
      person.n++; if (ok) { n++; person.done++; } if (isLate) { l++; person.late++; }
      if (!ok && Date.parse(j.due_at) < now) o++;
      if (count !== null) { g += count; k++; person.groups += count; person.known++; }
      people.set(j.staff_id, person);
    }
    assigned += p.by.size; completed += n; totalGroups += g; known += k; late += l;
    return { title: p.title.slice(PREFIX.length).trim(), due: p.due, assigned: p.by.size, done: n, groups: g, known: k, late: l, overdue: o };
  });
  return { posts: items, people: [...people.values()].sort((a,b) => b.done/b.n-a.done/a.n || b.groups-a.groups || String(a.id).localeCompare(String(b.id))), assigned, completed, totalGroups, known, late };
}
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
  return '<div class="card" style="margin:0;padding:14px"><div class="small muted">'+esc(label)+'</div><div class="bi-big '+cls+'" style="margin:5px 0"><b>'+esc(value)+'</b></div><div class="small muted">'+esc(sub)+'</div></div>';
}
const grid = (html) => '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:10px;margin-bottom:14px">'+html+'</div>';
const btn = (page,label) => '<button class="btn small" type="button" data-page="'+page+'">'+label+'</button>';
function table(headers, rows) {
  return '<div class="tbl-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(String(x ?? "—"))+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
}
function summaryText(day, s, name) {
  return ["📊 TỔNG KẾT FANPAGE · "+dmy(day),
    s.posts.length+" bài · "+s.people.filter(p=>p.done===p.n).length+"/"+s.people.length+" NV hoàn thành đủ bài được giao",
    s.completed+"/"+s.assigned+" lượt nộp có ảnh · "+s.late+" lượt trễ",
    "Số nhóm tự khai: "+(s.known?s.totalGroups:"chưa có")+" ("+s.known+"/"+s.completed+" lượt có số nhóm)",
    "──── TỪNG BÀI ────",
    ...s.posts.map((p,i)=>(i+1)+". "+p.title+" · "+vnAt(p.due).hm+" · "+p.done+"/"+p.assigned+" NV · "+(p.known?p.groups+" nhóm tự khai":"chưa khai số nhóm")+(p.late?" · "+p.late+" trễ":"")),
    "──── TỪNG NGƯỜI ────",
    ...s.people.map(p=>(p.done===p.n?"✅":"🟡")+" "+name(p.id)+" · "+p.done+"/"+p.n+" bài · "+(p.known?p.groups+" nhóm tự khai":"—")+(p.late?" · "+p.late+" trễ":""))].join("\n");
}
export async function render(view, _p, ctx={}) {
  if (!isManager()) { view.textContent="Chỉ quản lý được truy cập."; return; }
  let day=vnToday(), serial=0, disposed=false, latest=null;
  const scope=new Map(visibleStaff().map(s=>[String(s.id),s]));
  const name=id=>scope.get(String(id))?.name || String(id);
  view.innerHTML='<div class="page-h"><div><h1>⚡ SUPER APP 351</h1><p>Trung tâm điều hành · dùng dữ liệu V2 theo quyền của bạn</p></div></div><div id="super351"><div class="card row" style="gap:10px;align-items:end"><label>Ngày báo cáo<input type="date" id="superDate" max="'+esc(day)+'" value="'+esc(day)+'"></label><button type="button" class="btn" id="superReload">↻ Làm mới</button><button type="button" class="btn primary" id="superCopy" disabled>📋 Copy tổng kết Fanpage</button></div><div id="superBody" class="empty">Đang tải…</div></div>';
  const host=view.querySelector("#super351"), body=host.querySelector("#superBody"), copy=host.querySelector("#superCopy");
  const alive=t=>!disposed && t===serial && host.isConnected && view.contains(host);
  const section=(title,html,actions="")=>'<section class="card" style="margin-bottom:14px"><div class="card-h"><h2>'+title+'</h2>'+actions+'</div>'+html+'</section>';
  async function load() {
    const t=++serial; latest=null; copy.disabled=true; body.innerHTML='<div class="empty">Đang tải dữ liệu V2…</div>';
    const [biRes,jobRes,mediaRes]=await Promise.allSettled([loadBi(day),fetchJobs(day),sb.from("media_reports").select("staff_id,posts,line_reports").eq("report_date",day).limit(1000)]);
    if (!alive(t)) return;
    const bi=biRes.status==="fulfilled"?biRes.value:null;
    const jr=jobRes.status==="fulfilled"?jobRes.value:null;
    const mr=mediaRes.status==="fulfilled"&&!mediaRes.value.error?mediaRes.value.data:null;
    const jobs=jr?.rows.filter(j=>scope.has(String(j.staff_id))) || [];
    const active=jobs.filter(j=>!j.excused), now=Date.now(), overdue=active.filter(j=>["over","missed"].includes(stateOf(j,now))).length;
    const shares=shareSummary(jobs,now), full=shares.people.filter(p=>p.done===p.n).length;
    const ct=(bi?.contestRows || []).filter(r=>r.branch==="TỔNG" && num(r.target)>0);
    const achieved=ct.filter(r=>num(r.rate_month)>=100).length;
    const attention=ct.filter(r=>num(r.forecast)!==null&&num(r.forecast)<100).sort((a,b)=>Number(a.forecast)-Number(b.forecast));
    const media=mr?.filter(r=>scope.has(String(r.staff_id))) || [];
    const channels=Object.keys(bi?.rev || {}).length;
    const warnings=[!bi?"Không đọc được dữ liệu BI.":null,!jr?"Không đọc được giao việc.":null,jr?.limited?"Dữ liệu giao việc chạm giới hạn; thống kê có thể chưa đủ.":null,mr===null?"Không đọc được báo cáo truyền thông ngày.":null,mr?.length>=1000?"Báo cáo truyền thông chạm giới hạn.":null].filter(Boolean);
    const counts=grid(tile("DT QĐ lũy kế (BI)",money(bi?.total?.actual),bi?.total?"Kênh có số: "+channels+" · tháng "+(bi.month||"—"):"Chưa có số BI")+
      tile("Dự kiến tháng",pct(bi?.total?.fcPct),"Theo số BI của các kênh hiện có")+
      tile("Môn đã đạt target",ct.length?achieved+"/"+ct.length:"—","Tỷ lệ lũy kế tháng, không phải target ngày")+
      tile("Fanpage đủ bài",jr?full+"/"+shares.people.length:"—","NV có việc Fanpage được giao")+
      tile("Việc quá hạn",jr?String(overdue):"—","Việc có hạn trong ngày đã chọn",overdue?"neg":"")+
      tile("Báo cáo TT ngày",mr===null?"—":String(new Set(media.map(r=>r.staff_id)).size),"Số NV có báo cáo cuối ngày"));
    const biHTML=bi?.total?biRevenueHtml(bi):'<p class="muted">Chưa có ảnh BI đủ điều kiện trong tháng này.</p>';
    const ctHTML=attention.length?table(["Môn cần đẩy","Lũy kế %","Dự kiến %","Còn thiếu"],attention.slice(0,12).map(r=>[r.name,pct(r.rate_month),pct(r.forecast),fmt(Math.max(0,Number(r.target)-Number(r.actual)),2)+(r.type==="SỐ LƯỢNG"?" SL":" tr")])):'<p class="muted">'+(ct.length?"Không có môn dự kiến dưới 100% trong dữ liệu hiện có.":"Chưa có số thi đua BI.")+'</p>';
    const shareHTML=jr?'<p class="small muted">Mỗi bài là một việc bắt đầu bằng [Fanpage], theo tên và hạn. Chỉ tính hoàn thành khi đã nộp ít nhất 1 ảnh. Số nhóm lấy từ ghi chú “Số nhóm: 5”, là số tự khai, không xác minh Facebook.</p>'+
      grid(tile("Bài được giao",String(shares.posts.length),"Theo ngày hạn")+tile("Lượt đã nộp",shares.completed+"/"+shares.assigned,"Có ảnh minh chứng")+tile("Nhóm tự khai",shares.known?String(shares.totalGroups):"—",shares.known+"/"+shares.completed+" lượt có số nhóm")+tile("Lượt trễ",String(shares.late),"Theo hạn giao việc"))+
      (shares.posts.length?'<h3>📌 Từng bài</h3>'+table(["Bài / hạn","Đã nộp","Nhóm tự khai","Trễ","Quá hạn"],shares.posts.map(p=>[p.title+" · "+vnAt(p.due).hm,p.done+"/"+p.assigned,p.known?p.groups+" ("+p.known+" lượt khai)":"—",p.late,p.overdue]))+'<h3>👥 Từng nhân viên</h3>'+table(["Nhân viên","Số bài","Nhóm tự khai","Trễ"],shares.people.map(p=>[name(p.id),(p.done===p.n?"✅ ":"🟡 ")+p.done+"/"+p.n,p.known?p.groups:"—",p.late])):'<div class="empty">Chưa có việc [Fanpage] đến hạn ngày này.</div>'):'<p class="muted">Không có dữ liệu giao việc để tổng hợp.</p>';
    const legacy=mr===null?"Không đọc được báo cáo cuối ngày.": "NV đã báo cáo: "+new Set(media.map(r=>r.staff_id)).size+" · Lượt truyền thông: "+media.reduce((a,r)=>a+(num(r.posts)||0),0)+" · Báo cáo LINE: "+media.reduce((a,r)=>a+(num(r.line_reports)||0),0);
    const shortcuts=grid([["today","🏠 Hôm nay"],["store","📊 Số liệu BI"],["score","🏆 Xếp hạng"],["jobs","📋 Giao việc"],["duyet","📥 Duyệt"],["advisor","🧠 Cố vấn"],["qlwork","🗂️ Công việc QL"],["ai","🤖 Trợ lý AI"],["admin","⚙️ Quản lý"]].map(([p,l])=>'<button type="button" class="btn" data-page="'+p+'" style="min-height:54px;white-space:normal">'+l+'</button>').join(""));
    body.className=""; body.innerHTML=(warnings.length?'<div class="banner warn" style="margin-bottom:12px"><div>'+warnings.map(esc).join(" · ")+'</div></div>':"")+counts+
      section("📊 Kinh doanh & thi đua",biHTML+ctHTML,btn("store","Chi tiết ›"))+
      section("📣 Truyền thông Fanpage",'<form id="superCreate" class="stack" style="margin-bottom:14px"><label>Tên bài / nội dung<input name="title" maxlength="125" required placeholder="VD: iPhone - ưu đãi cuối tuần"></label><label>Link bài Facebook<input type="url" name="url" required placeholder="https://www.facebook.com/…"></label><label>Hạn hoàn thành<input type="time" name="hm" value="18:00" required></label><button type="submit" class="btn primary">➕ Soạn giao việc Fanpage</button><p class="tiny muted">Mở form Giao việc có nội dung sẵn. Quản lý chọn người, kiểm tra và xác nhận; không tự gửi bài hoặc giao việc.</p></form>'+shareHTML+'<p class="small muted">'+esc(legacy)+'</p>',btn("jobs","Xem minh chứng ›"))+
      section("⚡ Trung tâm chức năng",shortcuts+'<p class="tiny muted">Đơn giao, chuyển kho, bảo hành và kết nối LINE trực tiếp chưa có trong module này.</p>');
    latest=jr&&!jr.limited?shares:null; copy.disabled=!latest;
  }
  host.addEventListener("submit",e=>{
    if(e.target.id!=="superCreate")return; e.preventDefault();
    if(day<vnToday())return toast("Chọn ngày hôm nay để tạo việc mới.");
    const f=new FormData(e.target), title=String(f.get("title")||"").trim(), url=String(f.get("url")||"").trim(), hm=String(f.get("hm")||"");
    let parsed;try{parsed=new URL(url);}catch{return toast("Link không hợp lệ.");}
    if(parsed.protocol!=="https:"||!/(^|\.)facebook\.com$|^fb\.watch$|^fb\.me$/i.test(parsed.hostname))return toast("Dùng đường dẫn Facebook HTTPS.");
    if(!title||!/^\d{2}:\d{2}$/.test(hm))return toast("Thiếu tên bài hoặc hạn.");
    if(Date.parse(day+"T"+hm+":00+07:00")<=Date.now())return toast("Hạn giao việc phải ở tương lai.");
    try{
      sessionStorage.setItem("jobs-prefill",JSON.stringify({title:PREFIX+" "+title,detail:"Chia sẻ bài: "+parsed.href+"\nBáo cáo bằng ảnh chụp màn hình minh chứng. Nếu biết số nhóm đã chia sẻ, ghi đúng một dòng: Số nhóm: 5 (thay 5 bằng số thực tế).",deadline:day+"T"+hm}));
      localStorage.setItem("thidua-v2-jobs","assign");
      if(ctx.go)ctx.go("jobs");else location.hash="jobs";
    }catch(e){toast(errMsg(e));}
  });
  host.querySelector("#superDate").addEventListener("change",e=>{const d=e.target.value;if(dateKey(d)&&d<=vnToday()){day=d;load();}});
  host.querySelector("#superReload").addEventListener("click",load);
  copy.addEventListener("click",async()=>{if(!latest)return;try{await copyText(summaryText(day,latest,name));toast("Đã copy tổng kết");}catch(e){toast(errMsg(e));}});
  await load();
  return ()=>{disposed=true;serial++;};
}
