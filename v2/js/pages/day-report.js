// D156 (25/12/2026, chủ quản) Nhân viên → Báo cáo ngày: mỗi NV 1 thẻ, nhìn 1 lần thấy đủ doanh thu, cam kết, dự kiến tháng, môn, việc, tìm khách, Google, sao.
// Số từ day_sum (cùng nguồn với ảnh gửi LINE) + thẻ BI tháng (loadMonth). Ai cần để ý nhất đứng trước.
import { esc, fmt, vnToday, addDays, dow, dm, shortName, initials, toast } from "../ui.js";
import { rpc, errMsg, isManager, onChange } from "../store.js";
import { minOf } from "../goal.js";
import { tiles, groups, stars, starNote, whyOf, sao, tien, RED_DAYS } from "../lib-day.js";
import { loadMonth } from "../report-image.js";

const DEPT = [["", "Cả 2"], ["TGDĐ", "TGDĐ"], ["Topzone", "Topzone"]], KL = { g: "tốt", y: "trung bình", r: "cảnh báo" };
let F = "";
const t4 = (l) => `<div class="dy-t">${l.map((t) => `<div class="${t.k}"${t.k ? ` title="${KL[t.k]}"` : ""}><span>${t.t}</span><b>${t.v}</b><small>${esc(t.s)}</small></div>`).join("")}</div>`;
const row = (i, x) => `<tr class="${i.red ? "red" : ""}"><td>${esc(i.n)}${i.red ? `<small>${i.miss} ngày chưa về${whyOf(x, i.n) ? `: ${esc(whyOf(x, i.n))}` : ""}</small>` : ""}</td><td>${fmt(i.a, 2)}/${i.t == null ? "?" : fmt(i.t, 2)}</td><td>${Math.round(Number(i.pct) || 0)}%</td><td>${starNote(i)}</td></tr>`;
function card(x, p) {
  const T = tiles(x, p, minOf(x.id)), g = groups(x), s = stars(x), rep = x.commit?.rep, left = x.jobs?.left || [], b = (h, t) => (t ? `<div class="dy-b"><h4>${h}</h4>${t}</div>` : "");
  const at = new Date(x.at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
  return `<article class="hn-card dy" data-id="${esc(x.id)}"><header><span class="hs-av" aria-hidden="true">${esc(initials(x.name))}</span><div class="hn-t"><b>${esc(x.name)}</b><small>${esc(x.dept)}, gửi lúc ${at}</small></div><button type="button" class="hn-link" data-dy="img">Ảnh</button><button type="button" class="hn-link" data-dy="full">Cả tháng</button></header>
    ${t4(T)}
    ${b(`Từ ${RED_DAYS} ngày chưa về số`, g.red.length ? `<ul class="dy-red">${g.red.map((i) => `<li><b>${esc(i.n)}</b> <em>${i.miss} ngày</em><p>${esc(whyOf(x, i.n) || "Chưa giải trình")}</p></li>`).join("")}</ul>` : "")}
    ${b("Đã làm để đạt cam kết", rep?.acts ? `<p class="dy-p">${esc(rep.acts)}</p>` : "")}
    ${b("Tìm khách", x.leads?.note ? `<p class="dy-p">${esc(x.leads.note)}</p>` : "")}
    ${b("Việc chưa xong", left.length ? `<p class="dy-p">${left.map((j) => `${esc(j.t)}${j.miss ? " (bỏ lỡ)" : ""}`).join("<br>")}</p>` : "")}
    <details class="hn-det" data-k="dy${esc(x.id)}"><summary>Đủ ${g.total} môn và sao</summary><table class="dy-tb nosort"><thead><tr><th>Môn</th><th>Đạt</th><th>%</th><th>Sao</th></tr></thead><tbody>${[...g.red.map((i) => ({ ...i, red: true })), ...g.sold, ...g.none].map((i) => row(i, x)).join("")}</tbody></table>
      ${rep?.items?.length ? `<p class="dy-p">Cam kết môn: ${rep.items.map((r) => `${esc(r.n)} ${r.pct}%`).join(", ")}</p>` : ""}
      <p class="dy-p">Thưởng ${sao(s.plus) || 0}, trừ môn ${sao(s.minus) || 0}, kỷ luật ${sao(s.pen) || 0}${(x.pen || []).length ? ` (${x.pen.map((l) => esc(l.n)).join(", ")})` : ""}.${x.media ? ` Truyền thông ${x.media.posts} lần, LINE ${x.media.line} lần.` : ""}${x.extra?.t ? ` Bán thêm: ${esc(x.extra.t)} (${fmt(x.extra.star)} sao, ${esc(x.extra.st)}).` : ""}</p></details></article>`;
}
const warn = (x, p) => tiles(x, p, minOf(x.id)).filter((t) => t.k === "r").length;

export async function render(view) {
  if (!isManager()) { view.innerHTML = `<div class="empty">Chỉ quản lý xem được.</div>`; return; }
  let day = vnToday(), rows = null, people = [], err = "", serial = 0, dead = false;
  view.innerHTML = `<div class="hn hl"><div class="hs-bar"><div class="dy-d"><button class="btn small" type="button" data-dd="-1" aria-label="Ngày trước">‹</button><input type="date" max="${day}" value="${day}" aria-label="Ngày báo cáo"><button class="btn small" type="button" data-dd="1" aria-label="Ngày sau">›</button></div>
    <div class="hs-seg" role="group" aria-label="Siêu thị">${DEPT.map(([v, t]) => `<button type="button" data-df="${v}" aria-pressed="${v === F}">${t}</button>`).join("")}</div></div><div data-k="body"></div></div>`;
  const body = view.querySelector('[data-k="body"]'), inp = view.querySelector('input[type="date"]');
  const pOf = (x) => (day.slice(0, 7) === vnToday().slice(0, 7) && people.find((q) => q.id === x.id)) || null;
  function draw() {
    if (dead) return; if (err) { body.innerHTML = `<div class="banner bad"><div>${esc(err)}</div></div>`; return; } if (!rows) { body.innerHTML = `<p class="hn-none">Đang gom báo cáo…</p>`; return; }
    const l = rows.filter((x) => !F || x.dept === F), done = l.filter((x) => x.at), miss = l.filter((x) => !x.at && !x.off), off = l.filter((x) => !x.at && x.off), n = (v) => Number(v) || 0;
    const reps = done.filter((x) => x.commit?.rep), j = l.reduce((a, x) => ({ n: a.n + n(x.jobs?.n), d: a.d + n(x.jobs?.done) }), { n: 0, d: 0 }), ck = done.reduce((a, x) => a + n(x.leads?.n), 0), hen = done.reduce((a, x) => a + n(x.leads?.hen), 0), rd = done.reduce((a, x) => a + groups(x).red.length, 0);
    const open = new Set([...body.querySelectorAll("details[open]")].map((d) => d.dataset.k));
    body.innerHTML = `<section class="hn-card">${t4([{ t: "Đã nộp", v: `${done.length}/${done.length + miss.length}`, s: off.length ? `${off.length} bạn nghỉ` : "", k: miss.length ? "" : done.length ? "g" : "" }, { t: "Doanh thu tự báo", v: tien(done.reduce((a, x) => a + n(x.rev), 0)), s: "số tạm, chờ BI", k: "" },
        { t: "Cam kết trung bình", v: reps.length ? `${Math.round(reps.reduce((a, x) => a + n(x.commit.rep.pct), 0) / reps.length)}%` : "—", s: `${reps.length} bạn đã chấm`, k: "" }, { t: "Lượt môn đỏ", v: String(rd), s: `từ ${RED_DAYS} ngày chưa về`, k: rd ? "r" : "" },
        { t: "Việc đã xong", v: `${j.d}/${j.n}`, s: j.n > j.d ? `còn ${j.n - j.d}` : "", k: "" }, { t: "Khách đã liên hệ", v: String(ck), s: `${hen} khách hẹn`, k: "" }])}
        ${miss.length ? `<p class="dy-m"><b>Chưa nộp:</b> ${miss.map((x) => esc(shortName(x.name))).join(", ")}</p>` : ""}</section>
      ${done.length ? `<div class="dy-g">${done.map((x) => ({ x, p: pOf(x) })).sort((a, b) => warn(b.x, b.p) - warn(a.x, a.p) || n(a.x.commit?.rep?.pct) - n(b.x.commit?.rep?.pct)).map(({ x, p }) => card(x, p)).join("")}</div><p class="hn-note">Bạn có nhiều ô đỏ nhất đứng trước. Dự kiến tháng lấy theo thẻ BI mới nhất.</p>` : `<section class="hn-card"><p class="hn-none">${dow(day)} ${dm(day)} chưa có ai nộp báo cáo.</p></section>`}`;
    body.querySelectorAll("details").forEach((d) => { d.open = open.has(d.dataset.k); });
  }
  async function load(quiet = false) {
    const t = ++serial; if (!quiet) { rows = null; err = ""; draw(); }
    const [r, p] = await Promise.allSettled([rpc("day_sum", { p_date: day }), people.length ? people : loadMonth()]); if (dead || t !== serial) return;
    if (p.status === "fulfilled") people = p.value; if (r.status === "fulfilled") { rows = r.value || []; err = ""; } else if (!quiet) err = errMsg(r.reason); draw();
  }
  const go = (d) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > vnToday()) { inp.value = day; return; } day = d; inp.value = d; load(); };
  inp.onchange = () => go(inp.value);
  const click = async (e) => {
    const d = e.target.closest("[data-dd]"); if (d) return go(addDays(day, Number(d.dataset.dd)));
    const f = e.target.closest("[data-df]"); if (f) { F = f.dataset.df; view.querySelectorAll("[data-df]").forEach((b) => b.setAttribute("aria-pressed", String(b === f))); return draw(); }
    const b = e.target.closest("[data-dy]"); if (!b) return; const id = b.closest("[data-id]").dataset.id;
    if (b.dataset.dy === "full") return (await import("../staff-full.js")).openStaffFull(id);
    b.disabled = true; try { const m = await import("../report-image.js"); await m.shareOrDownload(await m.dayImage(id, day, { x: rows.find((x) => x.id === id), people }), m.dayImageName(id, day)); } catch (x) { toast(errMsg(x), 4500); } b.disabled = false;
  };
  const root = view.firstElementChild; root.addEventListener("click", click); load();
  let tm; const off = onChange((w) => { if (["results", "wake", "contest"].includes(w) && day === vnToday()) { clearTimeout(tm); tm = setTimeout(() => load(true), 1500); } });
  return () => { dead = true; clearTimeout(tm); off(); };
}
