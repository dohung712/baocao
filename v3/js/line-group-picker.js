import { esc, toast } from "../../v2/js/ui.js";

export function inviteLink(input) {
  try {
    const url = new URL(input);
    if (url.origin !== "https://line.me" || url.username || url.password) return "";
    if (!/^\/(?:R\/)?ti\/g\/[A-Za-z0-9_-]{4,128}\/?$/.test(url.pathname)) return "";
    return url.origin + url.pathname;
  } catch { return ""; }
}

export function mountLineGroupPicker(host, status, api, onLinked) {
  host.innerHTML = `<h3>Chọn nhóm quản lý LINE</h3>
    <p class="small muted">Bấm Tìm nhóm, sau đó mời bot vào nhóm từ ứng dụng LINE. Tên nhóm sẽ xuất hiện ở đây để bạn xác nhận.</p>
    <label>Link mời nhóm (tùy chọn)<input type="url" inputmode="url" autocomplete="off" data-group-invite></label>
    <p class="small muted" data-group-link-note>Link dùng để mở nhóm trong LINE. Một thành viên nhóm cần mời bot.</p>
    <div class="row"><a class="btn small" data-group-open target="_blank" rel="noopener noreferrer" hidden>Mở link LINE</a>
      <button class="btn small primary" type="button" data-group-start>Tìm nhóm</button>
      <button class="btn small" type="button" data-group-refresh hidden>Kiểm tra nhóm</button>
      <button class="btn small ghost" type="button" data-group-cancel hidden>Dừng tìm</button></div>
    <p class="small muted" role="status" data-group-message></p><div class="stack" data-group-list></div>`;
  const field = key => host.querySelector(`[data-group-${key}]`);
  const input = field("invite"), open = field("open"), start = field("start"), refresh = field("refresh");
  const cancel = field("cancel"), message = field("message"), list = field("list");
  let expires = 0, timer, working = false, groups = [];
  input.oninput = () => {
    const url = inviteLink(input.value.trim());
    if (url) open.href = url;
    else open.removeAttribute("href");
    open.hidden = !url;
    field("link-note").textContent = input.value && !url ?
      "Dùng đúng link mời nhóm LINE thường có dạng https://line.me/R/ti/g/…" :
      "Link dùng để mở nhóm trong LINE. Một thành viên nhóm cần mời bot.";
  };

  function showControls() {
    const active = expires > Date.now();
    start.hidden = active;
    refresh.hidden = cancel.hidden = !active;
    start.disabled = refresh.disabled = cancel.disabled = working;
    list.querySelectorAll("button").forEach(button => { button.disabled = working; });
  }
  function later() {
    clearTimeout(timer);
    if (!expires || !host.isConnected) return;
    const remaining = expires - Date.now();
    if (remaining <= 0) {
      expires = 0;
      groups = [];
      draw();
      showControls();
      return;
    }
    timer = setTimeout(() => {
      if (!host.isConnected) return;
      if (document.hidden || groups.length) later();
      else scan();
    }, groups.length ? remaining : Math.min(remaining, 8500));
  }
  function draw() {
    list.innerHTML = groups.map((group, i) => `<div class="row"><span class="grow"><b>${esc(group.name)}</b>
      ${Number.isSafeInteger(group.count) ? ` · ${group.count} thành viên` : ""}${groups.some(other => other.id !== group.id && other.name === group.name) ?
        ` · mã cuối ${esc(group.id.slice(-6))}` : ""}${group.current ? " · Đang liên kết" : ""}</span>
      <button type="button" class="btn small" data-pick="${i}">Xác nhận nhóm</button></div>`).join("");
    message.textContent = !expires ? "Phiên tìm nhóm đã kết thúc. Bấm Tìm nhóm để thử lại." :
      groups.length ? "Chọn đúng nhóm quản lý để liên kết." : "Đang chờ lời mời bot trong tối đa 10 phút. Nếu bot đã ở nhóm từ trước, dùng cách liên kết bằng mã bên dưới.";
  }
  async function scan(arm = false) {
    if (working || !host.isConnected) return;
    working = true;
    showControls();
    try {
      if (arm) expires = (await api("line_group_start")).expires;
      const state = await api("line_group_candidates");
      if (!host.isConnected) return;
      expires = state.expires || 0;
      groups = state.groups;
      draw();
    } catch (error) { message.textContent = error.message; }
    finally { working = false; showControls(); later(); }
  }
  start.onclick = () => scan(true);
  refresh.onclick = () => scan();
  cancel.onclick = async () => {
    if (working) return;
    working = true;
    showControls();
    try {
      await api("line_group_cancel");
      expires = 0;
      groups = [];
      clearTimeout(timer);
      list.innerHTML = "";
      message.textContent = "Đã dừng tìm nhóm.";
    } catch (error) { toast(error.message); }
    finally { working = false; showControls(); }
  };
  list.onclick = async event => {
    const target = event.target.closest("[data-pick]");
    const group = groups[target?.dataset.pick];
    if (!group || working) return;
    const effect = status.line_linked && !group.current ? " Lịch gửi và ghi nhận của nhóm trước sẽ tắt." : "";
    if (!confirm(`Liên kết nhóm “${group.name}” vào V3?${effect}`)) return;
    clearTimeout(timer);
    working = true;
    showControls();
    try {
      const result = await api("line_group_select", { group: group.id, name: group.name });
      toast("Đã liên kết nhóm " + result.group.name + ".");
      await onLinked();
    } catch (error) { message.textContent = error.message; }
    finally { working = false; showControls(); later(); }
  };
}
