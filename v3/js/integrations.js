// UI for LINE setup and AI evidence reviews. Credentials only travel to the authenticated Edge Function.
import { callFn } from "../../v2/js/store.js";
import { isAdmin } from "../../v2/js/roles.js";
import { esc, toast, copyText } from "../../v2/js/ui.js";
import { mountLineDigest } from "./line-digest.js";
import { mountLineGroupPicker } from "./line-group-picker.js";
const api=(mode,more={})=>callFn("super351",{mode,...more});
const verdict=r=>r.status==="done"?({likely:"🟢 Có căn cứ",unclear:"🟡 Cần kiểm tra",needs_review:"🟠 Cần xem lại"}[r.result?.verdict]||"Cần kiểm tra"):({pending:"⏳ Chờ AI",processing:"⏳ Đang đọc",error:"⚠️ Lỗi đọc"}[r.status]||"Chờ AI");

function adminConfig(s){
  const state=s.line_linked?"✅ Đã liên kết nhóm":s.line_configured?"Đã lưu khóa, chưa liên kết nhóm":"Chưa kết nối";
  return `<div class="card stack"><div class="row"><b>AI tự động</b><button class="btn small" type="button" data-ai="${!s.ai_auto}">${s.ai_auto?"Tắt":"Bật"}</button></div>
    <p class="tiny muted">Bật: kiểm tra tối đa 1 lượt việc mỗi 5 phút trong 2 ngày gần nhất; ảnh được gửi tới Gemini bằng cấu hình hiện có. Không tự duyệt ảnh, không thay đổi điểm/sao.</p>
    <hr><b>LINE Messaging API</b><p class="small">${state}</p><p class="small muted">Chỉ liên kết nhóm quản lý được phép xem số liệu toàn siêu thị. Khóa không được hiển thị lại.</p>
    <details ${s.line_configured?"":"open"}><summary>${s.line_configured?"Thiết lập kênh LINE":"Nhập khóa kết nối LINE"}</summary>
    <form id="s351line" class="stack" autocomplete="off"><label>Channel access token<input type="password" name="token" required autocomplete="new-password"></label>
    <label>Channel secret<input type="password" name="secret" required autocomplete="new-password"></label>
    <button class="btn" type="submit">${s.line_configured?"Thay cấu hình LINE":"Kết nối LINE"}</button></form>
    ${s.line_configured?`<label>Webhook URL<input readonly id="s351webhook" value="${esc(s.webhook||"")}"></label>
      <p class="small muted">Trong LINE Developers, đặt Webhook URL, bật Use webhook và cho phép bot tham gia nhóm.</p>`:""}</details>
    ${s.line_configured?`${s.line_picker_ready?'<section class="card stack" data-line-group-picker></section>':""}
      <details ${s.line_picker_ready?"":"open"}><summary>Liên kết bằng mã (dự phòng)</summary>
      <button class="btn small" data-line="pair" type="button">Tạo mã liên kết nhóm</button>
      <p class="small muted">Nếu bot đã ở trong nhóm từ trước, gửi lệnh /noi do V3 tạo vào đúng nhóm để liên kết.</p><div id="s351pair" class="small"></div></details>
      <label>Giờ gửi báo cáo mỗi ngày (VN)<input type="time" id="s351time" value="${esc(s.line_time)}"></label>
      <div class="row"><button class="btn primary small" data-line="schedule" data-enabled="true" type="button" ${s.line_linked?"":"disabled"}>Bật gửi tự động</button>
      <button class="btn small" data-line="schedule" data-enabled="false" type="button">Tắt tự động</button>
      <button class="btn small" data-line="test" type="button" ${s.line_linked?"":"disabled"}>Gửi tin thử</button>
      <button class="btn small danger" data-line="off" type="button">Ngắt LINE</button></div>
      <p class="small muted">Lịch: ${s.line_enabled?"Đang bật":"Đang tắt"}${s.line_last_sent? " · Đã gửi gần nhất "+esc(s.line_last_sent):""}</p>
      ${typeof s.line_commands_enabled==="boolean"?`<hr><b>Lệnh LINE và hạn mức</b>
        <p class="small muted">Bot ghi nhận tin nhóm trong im lặng. Các lệnh được bật chỉ phản hồi ở nhóm đã liên kết, tối đa một lần mỗi 20 giây.</p>
        <div class="row"><button class="btn small" type="button" data-line="commands" data-enabled="${!s.line_commands_enabled}">${s.line_commands_enabled?"Tắt lệnh trong nhóm":"Bật lệnh trong nhóm"}</button>
        <button class="btn small" type="button" data-line="quota">Kiểm tra hạn mức LINE</button></div>
        <p class="small muted">/viec · /quahan · /lich · /fanpage · /doanhthu · /thidua · /help</p>
        <p id="s351Quota" class="small muted" role="status"></p>`:""}`:""}</div>`;
}
export function mountIntegrations(host, day, name, scopedIds){
  if(!host)return;
  let busy=false;
  const node=host;
  function banner(s){const x=node.querySelector("#s351msg");if(x)x.textContent=s;}
  const admin=isAdmin();
  node.innerHTML='<h3>🤖 AI kiểm tra ảnh & LINE Bot</h3><p class="small muted">AI đánh giá ảnh đã nộp, không xác thực trên Facebook và không tự trừ sao. Chỉ Admin cấu hình LINE và tự động đọc ảnh.</p><p id="s351msg" class="small muted">Đang kết nối…</p><div id="s351config"></div><div id="s351reviews"></div>';
  async function load(){
    if(!node.isConnected)return;
    const [st,rr]=await Promise.allSettled([api("status"),api("reviews",{date:day})]);if(!node.isConnected)return;
    const c=node.querySelector("#s351config"),r=node.querySelector("#s351reviews");
    if(st.status==="fulfilled"){
      const s=st.value;banner("Gemini: "+(s.ai_ready?"đã có khóa":"chưa có khóa")+" · AI tự động: "+(s.ai_auto?"Bật":"Tắt"));
      c.innerHTML=admin&&s.admin?adminConfig(s):"";
      const groupPicker=c.querySelector("[data-line-group-picker]");
      if(groupPicker)mountLineGroupPicker(groupPicker,s,api,load);
      if(admin&&s.admin&&s.line_digest_enabled!==undefined){
        const digest=document.createElement("section");digest.className="card stack";
        c.append(digest);mountLineDigest(digest,s,api);
      }
    }else{banner("Chưa kết nối được module AI/LINE: "+String(st.reason?.message||"kiểm tra deploy"));}
    if(rr.status==="fulfilled"){
      const rows=(rr.value.rows||[]).filter(x=>scopedIds.has(String(x.staff_id)));
      r.innerHTML='<h3>📷 Kết quả kiểm tra ảnh</h3><p class="tiny muted">Số nhóm AI nhìn rõ là tham khảo, không thay số tự khai. Ảnh mới/nộp lại sẽ được kiểm tra riêng.</p>'+(rows.length?'<div class="tbl-wrap"><table><thead><tr><th>NV / Bài</th><th>AI đánh giá</th><th>Nhóm thấy rõ</th><th>Thao tác</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(name(x.staff_id))+'<br><span class="small">'+esc(x.title)+'</span></td><td><b>'+esc(verdict(x))+'</b><br><span class="tiny muted">'+esc(x.result?.reason||"")+'</span></td><td>'+esc(x.result?.visible_group_count==null?"—":String(x.result.visible_group_count))+'</td><td>'+(x.status==="pending"||x.status==="error"&&Number(x.attempts)<3?'<button type="button" class="btn small" data-review="'+esc(String(x.job_id))+'">Đọc AI</button>':"—")+'</td></tr>').join("")+'</tbody></table></div>':'<p class="small muted">Chưa có ảnh Fanpage đã nộp trong ngày.</p>');
    }else r.textContent="Không tải được kết quả AI.";
  }
  node.addEventListener("submit",async e=>{if(e.target.id!=="s351line")return;e.preventDefault();if(busy)return;if(!confirm("Lưu khóa LINE trên máy chủ? Thay cấu hình sẽ tắt lịch và hủy liên kết nhóm cũ."))return;const f=new FormData(e.target);busy=true;try{await api("line_setup",{token:f.get("token"),secret:f.get("secret")});e.target.reset();toast("Đã lưu khóa LINE. Cấu hình webhook và liên kết nhóm.");await load();}catch(x){toast(x.message,5000);}finally{busy=false;}});
  node.addEventListener("click",async e=>{
    const b=e.target.closest("[data-review],[data-ai],[data-line]");if(!b||busy)return;
    const action=b.dataset.line;
    if(b.dataset.ai==="true"&&!confirm("Bật AI tự động gửi ảnh minh chứng Fanpage từ Drive tới Gemini để phân tích?"))return;
    if(action==="off"&&!confirm("Ngắt LINE Bot và xóa khóa đã lưu?"))return;
    if(action==="test"&&!confirm("Gửi một tin thử vào nhóm LINE quản lý đã liên kết?"))return;
    if(action==="schedule"&&b.dataset.enabled==="true"&&!confirm("Bật gửi tổng kết Fanpage tự động vào nhóm LINE quản lý đã liên kết?"))return;
    busy=true;b.disabled=true;try{
      if(b.dataset.review){banner("AI đang đọc ảnh…");const a=await api("review",{job_id:Number(b.dataset.review)});toast(a.error|| (a.skipped?"Đang xử lý hoặc đã đọc.":"Đã đọc ảnh."),5000);}
      else if(b.dataset.ai!==undefined){await api("ai_auto",{enabled:b.dataset.ai==="true"});toast("Đã cập nhật AI tự động.");}
      else if(action==="pair"){const a=await api("line_pair");const cmd="/noi "+a.code,p=node.querySelector("#s351pair");p.innerHTML='<p><b>Mã hiệu lực 10 phút:</b></p><input readonly value="'+esc(cmd)+'"><button type="button" class="btn small" id="s351copyPair">Copy lệnh</button>';p.querySelector("#s351copyPair").onclick=()=>copyText(cmd);toast("Gửi lệnh này trong nhóm LINE quản lý, sau đó bấm Làm mới.");return;}
      else if(action==="schedule"){await api("line_schedule",{enabled:b.dataset.enabled==="true",time:node.querySelector("#s351time").value});toast("Đã cập nhật lịch LINE.");}
      else if(action==="commands"){const x=await api("line_commands",{enabled:b.dataset.enabled==="true"});toast(x.enabled?"Đã bật lệnh trong nhóm.":"Đã tắt lệnh trong nhóm.");}
      else if(action==="quota"){
        const q=node.querySelector("#s351Quota");
        q.textContent="Đang kiểm tra hạn mức…";
        try{
          const x=await api("line_quota");
          q.textContent=x.used===null?"LINE chưa trả số tin đã dùng.":x.limited&&x.limit!==null?
            `Tháng này đã dùng ${x.used}/${x.limit} tin theo LINE.`:`Tháng này đã dùng ${x.used} tin theo LINE.`;
        }catch(x){q.textContent=x.message;}
        return;
      }
      else if(action==="test"){await api("line_test");toast("Đã gửi tin thử.");}
      else if(action==="off"){await api("line_off");toast("Đã ngắt LINE.");}
      await load();
    }catch(x){toast(x.message,5000);}finally{busy=false;if(b.isConnected)b.disabled=false;}
  });
  load().catch(()=>banner("Không tải được cấu hình."));
}
