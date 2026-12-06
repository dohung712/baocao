// D84 khởi động trang Khảo sát riêng: dùng chung phiên đăng nhập với tool chính.
import { $, esc } from "./ui.js";
import { sb, S, loadMe, errMsg, staffEmail } from "./store.js";
import { ks } from "./pages/ks.js";
import { setViewAs } from "./viewas.js";

const msg = (t) => { $("#ksMsg").textContent = t; };
async function enter() {
  try { await loadMe(); } catch (e) { $("#ksLogin").hidden = false; return msg(errMsg(e)); }
  if (!S.user) { $("#ksLogin").hidden = false; return; }
  $("#ksLogin").hidden = true;
  if (!S.me) { $("#ksBody").innerHTML = `<div class="banner bad"><div>Tài khoản ${esc(S.user.email || "")} chưa được cấp quyền. Nhờ quản lý thêm quyền.</div></div>`; return; }
  const role = { owner: "Chủ quản", manager: "Quản lý" }[S.me.role] || "Nhân viên";
  $("#ksMe").textContent = `${S.me.email.split("@")[0]} · ${role}`;
  // Chủ quản đang bật "Xem như" (trên tool chính) thì trang này cũng hiện đúng vai đó → báo rõ + nút thoát
  $("#ksAs").innerHTML = S.me.viewAs ? `<div class="banner warn" style="margin-bottom:10px"><div>👁️ Bạn đang <b>xem như ${S.me.viewAs.role === "employee" ? "nhân viên " + esc(S.me.viewAs.staff_id) : "quản lý"}</b> nên không thấy nút 🔔 Nhắc và phần duyệt của chủ quản. <button class="btn small" type="button" id="ksAsOff">Thoát chế độ xem như</button></div></div>` : "";
  const off = $("#ksAsOff"); if (off) off.onclick = () => { setViewAs(null); location.reload(); };
  $("#ksOut").hidden = false;
  await ks($("#ksBody"));
}
$("#ksLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter, id = $("#ksUser").value.trim().toLowerCase();
  btn.disabled = true; msg("");
  const { error } = await sb.auth.signInWithPassword({ email: id.includes("@") ? id : staffEmail(id), password: $("#ksPass").value });
  btn.disabled = false;
  if (error) return msg(/Invalid login/i.test(error.message) ? "Sai mã nhân viên hoặc mật khẩu. Quên mật khẩu: nhờ chủ quản đặt lại." : errMsg(error));
  enter();
});
$("#ksOut").onclick = async () => { await sb.auth.signOut(); location.reload(); };
// mở lại trang sau khi đi đường → lấy số mới nhất (không đang nhập dở)
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.me && $("#modal").hidden) ks($("#ksBody")); });
enter();
