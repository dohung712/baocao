// D153 🧹 Chưa đăng ký lịch vệ sinh: cảnh báo toàn màn hình, tạm khoá chức năng khác tới khi chọn ngày trực. Chỉ áp cho NV (quản lý và chế độ xem thử không bị khoá). D186: r.to = đang trong đợt mỗi bạn 1 ngày.
import { esc, toast, dow, dmy } from "./ui.js";
import { sb, S, rpc, isManager, errMsg } from "./store.js";

let busy = false;
const close = () => { document.getElementById("cleanGate")?.remove(); document.documentElement.classList.remove("cg-on"); };
export async function checkCleanGate() {
  if (!S.me?.staff_id || isManager() || S.me.viewAs) return close();
  if (busy) return;
  busy = true;
  try { const r = await rpc("clean_gate"); r?.wait && r.days?.length ? paint(r) : close(); }
  catch { /* mất mạng: giữ nguyên màn hình đang có, máy chủ vẫn chặn khi nộp việc */ }
  finally { busy = false; }
}
function paint(r) {
  let el = document.getElementById("cleanGate");
  if (!el) { el = document.createElement("div"); el.id = "cleanGate"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "cgT"); document.body.appendChild(el); document.documentElement.classList.add("cg-on"); }
  el.innerHTML = `<div class="cg-box"><h2 id="cgT">${r.to ? "Đăng ký 1 ngày vệ sinh" : "Bạn chưa đăng ký lịch vệ sinh"}</h2>
    <p>${r.to ? r.days[0].d > r.to ? `Mỗi bạn trực 1 ngày. Các ngày tới ${dmy(r.to).slice(0, 5)} đã đủ người nên bạn chọn ngày kế tiếp. ` : `Mỗi bạn trực 1 ngày, từ nay tới ${dmy(r.to).slice(0, 5)}, mỗi ngày 1 người. ` : ""}Các chức năng khác đang tạm khoá. Chọn ${r.n > 1 ? `<b>${r.n} ngày</b> trực` : "<b>1 ngày</b> trực"} là dùng lại được ngay.${r.makeup ? " Có ngày trực bù do lần trước nộp ảnh trễ." : ""}</p>
    <div class="cg-days">${r.days.map((x) => `<button type="button" class="btn" data-d="${esc(x.d)}"><b>${dow(x.d)} ${dmy(x.d).slice(0, 5)}</b><small>${x.on === true ? "Bạn có ca" : x.on === false ? "Bạn nghỉ" : "Chưa có lịch ca"}</small></button>`).join("")}</div>
    <p class="small muted">Ngày trực: chụp 4 ảnh WC, bàn ăn, phòng kho, gương WC và nộp trong ngày.</p>
    <button type="button" class="btn ghost small" data-out>Đăng xuất</button></div>`;
  el.onclick = async (e) => {
    if (e.target.closest("[data-out]")) { await sb.auth.signOut().catch(() => {}); location.reload(); return; }
    const b = e.target.closest("[data-d]"); if (!b) return;
    el.querySelectorAll("[data-d]").forEach((x) => { x.disabled = true; });
    try { const x = await rpc("clean_register", { p_staff: S.me.staff_id, p_date: b.dataset.d }); toast(x.message, 3500); document.dispatchEvent(new Event("remind:refresh")); }
    catch (err) { toast(errMsg(err), 4500); }   // vừa có người chọn ngày đó: vẽ lại ngày còn trống
    busy = false; await checkCleanGate();
    document.querySelectorAll("#cleanGate [data-d]").forEach((x) => { x.disabled = false; });
  };
}
