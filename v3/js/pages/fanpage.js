import { addDays, copyText, dmy, esc, toast, vnToday } from "../../../v2/js/ui.js";
import { errMsg, isManager, sb, S, visibleStaff } from "../../../v2/js/store.js";
import { vnAt } from "../../../v2/js/jobs-common.js";
import { FANPAGE_PREFIX, hasEvidence, shareSummary } from "../share-summary.mjs";
import { mountIntegrations } from "../integrations.js";

const PAGE_SIZE = 500;
const MAX_ROWS = 5000;
const TOOLS = [
  { id: "studio", label: "TopZone Content Studio", host: "script.google.com", path: /^\/macros\/s\/[\w-]+\/exec\/?$/ },
  { id: "tracker", label: "Bảng theo dõi nội dung", host: "docs.google.com", path: /^\/spreadsheets\/d\/[\w-]+(?:\/.*)?$/ },
];

function parseLink(value, allowed) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port && allowed(url)) return url.href;
  } catch { /* Không dùng link không hợp lệ. */ }
  return "";
}

const facebook = value => parseLink(value, url => /(^|\.)facebook\.com$|^fb\.watch$|^fb\.me$/i.test(url.hostname));
const toolUrl = (value, tool) => parseLink(value, url => url.hostname === tool.host && tool.path.test(url.pathname));
const localStart = day => new Date(day + "T00:00:00+07:00").toISOString();
const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "") && Number.isFinite(Date.parse(value));
const link = (url, name, cls = "btn small") =>
  `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;
const table = (headers, rows, name) => `<div class="tbl-wrap v3-table" tabindex="0" role="region" aria-label="${name}">
  <table class="nosort"><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(cells =>
    `<tr>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

async function readJobs(day, ids) {
  const rows = [];
  if (!ids.length) return { rows, limited: false };
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await sb.from("jobs")
      .select("id,staff_id,title,detail,due_at,status,done_at,late_min,note,photos,excused")
      .in("staff_id", ids).ilike("title", FANPAGE_PREFIX + "%")
      .gte("due_at", localStart(day)).lt("due_at", localStart(addDays(day, 1)))
      .order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE_SIZE) return { rows, limited: false };
  }
  return { rows, limited: true };
}

function reportText(day, summary, name) {
  return [`FANPAGE 351 · ${dmy(day)}`,
    `${summary.posts.length} bài · ${summary.completed}/${summary.assigned} lượt có ảnh · ${summary.late} lượt nộp trễ`,
    `Nhóm tự khai: ${summary.known ? summary.totalGroups : "chưa có"}`, "",
    ...summary.posts.map(p => `${vnAt(p.due).hm} · ${p.title} · ${p.done}/${p.assigned} lượt có ảnh · ${p.overdue} quá hạn`), "",
    ...summary.people.map(p => `${name(p.id)} · ${p.done}/${p.n} lượt có ảnh${p.late ? ` · ${p.late} trễ` : ""}`),
  ].join("\n");
}

function evidenceLinks(job) {
  const ids = [...new Set((Array.isArray(job.photos) ? job.photos : []).map(photo => photo?.id)
    .filter(id => typeof id === "string" && /^[\w-]{8,}$/.test(id)))];
  return ids.map((id, i) => link("https://drive.google.com/open?id=" + encodeURIComponent(id), `Ảnh ${i + 1}`, "linkish")).join(" · ") || "—";
}

function status(job) {
  if (hasEvidence(job)) return Number(job.late_min) > 0 ? "Nộp trễ" : "Đã nộp ảnh";
  if (job.status === "done") return "Thiếu ảnh";
  return Date.parse(job.due_at) < Date.now() ? "Quá hạn" : "Chưa nộp";
}

function contentTools(root) {
  const key = "v3-fanpage-tools:" + S.me.email;
  let current = {};
  try { current = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch { /* Giá trị cũ không hợp lệ. */ }
  const renderLinks = () => {
    root.querySelector("[data-content-links]").innerHTML = link("https://business.facebook.com/latest/content_calendar", "Lịch Meta Business Suite") +
      TOOLS.map(tool => {
        const url = toolUrl(current[tool.id], tool);
        return url ? link(url, tool.label) : "";
      }).join("");
  };
  for (const tool of TOOLS) root.querySelector(`[name="${tool.id}"]`).value = toolUrl(current[tool.id], tool);
  root.querySelector("[data-content-form]").onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    const next = {};
    for (const tool of TOOLS) {
      const raw = String(form.get(tool.id) || "").trim();
      const url = toolUrl(raw, tool);
      if (raw && !url) return toast("Kiểm tra lại link " + tool.label + ".");
      if (url) next[tool.id] = url;
    }
    try {
      localStorage.setItem(key, JSON.stringify(next));
      current = next;
      renderLinks();
      toast("Đã lưu lối mở công cụ nội dung.");
    } catch (error) { toast(errMsg(error)); }
  };
  renderLinks();
}

export function render(view, params = {}, { go }) {
  if (!isManager()) return;
  const staff = new Map(visibleStaff().map(person => [String(person.id), person]));
  const ids = [...staff.keys()], scoped = new Set(ids);
  const name = id => staff.get(String(id))?.name || String(id);
  let day = isDay(params.day) ? params.day : vnToday();
  let request = 0, summary = null;
  view.innerHTML = `<div id="v3Fanpage">
    <div class="v3-masthead"><div><h1>Quản lý Fanpage</h1><p>Soạn nội dung, giao chia sẻ và theo dõi ảnh minh chứng.</p></div>
      <div class="v3-actions"><button type="button" class="btn" data-fanpage-tab="overview" aria-pressed="true">Theo dõi &amp; giao việc</button>
      <button type="button" class="btn" data-fanpage-tab="integrations" aria-pressed="false">AI &amp; LINE</button></div></div>
    <div data-fanpage-panel="overview">
      <section class="card v3-fanpage-card"><h2>Nội dung và lịch đăng</h2><p class="small muted">Soạn, duyệt hoặc đối chiếu lịch đăng trong công cụ đang dùng.</p>
        <div class="v3-actions" data-content-links></div><details class="v3-content-settings"><summary>Thêm lối mở Studio và bảng theo dõi</summary>
        <form class="stack" data-content-form>${TOOLS.map(tool => `<label>${tool.label}<input type="url" name="${tool.id}"></label>`).join("")}
          <p class="small muted">Liên kết được lưu cho tài khoản này trên trình duyệt.</p><button type="submit" class="btn">Lưu liên kết</button></form></details>
      </section>
      <section class="card v3-fanpage-card"><h2>Giao việc chia sẻ</h2><form data-assign-fanpage class="v3-fanpage-form">
        <label>Tên bài<input name="title" maxlength="125" required></label>
        <label>Link bài Facebook<input name="url" type="url" required></label>
        <label>Ngày hạn<input name="due" type="date" min="${vnToday()}" value="${day >= vnToday() ? day : vnToday()}" required></label>
        <label>Giờ hạn<input name="hm" type="time" value="18:00" required></label>
        <button type="submit" class="btn primary">Soạn giao việc</button></form></section>
    </div>
    <section class="card v3-fanpage-card row v3-toolbar" aria-label="Chọn ngày theo dõi"><label>Ngày theo dõi<input data-fanpage-day type="date" value="${esc(day)}"></label>
      <button type="button" class="btn" data-fanpage-reload>Làm mới</button>
      <button type="button" class="btn" data-fanpage-copy disabled>Sao chép tổng kết</button></section>
    <div data-fanpage-panel="report"><p role="status" class="small muted" data-fanpage-status></p><div data-fanpage-results></div>
      <section class="card v3-fanpage-card" data-fanpage-detail hidden></section></div>
    <section class="card v3-fanpage-card" data-fanpage-panel="integrations" hidden><h2>AI &amp; LINE</h2><div id="superIntegrations"></div></section>
  </div>`;
  const root = view.querySelector("#v3Fanpage");
  const find = selector => root.querySelector(selector);
  const detail = find("[data-fanpage-detail]"), results = find("[data-fanpage-results]");
  const message = find("[data-fanpage-status]"), copy = find("[data-fanpage-copy]");
  contentTools(root);

  function usePanel(panel) {
    for (const button of root.querySelectorAll("[data-fanpage-tab]")) button.setAttribute("aria-pressed", String(button.dataset.fanpageTab === panel));
    find('[data-fanpage-panel="overview"]').hidden = panel !== "overview";
    find('[data-fanpage-panel="report"]').hidden = panel !== "overview";
    find('[data-fanpage-panel="integrations"]').hidden = panel !== "integrations";
    copy.hidden = panel !== "overview";
  }

  function showPost(post) {
    const source = post.assignments.map(job => facebook(String(job.detail || "").match(/^Chia sẻ bài:\s*(\S+)/mi)?.[1])).find(Boolean);
    detail.hidden = false;
    detail.innerHTML = `<div class="card-h"><h2 tabindex="-1">${esc(post.title)}</h2>${source ? link(source, "Mở bài Facebook") : ""}</div>` +
      table(["Nhân viên", "Trạng thái", "Nộp lúc", "Minh chứng"], post.assignments.map(job => [
        esc(name(job.staff_id)), status(job), job.done_at ? esc(vnAt(job.done_at).hm) : "—", evidenceLinks(job),
      ]), "Minh chứng theo bài");
    detail.querySelector("h2").focus();
  }

  async function load() {
    const token = ++request;
    summary = null;
    detail.hidden = true;
    copy.disabled = true;
    results.innerHTML = "";
    message.textContent = "Đang tải lượt giao…";
    // Dùng phần tử mới khi đổi ngày để yêu cầu AI cũ không ghi đè ngày mới.
    const integration = find("#superIntegrations");
    const fresh = integration.cloneNode(false);
    integration.replaceWith(fresh);
    mountIntegrations(fresh, day, name, scoped);
    try {
      const { rows, limited } = await readJobs(day, ids);
      if (token !== request || !root.isConnected) return;
      summary = shareSummary(rows.filter(row => scoped.has(String(row.staff_id))));
      copy.disabled = limited || !summary.posts.length;
      message.textContent = limited ? "Đang hiển thị 5.000 lượt đầu. Tổng kết ngày có thể chưa đầy đủ." : "";
      const s = summary, metrics = [["Bài được giao", s.posts.length], ["Lượt có ảnh", `${s.completed}/${s.assigned}`],
        ["Nhóm tự khai", s.known ? s.totalGroups : "—"], ["Lượt nộp trễ", s.late]];
      results.innerHTML = `<div class="v3-metrics">${metrics.map(([label, value]) => `<div class="card v3-metric"><span>${label}</span><strong>${value}</strong></div>`).join("")}</div>
        <section class="card v3-fanpage-card"><h2>Theo bài chia sẻ</h2>${s.posts.length ? table(
          ["Bài", "Hạn", "Có ảnh", "Nhóm tự khai", "Trễ", "Quá hạn"],
          s.posts.map((post, i) => [`<button type="button" class="v3-row-button" data-post="${i}">${esc(post.title)}</button>`,
            esc(vnAt(post.due).hm), `${post.done}/${post.assigned}`, post.known ? post.groups : "—", post.late, post.overdue]), "Bài Fanpage") :
          '<p class="empty">Chưa có việc Fanpage đến hạn ngày này.</p>'}</section>
        ${s.people.length ? `<section class="card v3-fanpage-card"><h2>Theo nhân viên</h2>
          <p class="small muted">Số nhóm lấy từ nội dung nhân viên tự khai khi nộp ảnh.</p>${table(
          ["Nhân viên", "Có ảnh", "Nhóm tự khai", "Trễ"], s.people.map(person => [
            esc(name(person.id)), `${person.done}/${person.n}`, person.known ? person.groups : "—", person.late,
          ]), "Kết quả theo nhân viên")}</section>` : ""}`;
    } catch {
      if (token === request && root.isConnected) message.textContent = "Không tải được lượt giao. Bấm Làm mới để thử lại.";
    }
  }

  find("[data-assign-fanpage]").onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    const title = String(form.get("title") || "").trim(), url = facebook(form.get("url"));
    const due = form.get("due"), hm = String(form.get("hm"));
    if (!title || !url) return toast("Nhập tên bài và đường dẫn Facebook HTTPS hợp lệ.");
    if (!isDay(due) || !/^\d{2}:\d{2}$/.test(hm) || Date.parse(`${due}T${hm}:00+07:00`) <= Date.now()) return toast("Hạn giao việc phải ở tương lai.");
    try {
      sessionStorage.setItem("jobs-prefill", JSON.stringify({ title: FANPAGE_PREFIX + " " + title,
        detail: "Chia sẻ bài: " + url + "\nNộp ảnh chụp màn hình. Nếu biết số nhóm đã chia sẻ, ghi một dòng “Số nhóm: 5” với số thực tế.",
        deadline: due + "T" + hm }));
      localStorage.setItem("thidua-v2-jobs", "assign");
      go("jobs");
    } catch (error) { toast(errMsg(error)); }
  };
  find("[data-fanpage-day]").onchange = event => {
    if (isDay(event.target.value)) { day = event.target.value; load(); }
  };
  find("[data-fanpage-reload]").onclick = load;
  copy.onclick = async () => {
    if (!summary || copy.disabled) return;
    try { toast(await copyText(reportText(day, summary, name)) ? "Đã sao chép tổng kết" : "Không sao chép được."); }
    catch (error) { toast(errMsg(error)); }
  };
  root.addEventListener("click", event => {
    const tab = event.target.closest("[data-fanpage-tab]");
    if (tab) return usePanel(tab.dataset.fanpageTab);
    const post = summary?.posts[event.target.closest("[data-post]")?.dataset.post];
    if (post) showPost(post);
  });
  usePanel(params.panel === "integrations" ? "integrations" : "overview");
  load();
  return () => { request++; };
}
