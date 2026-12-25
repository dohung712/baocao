// D159 ⭐ Sao & luật: nhóm môn agent xếp, quản lý đổi bằng ô chọn hoặc nhắn; nhân viên xem sao từng môn và luật
import { $, esc, dm, toast, confirmBox } from "../ui.js";
import { rpc, errMsg, loadSettings } from "../store.js";
import { GROUPS, HELP, cfgText, gName, parseStar, setText, starCfg, starTrial, stuck, why } from "../star-lib.js";
import { amtHtml, busyRulesHtml, levelTable, rulesHtml } from "../star-card.js";

let V = null, C = null, log = [];
const waiting = (p) => p && (p.status === "open" || (p.status === "trial" && !V.on));
// Dòng để hiện: đang chờ thì lấy danh sách chờ, đã chạy thì lấy mức thật hôm nay, ghép lý do từ danh sách
function rowsOf(dept) {
  const p = V.plans.find((x) => x.dept === dept), old = new Map((p?.rows || []).map((r) => [r.name, r]));
  if (waiting(p)) return p.rows;
  return V.levels.filter((l) => l.dept === dept).map((l) => ({ ...(old.get(l.name) || {}), ...l }));
}
function deptCard(dept) {
  const p = V.plans.find((x) => x.dept === dept), rows = rowsOf(dept), w = waiting(p), s = V.mgr ? stuck(rows) : [];
  if (!rows.length) return `<section class="hn-card"><div class="hn-h"><h2>${esc(dept)}</h2></div><p class="hn-none">Agent gửi đề xuất đầu tiên sáng ${dm(C.trial_from)}, tính thật từ ${dm(C.from)}.</p></section>`;
  const st = !w ? `Đang chạy${p ? ` từ ${dm(p.d_from)}` : ""}` : p.status === "trial" || p.d_from < C.from ? `Xem thử, ${dm(C.from)} mới tính thật` : `Chờ bạn xem, ${esc(C.at)} tự áp dụng`;
  return `<section class="hn-card"><div class="hn-h"><h2>${V.mgr ? esc(dept) : "Sao từng môn"}</h2><span${w ? ' class="warn"' : ""}>${st}</span></div>
    ${V.mgr && p?.stale ? `<p class="st-n bad">${p.data_to ? `Số BI mới nhất là ngày ${dm(p.data_to)}` : "Chưa có số BI"}. Môn thiếu số giữ nhóm cũ.</p>` : ""}
    ${s.length ? `<p class="st-n">Tuần trước tăng sao mà số chưa nhúc nhích: ${esc(s.map((r) => r.name).join(", "))}.</p>` : ""}
    ${GROUPS.map(([g, n]) => { const l = rows.filter((r) => r.g === g); if (!l.length) return "";
      return `<div class="st-h"><h3>${n}</h3><span class="st-a">${amtHtml(C[g][0], C[g][1])}</span></div>${l.map((r) => { const own = r.bonus !== C[g][0] || r.pen !== C[g][1];
        return `<div class="st-l"><span><b>${esc(r.name)}</b>${V.mgr ? `<small>${esc(why(r))}</small>` : ""}${own ? `<small class="st-a">Mức riêng ${amtHtml(r.bonus, r.pen)}</small>` : ""}</span>${V.mgr ? `<select data-set="${esc(r.name)}" data-dept="${esc(dept)}" aria-label="Nhóm của ${esc(r.name)}">${GROUPS.map(([k, t]) => `<option value="${k}" ${k === g ? "selected" : ""}>${t}</option>`).join("")}</select>` : ""}</div>`; }).join("")}`; }).join("")}
    ${V.mgr && p?.status === "open" ? `<button type="button" class="btn primary block" data-ok="${p.id}">${p.d_from < C.from ? "Đồng ý bản xem thử" : "Áp dụng ngay"}</button>` : ""}</section>`;
}
const chat = () => `<section class="hn-card"><div class="hn-h"><h2>Nhắn cho agent</h2><span>Dùng được cả trong bot Telegram</span></div>
  <form class="st-f" id="stF"><input id="stQ" autocomplete="off" enterkeyhint="send" placeholder="sao laptop chủ lực" aria-label="Nhắn cho agent"><button class="btn primary" type="submit">Gửi</button></form>
  <div id="stLog" aria-live="polite">${log.map((x) => `<p class="st-n${x.bad ? " bad" : ""}">${esc(x.t).replace(/\n/g, "<br>")}</p>`).join("")}</div>
  <details class="st-d"><summary>Các câu dùng được</summary><p class="hn-none">${esc(HELP).replace(/\n/g, "<br>")}</p></details></section>`;

