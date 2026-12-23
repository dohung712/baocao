// D139 🗣️ Tiếng Anh Topzone (chủ quản 23/12/2026). NV: Bài hôm nay · Tiến độ (D141: 30 bài + kết quả từng bài) · Tra câu. QL: Theo dõi · Lộ trình (xem thử) · Tra câu.
//   1 bài ≈ 10 phút: nghe và nói 6 câu → đóng vai 1 hội thoại → 8 câu hỏi, đúng từ 80% mới qua. Nội dung: en-lessons.js, tính toán: lib-english.js
//   Tiến độ, đếm quên, khoá đăng ký: SQL 002070 (en_state, en_finish, en_excuse, en_tick). Đang học dở thì nhớ trên máy
import { $, esc, toast, confirmBox, vnToday, dm, dow, shortName, weekStart } from "../ui.js";
import { sb, S, rpc, errMsg, isManager, visibleStaff, staffById, callFn } from "../store.js";
import { LESSONS, GROUPS, lesson, heard, quiz, session, find, progress, longMins, PASS, SAY_OK } from "../lib-english.js";
import { enRule, enNext, setEnDue } from "../en-card.js";
import { say, hear, hush, canSay, canHear } from "../en-audio.js";

const LS = "thidua-v2-en";
const mem = { get() { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch { return null; } }, set(v) { try { v ? localStorage.setItem(LS, JSON.stringify(v)) : localStorage.removeItem(LS); } catch { /* bỏ qua */ } } };
const ear = (en, label = "Nghe") => `<button type="button" class="btn small en-ear" data-say="${esc(en)}">🔊 ${label}</button>`;
let ST = null, SEG = "", Q = "", G = -1;

export async function render(view, _p, { go } = {}) {
  const mgr = isManager(), segs = mgr ? [["track", "Theo dõi"], ["path", "Lộ trình"], ["find", "Tra câu"]] : [["now", "Bài hôm nay"], ["prog", "Tiến độ"], ["find", "Tra câu"]];
  if (!segs.some(([k]) => k === SEG)) SEG = segs[0][0];
  view.innerHTML = `<div class="page-h"><div><h1>Tiếng Anh</h1><p>${mgr ? "30 bài giao tiếp cho nhân viên Topzone, mỗi ngày làm việc 1 bài" : "Mỗi ngày làm việc 1 bài, khoảng 10 phút"}</p></div></div><div class="en"><div class="seg en-seg">${segs.map(([k, l]) => `<button type="button" data-seg="${k}">${l}</button>`).join("")}</div><div class="en-body"></div></div>`;
  const root = view.querySelector(".en"), body = root.querySelector(".en-body"), alive = () => body.isConnected;
  let player = null;
  const draw = async () => {
    player?.stop(); player = null; root.classList.remove("busy");
    root.querySelectorAll("[data-seg]").forEach((b) => b.classList.toggle("on", b.dataset.seg === SEG));
    if (SEG === "find") return drawFind(body);
    if (SEG === "track") return drawTrack(body, alive);
    const paint = () => { body.innerHTML = SEG === "now" ? nowHtml() : SEG === "prog" ? progHtml() : pathHtml(); };
    if (mgr) return paint();
    if (ST) paint(); else body.innerHTML = `<div class="empty">Đang tải…</div>`;   // có sẵn thì hiện ngay, rồi hỏi lại máy chủ
    const seg = SEG, old = JSON.stringify(ST);
    try { ST = await rpc("en_state"); } catch (e) { if (alive() && !ST) body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; return; }
    setEnDue(ST);
    if (alive() && !player && SEG === seg && JSON.stringify(ST) !== old) paint();
  };
  const start = (n) => {
    const x = mgr ? null : enNext(ST);   // còn nợ bài trước thì mở bài đó, máy chủ cũng chỉ nhận theo thứ tự
    if (x && x.n < n && ST.days.some((d) => d.n === n && !d.done)) { toast(`Học bù bài ${x.n} trước rồi tới bài ${n}`, 3500); n = x.n; }
    root.classList.add("busy"); player = play(body, n, { mgr, done: (seg) => { if (seg) SEG = seg; return draw(); } }); window.scrollTo(0, 0);
  };
  root.onclick = async (e) => {
    const sg = e.target.closest("[data-seg]"); if (sg) { SEG = sg.dataset.seg; return draw(); }
    const s = e.target.closest("[data-say]"); if (s) { if (!canSay()) return toast("Máy này chưa đọc được tiếng Anh, bạn mở bằng Chrome hoặc Safari", 4000); return say(s.dataset.say, s.dataset.slow === "1"); }
    const to = e.target.closest("[data-to]"); if (to) { SEG = to.dataset.to; window.scrollTo(0, 0); return draw(); }
    const l = e.target.closest("[data-lesson]"); if (l) return start(Number(l.dataset.lesson));
    const c = e.target.closest("[data-g]"); if (c) { G = Number(c.dataset.g); return drawFind(body); }
    const ex = e.target.closest("[data-excuse]"); if (ex) { if (await excuse(ex.dataset.excuse, ex.dataset.d, ex.dataset.on === "1")) draw(); return; }
    if (e.target.closest("[data-remind]")) return remind(e.target.closest("[data-remind]"));
    if (e.target.closest("[data-duyet]")) return go?.("duyet");
  };
  await draw();
  return () => { player?.stop(); hush(); };
}

