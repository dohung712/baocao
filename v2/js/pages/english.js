// D146 Quản lý có mã nhân viên thì thêm Tự học + Tiến độ (ST.free): lưu kết quả như nhân viên nhưng không hạn, không tính quên
// D139 🗣️ Tiếng Anh Topzone (chủ quản 23/12/2026). NV: Bài hôm nay · Tiến độ (D141: 30 bài + kết quả từng bài) · Tra câu. QL: Theo dõi · Lộ trình (xem thử) · Tra câu.
//   1 bài ≈ 12 phút: ôn 5 câu cũ (D144, chỉ hiện tiếng Việt, tự nói) → nghe và nói 6 câu → đóng vai 1 hội thoại → 8 câu hỏi, đúng từ 80% mới qua. Nội dung: en-lessons.js, tính toán: lib-english.js
//   Tiến độ, đếm quên, khoá đăng ký: SQL 002070 (en_excuse, en_tick), 002100 (en_state, en_finish, en_log = ghi từng câu nhớ / nói). Đang học dở thì nhớ trên máy. Nắm bài + kiểm tra miệng của QL: en-check.js
import { $, esc, toast, confirmBox, vnToday, dm, dow, shortName, weekStart } from "../ui.js";
import { sb, S, rpc, errMsg, isManager, visibleStaff, staffById, callFn } from "../store.js";
import { LESSONS, GROUPS, lesson, quiz, session, find, progress, longMins, review, reviewNow, sampleReview, tiles, weakOf, skill, NEXT_DAYS, PASS, SAY_OK } from "../lib-english.js";
import { enRule, enNext, isFree, setEnDue } from "../en-card.js";
import { say, hear, hush, enough, canSay, canHear, onHear } from "../en-audio.js";
import * as ears from "../nghe.js";
import { isStandalone } from "../push.js";
import { graspOf, graspHtml, weekHtml, oralLine, playOral, micLine } from "../en-check.js";

const LS = "thidua-v2-en";
const mem = { get() { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch { return null; } }, set(v) { try { v ? localStorage.setItem(LS, JSON.stringify(v)) : localStorage.removeItem(LS); } catch { /* bỏ qua */ } } };
const ear = (en, label = "Nghe") => `<button type="button" class="btn small en-ear" data-say="${esc(en)}">🔊 ${label}</button>`;
let ST = null, SEG = "", Q = "", G = -1;

