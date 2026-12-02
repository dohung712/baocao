import { addDays, dmy, esc, vnToday } from "../../../v2/js/ui.js";
import { errMsg, isManager, sb, visibleStaff } from "../../../v2/js/store.js";
import { STATE, xState, whenTxt } from "../../../v2/js/jobs-common.js";

const STATES = ["done", "late", "over", "missed", "soon", "todo", "moved", "excused"];
const GROUPS = { task: "Công việc", staff: "Nhân viên" };
const PERIODS = [[1, "Hôm nay"], [7, "7 ngày"], [30, "30 ngày"]];
const SORT = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

async function fetchAssignments(from, to, staffIds) {
  const jobs = [];
  const start = new Date(from + "T00:00:00+07:00").toISOString();
  const end = new Date(addDays(to, 1) + "T00:00:00+07:00").toISOString();
  for (let offset = 0; offset < 5000; offset += 500) {
    const { data, error } = await sb.from("jobs")
      .select("id,type_id,staff_id,title,due_at,status,done_at,late_min,note,excused")
      .in("staff_id", staffIds).gte("due_at", start).lt("due_at", end)
      .order("id").range(offset, offset + 499);
    if (error) throw error;
    jobs.push(...data);
    if (data.length < 500) return { jobs, limited: false };
  }
  return { jobs, limited: true };
}

function stats(rows) {
  const counts = Object.fromEntries(STATES.map(state => [state, 0]));
  for (const { state } of rows) counts[state]++;
  const required = rows.length - counts.moved - counts.excused;
  return { ...counts, required, open: counts.soon + counts.todo, completed: counts.done + counts.late,
    rate: required ? Math.round(100 * counts.done / required) : null };
}

function metrics(rows) {
  const s = stats(rows);
  const items = [
    ["Lượt cần làm", s.required], ["Đã nộp", s.completed],
    ["Đúng hạn", s.rate === null ? "—" : s.rate + "%"],
    ["Quá hạn / bỏ lỡ", s.over + s.missed],
  ];
  return items.map(([label, value]) => `<div class="card v3-metric"><span>${label}</span><strong>${value}</strong></div>`).join("");
}