// ---------- NV: bài hôm nay ----------
const isTest = (l) => !!l.test;
const lockTxt = (l) => l.map((x) => `${dm(x.from)} tới ${dm(x.to)}`).join(", ");
function nowHtml() {
  if (!ST.on) return `<div class="hn"><section class="hn-card"><p class="hn-none">Tab này dành cho nhân viên Topzone.</p></section></div>`;
  const days = ST.days, x = enNext(ST), pr = progress(days, ST.rule.days), { done, total } = pr, owe = days.filter((d) => !d.done && d.missed), saved = mem.get();
  const before = ST.today < ST.rule.from, l = x ? lesson(x.n) : null, nextN = Math.min(total, days.length + 1);
  const k = Number(ST.week_miss) || 0;
  const rule = k === 0 ? "" : k === 1 ? "Tuần này bạn quên 1 lần. Quên lần 2 thì bị khoá đăng ký bận / OFF 1 tuần." : k === 2 ? "Tuần này bạn quên 2 lần. Quên lần 3 thì bị khoá đăng ký bận / OFF 2 tuần." : k === 3 ? "Tuần này bạn quên 3 lần. Quên lần 4 thì quản lý xét cho OFF ca." : `Tuần này bạn quên ${k} lần, quản lý đang xét cho OFF ca.`;
  const hero = l ? `<section class="hn-card en-hero ${x.missed ? "bad" : ""}"><p class="en-cap">${x.missed ? `Học bù bài ngày ${dm(x.d)}` : "Bài hôm nay"}</p><h2>Bài ${l.n}. ${esc(l.t)}</h2><p>${esc(l.goal)}</p>
      <button type="button" class="btn primary block" data-lesson="${l.n}">${saved?.n === l.n && saved.d === ST.today ? "Học tiếp" : "Bắt đầu học"}</button>
      <p class="hn-note">${owe.length && !(owe.length === 1 && days.filter((d) => !d.done).length === 1) ? `Còn ${days.filter((d) => !d.done).length} bài, học lần lượt từ bài cũ. ` : ""}Xong trước ${esc(ST.rule.hm)} hôm nay.</p></section>`
    : `<section class="hn-card en-hero ok"><h2>${done >= total ? "Bạn đã học xong 30 bài" : before ? `Bắt đầu từ ngày ${dm(ST.rule.from)}` : ST.work ? "Bạn đã xong bài hôm nay" : "Hôm nay không có bài"}</h2>
      <p>${done >= total ? "Vào Tra câu để ôn khi cần." : before ? "Mỗi ngày làm việc tool giao 1 bài. Bạn học thử trước được." : ST.work ? "Mai có bài mới. Muốn học lại bài cũ thì mở Tiến độ." : "Ngày OFF hoặc chưa có lịch ca thì không giao bài."}</p>
      ${done < total ? `<button type="button" class="btn block" data-lesson="${nextN}">Xem trước bài ${nextN}</button>` : ""}</section>`;
  return `<div class="hn">${ST.locks.length ? `<div class="banner bad"><div><b>Đang bị khoá đăng ký bận / OFF</b>Từ ${lockTxt(ST.locks)} vì quên bài Tiếng Anh. Cần nghỉ thì gặp quản lý.</div></div>` : ""}
    ${hero}${rule ? `<div class="hn-warn">${rule}</div>` : ""}
    <button type="button" class="hn-card en-go" data-to="prog"><span><b>Đã học ${done}/${total} bài</b>${pr.avg === null ? "" : `<small>Đúng trung bình ${pr.avg}%</small>`}</span><em>Xem kết quả ›</em><span class="hn-bar"><i style="width:${(done * 100) / total}%"></i></span></button>
    <details class="hn-card en-rule"><summary>Quy định học</summary><p>Mỗi ngày làm việc 1 bài, xong trước ${esc(ST.rule.hm)}. Không cộng sao, không trừ sao. Đếm số lần quên theo tuần, thứ 2 tới chủ nhật:</p>
      <ul><li>Lần 1: cảnh báo, ngày làm việc kế tiếp học bù</li><li>Lần 2: không đăng ký bận / OFF được 1 tuần</li><li>Lần 3: không đăng ký bận / OFF được 2 tuần</li><li>Lần 4: quản lý xét cho OFF ca</li></ul><p>Khi bấm micro, điện thoại tự nhận giọng nói. Tool không ghi âm, không lưu tiếng của bạn.</p></details></div>`;
}