export async function render(view, _p, { go } = {}) {
  const mgr = isManager(), free = isFree(), learn = !mgr || free, segs = mgr ? [["track", "Theo dõi"], ...(free ? [["now", "Tự học"], ["prog", "Tiến độ"]] : [["path", "Lộ trình"]]), ["find", "Tra câu"]] : [["now", free ? "Tự học" : "Bài hôm nay"], ["prog", "Tiến độ"], ["find", "Tra câu"]];
  if (!segs.some(([k]) => k === SEG)) SEG = segs[0][0];
  view.innerHTML = `<div class="page-h"><div><h1>Tiếng Anh</h1><p>${mgr && free ? "Nhân viên Topzone học mỗi ngày làm việc 1 bài. Bạn học lúc nào cũng được" : mgr ? "30 bài giao tiếp cho nhân viên Topzone, mỗi ngày làm việc 1 bài" : free ? "Học tự nguyện, không bắt buộc. Mỗi bài khoảng 12 phút" : "Mỗi ngày làm việc 1 bài, khoảng 12 phút. Học trước cũng được tính"}</p></div></div><div class="en"><div class="seg en-seg">${segs.map(([k, l]) => `<button type="button" data-seg="${k}">${l}</button>`).join("")}</div><div class="en-body"></div></div>`;
  const root = view.querySelector(".en"), body = root.querySelector(".en-body"), alive = () => body.isConnected;
  let player = null;
  const draw = async () => {
    player?.stop(); player = null; root.classList.remove("busy");
    root.querySelectorAll("[data-seg]").forEach((b) => b.classList.toggle("on", b.dataset.seg === SEG));
    if (SEG === "find") return drawFind(body);
    if (SEG === "track") return drawTrack(body, alive);
    const paint = () => { body.innerHTML = SEG === "now" ? nowHtml() : SEG === "prog" ? progHtml() : pathHtml(); };
    if (!learn) return paint();
    if (ST) paint(); else body.innerHTML = `<div class="empty">Đang tải…</div>`;   // có sẵn thì hiện ngay, rồi hỏi lại máy chủ
    const seg = SEG, old = JSON.stringify(ST);
    try { ST = await rpc("en_state"); } catch (e) { if (alive() && !ST) body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
    setEnDue(ST); if (ST.on && alive()) ears.ahead();   // mở tab là tải sẵn bộ nghe (chỉ 1 lần), vào bài khỏi chờ
    if (alive() && !player && SEG === seg && JSON.stringify(ST) !== old) paint();
  };
  const start = (n) => {
    const x = learn ? enNext(ST) : null;   // còn nợ bài trước thì mở bài đó, máy chủ cũng chỉ nhận theo thứ tự
    if (x && x.n < n && ST.days.some((d) => d.n === n && !d.done)) { toast(`Học bù bài ${x.n} trước rồi tới bài ${n}`, 3500); n = x.n; }
    show(() => play(body, n, { mgr: !learn || (mgr && !ST?.on), done: back }));
  };
  const show = (mk) => { root.classList.add("busy"); player = mk(); window.scrollTo(0, 0); }, back = (seg) => { if (typeof seg === "string") SEG = seg; return draw(); };
  root.onclick = async (e) => {
    const sg = e.target.closest("[data-seg]"); if (sg) { SEG = sg.dataset.seg; return draw(); }
    const s = e.target.closest("[data-say]"); if (s) { if (!canSay()) return toast("Máy này chưa đọc được tiếng Anh, bạn mở bằng Chrome hoặc Safari", 4000); return say(s.dataset.say, s.dataset.slow === "1"); }
    const to = e.target.closest("[data-to]"); if (to) { SEG = to.dataset.to; window.scrollTo(0, 0); return draw(); }
    const l = e.target.closest("[data-lesson]"); if (l) return start(Number(l.dataset.lesson));
    const dr = e.target.closest("[data-drill]"); if (dr) { const list = dr.dataset.drill === "weak" ? weakOf(ST.cards) : review(ST.cards, ST.today); return list.length ? show(() => play(body, 0, { mgr: !learn, done: back, drill: list })) : draw(); }
    const or = e.target.closest("[data-oral]"); if (or) { const g = GR.get(or.dataset.oral); return g && show(() => playOral(body, or.dataset.oral, g, { done: back })); }
    const c = e.target.closest("[data-g]"); if (c) { G = Number(c.dataset.g); return drawFind(body); }
    const ex = e.target.closest("[data-excuse]"); if (ex) { if (await excuse(ex.dataset.excuse, ex.dataset.d, ex.dataset.on === "1")) draw(); return; }
    if (e.target.closest("[data-remind]")) return remind(e.target.closest("[data-remind]"));
    if (e.target.closest("[data-duyet]")) return go?.("duyet");
  };
  await draw();
  return () => { player?.stop(); hush(); ears.rest(); };
}

// ---------- NV: bài hôm nay ----------
const isTest = (l) => !!l.test;
const lockTxt = (l) => l.map((x) => `${dm(x.from)} tới ${dm(x.to)}`).join(", ");
function nowHtml() {
  if (!ST.on && isManager()) return `<div class="hn-warn">Tài khoản này chưa gắn hồ sơ nhân viên nên tool không lưu được tiến độ. Bạn vẫn mở từng bài để xem thử.</div>${pathHtml()}`;
  if (!ST.on) return `<div class="hn"><section class="hn-card"><p class="hn-none">Tab này dành cho nhân viên Topzone và TGDĐ.</p></section></div>`;
  const days = ST.days, x = enNext(ST), pr = progress(days, ST.rule.days), { done, total } = pr, owe = days.filter((d) => !d.done && d.missed), saved = mem.get();
  const before = ST.today < ST.rule.from, l = x ? lesson(x.n) : null, nextN = Math.min(total, days.length + 1), bank = days.filter((d) => d.ahead).length, can = (ST.rule.per || 3) - (ST.today_n || 0);
  const k = Number(ST.week_miss) || 0;
  const rule = k === 0 || ST.free ? "" : k === 1 ? "Tuần này bạn quên 1 lần. Quên lần 2 thì bị khoá đăng ký bận / OFF 1 tuần." : k === 2 ? "Tuần này bạn quên 2 lần. Quên lần 3 thì bị khoá đăng ký bận / OFF 2 tuần." : k === 3 ? "Tuần này bạn quên 3 lần. Quên lần 4 thì quản lý xét cho OFF ca." : `Tuần này bạn quên ${k} lần, quản lý đang xét cho OFF ca.`;
  const old = l ? reviewNow(ST).length : 0, more = l ? 0 : review(ST.cards, ST.today).length;
  const hero = l ? `<section class="hn-card en-hero ${x.missed ? "bad" : ""} ${ST.free ? "en-free" : ""}"><p class="en-cap">${ST.free ? "Bài tiếp theo của bạn" : x.missed ? `Học bù bài ngày ${dm(x.d)}` : "Bài hôm nay"}</p><h2>Bài ${l.n}. ${esc(l.t)}</h2><p>${esc(l.goal)}</p>
      <button type="button" class="btn primary block" data-lesson="${l.n}">${saved?.n === l.n && saved.d === ST.today ? "Học tiếp" : "Bắt đầu học"}</button>
      <p class="hn-note">${owe.length && !(owe.length === 1 && days.filter((d) => !d.done).length === 1) ? `Còn ${days.filter((d) => !d.done).length} bài, học lần lượt từ bài cũ. ` : ""}${old ? `Đầu bài ôn ${old} câu cũ. ` : ""}${ST.free ? "Bạn tự học, không có hạn và không tính quên bài." : `Xong trước ${esc(ST.rule.hm)} hôm nay.`}</p></section>`
    : `<section class="hn-card en-hero ok"><h2>${done >= total ? "Bạn đã học xong 30 bài" : before ? `Bắt đầu từ ngày ${dm(ST.rule.from)}` : ST.work ? "Bạn đã xong bài hôm nay" : "Hôm nay không có bài"}</h2>
      <p>${done >= total ? "Vào Tra câu để ôn khi cần." : before ? "Mỗi ngày làm việc 1 bài." : ST.work ? "Muốn học lại bài cũ thì mở Tiến độ." : "Ngày OFF hoặc chưa có lịch ca thì không giao bài."}${done >= total ? "" : `${bank ? ` Bạn đã học trước ${bank} bài, đủ cho ${bank} ngày làm việc tới.` : ""}${ST.next ? ` Học trước được tính luôn, tới ngày khỏi học lại. Hôm nay còn học được ${can} bài.` : ` Hôm nay bạn đã học đủ ${ST.rule.per || 3} bài, mai học tiếp nhé.`}`}</p>
      ${more ? `<button type="button" class="btn primary block" data-drill="due">Ôn thêm ${more} câu cũ</button>` : ""}${done < total ? `<button type="button" class="btn block" data-lesson="${ST.next || nextN}">${ST.next ? `Học trước bài ${ST.next}` : `Xem trước bài ${nextN}`}</button>` : ""}</section>`;
  return `<div class="hn">${ST.locks.length ? `<div class="banner bad"><div><b>Đang bị khoá đăng ký bận / OFF</b>Từ ${lockTxt(ST.locks)} vì quên bài Tiếng Anh. Cần nghỉ thì gặp quản lý.</div></div>` : ""}
    ${hero}${rule ? `<div class="hn-warn">${rule}</div>` : ""}
    <button type="button" class="hn-card en-go" data-to="prog"><span><b>Đã học ${done}/${total} bài</b>${pr.avg === null ? "" : `<small>Đúng trung bình ${pr.avg}%</small>`}</span><em>Xem kết quả ›</em><span class="hn-bar"><i style="width:${(done * 100) / total}%"></i></span></button>
    <details class="hn-card en-rule"><summary>${ST.free && !isManager() ? "Cách học" : "Quy định học"}</summary>${ST.free && !isManager() ? `<p>Không bắt buộc, bạn rảnh lúc nào học lúc đó, mấy bài một ngày cũng được. Không có hạn, không tính quên, không khoá đăng ký bận, không cộng hay trừ sao.</p><p>Bài soạn cho siêu thị TopZone. Khi nói với khách ở Thế Giới Di Động, bạn thay tên TopZone bằng tên siêu thị mình.</p>` : `<p>${ST.free ? `Bạn học bao nhiêu bài một ngày cũng được. Quy định dưới đây chỉ áp dụng cho nhân viên ${esc(ST.rule.dept)}. ` : ""}Mỗi ngày làm việc 1 bài, xong trước ${esc(ST.rule.hm)}. Rảnh thì học trước được, tối đa ${ST.rule.per || 3} bài một ngày. Bài học trước tự tính cho các ngày làm việc sau. Không cộng sao, không trừ sao. Đếm số lần quên theo tuần, thứ 2 tới chủ nhật:</p>
      <ul><li>Lần 1: cảnh báo, ngày làm việc kế tiếp học bù</li><li>Lần 2: không đăng ký bận / OFF được 1 tuần</li><li>Lần 3: không đăng ký bận / OFF được 2 tuần</li><li>Lần 4: quản lý xét cho OFF ca</li></ul>`}<p>Đầu mỗi bài tool hỏi lại 5 câu cũ, chỉ hiện tiếng Việt. Nhớ thì 3 ngày sau hỏi lại, rồi 7 ngày. Quên thì mai hỏi lại. Phần ôn không tính qua hay rớt bài.</p><p>Khi bấm micro, máy của bạn tự chấm ngay tại chỗ. Tiếng nói không gửi đi đâu và không lưu lại. Tool chỉ lưu điểm và từ đọc sai để bạn và quản lý biết chỗ cần luyện.</p></details></div>`;
}

// ---------- NV: tiến độ và kết quả (D141) ----------
const row = (l) => `<button type="button" class="hn-row hn-nav" data-lesson="${l.n}"><span class="en-n">${l.n}</span><span class="hn-t"><b>${esc(l.t)}</b><small>${isTest(l) ? esc(l.goal) : esc(GROUPS[l.g])}</small></span><i aria-hidden="true">›</i></button>`;
const FREE = { ok: "đã học", now: "bài tiếp theo" }, cell = (k) => (ST.free && FREE[k]) || CELL[k];
const CELL = { ok: "xong đúng hạn", late: "đã học bù", owe: "còn nợ", now: "bài hôm nay", "": "chưa tới" };
const vnDay = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(t));
function progHtml() {
  if (!ST.on) return nowHtml();
  const pr = progress(ST.days, ST.rule.days), shown = 5, has = new Set(pr.cells.map((c) => c.st)), num = (v, l) => `<div><dt>${l}</dt><dd>${v}</dd></div>`;
  const res = ST.days.filter((d) => d.done || d.missed || d.d === ST.today).sort((a, b) => b.n - a.n), next = LESSONS.filter((l) => l.n > ST.days.length && l.n <= pr.total);
  const line = (d) => { const l = lesson(d.n), at = d.done && vnDay(d.done), mins = Math.max(1, Math.round((d.secs || 0) / 60)), f = d.done && d.first != null && d.first < d.score ? `, lần đầu ${d.first}%` : "";
    const sub = d.ahead ? `Học trước ${dm(at)}, ${mins} phút${f}` : d.done ? `${dow(d.d)} ${dm(d.d)}${!d.missed && !ST.free && at < d.d ? `, học trước ${dm(at)}` : ""}${d.missed ? `, học bù ${dm(at)}` : ""}, ${mins} phút${f}` : d.excused ? `Ngày ${dm(d.d)} được miễn, vẫn cần học bù` : d.missed ? `Quên ngày ${dm(d.d)}, cần học bù` : ST.free ? "Bài tiếp theo của bạn" : `Xong trước ${esc(ST.rule.hm)}`;
    return `<button type="button" class="hn-row hn-nav" data-lesson="${d.n}"><span class="hn-t"><b>Bài ${d.n}. ${esc(l.t)}</b><small>${sub}</small></span>${d.done ? `<span class="hn-n"><b>${d.score}%</b></span>` : `<span class="pill ${d.missed ? "bad" : "info"}">${d.missed ? "Còn nợ" : ST.free ? "Tiếp theo" : "Hôm nay"}</span>`}<i aria-hidden="true">›</i></button>`; };
  return `<div class="hn en-prog"><section class="hn-card"><div class="hn-h"><h2>Tiến độ</h2><span>${pr.left ? `Còn ${pr.left} bài` : "Đã xong cả lộ trình"}</span></div>
      <p class="hn-big">${pr.done}<small>/${pr.total} bài</small></p>
      ${pr.done ? `<dl class="en-nums">${num(pr.avg + "%", "Đúng trung bình")}${ST.free ? "" : num(`${pr.onTime}/${pr.due}`, "Đúng hạn")}${num(longMins(Math.max(1, pr.mins)), "Đã học")}</dl>` : ""}
      <div class="en-cells">${pr.cells.map((c) => `<button type="button" class="${c.st}" data-lesson="${c.n}" aria-label="Bài ${c.n}, ${cell(c.st)}${c.score === null ? "" : `, đúng ${c.score}%`}">${c.n}</button>`).join("")}</div>
      <p class="en-keys">${["ok", "late", "owe", "now", ""].filter((k) => has.has(k)).map((k) => `<span><i class="${k}"></i>${cell(k)[0].toUpperCase() + cell(k).slice(1)}</span>`).join("")}</p><p class="hn-note">Bài 15 và bài 30 là kiểm tra. Chạm vào số để mở bài.</p></section>
    ${skillHtml()}<section class="hn-card"><div class="hn-h"><h2>Kết quả từng bài</h2></div>${res.length ? res.slice(0, shown).map(line).join("") : `<p class="hn-none">Chưa có kết quả. Học xong bài đầu tiên là điểm hiện ở đây.</p>`}
      ${res.length > shown ? `<details class="en-more" data-k="cu"><summary>Xem ${res.length - shown} bài trước</summary>${res.slice(shown).map(line).join("")}</details>` : ""}${pr.done ? `<p class="hn-note">Học lại bài cũ thì tool giữ điểm cao nhất.</p>` : ""}</section>
    ${next.length ? `<details class="hn-card en-more"><summary>${next.length} bài sắp tới</summary>${next.map(row).join("")}</details>` : ""}</div>`;
}

