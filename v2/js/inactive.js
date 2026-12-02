// D56 💤 Tài khoản không hoạt động ≥ 5 ngày (chỉ Admin): Ẩn · Xoá · Giữ lại — hiện đầu trang Quản lý khi có tài khoản cần xử lý
import { esc, toast, confirmBox, dmy } from "./ui.js";
import { rpc, setting, errMsg, loadStaff } from "./store.js";
import { isAdmin } from "./roles.js";

const vnDay = (iso) => dmy(new Date(Date.parse(iso) + 7 * 36e5).toISOString().slice(0, 10));
export async function inactiveCard(el) {
  if (!el || !isAdmin()) return;
  let list; try { list = await rpc("inactive_accounts"); } catch { return; }
  const now = Date.now(), kept = list.filter((x) => x.keep_until && Date.parse(x.keep_until) > now), todo = list.filter((x) => !kept.includes(x));
  if (!el.isConnected) return;
  if (!list.length) { el.innerHTML = ""; return; }
  const row = (x, k) => `<div class="ia-row"><div class="ia-n"><b>${esc(x.name)}</b> <span class="small muted">${esc([x.staff_id, x.dept, x.role === "employee" ? "" : "Quản lý"].filter(Boolean).join(" · "))}</span>
      <div class="small">${x.never ? "Chưa dùng lần nào" : `Lần cuối ${vnDay(x.last_at)}`} · <b class="neg">${x.days} ngày</b>${k ? ` · đang giữ tới ${vnDay(x.keep_until)}` : ""}</div></div>
    <div class="row" style="gap:6px"><button class="btn small" type="button" data-ia="hide:${x.id}">🙈 Ẩn</button><button class="btn small danger" type="button" data-ia="delete:${x.id}">🗑️ Xoá</button>${k ? "" : `<button class="btn small ghost" type="button" data-ia="keep:${x.id}">✋ Giữ</button>`}</div></div>`;
  el.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="card-h"><h2>💤 Không hoạt động từ ${esc(String(setting("INACTIVE_DAYS", 5)))} ngày · ${todo.length}</h2></div>
    ${todo.map((x) => row(x, false)).join("") || `<p class="small muted">Không còn tài khoản nào cần xử lý.</p>`}
    ${kept.length ? `<details style="margin-top:8px"><summary class="small muted">Đang giữ lại · ${kept.length}</summary>${kept.map((x) => row(x, true)).join("")}</details>` : ""}</div>`;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-ia]"); if (!b) return;
    const [act, id] = b.dataset.ia.split(":"), x = list.find((y) => String(y.id) === id); if (!x) return;
    if (act === "hide" && !(await confirmBox("Ẩn tài khoản?", `<b>${esc(x.name)}</b> không đăng nhập được nữa và ẩn khỏi danh sách. Mở lại được.`, "🙈 Ẩn"))) return;
    if (act === "delete" && !(await confirmBox("Xoá tài khoản?", `Xoá tài khoản đăng nhập của <b>${esc(x.name)}</b>. Không hoàn lại được, muốn dùng lại phải tạo mới. Báo cáo, sao và công việc cũ vẫn giữ.`, "🗑️ Xoá", true))) return;
    b.disabled = true;
    try { const r = await rpc("account_act", { p_id: Number(id), p_act: act }); toast(r.message, 3500); if (act !== "keep") loadStaff().catch(() => {}); } catch (z) { toast(errMsg(z), 5000); }
    inactiveCard(el);
  };
}
