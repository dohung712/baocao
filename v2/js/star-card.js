// D159 ⭐ Thẻ sao ở trang chủ nhân viên + phần dùng chung với trang Sao & luật
import { esc, fmt, vnToday, dm, modal } from "./ui.js";
import { rpc, setting, S, staffById } from "./store.js";
import { GROUPS, gName, rules, starCfg, starOn, starTrial } from "./star-lib.js";

export const autoCfg = () => starCfg(setting("STAR_AUTO", null));
export const autoOn = () => starOn(autoCfg(), vnToday());
export const autoSoon = () => { const c = autoCfg(), t = vnToday(); return starOn(c, t) || starTrial(c, t); };
export const amtHtml = (b, p) => (!Number(b) && !Number(p) ? `<span class="st-0">không cộng, không trừ</span>` : `<b class="st-p">+${fmt(b)}</b>${Number(p) ? `<b class="st-m">−${fmt(p)}</b>` : `<span class="st-0">không trừ</span>`}`);
export const rulesHtml = (c) => `<dl class="st-r">${rules(c, Number(setting("LATE_STEP", 100)) || 100).map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>`;
// Khi nào không đăng ký bận được: gom đúng các chỗ máy chủ đang chặn (busy_set, _busy_lock_why, _busy_need, _busy_fee)
export function busyRulesHtml() {
  const c = autoCfg(), max = Number(setting("BUSY_MAX_STORE", 2)) || 2, cm = Number((setting("COMMIT_RULE", {}) || {}).lock_from) || 3, hm = String(setting("BUSY_DEADLINE_HM", "12:00"));
  const l = [...(c.on ? [["Đang có 0 sao", `${autoOn() ? "" : `Từ ${dm(c.from)}. `}Có sao lại là mở ngay. Mỗi ngày đăng ký bận trừ ${fmt(c.busy)} sao, OFF không trừ. Bỏ đăng ký hoặc quản lý không duyệt thì trả lại.`]] : []),
    ["Quá hạn", `Hạn là ${hm} thứ 5 cho tuần sau.`],
    ["Ngày đó đã đủ người", `Mỗi siêu thị tối đa ${max} người bận hoặc OFF mỗi ngày, cả thứ 7 và chủ nhật.`],
    [`Nhận cam kết trễ từ ${cm} lần trong tháng`, "Khoá đăng ký tuần kế tiếp."],
    ["Quên bài Tiếng Anh từ 2 lần trong tuần", "Quên 2 lần khoá 1 tuần, từ 3 lần khoá 2 tuần. Áp dụng cho bạn được giao học Tiếng Anh."],
    ["Chưa chọn ca bận", "Chọn ít nhất 1 ca thì mới lưu. Nghỉ cả ngày thì chọn OFF."],
    ["Siêu thị dự kiến dưới đích doanh thu", "Vẫn gửi được nhưng phải chờ quản lý duyệt, chưa duyệt thì chưa tính. Bạn nào doanh thu cá nhân dự kiến đạt đích thì không cần chờ."]];
  return `<dl class="st-r">${l.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}<div><dt>Cần nghỉ gấp</dt><dd>Gặp quản lý. Quản lý đăng ký hộ được mọi trường hợp và không trừ sao.</dd></div></dl>`;
}
// D160: lý do riêng (đỏ) rồi tới luật chung · l = reasons() ở busy-why.js, hoặc câu máy chủ trả về
const whyList = (l) => l.map((r) => `<div class="bw-r"><b>${esc(r.t)}</b>${r.s ? `<p>${esc(r.s)}</p>` : ""}${r.fix ? `<p class="bw-fix">${esc(r.fix)}</p>` : ""}</div>`).join("");
export const whyBox = (l, title) => `<section class="st bw-box" role="status"><h3>${esc(title)}</h3>${whyList(l)}</section>`;
export const whyModal = (l, title) => modal(`<div class="st bw-box in"><h3>${esc(title)}</h3>${whyList(l)}<h4>Luật chung: khi nào không đăng ký bận được</h4>${busyRulesHtml()}</div><div class="modal-actions"><button type="button" class="btn primary" data-v="ok">Đã hiểu</button></div>`);
// Bảng 6 nhóm và mức sao
export const levelTable = (c) => `<div class="st-g">${GROUPS.map(([g, n]) => `<div class="st-l"><span>${n}</span><span class="st-a">${amtHtml(c[g][0], c[g][1])}</span></div>`).join("")}</div>`;

const KEY = "thidua-v2-star-seen";
export async function mountStar(el) {
  const c = autoCfg(), t = vnToday(); if (!el) return;
  if (!starOn(c, t) && !starTrial(c, t)) { el.hidden = true; return; }
  const v = await rpc("star_view"), on = v.on, me = staffById(S.me.staff_id), seen = localStorage.getItem(KEY) === c.from, x2 = c.x2_days.includes(new Date(t + "T00:00:00Z").getUTCDay() || 7);
  const by = (g) => v.levels.filter((l) => l.dept === v.dept && l.g === g).map((l) => l.name);
  const row = (g) => { const l = by(g); return l.length ? `<div class="st-l"><span><b>${gName(g)}</b><small>${esc(l.join(", "))}</small></span><span class="st-a">${amtHtml(c[g][0], c[g][1])}</span></div>` : ""; };
  el.hidden = false;
  el.innerHTML = `<div class="hn-h"><h2>${on ? "Môn được nhiều sao" : `Luật sao mới từ ${dm(c.from)}`}</h2><span>${on ? `Bạn có ${fmt(me?.total_star || 0)} sao` : "Đang xem trước"}</span></div>
    ${on ? `${x2 ? `<p class="st-n">Hôm nay sao thưởng nhân đôi.</p>` : ""}<div class="st-g">${row("push")}${row("near")}</div>` : `<p class="hn-none">Môn chủ lực được +${fmt(c.push[0])} sao. Thứ 6 đến chủ nhật nhân đôi. Bán được nửa target ngày vẫn có sao.</p>`}
    ${seen ? "" : `${rulesHtml(c)}<button type="button" class="btn primary block" data-star-ok>Mình đã nắm luật</button>`}
    <div class="hn-foot"><button type="button" class="hn-link" data-go="stars">Xem sao từng môn và đủ luật</button></div>`;
  const ok = el.querySelector("[data-star-ok]"); if (ok) ok.onclick = (e) => { e.stopPropagation(); localStorage.setItem(KEY, c.from); mountStar(el); };
}