// D144 Nói và nhớ: điểm nói, nhớ câu cũ, kiểm tra miệng gần nhất, câu cần luyện
function skillHtml() {
  const k = skill(ST.cards), o = ST.oral?.[0], weak = weakOf(ST.cards); if (!k.said && !k.asked && !o) return "";
  return `<section class="hn-card en-skill"><div class="hn-h"><h2>Nói và nhớ</h2></div><dl class="en-nums">${[["Nói đúng", k.said ? k.say + "%" : "Chưa có"], ["Nhớ câu cũ", k.asked ? `${k.know}/${k.asked}` : "Chưa có"], ["Kiểm tra miệng", o ? `${o.ok}/${o.total}` : "Chưa có"]].map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${o ? `<p class="hn-note">Quản lý kiểm tra miệng: ${oralLine(o).toLowerCase()}.</p>` : ""}
    ${weak.length ? `<h4>Câu cần luyện, chạm để nghe</h4>${weak.map((c) => `<button type="button" class="hn-row hn-nav en-ph" data-say="${esc(c.en)}"><span class="hn-t"><b lang="en">${esc(c.en)}</b><small>${esc(c.vi)}${c.words.length ? ` Đọc sai: <span lang="en">${esc(c.words.join(", "))}</span>` : ""}</small></span><span aria-hidden="true">🔊</span></button>`).join("")}<button type="button" class="btn block" data-drill="weak">Luyện ${weak.length} câu này</button>` : `<p class="hn-note">Chưa có câu nào phải luyện lại.</p>`}</section>`;
}

// ---------- QL: lộ trình 30 bài ----------
function pathHtml() {
  return `<div class="hn"><section class="hn-card"><div class="hn-h"><h2>Bài 1 tới 15: đủ câu để tiếp khách</h2></div>${LESSONS.slice(0, 15).map(row).join("")}</section>
    <section class="hn-card"><div class="hn-h"><h2>Bài 16 tới 30: xử lý tình huống</h2></div>${LESSONS.slice(15).map(row).join("")}</section></div>`;
}

