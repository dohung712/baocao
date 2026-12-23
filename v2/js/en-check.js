// D144 Tiếng Anh Topzone, phần của quản lý: Nắm bài (điểm nói, nhớ câu cũ, câu hay sai) + Kiểm tra miệng 5 tình huống mỗi tuần
//   Số liệu: SQL en_grasp · lưu: en_oral_save · chọn tình huống và kết luận: lib-english.js (oralSet, verdict)
import { esc, toast, dm, shortName, weekStart, vnToday } from "./ui.js";
import { rpc, errMsg, staffById } from "./store.js";
import { oralSet, verdict, phrase, badWords, ORAL } from "./lib-english.js";

const avg = (l) => (l.length ? Math.round(l.reduce((a, x) => a + x, 0) / l.length) : null);
// g: 1 dòng của en_grasp · days: các dòng en_days của bạn đó
export function graspOf(g, days) {
  const f = days.filter((x) => x.first_score != null).map((x) => x.first_score), first = avg(f), oral = g?.oral?.[0] || null;
  return { g, first, oral, v: verdict({ oral, asked: g?.asked, know: g?.know, said: g?.said, say: g?.say, first, firsts: f.length }), week: !!oral && oral.d >= weekStart(vnToday()), can: oralSet({ done: g?.done || [] }).length >= 3 };
}
// D147: 2 ngày gần đây bạn đó bấm micro từ 3 lần mà quá nửa máy không nghe được thì báo quản lý, kèm lý do gần nhất
const WHY = { NotAllowedError: "chưa bấm Cho phép micro", mang: "mạng yếu, chưa tải xong bộ nghe", may: "máy không chạy được bộ nghe", im: "nói nhỏ hoặc chỗ ồn", treo: "chưa bấm Cho phép, hoặc cần đóng hẳn tool rồi mở lại" };
export const micLine = (g) => (g?.mic?.n >= 3 && g.mic.ok * 2 < g.mic.n ? `<small class="c-x">Micro chưa nghe được: ${g.mic.n - g.mic.ok}/${g.mic.n} lần, ${WHY[g.mic.why] || "micro bận hoặc bị tắt tiếng"}</small>` : "");
const nums = (l) => `<dl class="en-nums en-nums2">${l.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
export const oralLine = (o) => (o ? `Đạt ${o.ok}/${o.total} ngày ${dm(o.d)}` : "Chưa kiểm tra lần nào");
// Khối Nắm bài trong thẻ của từng bạn
export function graspHtml(id, x) {
  const g = x.g; if (!g) return "";
  const miss = (x.oral?.items || []).filter((o) => !o.ok);
  return `<div class="en-grasp">${x.v.why.length > 1 ? `<p class="en-ver bad"><b>Cần kèm vì</b><span>${esc(x.v.why.join(", "))}</span></p>` : x.v.st ? "" : `<p class="en-ver"><b>${x.v.t}</b><span>Cần hỏi lại từ 5 câu cũ hoặc 1 lần kiểm tra miệng</span></p>`}
    ${nums([["Nói đúng", g.say == null ? "Chưa có" : g.say + "%"], ["Nhớ câu cũ", g.asked ? `${g.know}/${g.asked}` : "Chưa có"], ["Làm lần đầu", x.first == null ? "Chưa có" : x.first + "%"], ["Kiểm tra miệng", x.oral ? `${x.oral.ok}/${x.oral.total}` : "Chưa có"]])}
    ${g.weak?.length ? `<h4>Câu còn yếu, chạm để nghe</h4>${g.weak.map((c) => { const p = phrase(c.n, c.i), w = badWords(c); return p ? `<button type="button" class="hn-row hn-nav en-ph" data-say="${esc(p.en)}"><span class="hn-t"><b lang="en">${esc(p.en)}</b><small>Bài ${c.n}, ${c.last === false ? `quên${c.miss > 1 ? ` ${c.miss} lần` : ""}` : `nói đúng ${c.say}%`}${w.length ? `, đọc sai: <span lang="en">${esc(w.join(", "))}</span>` : ""}</small></span><span aria-hidden="true">🔊</span></button>` : ""; }).join("")}` : ""}
    ${miss.length ? `<h4>Kiểm tra miệng ngày ${dm(x.oral.d)} chưa đạt</h4><ul class="en-miss">${miss.map((o) => `<li>Bài ${Number(o.n)}: ${esc(ORAL[o.n]?.[o.k]?.[1] || "")}</li>`).join("")}</ul>` : ""}
    ${x.can ? `<button type="button" class="btn block" data-oral="${esc(id)}">${x.week ? "Kiểm tra miệng lại" : "Kiểm tra miệng, 3 phút"}</button>` : ""}</div>`;
}
// Thẻ Kiểm tra miệng tuần này: list = [{ s, gr }]
export function weekHtml(list) {
  const can = list.filter((x) => x.gr.can || x.gr.week); if (!can.length) return "";
  const left = can.filter((x) => !x.gr.week), ok = can.length - left.length;
  return `<section class="hn-card en-wk"><div class="hn-h"><h2>Kiểm tra miệng tuần này</h2><span>${ok}/${can.length} bạn</span></div>
    ${left.length ? `<p class="hn-note">Bạn đóng vai khách, 5 tình huống, khoảng 3 phút mỗi bạn.</p>${left.map((x) => `<button type="button" class="hn-row hn-nav" data-oral="${esc(x.s.id)}"><span class="hn-t"><b>${esc(shortName(x.s.name))}</b><small>${oralLine(x.gr.oral)}</small></span><i aria-hidden="true">›</i></button>`).join("")}` : `<p class="hn-none">Đã kiểm tra đủ. Thứ 2 tuần sau tool mở lượt mới.</p>`}</section>`;
}

// ---------- Kiểm tra miệng 1 bạn ----------
export function playOral(body, id, g, { done }) {
  const set = oralSet({ done: g.done, weak: g.weak, oral: g.oral }), ok = new Array(set.length).fill(null), name = esc(shortName(staffById(id)?.name || id));
  let i = 0, stopped = false;
  const stop = () => { stopped = true; body.onclick = null; }, quit = () => { stop(); done(); };
  const frame = (mid, pos, inner) => { body.innerHTML = `<div class="hn en-play"><div class="en-top"><button type="button" class="hn-link" data-x="quit">‹ Thoát</button><b>${mid}</b><span>${pos ? `${pos}/${set.length}` : ""}</span></div>${pos ? `<div class="hn-bar"><i style="width:${(pos * 100) / set.length}%"></i></div>` : ""}${inner}</div>`; };
  function draw() {
    const x = set[i], note = x.ask.startsWith("(");
    frame(name, i + 1, `<section class="hn-card en-oral"><p class="en-cap">${note ? "Đọc tình huống cho bạn đó nghe" : "Bạn đóng vai khách, nói câu này"}</p><p class="en-en"${note ? "" : ' lang="en"'}>${esc(note ? x.ask.slice(1, -1) : x.ask)}</p>
        ${note ? "" : `<p class="en-vi">${esc(x.askVi)}</p><div class="en-two"><button type="button" class="btn small en-ear" data-say="${esc(x.ask)}">🔊 Bật cho nghe</button></div>`}
        <div class="en-ans"><small>Trả lời đúng ý là đạt, không cần đúng từng chữ</small><p lang="en">${esc(x.ans)}</p><p class="en-vi">${esc(x.ansVi)}</p></div>
        <div class="en-judge"><button type="button" class="btn ${ok[i] === false ? "on0" : ""}" data-ok="0">Chưa đạt</button><button type="button" class="btn ${ok[i] ? "on1" : ""}" data-ok="1">Đạt</button></div>
        ${i ? `<button type="button" class="hn-link en-again" data-x="back">Câu trước</button>` : `<p class="hn-note">Để máy phía bạn, đừng cho bạn đó nhìn màn hình.</p>`}</section>`);
  }
  function end(err = "") {
    const n = ok.filter(Boolean).length;
    frame(name, 0, `<section class="hn-card en-end ${n / set.length >= 0.6 ? "ok" : "bad"}"><h2>Đạt ${n}/${set.length} tình huống</h2><p class="hn-note">Bấm vào dòng để đổi nếu chấm nhầm.</p>
      ${set.map((x, k) => `<button type="button" class="hn-row" data-flip="${k}"><span class="hn-t"><b>${esc(x.askVi || x.ask.slice(1, -1))}</b><small>${esc(x.ansVi)}</small></span><span class="pill ${ok[k] ? "ok" : "bad"}">${ok[k] ? "Đạt" : "Chưa đạt"}</span></button>`).join("")}
      ${err ? `<p class="c-x" role="alert">${esc(err)}</p>` : ""}<button type="button" class="btn primary block" data-x="save">Lưu kết quả</button></section>`);
  }
  body.onclick = async (e) => {
    if (stopped) return;
    const j = e.target.closest("[data-ok]"); if (j) { ok[i] = j.dataset.ok === "1"; if (++i < set.length) draw(); else end(); return window.scrollTo(0, 0); }
    const f = e.target.closest("[data-flip]"); if (f) { const k = Number(f.dataset.flip); ok[k] = !ok[k]; return end(); }
    const b = e.target.closest("[data-x]"); if (!b) return; e.stopPropagation();
    if (b.dataset.x === "quit") return quit();
    if (b.dataset.x === "back") { i--; return draw(); }
    if (b.dataset.x === "save") {
      b.disabled = true; b.textContent = "Đang lưu…";
      try { const r = await rpc("en_oral_save", { p_staff: id, p_items: set.map((x, k) => ({ n: x.n, k: x.k, i: x.i, ok: ok[k] })) }); toast(r.message, 4000); if (!stopped) quit(); } catch (er) { if (!stopped) end(errMsg(er)); }
    }
  };
  draw(); return { stop };
}