async function load() { V = await rpc("star_view"); C = starCfg(V.cfg); }
function draw(view) {
  const box = $("#stB"); if (!box) return;
  const depts = V.mgr ? ["TGDĐ", "Topzone"].filter((d) => V.plans.some((p) => p.dept === d) || V.levels.some((l) => l.dept === d)) : [V.dept].filter(Boolean);
  const none = `<section class="hn-card"><p class="hn-none">Agent gửi đề xuất đầu tiên sáng ${dm(C.trial_from)}, tính thật từ ${dm(C.from)}.</p></section>`;
  box.innerHTML = `${V.mgr ? chat() : ""}<div class="st-2">${V.mgr ? depts.map(deptCard).join("") || none : V.on ? depts.map(deptCard).join("") : ""}</div>
    <div class="st-2"><section class="hn-card"><div class="hn-h"><h2>Mức sao mỗi nhóm</h2></div>${levelTable(C)}<div class="st-h"><h3>Khi nào không đăng ký bận được</h3></div>${busyRulesHtml()}</section>
    <section class="hn-card"><div class="hn-h"><h2>Luật cộng và trừ</h2>${V.on ? "" : `<span class="warn">Từ ${dm(C.from)}</span>`}</div>${rulesHtml(C)}</section></div>`;
  const f = $("#stF"); if (f) f.onsubmit = async (e) => { e.preventDefault(); const q = $("#stQ").value.trim(); if (q) { e.submitter && (e.submitter.disabled = true); $("#stLog").innerHTML = `<p class="st-n">Đang gửi…</p>`; await say(/^\/?\s*(\S+\s+)?sao(\s|$)/i.test(q) ? q : "sao " + q); draw(view); $("#stQ")?.focus(); } };
}
async function say(q) {
  const out = (t, bad) => { log = [{ t, bad }]; };
  try {
    const items = ["TGDĐ", "Topzone"].flatMap((d) => rowsOf(d).map((r) => ({ dept: d, name: r.name }))), p = parseStar(q.replace(/^sao/i, "/sao"), items);
    if (!p || p.k === "ask") return out(p?.msg || HELP, true);
    if (p.k === "list") return out("Danh sách đang ở ngay bên dưới.");
    if (p.k === "cfg") { await rpc("star_cfg_save", { p: p.set }); out(cfgText(p.set)); await loadSettings().catch(() => {}); }
    if (p.k === "ok") { const l = V.plans.filter((x) => x.status === "open"); if (!l.length) return out("Không có danh sách nào đang chờ."); for (const x of l) await rpc("star_approve", { p_id: x.id }); out(`✅ Đã áp dụng: ${l.map((x) => x.dept).join(", ")}.`); }
    if (p.k === "set") { const r = []; for (const d of p.depts) r.push(setText(await rpc("star_set", { p_dept: d, p_item: p.name, p_g: p.g, p_bonus: p.bonus, p_pen: p.pen }), C)); out(r.join("\n")); }
    await load();
  } catch (x) { out(errMsg(x), true); }
}
export async function render(view) {
  view.innerHTML = `<div class="page-h"><div><h1>Sao và luật</h1><p>Agent xếp nhóm môn ngày 1 và sáng thứ 2 hằng tuần</p></div></div><div class="hn st" id="stB"><p class="hn-none">Đang tải…</p></div>`;
  log = [];
  try { await load(); } catch (x) { $("#stB").innerHTML = `<div class="banner bad"><div>${esc(errMsg(x))}</div></div>`; return; }
  draw(view);
  const b = $("#stB");
  b.addEventListener("change", async (e) => {
    const s = e.target.closest("[data-set]"); if (!s) return; s.disabled = true;
    try { const r = await rpc("star_set", { p_dept: s.dataset.dept, p_item: s.dataset.set, p_g: s.value }); toast(`${r.item}: ${gName(r.g)}`); await load(); } catch (x) { toast(errMsg(x), 5000); }
    const y = scrollY; draw(view); scrollTo(0, y);
  });
  b.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-ok]"); if (!a) return; const p = V.plans.find((x) => String(x.id) === a.dataset.ok);
    if (!(await confirmBox(`Áp dụng nhóm môn ${p.dept}?`, starTrial(C, p.d_from) ? "Bản xem thử, chưa tính sao thật." : "Tính sao theo danh sách này từ hôm nay. Sau đó vẫn đổi được từng môn.", "Áp dụng"))) return;
    a.disabled = true; try { await rpc("star_approve", { p_id: p.id }); toast(starTrial(C, p.d_from) ? "Đã ghi nhận bản xem thử" : "Đã áp dụng"); await load(); } catch (x) { toast(errMsg(x), 5000); } draw(view);
  });
}