// ---------- Tra câu nhanh khi đang đứng với khách ----------
function drawFind(body) {
  if (!body.querySelector("#enQ")) {
    body.innerHTML = `<div class="hn"><section class="hn-card"><input id="enQ" type="search" placeholder="Gõ tiếng Việt hoặc tiếng Anh, ví dụ: đặt cọc" value="${esc(Q)}" autocomplete="off"><div class="chips en-chips"></div></section><div class="en-found"></div></div>`;
    $("#enQ").oninput = (e) => { Q = e.target.value; drawFind(body); };
  }
  body.querySelector(".en-chips").innerHTML = [["-1", "Tất cả"], ...GROUPS.map((g, i) => [String(i), g])].map(([k, l]) => `<button type="button" class="chip ${G === Number(k) ? "on" : ""}" data-g="${k}">${esc(l)}</button>`).join("");
  const r = find(Q, G);
  body.querySelector(".en-found").innerHTML = r.length ? r.map(({ l, p }) => `<section class="hn-card"><div class="hn-h"><h2>${esc(l.t)}</h2></div>${p.map((x) => `<button type="button" class="hn-row hn-nav en-ph" data-say="${esc(x[0])}"><span class="hn-t"><b lang="en">${esc(x[0])}</b><small>${esc(x[1])}</small></span><span aria-hidden="true">🔊</span></button>`).join("")}${l.note ? `<p class="hn-note">Nói đúng: ${esc(l.note)}</p>` : ""}</section>`).join("") : `<section class="hn-card"><p class="hn-none">Chưa có câu nào khớp. Thử từ ngắn hơn.</p></section>`;
}