// ---------- NV: tiến độ và kết quả (D141) ----------
const row = (l) => `<button type="button" class="hn-row hn-nav" data-lesson="${l.n}"><span class="en-n">${l.n}</span><span class="hn-t"><b>${esc(l.t)}</b><small>${isTest(l) ? esc(l.goal) : esc(GROUPS[l.g])}</small></span><i aria-hidden="true">›</i></button>`;
const CELL = { ok: "xong đúng hạn", late: "đã học bù", owe: "còn nợ", now: "bài hôm nay", "": "chưa tới" };
const vnDay = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(t));
function progHtml() {
  if (!ST.on) return nowHtml();
  const pr = progress(ST.days, ST.rule.days), shown = 5, has = new Set(pr.cells.map((c) => c.st)), num = (v, l) => `<div><dt>${l}</dt><dd>${v}</dd></div>`;
  const res = ST.days.filter((d) => d.done || d.missed || d.d === ST.today).sort((a, b) => b.n - a.n), next = LESSONS.filter((l) => l.n > ST.days.length && l.n <= pr.total);
  const line = (d) => { const l = lesson(d.n), at = d.done && vnDay(d.done), mins = Math.max(1, Math.round((d.secs || 0) / 60));
    const sub = d.done ? `${dow(d.d)} ${dm(d.d)}${d.missed ? `, học bù ${dm(at)}` : ""}, ${mins} phút` : d.excused ? `Ngày ${dm(d.d)} được miễn, vẫn cần học bù` : d.missed ? `Quên ngày ${dm(d.d)}, cần học bù` : `Xong trước ${esc(ST.rule.hm)}`;
    return `<button type="button" class="hn-row hn-nav" data-lesson="${d.n}"><span class="hn-t"><b>Bài ${d.n}. ${esc(l.t)}</b><small>${sub}</small></span>${d.done ? `<span class="hn-n"><b>${d.score}%</b></span>` : `<span class="pill ${d.missed ? "bad" : "info"}">${d.missed ? "Còn nợ" : "Hôm nay"}</span>`}<i aria-hidden="true">›</i></button>`; };
  return `<div class="hn en-prog"><section class="hn-card"><div class="hn-h"><h2>Tiến độ</h2><span>${pr.left ? `Còn ${pr.left} bài` : "Đã xong cả lộ trình"}</span></div>
      <p class="hn-big">${pr.done}<small>/${pr.total} bài</small></p>
      ${pr.done ? `<dl class="en-nums">${num(pr.avg + "%", "Đúng trung bình")}${num(`${pr.onTime}/${pr.due}`, "Đúng hạn")}${num(longMins(Math.max(1, pr.mins)), "Đã học")}</dl>` : ""}
      <div class="en-cells">${pr.cells.map((c) => `<button type="button" class="${c.st}" data-lesson="${c.n}" aria-label="Bài ${c.n}, ${CELL[c.st]}${c.score === null ? "" : `, đúng ${c.score}%`}">${c.n}</button>`).join("")}</div>
      <p class="en-keys">${["ok", "late", "owe", "now", ""].filter((k) => has.has(k)).map((k) => `<span><i class="${k}"></i>${CELL[k][0].toUpperCase() + CELL[k].slice(1)}</span>`).join("")}</p><p class="hn-note">Bài 15 và bài 30 là kiểm tra. Chạm vào số để mở bài.</p></section>
    <section class="hn-card"><div class="hn-h"><h2>Kết quả từng bài</h2></div>${res.length ? res.slice(0, shown).map(line).join("") : `<p class="hn-none">Chưa có kết quả. Học xong bài đầu tiên là điểm hiện ở đây.</p>`}
      ${res.length > shown ? `<details class="en-more" data-k="cu"><summary>Xem ${res.length - shown} bài trước</summary>${res.slice(shown).map(line).join("")}</details>` : ""}${pr.done ? `<p class="hn-note">Học lại bài cũ thì tool giữ điểm cao nhất.</p>` : ""}</section>
    ${next.length ? `<details class="hn-card en-more"><summary>${next.length} bài sắp tới</summary>${next.map(row).join("")}</details>` : ""}</div>`;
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
function play(body, n, { mgr, done }) {
  const l = lesson(n), day = ST?.days?.find((d) => d.n === n), trial = mgr || !!S.me?.viewAs, real = !trial && !!day, saved = mem.get(), back = real && saved?.n === n && saved.d === vnToday();
  const s = session(n); let step = back ? saved.step : 0, i = back ? saved.i : 0, secs = back ? saved.secs : 0, qs = null, right = 0, wrong = [], stopped = false, token = 0;
  if (step === 3 || (step === 1 && i >= s.p.length) || (step === 2 && i >= s.d.length)) i = 0;
  if (step === 1 && isTest(l)) i = 0;   // bài kiểm tra rút câu mới mỗi lần mở
  const tick = setInterval(() => { if (document.visibilityState === "visible") secs++; }, 1000);
  const keep = () => real && !day.done && mem.set({ n, d: vnToday(), step, i, secs });
  const stop = () => { stopped = true; token++; clearInterval(tick); hush(); };
  const quit = (seg) => { stop(); done(seg); };
  const total = [0, s.p.length, s.d.length, 0], NAME = ["", "Nghe và nói", "Đóng vai", "Kiểm tra"];
  const frame = (inner, pos, max) => { body.innerHTML = `<div class="hn en-play"><div class="en-top"><button type="button" class="hn-link" data-x="quit">‹ Thoát</button><b>${step ? NAME[step] : `Bài ${n}`}</b><span>${max ? `${pos}/${max}` : ""}</span></div>${max ? `<div class="hn-bar"><i style="width:${(pos * 100) / max}%"></i></div>` : ""}${inner}</div>`; keep(); body.firstElementChild.scrollIntoView({ block: "nearest" }); };
  const go = (st, k = 0) => { step = st; i = k; token++; hush(); draw(); };

  function draw() {
    if (stopped) return;
    if (step === 0) return frame(`<section class="hn-card en-intro"><h2>Bài ${n}. ${esc(l.t)}</h2><p>${esc(l.goal)}</p>
        ${l.tip.length ? `<h4>Từ dễ đọc sai, chạm để nghe</h4><div class="en-tips">${l.tip.map(([w, p, v]) => `<button type="button" data-say="${esc(w)}"><b lang="en">${esc(w)}</b><span>${esc(p)}</span><small>${esc(v)}</small></button>`).join("")}</div>` : `<p class="hn-note">8 câu nói lại, 1 hội thoại và 16 câu hỏi lấy từ các bài đã học.</p>`}
        ${l.note ? `<h4>Phải nói đúng</h4><p class="en-note">${esc(l.note)}</p>` : ""}
        ${real ? "" : `<p class="hn-note">${trial ? "Bạn đang xem thử, tool không ghi kết quả." : "Bài này chưa tới ngày học. Bạn luyện trước được, chưa tính vào tiến độ."}</p>`}
        <button type="button" class="btn primary block" data-x="begin">Bắt đầu</button></section>`);
    if (step === 1) return drawSay();
    if (step === 2) return drawTalk();
    return drawQuiz();
  }
  const micBtn = () => (canHear() ? `<button type="button" class="btn primary block" data-x="mic">🎤 Bấm rồi nói</button>` : `<button type="button" class="btn primary block" data-x="aloud">Mình đã đọc to</button>`);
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
  const sayMsg = (r) => (r.err ? `<span class="c-w">${esc(r.err)}</span>` : r.aloud ? "Tốt, đọc to mỗi ngày là quen miệng." : r.pct >= 90 ? `Rất tốt, đúng ${r.pct}%.` : r.pass ? `Khách nghe hiểu được, đúng ${r.pct}%. Từ gạch chân là từ nên đọc lại.` : `Máy nghe: “${esc(r.said)}”. Đúng ${r.pct}%, bạn nghe lại rồi thử thêm.`);
  let tries = 0;
  async function mic(en, show) {
    const my = ++token, b = body.querySelector("[data-x=mic]"); if (b) { b.disabled = true; b.textContent = "Đang nghe…"; b.classList.add("on"); }
    let r;
    try { const alts = await hear(), best = alts.map((a) => ({ ...heard(en, a), said: a })).sort((x, y) => y.pct - x.pct)[0]; r = { ...best, pass: best.pct >= SAY_OK }; } catch (e) { r = { err: errMsg(e), pass: false }; }
    if (stopped || my !== token) return; r.n = ++tries; show(r);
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
  async function finish() {
    const score = Math.round((right * 100) / qs.length), pass = score >= PASS, bad = wrong; let msg = "", err = "";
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
    const x = e.target.closest("[data-x]")?.dataset.x; if (!x) return; e.stopPropagation();
    if (x === "quit") return quit();
    if (x === "prog") return quit("prog");
    if (x === "begin") { tries = 0; qs = null; right = 0; wrong = []; return go(1); }
    if (x === "redo") { qs = null; right = 0; wrong = []; return go(3); }
    if (x === "save") return finish();
    if (x === "mic") return step === 1 ? mic(s.p[i][0], drawSay) : mic(s.d[i][1], (r) => drawTalk(r, r.n >= 2));
    if (x === "aloud") return drawSay({ aloud: true, pass: true });
    if (x === "open") return drawTalk(null, true);
    if (x === "next") {
      tries = 0;
      if (step === 1) return i + 1 < s.p.length ? go(1, i + 1) : go(2);
      if (step === 2) return i + 1 < s.d.length ? go(2, i + 1) : go(3);
      return i + 1 < qs.length ? go(3, i + 1) : finish();
    }
  };
  draw();
  return { stop: () => { stop(); body.onclick = null; } };
}

// ---------- QL: theo dõi ----------
let TODO = [];
async function drawTrack(body, alive) {
  if (!body.querySelector(".en-track")) body.innerHTML = `<div class="empty">Đang tải…</div>`;
  const today = vnToday(), wk = weekStart(today), r = enRule();
  const [er, sh, dv] = await Promise.all([sb.from("en_days").select("*").order("n"), sb.from("shifts").select("staff_id,slots,ranges").eq("d", today), sb.from("agent_items").select("id").eq("kind", "en_off").eq("status", "open")]);
  if (!alive() || SEG !== "track") return;
  if (er.error) { body.innerHTML = `<div class="banner bad"><div>${esc(errMsg(er.error))}</div></div>`; return; }
  const work = new Set((sh.data || []).filter((x) => x.slots?.length || x.ranges?.length).map((x) => String(x.staff_id))), started = today >= r.from;
  const list = visibleStaff().filter((s) => s.dept === r.dept).map((s) => {
    const d = (er.data || []).filter((x) => String(x.staff_id) === String(s.id)), done = d.filter((x) => x.done_at), now = d.find((x) => x.d === today), owe = d.filter((x) => !x.done_at && x.missed_at), miss = d.filter((x) => x.miss_n && x.d >= wk).length, lock = d.filter((x) => x.miss_n && x.lock_to >= today).at(-1);
    return { s, d, done, now, owe, miss, lock, avg: done.length ? Math.round(done.reduce((a, x) => a + (x.score || 0), 0) / done.length) : null, mins: done.length ? Math.round(done.reduce((a, x) => a + (x.secs || 0), 0) / done.length / 60) : null };
  }).sort((a, b) => b.miss - a.miss || b.owe.length - a.owe.length || a.done.length - b.done.length);
  const due = list.filter((x) => work.has(String(x.s.id)) || x.now); TODO = due.filter((x) => (x.now && !x.now.done_at) || x.owe.length).map((x) => String(x.s.id));
  const ok = due.filter((x) => x.now?.done_at).length;
  const stTxt = (x) => (!started ? ["mute", "Chưa bắt đầu"] : x.done.length >= r.days ? ["ok", "Xong 30 bài"] : x.now?.done_at ? ["ok", "Đã học hôm nay"] : x.owe.length ? ["bad", `Nợ ${x.owe.length} bài`] : x.now ? ["warn", "Chưa học hôm nay"] : work.has(String(x.s.id)) ? ["warn", "Chờ giao bài"] : ["mute", "Hôm nay OFF"]);
  const day = (x, s) => `<div class="en-day"><span>${dow(x.d)} ${dm(x.d)}</span><span>Bài ${x.n}</span><span class="${x.done_at ? "" : x.missed_at ? "c-x" : ""}">${x.done_at ? `${x.score}%${x.missed_at ? ", học bù" : ""}` : x.missed_at ? "Quên" : "Chưa học"}</span>${x.missed_at ? `<button type="button" class="hn-link" data-excuse="${esc(s.id)}" data-d="${x.d}" data-on="${x.excused_by ? 0 : 1}">${x.excused_by ? "Bỏ miễn" : "Miễn"}</button>` : "<span></span>"}</div>`;
  body.innerHTML = `<div class="hn en-track">${dv.data?.length ? `<button type="button" class="hn-approve hn-late" data-duyet><b>${dv.data.length}</b><span>bạn quên từ 4 lần trong tuần<small>Vào Duyệt để chọn ngày cho OFF ca</small></span><i aria-hidden="true">›</i></button>` : ""}
    <section class="hn-card"><div class="hn-h"><h2>${started ? `Hôm nay ${ok}/${due.length} bạn đã học` : `Bắt đầu từ ngày ${dm(r.from)}`}</h2><span>Hạn ${esc(r.hm)} mỗi ngày làm việc</span></div>
      ${started && TODO.length ? `<button type="button" class="btn block" data-remind style="margin-top:12px">Nhắc ${TODO.length} bạn chưa học</button>` : ""}</section>
    <section class="hn-card"><div class="hn-h"><h2>Tiến độ từng bạn</h2></div>${list.map((x) => { const [c, t] = stTxt(x);
      return `<details class="en-p" data-k="${esc(x.s.id)}"><summary><span class="hn-t"><b>${esc(shortName(x.s.name))}</b><small>${x.done.length}/${r.days} bài${x.avg === null ? "" : `, đúng ${x.avg}%, ${Math.max(1, x.mins)} phút mỗi bài`}${x.miss ? `, tuần này quên ${x.miss} lần` : ""}</small>${x.lock ? `<small class="c-x">Khoá đăng ký bận ${dm(x.lock.lock_from)} tới ${dm(x.lock.lock_to)}</small>` : ""}</span><span class="pill ${c}">${t}</span></summary>
        ${x.d.length ? [...x.d].reverse().slice(0, 14).map((y) => day(y, x.s)).join("") : `<p class="hn-none">Chưa có bài nào.</p>`}</details>`; }).join("") || `<p class="hn-none">Chưa có nhân viên ${esc(r.dept)}.</p>`}</section>
    <p class="hn-note">Quên lần 1 học bù, lần 2 khoá đăng ký bận / OFF 1 tuần, lần 3 khoá 2 tuần, lần 4 vào Duyệt để bạn cho OFF ca. Bấm tên để xem từng ngày và miễn khi bạn đó có lý do.</p></div>`;
}
async function excuse(id, d, on) {
  if (!(await confirmBox(on ? "Miễn lần quên này?" : "Bỏ miễn?", on ? `Ngày ${dm(d)} của ${esc(shortName(staffById(id)?.name || id))} không tính là quên, tool đếm lại cả tuần và mở khoá nếu đủ điều kiện. Bài vẫn phải học bù.` : "Lần quên này được tính lại.", on ? "Miễn" : "Bỏ miễn"))) return false;
  try { toast((await rpc("en_excuse", { p_staff: id, p_d: d, p_on: on })).message, 3500); return true; } catch (e) { toast(errMsg(e), 5000); return false; }
}
async function remind(b) {
  b.disabled = true;
  try { const r = await callFn("push", { mode: "send", ids: TODO, title: "Bạn chưa học Tiếng Anh hôm nay", body: `Khoảng 10 phút, xong trước ${enRule().hm}. Mở tool, bấm Tiếng Anh.`, tag: "en-ql" }); toast(r.message || "Đã nhắc", 4000); } catch (e) { toast(errMsg(e), 5000); b.disabled = false; }
}
