import { esc, toast } from "../../v2/js/ui.js";

const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
const dayLabel = day => String(day || "").split("-").reverse().join("/");

export function mountLineDigest(host, status, api) {
  host.innerHTML = `<h3>Tóm tắt trao đổi LINE</h3>
    <p class="small muted">Chỉ đọc tin văn bản mới từ nhóm quản lý đã liên kết. Tin được dọn định kỳ sau 35 ngày. Bản tóm tắt trích ý trong V3 và không gửi nội dung sang Gemini.</p>
    ${status.line_linked ? `<div class="row"><strong data-digest-state></strong><button type="button" class="btn" data-digest-toggle></button></div>
      <form data-digest-form class="v3-filters" hidden>
        <label><span id="v3DigestPeriod">Khoảng thời gian</span><select name="period" aria-labelledby="v3DigestPeriod"><option value="week">7 ngày gần nhất</option><option value="month">30 ngày gần nhất</option></select></label>
        <label><span id="v3DigestScope">Phạm vi</span><select name="scope" aria-labelledby="v3DigestScope"><option value="all">Cả nhóm</option><option value="person">Một người gửi</option></select></label>
        <label data-person-field hidden><span id="v3DigestAuthor">Tài khoản LINE</span><select name="author" aria-labelledby="v3DigestAuthor" disabled></select></label>
        <button type="submit" class="btn primary">Tạo tóm tắt</button>
      </form><p data-digest-message class="small muted" role="status"></p><div data-digest-output></div>` :
      '<p class="small muted">Liên kết đúng nhóm quản lý để sử dụng.</p>'}`;
  if (!status.line_linked) return;
  const find = selector => host.querySelector(selector);
  const button = find("[data-digest-toggle]"), form = find("[data-digest-form]");
  const people = find('[name="author"]'), personField = find("[data-person-field]");
  const message = find("[data-digest-message]"), output = find("[data-digest-output]");
  let enabled = status.line_digest_enabled, started = status.line_digest_started;
  let peopleRequest = 0, digestRequest = 0;
  const period = () => find('[name="period"]').value;
  const byPerson = () => find('[name="scope"]').value === "person";

  function drawState() {
    find("[data-digest-state]").textContent = enabled ? "Đang ghi nhận" : "Đã tắt ghi nhận";
    button.textContent = enabled ? "Tắt ghi nhận" : "Bật ghi nhận";
    form.hidden = !started;
    message.textContent = started ? "Bắt đầu ghi nhận " + dateTime.format(new Date(started)) : "";
  }

  button.onclick = async () => {
    if (!enabled && !confirm("Bật lưu tin văn bản mới của nhóm quản lý vào V3 trong 35 ngày? Hãy thông báo cho thành viên nhóm trước khi bật.")) return;
    button.disabled = true;
    try {
      const result = await api("line_digest_toggle", { enabled: !enabled });
      enabled = result.enabled;
      started = result.started;
      drawState();
      toast(enabled ? "Đã bật ghi nhận LINE." : "Đã tắt ghi nhận LINE.");
    } catch (error) { toast(error.message); } finally { button.disabled = false; }
  };

  async function updatePeople() {
    const token = ++peopleRequest;
    digestRequest++;
    output.innerHTML = "";
    personField.hidden = !byPerson();
    people.disabled = true;
    if (!byPerson()) { message.textContent = ""; return; }
    people.innerHTML = '<option value="">Đang tìm người gửi…</option>';
    try {
      const data = await api("line_digest_people", { period: period() });
      if (token !== peopleRequest || !host.isConnected) return;
      people.innerHTML = '<option value="">Chọn người gửi</option>' + data.people.map(person =>
        `<option value="${esc(person.id)}">${esc(person.name)} · ${esc(String(person.messages))} tin</option>`).join("");
      people.disabled = !data.people.length;
      message.textContent = data.people.length ? (data.limited ? "Hiện 50 người gửi có nhiều tin nhất trong kỳ." : "") : "Chưa có người gửi xác định được trong kỳ.";
    } catch (error) { if (token === peopleRequest) message.textContent = error.message; }
  }

  form.addEventListener("change", event => {
    if (event.target.name !== "author") updatePeople();
    else { digestRequest++; output.innerHTML = ""; }
  });
  form.onsubmit = async event => {
    event.preventDefault();
    const author = byPerson() ? people.value : "";
    if (byPerson() && !author) { message.textContent = "Chọn tài khoản LINE trước."; return; }
    const token = ++digestRequest;
    const label = author ? people.selectedOptions[0].textContent : "Cả nhóm";
    message.textContent = "Đang tạo tóm tắt…";
    output.innerHTML = "";
    try {
      const digest = await api("line_digest", { period: period(), author: author || null });
      if (token !== digestRequest || !host.isConnected) return;
      message.textContent = "";
      output.innerHTML = `<h3>${esc(label)} · ${dayLabel(digest.from)} đến ${dayLabel(digest.to)}</h3>
        <p class="small muted">${digest.total} tin đã ghi nhận · ${digest.active_days} ngày có trao đổi · ${digest.authors} người gửi xác định được.</p>
        ${digest.startAt ? `<p class="small muted">Có thể xem dữ liệu từ ${dateTime.format(new Date(digest.startAt))} trong kỳ.</p>` : ""}
        ${digest.sampled < digest.total ? `<p class="small muted">Các ý dưới đây trích từ ${digest.sampled} tin gần nhất theo từng ngày.</p>` : ""}
        ${digest.sections.map(section => `<section><h4>${esc(section.title)}</h4><ul>${section.items.map(item =>
          `<li><small>${esc(dayLabel(item.day))}</small> · ${esc(item.text)}</li>`).join("")}</ul></section>`).join("") ||
          '<p class="small muted">Chưa có tin đủ nội dung để tóm tắt trong kỳ.</p>'}`;
    } catch (error) { if (token === digestRequest) message.textContent = error.message; }
  };
  drawState();
}