// ---------- Học 1 bài ----------
//   drill (D144): chỉ ôn các câu này, không học bài (n = 0)
function play(body, n, { mgr, done, drill = null }) {
  const l = drill ? null : lesson(n), day = ST?.days?.find((d) => d.n === n) || (n && ST?.next === n ? { n, ahead: true } : undefined), trial = mgr || !!S.me?.viewAs, real = !trial && (!!day || !!drill), saved = mem.get(), back = real && !drill && saved?.n === n && saved.d === vnToday() && saved.step !== 4;
  const rv = drill || (mgr ? sampleReview(n) : day && !day.done ? reviewNow(ST) : []);
  const s = drill ? { p: [], d: [] } : session(n); let step = back ? saved.step : rv.length ? 4 : 0, i = back ? saved.i : 0, secs = back ? saved.secs : 0, qs = null, right = 0, wrong = [], stopped = false, token = 0;
  if (step === 3 || (step === 1 && i >= s.p.length) || (step === 2 && i >= s.d.length)) i = 0;
  if (step === 1 && isTest(l)) i = 0;   // bài kiểm tra rút câu mới mỗi lần mở
  const tick = setInterval(() => { if (document.visibilityState === "visible") secs++; }, 1000);
  // ghi điểm nói / nhớ ngay khi có, mạng yếu thì gửi kèm lần sau. Lỗi ghi không chặn việc học
  let out = [], sending = null; const flush = () => (sending ||= (async () => { while (out.length) { const x = out.slice(0, 40); try { await rpc("en_log", { p_items: x }); out.splice(0, x.length); } catch { break; } } })().finally(() => { sending = null; }));
  const log = (x) => { if (real) { out.push(x); flush(); } };
  const keep = () => real && !drill && !day.done && mem.set({ n, d: vnToday(), step, i, secs });
  const stop = () => { stopped = true; token++; clearInterval(tick); hush(); ears.watch(null); };
  const quit = async (seg) => { stop(); await Promise.race([flush(), new Promise((r) => setTimeout(r, 1500))]); done(seg); };   // chờ ghi xong rồi mới hỏi lại máy chủ
  const total = [0, s.p.length, s.d.length, 0], NAME = ["", "Nghe và nói", "Đóng vai", "Kiểm tra", "Ôn câu cũ"];
  const frame = (inner, pos, max) => { body.innerHTML = `<div class="hn en-play"><div class="en-top"><button type="button" class="hn-link" data-x="quit">‹ Thoát</button><b>${step ? NAME[step] : `Bài ${n}`}</b><span>${max ? `${pos}/${max}` : ""}</span></div>${max ? `<div class="hn-bar"><i style="width:${(pos * 100) / max}%"></i></div>` : ""}${inner}</div>`; keep(); body.firstElementChild.scrollIntoView({ block: "nearest" }); };
  const go = (st, k = 0) => { step = st; i = k; token++; tries = 0; top = -1; scored = 0; rc = null; hush(); draw(); };

  function draw() {
    if (stopped) return;
    if (step === 0) return frame(`<section class="hn-card en-intro"><h2>Bài ${n}. ${esc(l.t)}</h2><p>${esc(l.goal)}</p>
        ${rv.length && kept >= 0 ? `<p class="en-kept">Ôn câu cũ: nhớ ${kept}/${rv.length}${kept < rv.length && real ? ". Câu quên mai tool hỏi lại" : ""}</p>` : ""}
        ${l.tip.length ? `<h4>Từ dễ đọc sai, chạm để nghe</h4><div class="en-tips">${l.tip.map(([w, p, v]) => `<button type="button" data-say="${esc(w)}"><b lang="en">${esc(w)}</b><span>${esc(p)}</span><small>${esc(v)}</small></button>`).join("")}</div>` : `<p class="hn-note">8 câu nói lại, 1 hội thoại và 16 câu hỏi lấy từ các bài đã học.</p>`}
        ${l.note ? `<h4>Phải nói đúng</h4><p class="en-note">${esc(l.note)}</p>` : ""}
        ${real ? "" : `<p class="hn-note">${trial ? "Bạn đang xem thử, tool không ghi kết quả." : ST.free ? "Bạn đang học thử. Tiến độ tính lần lượt từ bài tiếp theo của bạn." : ST.next ? `Tiến độ tính lần lượt. Bạn học bài ${ST.next} trước, bài này luyện thêm nên chưa tính.` : enNext(ST) ? `Bạn học xong bài ${enNext(ST).n} đã, bài này luyện thêm nên chưa tính.` : `Hôm nay bạn đã học đủ ${ST.rule.per || 3} bài. Bài này luyện thêm nên chưa tính.`}</p>`}
        <button type="button" class="btn primary block" data-x="begin">Bắt đầu</button></section>`);
    if (step === 1) return drawSay();
    if (step === 2) return drawTalk();
    if (step === 4) return drawRecall();
    return drawQuiz();
  }
  const MIC = "🎤 Bấm rồi nói", loading = () => (ears.can() && ears.box.pct >= 0 && !ears.box.on ? `Đang tải bộ nghe ${ears.box.pct}%` : ""), hint = () => (loading() ? loading() + ", chỉ tải 1 lần. Bạn cứ học tiếp." : ears.can() && !ears.known() ? "Máy hỏi dùng micro thì bạn bấm Cho phép." : "");
  const micBtn = () => (canHear() ? `<button type="button" class="btn primary block" data-x="mic">${MIC}</button><p class="en-load">${hint()}</p>` : `<button type="button" class="btn primary block" data-x="aloud">Mình đã đọc to</button>`);
  const mark = (en, ok) => en.split(/\s+/).map((w, k) => (ok ? `<span class="${ok[k] ? "y" : "x"}">${esc(w)}</span>` : esc(w))).join(" ");
  // bước 1: từng câu mẫu
  function drawSay(res = null) {
    const [en, vi] = s.p[i];
    frame(`<section class="hn-card en-say"><p class="en-en" lang="en">${mark(en, res?.ok)}</p><p class="en-vi">${esc(vi)}</p>
      <div class="en-two">${ear(en)}<button type="button" class="btn small en-ear" data-say="${esc(en)}" data-slow="1">Nghe chậm</button></div>
      <div class="en-msg" aria-live="polite">${res ? sayMsg(res) : ""}</div>
      ${res?.pass ? `<button type="button" class="btn primary block" data-x="next">Câu tiếp</button><button type="button" class="hn-link en-again" data-x="mic">Nói lại câu này</button>` : `${micBtn()}${res?.n >= 2 ? `<button type="button" class="btn block" data-x="next">Qua câu tiếp</button>` : ""}`}</section>`, i + 1, total[1]);
    if (!res) say(en);
  }
  const sayMsg = (r) => (r.err ? `<span class="c-w">${esc(r.err)}</span>` : r.aloud ? "Tốt, đọc to mỗi ngày là quen miệng." : r.pct >= 90 ? `Rất tốt, đúng ${r.pct}%.` : r.pass ? `Khách nghe hiểu được, đúng ${r.pct}%. Từ gạch chân là từ nên đọc lại.` : r.far ? `Máy nghe thành “${esc(r.said)}”, khác hẳn câu mẫu nên không chấm lần này. Bạn nói lại, chậm và rõ hơn.` : `Máy nghe: “${esc(r.said)}”. Đúng ${r.pct}%, bạn nghe lại rồi thử thêm.`);
  let tries = 0, top = -1, scored = 0;   // điểm nói của câu: lấy lần cao hơn trong 2 lần đầu máy nghe được (D145)
  let live = "";   // "mo" đang mở micro · "nghe" · "cham" thu xong, đang chấm
  const tell = () => { const l = body.querySelector(".en-load"), b = body.querySelector("[data-x=mic]"); if (l) l.textContent = hint(); if (live === "cham" && b) b.textContent = loading() || "Đang chấm…"; };   // cập nhật % tải bộ nghe
  async function mic(en, show) {
    if (live === "nghe") return enough(); if (live) return;   // đang nghe mà chạm nữa = nói xong
    const my = ++token, b = body.querySelector("[data-x=mic]"), put = (t, on = false) => { if (b?.isConnected && my === token) { b.textContent = t; b.classList.toggle("live", on); } };
    live = "mo"; put("Đợi chút…"); let r;
    try {
      r = await hear(en, { ready: () => { live = "nghe"; put("Đang nghe… Nói xong thì chạm", true); tell(); }, level: (v) => b?.style.setProperty("--lv", v.toFixed(2)), busy: () => { live = "cham"; put(loading() || "Đang chấm…"); } });
      if (r.vn || r.none) r = { err: r.vn ? "Máy đang nghe thành tiếng Việt nên không chấm được. Bạn thử lại, vẫn vậy thì đọc to rồi qua câu tiếp." : "Máy chưa nghe rõ tiếng của bạn. Bạn nói to hơn, để máy gần miệng hơn.", pass: false };
    } catch (e) { r = { err: errMsg(e), pass: false, off: e.code === "aborted" }; } finally { live = ""; }
    if (stopped || my !== token) return; if (r.off) return put(MIC);   // tự bấm Nghe lúc đang thu thì không tính lần nào
    r.n = ++tries;
    if (step === 1 && !r.err && !r.far && scored++ < 2 && r.pct > top) { top = r.pct; const [, , pn, pi] = s.p[i]; log({ k: "doc", n: pn, i: pi, pct: r.pct, bad: r.ok.flatMap((o, k) => (o ? [] : [k])) }); }
    show(r);
  }
  // bước ôn câu cũ (D144): chỉ hiện tiếng Việt, tự nhớ rồi nói. Nói 2 lần máy chưa nhận ra hoặc không nói được thì xếp chữ, xếp sai 2 lần hoặc bấm Không nhớ mới tính là quên (D145)
  let noisy = false, rc = null, kept = rv.length && step === 4 ? 0 : -1;   // rc của câu đang ôn: { ok, how, miss, tile, put[] }
  function drawRecall(res = null) {
    const c = rv[i]; rc ||= { ok: null, miss: 0, tile: noisy || !canHear(), put: [] }; const over = rc.ok !== null, W = (rc.words ||= tiles(c.en)), mix = (rc.mix ||= W.map((_, k) => k).sort((a, b) => W[a].localeCompare(W[b])));
    const later = real && !(c.due > ST.today) ? (rc.ok ? `, ${NEXT_DAYS[Math.min(c.box, 3)]} ngày nữa hỏi lại` : ". Mai tool hỏi lại câu này") : "";
    const msg = over ? (res && rc.after ? sayMsg(res) : rc.ok ? `<b class="en-ok">Đúng, bạn nhớ câu này${later}.</b>` : `Câu này bạn chưa nhớ${later}.`) : res?.err ? `<span class="c-w">${rc.tile ? "Máy chưa cho dùng micro, bạn chạm từng chữ để xếp thành câu." : esc(res.err) + " Hoặc bấm xếp chữ bên dưới."}</span>` : rc.unsure && rc.tile && !rc.miss && !rc.put.length ? `Máy nghe: “${esc(rc.unsure)}”. Có thể máy nghe nhầm, bạn xếp chữ để chắc là bạn nhớ.` : rc.miss ? (rc.tile ? "Chưa đúng thứ tự, bạn xếp lại." : `Máy nghe: “${esc(res?.said || "")}”. Chưa đúng, bạn thử thêm 1 lần.`) : rc.tile ? "Chạm từng chữ để xếp thành câu." : "";
    frame(`<section class="hn-card en-recall"><p class="en-cap">${drill ? "Nói câu này bằng tiếng Anh" : "Câu đã học, nói lại bằng tiếng Anh"}</p><p class="en-ask">${esc(c.vi)}</p>
      ${over ? `<p class="en-en" lang="en">${mark(c.en, res && !res.err ? res.ok : null)}</p><div class="en-two">${ear(c.en)}<button type="button" class="btn small en-ear" data-say="${esc(c.en)}" data-slow="1">Nghe chậm</button></div>` : rc.tile ? `<div class="en-line" lang="en">${rc.put.map((k) => `<button type="button" data-w="${k}">${esc(W[k])}</button>`).join("")}</div><div class="en-tiles" lang="en">${mix.map((k) => `<button type="button" data-w="${k}" ${rc.put.includes(k) ? "disabled" : ""}>${esc(W[k])}</button>`).join("")}</div>` : ""}
      <div class="en-msg" aria-live="polite">${msg}</div>
      ${over ? `<button type="button" class="btn primary block" data-x="next">${i + 1 < rv.length ? "Câu tiếp" : drill ? "Xem kết quả" : "Vào bài mới"}</button>${canHear() && !rc.ok ? `<button type="button" class="hn-link en-again" data-x="mic">Nói theo mẫu</button>` : ""}`
        : `${rc.tile ? "" : micBtn()}<button type="button" class="btn block" data-x="forgot">Không nhớ, xem câu mẫu</button>${rc.tile ? (canHear() ? `<button type="button" class="hn-link en-again" data-x="talk">Nói bằng micro</button>` : "") : `<button type="button" class="hn-link en-again" data-x="tile">Chỗ ồn, máy nghe sai? Xếp chữ</button>`}`}
      ${(mgr || (ST?.free && !drill)) && !over ? `<button type="button" class="hn-link en-again" data-x="skip">Bỏ qua phần ôn</button>` : ""}</section>`, i + 1, rv.length);
  }
  const settle = (ok, how) => { const c = rv[i]; rc.ok = ok; if (ok) kept++; else wrong.push({ en: c.en, vi: c.vi }); log({ k: "nho", n: c.n, i: c.i, ok, how }); };
  function recalled(r) {   // máy nghe xong 1 lần ở bước ôn
    if (rc.ok !== null) rc.after = true; else if (!r.err) { if (r.pass) settle(true, "mic"); else if (++rc.miss >= 2) { rc.tile = true; rc.unsure = r.said; rc.miss = 0; } }
    if (!r.err || rc.ok !== null || canHear()) drawRecall(r); else { rc.tile = true; drawRecall(r); }
    if (rc.ok !== null && !rc.after) say(rv[i].en);
  }
  function drillEnd() {
    hush(); flush(); const bad = wrong;
    body.innerHTML = `<div class="hn en-play"><section class="hn-card en-end ${kept === rv.length ? "ok" : ""}"><h2>Nhớ ${kept}/${rv.length} câu</h2><p>${bad.length ? "Câu quên tool hỏi lại từ ngày mai." : "Bạn nhớ hết các câu vừa ôn."}</p>
      ${bad.length ? `<h4>Câu cần xem lại, chạm để nghe</h4>${bad.map((q) => `<button type="button" class="hn-row hn-nav en-ph" data-say="${esc(q.en)}"><span class="hn-t"><b lang="en">${esc(q.en)}</b><small>${esc(q.vi)}</small></span><span aria-hidden="true">🔊</span></button>`).join("")}` : ""}<button type="button" class="btn primary block" data-x="quit">Xong</button></section></div>`;
  }
  // bước 2: khách nói, mình trả lời
  function drawTalk(res = null, open = false) {
    const [who, en, vi] = s.d[i], me = who === "n", shown = !me || res?.pass || open;
    frame(`<section class="hn-card en-talk">${s.d.slice(Math.max(0, i - 2), i).map(([w, e]) => `<div class="en-b ${w} old"><p lang="en">${esc(e)}</p></div>`).join("")}
      <div class="en-b ${who}"><small>${me ? "Bạn nói" : "Khách nói"}</small>${shown ? `<p lang="en">${me ? mark(en, res?.ok) : esc(en)}</p>` : ""}<p class="en-vi">${esc(vi)}</p>${shown ? ear(en) : ""}</div>
      <div class="en-msg" aria-live="polite">${res ? sayMsg(res) : ""}</div>
      ${shown ? `<button type="button" class="btn primary block" data-x="next">Tiếp</button>` : `${canHear() ? micBtn() : ""}<button type="button" class="btn block" data-x="open">Xem câu mẫu</button>`}</section>`, i + 1, total[2]);
    if (!res && !me) say(en); else if (open && !res) say(en);
  }
  // bước 3: câu hỏi
  function drawQuiz(pick = -1) {
    qs ||= quiz(n); const q = qs[i], ok = pick === q.a;
    frame(`<section class="hn-card en-quiz"><p class="en-cap">${q.k === "nghe" ? q.ask : q.k === "dich" ? "Chọn câu tiếng Anh đúng" : "Bạn trả lời thế nào?"}</p>
      ${q.k === "nghe" ? `<div class="en-two">${ear(q.say, "Nghe lại")}<button type="button" class="btn small en-ear" data-say="${esc(q.say)}" data-slow="1">Nghe chậm</button></div>${pick >= 0 ? `<p class="en-en" lang="en">${esc(q.en)}</p>` : ""}` : `<p class="en-ask" ${q.k === "dap" && q.say ? 'lang="en"' : ""}>${esc(q.ask)}</p>${q.say ? ear(q.say) : ""}`}
      <div class="en-opts">${q.opts.map((o, k) => `<button type="button" data-o="${k}" ${pick >= 0 ? "disabled" : ""} class="${pick < 0 ? "" : k === q.a ? "y" : k === pick ? "x" : ""}">${esc(o)}</button>`).join("")}</div>
      <div class="en-msg" aria-live="polite">${pick < 0 ? "" : ok ? "Đúng rồi." : "Chưa đúng, câu màu xanh mới đúng."}</div>
      ${pick >= 0 ? `<button type="button" class="btn primary block" data-x="next">${i + 1 < qs.length ? "Câu tiếp" : "Xem kết quả"}</button>` : ""}</section>`, i + 1, qs.length);
    if (pick < 0 && q.say) say(q.say); else if (pick >= 0 && q.k !== "nghe") say(q.en);
  }
  let logged = false;
  async function finish() {
    const nx = body.querySelector("[data-x=next],[data-x=save]"); if (nx) nx.disabled = true;   // bấm đúp không ghi 2 lần
    const score = Math.round((right * 100) / qs.length), pass = score >= PASS, bad = wrong; let msg = "", err = "";
    if (real && !day.done && !logged) { logged = true; try { await sending; await rpc("en_log", { p_n: n, p_score: score, ...(out.length ? { p_items: out.slice(0, 40) } : {}) }); out = []; } catch (e) { logged = false; console.warn("Điểm lần đầu:", e); } if (stopped) return; }
    if (pass && real) { try { const r = await rpc("en_finish", { p_n: n, p_score: score, p_secs: secs }); msg = r.message + (r.left ? `. Còn ${r.left} bài phải học hôm nay` : ""); mem.set(null); secs = 0; if (!r.left) setEnDue({ on: true, days: [] }); } catch (e) { err = errMsg(e); } if (stopped) return; }
    step = 3; hush();
    body.innerHTML = `<div class="hn en-play"><section class="hn-card en-end ${pass && !err ? "ok" : "bad"}"><h2>${pass ? "Qua bài" : "Chưa qua, cần đúng từ " + PASS + "%"}</h2><p class="hn-big">${score}<small>%</small></p><p>${err ? esc(err) : esc(msg || (pass ? (trial ? "Bạn đang xem thử, tool không ghi kết quả." : "Bạn luyện thêm, tool không ghi vào tiến độ.") : "Xem lại câu sai bên dưới rồi làm lại, chỉ mất 2 phút."))}</p>
      ${bad.length ? `<h4>Câu cần xem lại, chạm để nghe</h4>${bad.map((q) => `<button type="button" class="hn-row hn-nav en-ph" data-say="${esc(q.en)}"><span class="hn-t"><b lang="en">${esc(q.en)}</b><small>${esc(q.vi || q.ask)}</small></span><span aria-hidden="true">🔊</span></button>`).join("")}` : ""}
      ${err ? `<button type="button" class="btn primary block" data-x="save">Gửi lại kết quả</button>` : pass ? `<button type="button" class="btn primary block" data-x="quit">Xong</button>${real ? `<button type="button" class="btn block" data-x="prog">Xem tiến độ</button>` : ""}` : `<button type="button" class="btn primary block" data-x="redo">Làm lại phần kiểm tra</button><button type="button" class="btn block" data-x="begin">Học lại từ đầu</button>`}</section></div>`;
  }
  body.onclick = async (e) => {
    if (stopped) return;
    const o = e.target.closest("[data-o]");
    if (o) { const q = qs[i], k = Number(o.dataset.o); if (k === q.a) right++; else wrong.push(q); return drawQuiz(k); }
    const w = e.target.closest("[data-w]");
    if (w && rc && rc.ok === null) {
      const k = Number(w.dataset.w), at = rc.put.indexOf(k); if (at >= 0) rc.put.splice(at, 1); else rc.put.push(k);
      if (rc.put.length < rc.words.length) return drawRecall();
      if (rc.put.map((z) => rc.words[z]).join(" ") === rc.words.join(" ")) settle(true, "xep"); else { rc.put = []; if (++rc.miss >= 2) settle(false, "xep"); }
      drawRecall(); if (rc.ok !== null) say(rv[i].en); return;
    }
    const x = e.target.closest("[data-x]")?.dataset.x; if (!x) return; e.stopPropagation();
    if (x === "quit") return quit();
    if (x === "prog") return quit("prog");
    if (x === "begin") { qs = null; right = 0; wrong = []; logged = false; return go(1); }
    if (x === "redo") { qs = null; right = 0; wrong = []; logged = false; return go(3); }
    if (x === "skip") { kept = -1; return go(0); }
    if (x === "tile" || x === "talk") { noisy = rc.tile = x === "tile"; rc.miss = 0; rc.put = []; token++; return drawRecall(); }   // chỗ ồn thì nhớ cho cả lượt ôn
    if (x === "forgot") { token++; settle(false, rc.tile ? "xep" : "mic"); drawRecall(); return say(rv[i].en); }
    if (x === "save") return finish();
    if (x === "mic") return step === 4 ? mic(rv[i].en, recalled) : step === 1 ? mic(s.p[i][0], drawSay) : mic(s.d[i][1], (r) => drawTalk(r, r.n >= 2));
    if (x === "aloud") return drawSay({ aloud: true, pass: true });
    if (x === "open") return drawTalk(null, true);
    if (x === "next") {
      if (step === 4) return i + 1 < rv.length ? go(4, i + 1) : drill ? drillEnd() : go(0);
      if (step === 1) return i + 1 < s.p.length ? go(1, i + 1) : go(2);
      if (step === 2) return i + 1 < s.d.length ? go(2, i + 1) : go(3);
      return i + 1 < qs.length ? go(3, i + 1) : finish();
    }
  };
  ears.watch(tell);
  if (canHear() && ears.can()) ears.load().catch(() => {});   // chuẩn bị sẵn trong lúc NV xem câu đầu, hỏng thì lúc bấm micro thử lại
  onHear((x) => rpc("en_mic_log", { p: { ...x, load: ears.box.ms, app: isStandalone(), ua: navigator.userAgent.slice(0, 160) } }).catch(() => {}));
  draw();
  return { stop: () => { stop(); body.onclick = null; } };
}