function groupRows(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const key = field === "staff" ? row.staffId : JSON.stringify([row.typeId, row.title]);
    const label = field === "staff" ? row.staffName : row.title;
    if (!groups.has(key)) groups.set(key, { label, sub: field === "staff" ? row.dept : "", rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].map(group => ({ ...group, ...stats(group.rows) }))
    .sort((a, b) => b.over + b.missed - a.over - a.missed || SORT.compare(a.label, b.label));
}

function table(head, body, label) {
  return `<div class="tbl-wrap v3-table" tabindex="0" role="region" aria-label="${esc(label)}"><table class="nosort">
    <thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function detailTable(rows) {
  return table(["Công việc", "Nhân viên", "Hạn", "Nộp lúc", "Trạng thái"],
    [...rows].sort((a, b) => a.due.localeCompare(b.due)).map(r => `<tr><td>${esc(r.title)}</td><td>${esc(r.staffName)}</td>
      <td>${esc(whenTxt(r.due))}</td><td>${r.doneAt ? esc(whenTxt(r.doneAt)) : "—"}</td>
      <td><span class="pill ${STATE[r.state][2]}">${STATE[r.state][1]}</span></td></tr>`).join(""), "Từng lượt giao việc");
}

export function render(view) {
  if (!isManager()) return;
  const staff = new Map(visibleStaff().map(person => [String(person.id), person]));
  const departments = [...new Set([...staff.values()].map(s => s.dept).filter(Boolean))].sort(SORT.compare);
  view.innerHTML = `<div id="v3Performance">
    <div class="v3-masthead"><div><h1>Hiệu quả công việc</h1><p>Theo dõi đúng hạn, nộp trễ và việc cần xử lý.</p></div>
      <div class="v3-actions"><button type="button" class="btn" data-page="jobs">Mở trang giao việc</button></div></div>
    <section class="card"><div class="v3-periods" role="group" aria-label="Khoảng thời gian">${PERIODS.map(([days, label]) =>
      `<button type="button" class="btn" data-period="${days}" aria-pressed="${days === 7}">${label}</button>`).join("")}</div>
      <div class="v3-filters"><label>Bộ phận<select name="dept"><option value="">Tất cả</option>${departments.map(dept => `<option>${esc(dept)}</option>`).join("")}</select></label>
        <label>Xem theo<select name="group"><option value="task">Công việc</option><option value="staff">Nhân viên</option></select></label>
        <label>Tìm nhanh<input type="search" name="search" placeholder="Tên việc hoặc nhân viên"></label></div></section>
    <p data-status class="small muted" role="status"></p><div data-metrics class="v3-metrics"></div>
    <section class="card" data-groups></section><section class="card" data-details hidden></section></div>`;

  const root = view.querySelector("#v3Performance");
  const find = selector => root.querySelector(selector);
  const status = find("[data-status]"), groupPanel = find("[data-groups]"), details = find("[data-details]");
  let rows = [], groups = [], loading = true, limited = false, error = false, period = 7, request = 0, rangeLabel = "";
  const searchKey = s => s.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

  function draw() {
    const field = find('[name="group"]').value, dept = find('[name="dept"]').value;
    const term = searchKey(find('[name="search"]').value.trim());
    details.hidden = true;
    groupPanel.hidden = loading || error;
    status.textContent = loading ? "Đang tải công việc…" : error ? "Không tải được công việc. Chọn lại khoảng thời gian để thử lại." :
      rangeLabel + (limited ? " · Chỉ hiện 5.000 lượt đầu. Chọn khoảng ngắn hơn để xem đủ." : "");
    const filtered = rows.filter(r => (!dept || r.dept === dept) && searchKey(r.title + " " + r.staffName).includes(term));
    find("[data-metrics]").innerHTML = loading || error ? "" : metrics(filtered);
    if (loading || error) return;
    groups = groupRows(filtered, field);
    groupPanel.innerHTML = `<h2>Theo ${GROUPS[field].toLowerCase()}</h2>
      <p class="small muted">Tỷ lệ đúng hạn tính trên lượt cần làm, trừ lượt được miễn hoặc dời lịch. Chọn một dòng để xem từng lượt.</p>` +
      (groups.length ? table([GROUPS[field], "Cần làm", "Đúng hạn", "Nộp trễ", "Chưa nộp", "Quá hạn", "Bỏ lỡ", "Miễn / dời"],
        groups.map((g, i) => `<tr><th scope="row"><button type="button" class="v3-row-button" data-group="${i}">${esc(g.label)}</button>${g.sub ? `<small>${esc(g.sub)}</small>` : ""}</th>
          <td>${g.required}</td><td>${g.done}${g.rate === null ? "" : ` · ${g.rate}%`}</td><td>${g.late}</td>
          <td>${g.open}</td><td>${g.over}</td><td>${g.missed}</td><td>${g.excused + g.moved}</td></tr>`).join(""), "Tổng hợp hiệu quả") :
        '<p class="empty">Không có công việc phù hợp.</p>');
  }

  async function load(days) {
    period = days;
    const token = ++request;
    const to = vnToday(), from = addDays(to, 1 - period);
    rangeLabel = from === to ? dmy(to) : dmy(from) + " – " + dmy(to);
    loading = true;
    error = false;
    rows = [];
    for (const button of root.querySelectorAll("[data-period]")) button.setAttribute("aria-pressed", String(Number(button.dataset.period) === period));
    draw();
    try {
      const result = staff.size ? await fetchAssignments(from, to, [...staff.keys()]) : { jobs: [], limited: false };
      if (token !== request || !root.isConnected) return;
      const now = Date.now();
      limited = result.limited;
      rows = result.jobs.filter(job => staff.has(String(job.staff_id))).map(job => {
        const person = staff.get(String(job.staff_id));
        return { title: job.title || "Công việc", typeId: job.type_id, staffId: String(job.staff_id),
          staffName: person.name, dept: person.dept, due: job.due_at, doneAt: job.done_at, state: xState(job, now) };
      });
    } catch (e) {
      if (token !== request || !root.isConnected) return;
      error = true;
      status.title = errMsg(e);
    }
    loading = false;
    draw();
  }

  root.addEventListener("change", draw);
  find('[name="search"]').addEventListener("input", draw);
  root.addEventListener("click", event => {
    const periodButton = event.target.closest("[data-period]");
    if (periodButton) return load(Number(periodButton.dataset.period));
    const group = groups[event.target.closest("[data-group]")?.dataset.group];
    if (!group) return;
    details.hidden = false;
    details.innerHTML = `<h2 tabindex="-1">${esc(group.label)} · ${group.rows.length} lượt</h2>${detailTable(group.rows)}`;
    details.querySelector("h2").focus();
  });
  load(period);
  return () => { request++; };
}
