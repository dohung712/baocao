import { esc, toast, confirmBox } from "../../../v2/js/ui.js";
import { S, isManager, rpc, errMsg } from "../../../v2/js/store.js";

const STATUS = { visible: "Đang hiện", hidden: "Đã ẩn", archived: "Đã gỡ" };
const BUTTONS = { visible: "Phục hồi", hidden: "Ẩn", archived: "Gỡ khỏi V3" };
const FORMAT_DATE = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});
const date = value => FORMAT_DATE.format(new Date(value));

export function render(view, _params, { go, toolEntries, refreshTools }) {
  const manager = isManager();
  const canEdit = S.me?.role === "owner" && !S.me?.viewAs;
  view.innerHTML = `<div id="v3Tools">
    <div class="v3-masthead"><div><h1>${manager ? "Quản lý công cụ" : "Công cụ"} </h1><p>${manager ?
      "Xem lại công cụ ít dùng và quản lý danh mục V3." : "Mở công cụ hỗ trợ theo nhóm."}</p></div></div>
    ${manager ? `<div class="card v3-tool-filters" role="group" aria-label="Lọc công cụ">
      <button class="btn" type="button" data-filter="visible" aria-pressed="true">Đang hiện</button>
      <button class="btn" type="button" data-filter="review" aria-pressed="false">Cần xem lại <span data-review-count></span></button>
      <button class="btn" type="button" data-filter="hidden" aria-pressed="false">Đã ẩn</button>
      <button class="btn" type="button" data-filter="archived" aria-pressed="false">Đã gỡ</button></div>
      <p class="small muted">Công cụ đang hiện được đánh dấu sau 7 ngày không có lượt mở trong V3. ${canEdit ?
        "Ẩn sẽ bỏ khỏi danh mục và tìm kiếm. Gỡ sẽ tắt truy cập từ V3. Có thể phục hồi cả hai và giữ lại dữ liệu." :
        "Chủ quản có thể ẩn, gỡ và phục hồi công cụ cho cả V3."}</p>` : ""}
    <p class="small muted" role="status" data-tool-message></p><div data-tool-list></div></div>`;
  const root = view.querySelector("#v3Tools");
  const list = root.querySelector("[data-tool-list]"), message = root.querySelector("[data-tool-message]");
  const command = (id, state) => `<button class="btn small" type="button" data-tool="${id}" data-state="${state}">${BUTTONS[state]}</button>`;
  let filter = "visible", busy = false, available = false;

  function draw() {
    if (!root.isConnected) return;
    const entries = toolEntries();
    const count = root.querySelector("[data-review-count]");
    if (count) count.textContent = String(entries.filter(tool => tool.needs_review).length);
    for (const button of root.querySelectorAll("[data-filter]")) button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    const groups = new Map();
    for (const tool of entries) {
      const state = tool.state || "visible";
      if (filter === "review" ? !tool.needs_review : state !== filter) continue;
      if (!groups.has(tool.group)) groups.set(tool.group, []);
      groups.get(tool.group).push({ ...tool, state });
    }
    list.innerHTML = [...groups.entries()].map(([group, tools]) => `<section class="card v3-tool-group"><h2>${esc(group)}</h2>
      ${tools.map(tool => `<div class="v3-tool-row"><div><strong>${tool.icon} ${esc(tool.label)}</strong>${manager ?
        `<small>${esc(STATUS[tool.state])}${tool.needs_review ? " · Cần xem lại" : ""}</small>
        <small>${tool.last_opened_at ? "Mở gần nhất " + date(tool.last_opened_at) :
          tool.review_since ? "Chưa ghi nhận lượt mở · theo dõi từ " + date(tool.review_since) : "Chưa có dữ liệu sử dụng"}</small>` : ""}
      </div><div class="v3-actions">
        ${tool.state !== "archived" ? `<button class="btn small primary" type="button" data-open-tool="${tool.id}">Mở <span class="sr-only">${esc(tool.label)}</span></button>` : ""}
        ${canEdit && available && tool.review_since ? (tool.state === "visible" ?
          command(tool.id, "hidden") + command(tool.id, "archived") : command(tool.id, "visible")) : ""}
      </div></div>`).join("")}</section>`).join("") || '<p class="empty">Không có công cụ trong mục này.</p>';
  }

  root.addEventListener("click", async event => {
    const filterButton = event.target.closest("[data-filter]");
    if (filterButton) { filter = filterButton.dataset.filter; draw(); return; }
    const opener = event.target.closest("[data-open-tool]");
    if (opener) return go(opener.dataset.openTool);
    const button = event.target.closest("[data-state]");
    if (!button || busy || !canEdit || !available) return;
    const tool = toolEntries().find(entry => entry.id === button.dataset.tool);
    const state = button.dataset.state;
    if (!tool) return;
    busy = true;
    try {
      if (state === "archived" && !await confirmBox(`Gỡ “${tool.label}” khỏi V3?`, "Bạn có thể phục hồi trong mục Đã gỡ.", "Gỡ khỏi V3")) return;
      if (!await rpc("v3_tool_set", { p_tool: tool.id, p_state: state })) throw new Error("Không cập nhật được công cụ.");
      message.textContent = "Đã cập nhật " + tool.label + ".";
      await refreshTools();
      draw();
    } catch (error) { toast(errMsg(error)); } finally { busy = false; }
  });

  message.textContent = manager ? "Đang tải tình trạng sử dụng…" : "";
  draw();
  refreshTools().then(() => {
    available = true;
    message.textContent = "";
    draw();
  }).catch(() => {
    if (manager) message.textContent = "Chưa tải được tình trạng sử dụng. Mở lại tab để thử lại.";
  });
}