// ---------- QL: theo dõi ----------
let TODO = [], GR = new Map();   // GR: staff_id → 1 dòng en_grasp (D144)
async function drawTrack(body, alive) {
  if (!body.querySelector(".en-track")) body.innerHTML = `<div class="empty">Đang tải…</div>`;
  const today = vnToday(), wk = weekStart(today), r = enRule();
  const [er, sh, dv, gr] = await Promise.all([sb.from("en_days").select("*").order("n"), sb.from("shifts").select("staff_id,slots,ranges").eq("d", today), sb.from("agent_items").select("id").eq("kind", "en_off").eq("status", "open"), rpc("en_grasp").catch((e) => { console.warn("Nắm bài:", e); return []; })]);
  if (!alive() || SEG !== "track") return;
  if (er.error) { body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(er.error))}</div></div>`; return; }
  const work = new Set((sh.data || []).filter((x) => x.slots?.length || x.ranges?.length).map((x) => String(x.staff_id))), started = today >= r.from;
  GR = new Map((gr || []).map((g) => [String(g.staff_id), g]));
  const list = visibleStaff().filter((s) => s.dept === r.dept).map((s) => {
    const d = (er.data || []).filter((x) => String(x.staff_id) === String(s.id) && (x.done_at || !x.ahead)), bank = d.filter((x) => x.ahead).length, done = d.filter((x) => x.done_at), now = d.find((x) => x.d === today && !x.ahead), owe = d.filter((x) => !x.done_at && x.missed_at), miss = d.filter((x) => x.miss_n && x.d >= wk).length, lock = d.filter((x) => x.miss_n && x.lock_to >= today).at(-1);
    return { gr: graspOf(GR.get(String(s.id)), d), s, d, bank, done, now, owe, miss, lock, avg: done.length ? Math.round(done.reduce((a, x) => a + (x.score || 0), 0) / done.length) : null, mins: done.length ? Math.round(done.reduce((a, x) => a + (x.secs || 0), 0) / done.length / 60) : null };
  }).sort((a, b) => b.miss - a.miss || b.owe.length - a.owe.length || a.done.length - b.done.length);
  const due = list.filter((x) => work.has(String(x.s.id)) || x.now); TODO = due.filter((x) => (x.now && !x.now.done_at) || x.owe.length).map((x) => String(x.s.id));
  const ok = due.filter((x) => x.now?.done_at).length;
  const stTxt = (x) => (!started && !x.bank ? ["mute", "Chưa bắt đầu"] : x.done.length >= r.days ? ["ok", "Xong 30 bài"] : x.now?.done_at ? ["ok", vnDay(x.now.done_at) < x.now.d ? "Đã học trước" : "Đã học hôm nay"] : x.owe.length ? ["bad", `Nợ ${x.owe.length} bài`] : x.now ? ["warn", "Chưa học hôm nay"] : x.bank ? ["ok", `Học trước ${x.bank} bài`] : work.has(String(x.s.id)) ? ["warn", "Chờ giao bài"] : ["mute", "Hôm nay OFF"]);
  const day = (x, s) => `<div class="en-day"><span>${dow(x.d)} ${dm(x.d)}</span><span>Bài ${x.n}</span><span class="${x.done_at ? "" : x.missed_at ? "c-x" : ""}">${x.done_at ? `${x.first_score != null && x.first_score < x.score ? `${x.first_score}% rồi ` : ""}${x.score}%${x.missed_at ? ", học bù" : x.ahead || (!x.free && vnDay(x.done_at) < x.d) ? ", học trước" : ""}` : x.missed_at ? "Quên" : "Chưa học"}</span>${x.missed_at ? `<button type="button" class="hn-link" data-excuse="${esc(s.id)}" data-d="${x.d}" data-on="${x.excused_by ? 0 : 1}">${x.excused_by ? "Bỏ miễn" : "Miễn"}</button>` : "<span></span>"}</div>`;
  // D161: các bạn học tự nguyện (nhóm EN_RULE.free, trừ Quản lý): chỉ xem đã học mấy bài, không tính quên
  const vol = visibleStaff().filter((s) => s.dept !== "Quản Lý" && s.dept !== r.dept && (r.free || []).includes(s.dept)).map((s) => { const d = (er.data || []).filter((x) => String(x.staff_id) === String(s.id) && x.done_at); return { s, n: d.length, avg: d.length ? Math.round(d.reduce((a, x) => a + (x.score || 0), 0) / d.length) : null, last: d.map((x) => vnDay(x.done_at)).sort().at(-1) }; }).sort((a, b) => b.n - a.n);
  body.innerHTML = `<div class="hn en-track">${dv.data?.length ? `<button type="button" class="hn-approve hn-late" data-duyet><b>${dv.data.length}</b><span>bạn quên từ 4 lần trong tuần<small>Vào Duyệt để chọn ngày cho OFF ca</small></span><i aria-hidden="true">›</i></button>` : ""}
    <section class="hn-card"><div class="hn-h"><h2>${started ? `Hôm nay ${ok}/${due.length} bạn đã học` : `Bắt đầu từ ngày ${dm(r.from)}`}</h2><span>Hạn ${esc(r.hm)} mỗi ngày làm việc</span></div>
      ${started && TODO.length ? `<button type="button" class="btn block" data-remind style="margin-top:12px">Nhắc ${TODO.length} bạn chưa học</button>` : ""}</section>
    ${weekHtml(list)}
    <section class="hn-card"><div class="hn-h"><h2>Tiến độ từng bạn</h2></div>${list.map((x) => { const [c, t] = stTxt(x);
      return `<details class="en-p" data-k="${esc(x.s.id)}"><summary><span class="hn-t"><b>${esc(shortName(x.s.name))}</b><small>${x.done.length}/${r.days} bài${x.avg === null ? "" : `, đúng ${x.avg}%, ${Math.max(1, x.mins)} phút mỗi bài`}${x.miss ? `, tuần này quên ${x.miss} lần` : ""}</small>${x.gr.v.st ? `<small class="${x.gr.v.st === "bad" ? "c-x" : "en-ok"}">${x.gr.v.t}${x.gr.v.why.length ? `: ${esc(x.gr.v.why[0])}` : ""}</small>` : ""}${micLine(x.gr.g)}${x.lock ? `<small class="c-x">Khoá đăng ký bận ${dm(x.lock.lock_from)} tới ${dm(x.lock.lock_to)}</small>` : ""}</span><span class="pill ${c}">${t}</span></summary>
        ${x.done.length ? graspHtml(x.s.id, x.gr) : ""}${x.d.length ? [...x.d].reverse().slice(0, 14).map((y) => day(y, x.s)).join("") : `<p class="hn-none">Chưa có bài nào.</p>`}</details>`; }).join("") || `<p class="hn-none">Chưa có nhân viên ${esc(r.dept)}.</p>`}</section>
    ${vol.length ? `<section class="hn-card en-vol"><div class="hn-h"><h2>Học tự nguyện</h2><span>Không bắt buộc, không tính quên</span></div>${vol.map((x) => `<div class="hn-row"><span class="hn-t"><b>${esc(shortName(x.s.name))}</b><small>${esc(x.s.dept)}${x.n ? `, đúng ${x.avg}%, học gần nhất ${dm(x.last)}` : ", chưa học bài nào"}</small></span><span class="hn-n"><b>${x.n}/${r.days}</b></span></div>`).join("")}</section>` : ""}
    <p class="hn-note">Học trước được tính, tối đa ${r.per} bài một ngày, tới ngày làm việc tool tự trừ. Quên lần 1 học bù, lần 2 khoá đăng ký bận / OFF 1 tuần, lần 3 khoá 2 tuần, lần 4 vào Duyệt để bạn cho OFF ca. Bấm tên để xem bạn đó nắm bài tới đâu, câu nào còn yếu, và miễn khi có lý do.</p><p class="hn-note">Cần kèm thêm khi có 1 trong 4 dấu hiệu dưới 60%: kiểm tra miệng, nhớ câu cũ, nói, làm lần đầu. Máy chấm nói theo từ nhận ra được, chưa chấm giọng.</p></div>`;
}
async function excuse(id, d, on) {
  if (!(await confirmBox(on ? "Miễn lần quên này?" : "Bỏ miễn?", on ? `Ngày ${dm(d)} của ${esc(shortName(staffById(id)?.name || id))} không tính là quên, tool đếm lại cả tuần và mở khoá nếu đủ điều kiện. Bài vẫn phải học bù.` : "Lần quên này được tính lại.", on ? "Miễn" : "Bỏ miễn"))) return false;
  try { toast((await rpc("en_excuse", { p_staff: id, p_d: d, p_on: on })).message, 3500); return true; } catch (e) { toast(errMsg(e), 5000); return false; }
}
async function remind(b) {
  b.disabled = true;
  try { const r = await callFn("push", { mode: "send", ids: TODO, title: "Bạn chưa học Tiếng Anh hôm nay", body: `Khoảng 12 phút, xong trước ${enRule().hm}. Mở tool, bấm Tiếng Anh.`, tag: "en-ql" }); toast(r.message || "Đã nhắc", 4000); } catch (e) { toast(errMsg(e), 5000); b.disabled = false; }
}
