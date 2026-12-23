// D139 Tiếng Anh Topzone: phần tính toán thuần (không đụng giao diện, thử bằng supabase/tests/english_lib_test.mjs)
//   words / heard: chấm câu nói theo số từ đúng · quiz: ra đề từ câu mẫu · session: các bước của 1 bài · find: tra câu
import { LESSONS, GROUPS, lesson } from "./en-lessons.js";
import { ORAL } from "./en-oral.js";

export const PASS = 80, SAY_OK = 60;   // % đúng để qua bài · % từ nghe được để coi là nói tốt
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export function num(n) {   // máy nghe thường trả số "25" thay vì "twenty-five"
  if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + num(n % 100) : "");
  if (n < 1e6) return num(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + num(n % 1000) : "");
  return num(Math.floor(n / 1e6)) + " million" + (n % 1e6 ? " " + num(n % 1e6) : "");
}
const SAME = { okay: "ok", colours: "colors", colour: "color", wifi: "wi fi", esim: "e sim", esims: "e sim", gb: "gigabytes", gigabyte: "gigabytes", topzone: "top zone", ipad: "i pad", iphone: "i phone", airpods: "air pods", macbook: "mac book", installments: "instalments", installment: "instalments", usd: "us dollars",
  im: "i am", its: "it is", thats: "that is", whats: "what is", heres: "here is", youre: "you are", ill: "i will", dont: "do not", doesnt: "does not", cant: "can not", cannot: "can not", wont: "will not", isnt: "is not" };   // nói "I am" hay "I'm" đều đúng
export function words(s) {
  return String(s).toLowerCase().replace(/[’']/g, "").replace(/(\d)[.,](?=\d{3})/g, "$1").replace(/%/g, " percent ").replace(/(\d+)\s*gb\b/g, "$1 gigabytes").replace(/\d+/g, (d) => (d.length < 10 ? ` ${num(Number(d))} ` : d))
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).flatMap((w) => (SAME[w] || w).split(" "));
}
// D145 chọn cách nghe khớp nhất. Máy nghe thành tiếng Việt thì không chấm · khác hẳn câu mẫu (dưới 20%) thì coi là máy nghe nhầm: far = true, không ghi điểm
const VN = /[ăđơưạảãầấẩẫậằắẳẵặẹẻẽềếểễệỉĩịọỏõồốổỗộờớởỡợụủũừứửữựỳỷỹỵ]/i;
export function best(target, alts) {
  const l = alts.filter((a) => words(a).length), en = l.filter((a) => !VN.test(a.normalize("NFC"))); if (!en.length) return { vn: l.length > 0, none: !l.length };
  const b = en.map((a) => ({ ...heard(target, a), said: a })).sort((x, y) => y.pct - x.pct)[0]; return { ...b, pass: b.pct >= SAY_OK, far: b.pct < 20 };
}
// D147 chấm bằng bộ nghe trên máy: pts = điểm từng chữ của câu mẫu (0 là rõ nhất), said = câu máy nghe được. Mức chọn theo giọng người Việt đọc thật (v2/asr/README.md)
//   Cả câu đều mờ thì là chưa nói, nói câu khác hoặc chỉ có tiếng ồn: none / far, không ghi điểm
export function judge(target, { pts, said }) {
  const me = target.split(/\s+/).map((w) => w === SELF), fr = heard(target, said).ok, ok = pts.map((v, i) => me[i] || v > -7 || fr[i]), l = pts.filter((_, i) => !me[i]), n = l.length, avg = l.reduce((a, v) => a + Math.max(-12, v), 0) / n, dim = avg < -4.7 && l.filter((v) => v > -3).length / n < 0.35;
  if (dim && words(said).length < 2) return { none: true };
  const pct = Math.round((ok.filter((o, i) => o && !me[i]).length * 100) / n); return { pct, ok, said, pass: !dim && pct >= SAY_OK, far: dim || pct < 20, sure: pct === 100 && avg > -3.5 && n === pts.length };   // sure: đủ cả câu, khỏi nghe thêm
}
const SELF = "Linh.";   // tên mẫu trong câu "My name is Linh.": NV nói tên của mình nên không chấm chữ này
// Chấm: từ nào của câu mẫu có trong câu máy nghe được (đúng thứ tự). Trả { pct, ok: [true/false theo từng chữ hiển thị] }
export function heard(target, said) {
  const shown = target.split(/\s+/), a = [], own = [];
  shown.forEach((t, i) => t !== SELF && words(t).forEach((w) => { a.push(w); own.push(i); }));
  const b = words(said), L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hit = new Array(a.length).fill(false);
  for (let i = 0, j = 0; i < a.length && j < b.length;) { if (a[i] === b[j]) { hit[i] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return { pct: a.length ? Math.round((L[0][0] * 100) / a.length) : 0, ok: shown.map((_, i) => { const k = own.map((o, x) => (o === i ? hit[x] : null)).filter((x) => x !== null); return !k.length || k.every(Boolean); }) };
}

const shuffle = (l, r) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// 2 câu gần nghĩa (chung từ 60% số từ tiếng Việt hoặc tiếng Anh) thì không đứng chung 1 câu hỏi, tránh 2 đáp án cùng đúng
const bag = (s) => new Set(plain(s).replace(/[^a-z0-9]+/g, " ").trim().split(" "));
export const alike = (x, y) => ["vi", "en"].some((k) => { const a = bag(x[k]), b = bag(y[k]); return [...a].filter((w) => b.has(w)).length / Math.min(a.size, b.size) >= 0.6; });
const range = (l) => (l.test ? LESSONS.filter((x) => !x.test && x.n >= l.test[0] && x.n <= l.test[1]) : [l]);
// Câu hỏi { k: "nghe" | "dich" | "dap", ask, say, opts: [..3], a: vị trí đúng, en, vi }. Câu nhiễu lấy ở bài khác nhóm khi được để không có 2 câu cùng đúng
export function quiz(n, r = Math.random) {
  const l = lesson(n), src = range(l), P = src.flatMap((x) => x.p.map((p) => ({ en: p[0], vi: strip(p[1]), g: x.g, n: x.n }))), Q = src.flatMap((x) => x.q);
  const all = LESSONS.flatMap((x) => x.p.map((p) => ({ en: p[0], vi: strip(p[1]), n: x.n })));
  const [nN, nD, nR] = l.test ? [6, 5, 5] : [3, 3, 2], pick = shuffle(P, r), used = pick.slice(0, nN + nD);
  const wrong = (x, key) => { const near = x.n && !l.test ? P.filter((y) => y.en !== x.en) : [], far = all.filter((y) => y.n !== x.n); return [...shuffle(near, r).slice(0, 1), ...shuffle(far, r)].filter((y, i, a) => !alike(x, y) && a.findIndex((z) => z[key] === y[key]) === i).slice(0, 2).map((y) => y[key]); };
  const make = (k, ask, say, right, bad, en, vi) => { const opts = shuffle([right, ...bad], r); return { k, ask, say, opts, a: opts.indexOf(right), en, vi }; };
  return [...used.slice(0, nN).map((x) => make("nghe", "Nghe và chọn nghĩa đúng", x.en, x.vi, wrong(x, "vi"), x.en, x.vi)), ...used.slice(nN).map((x) => make("dich", x.vi, "", x.en, wrong(x, "en"), x.en, x.vi)),
    ...shuffle(Q, r).slice(0, nR).map((q) => make("dap", q[0], q[0].startsWith("(") ? "" : q[0], q[1], [q[2], q[3]], q[1], ""))];
}
export const strip = (vi) => vi.replace(/\s*\((Thay)[^)]*\)/g, "");
// Bài kiểm tra: rút 8 câu nói và 1 hội thoại từ các bài đã học
export function session(n, r = Math.random) {
  const l = lesson(n), at = (x, i) => [...x.p[i], x.n, i];   // câu mẫu kèm bài mấy, câu thứ mấy để ghi điểm nói (D144)
  if (!l.test) return { p: l.p.map((_, i) => at(l, i)), d: l.d };
  const src = range(l); return { p: shuffle(src, r).slice(0, 8).map((x) => at(x, Math.floor(r() * x.p.length))), d: src[Math.floor(r() * src.length)].d };
}
// D141 Tiến độ của 1 NV từ en_state().days. Đúng hạn tính trên các bài đã tới hạn (xong hoặc quên), lần được miễn thì không tính
//   cells[n-1].st: ok = xong đúng hạn · late = quên rồi học bù · owe = quên, chưa học bù · now = bài đang giao · "" = chưa tới
export function progress(days = [], total = 30) {
  const by = new Map(days.map((d) => [d.n, d])), done = days.filter((d) => d.done), base = days.filter((d) => (d.done || d.missed) && !d.excused);
  const sum = (k) => done.reduce((a, d) => a + (Number(d[k]) || 0), 0);
  return { done: done.length, total, left: Math.max(0, total - done.length), avg: done.length ? Math.round(sum("score") / done.length) : null, mins: Math.round(sum("secs") / 60),
    due: base.length, onTime: base.filter((d) => d.done && !d.missed).length,
    cells: Array.from({ length: total }, (_, i) => { const d = by.get(i + 1); return { n: i + 1, score: d?.done ? d.score : null, st: !d ? "" : d.done ? (d.missed && !d.excused ? "late" : "ok") : d.missed ? "owe" : "now" }; }) };
}
export const longMins = (m) => (m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ""}`);
// ---------- D144 Ôn câu cũ, nắm bài, kiểm tra miệng. cards = en_state().cards: { n, i, say, bad, box, due, miss, last, at } ----------
export const NEXT_DAYS = [3, 7, 14, 30];   // nhớ liên tiếp lần 1, 2, 3, 4 thì bấy nhiêu ngày sau hỏi lại (khớp en_log trong SQL)
export const phrase = (n, i) => { const p = lesson(n)?.p?.[i]; return p ? { n, i, en: p[0], vi: strip(p[1]) } : null; };
// Chọn câu tới hạn: câu vừa quên trước (tối đa 3), rồi xen kẽ câu chưa hỏi lần nào (bài mới trước) và câu đã nhớ tới ngày hỏi lại
export function review(cards = [], today, max = 5) {
  const due = cards.filter((c) => c.due <= today && phrase(c.n, c.i)), old = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.n - b.n || a.i - b.i);
  const bad = due.filter((c) => c.last === false).sort(old), fresh = due.filter((c) => c.last == null).sort((a, b) => b.n - a.n || a.i - b.i), again = due.filter((c) => c.last === true).sort(old), out = bad.splice(0, 3);
  while (out.length < max && (fresh.length || again.length || bad.length)) for (const l of [fresh, again, fresh.length || again.length ? [] : bad]) if (l.length && out.length < max) out.push(l.shift());
  return out.slice(0, max).map((c) => ({ ...phrase(c.n, c.i), box: c.box || 0 }));
}
// Đầu bài mỗi ngày chỉ hỏi đủ `max` câu, hôm nay hỏi rồi thì trừ ra (học bù 2 bài 1 ngày không phải ôn 2 lần)
export const reviewNow = (st) => review(st?.cards || [], st?.today, Math.max(0, (st?.rule?.review ?? 5) - (st?.cards || []).filter((c) => c.at === st.today).length));
export const sampleReview = (n, k = 5, r = Math.random) => shuffle(LESSONS.filter((l) => !l.test && l.n < n).flatMap((l) => l.p.map((_, i) => ({ ...phrase(l.n, i), box: 0 }))), r).slice(0, k);
// Xếp chữ khi không nói được: bỏ dấu câu, không để lộ chữ đầu câu
export const tiles = (en) => en.replace(/[.,!?]/g, "").split(/\s+/).map((w, i) => (i || /^(I|I'm|Apple|TopZone)$/.test(w) ? w : w[0].toLowerCase() + w.slice(1)));
export const weakOf = (cards = [], max = 5) => cards.filter((c) => c.last === false || (c.last == null && c.say != null && c.say < SAY_OK)).sort((a, b) => (a.last === false ? 0 : 1) - (b.last === false ? 0 : 1) || (b.miss || 0) - (a.miss || 0) || (a.say ?? 101) - (b.say ?? 101)).slice(0, max).map((c) => ({ ...phrase(c.n, c.i), ...c, words: badWords(c) })).filter((c) => c.en);
export const badWords = (c) => { const w = phrase(c.n, c.i)?.en.split(/\s+/) || []; return (c.bad || []).map((k) => (w[k] || "").replace(/[.,!?]/g, "")).filter(Boolean); };
export const skill = (cards = []) => { const s = cards.filter((c) => c.say != null), a = cards.filter((c) => c.last != null); return { said: s.length, say: s.length ? Math.round(s.reduce((x, c) => x + c.say, 0) / s.length) : null, asked: a.length, know: a.filter((c) => c.last).length }; };
// Nắm bài chưa? Kết luận cho quản lý, chỉ dựa trên số đo thật: kiểm tra miệng, nhớ câu cũ, nói, làm lần đầu. Thiếu số thì nói là chưa đủ
export function verdict({ oral = null, asked = 0, know = 0, said = 0, say = null, first = null, firsts = 0 } = {}) {
  const why = [];
  if (oral && oral.total && oral.ok / oral.total < 0.6) why.push(`kiểm tra miệng đạt ${oral.ok}/${oral.total}`);
  if (asked >= 5 && know / asked < 0.6) why.push(`chỉ nhớ ${know}/${asked} câu cũ`);
  if (said >= 6 && say < 60) why.push(`nói đúng ${say}%`);
  if (firsts >= 3 && first < 60) why.push(`làm lần đầu đúng ${first}%`);
  return why.length ? { st: "bad", t: "Cần kèm thêm", why } : oral || asked >= 5 ? { st: "ok", t: "Nắm bài", why } : { st: "", t: "Chưa đủ dữ liệu", why };
}
// Kiểm tra miệng: 5 tình huống trong các bài đã học. Ưu tiên câu đang yếu, câu lần trước chưa đạt, bài mới học; né câu lần trước đã đạt
export function oralSet({ done = [], weak = [], oral = [] } = {}, max = 5, r = Math.random) {
  const has = new Set(done), newest = [...done].sort((a, b) => b - a).slice(0, 6), last = (n, k) => (oral[0]?.items || []).find((x) => x.n === n && x.k === k);
  const pool = LESSONS.filter((l) => !l.test && has.has(l.n) && ORAL[l.n]).flatMap((l) => l.q.map((q, k) => { const [kh, tl, i] = ORAL[l.n][k], o = last(l.n, k);
    return { n: l.n, k, i, ask: q[0], askVi: kh, ans: q[1], ansVi: tl, w: (weak.some((c) => c.n === l.n && c.i === i) ? 3 : 0) + (o ? (o.ok ? -2 : 3) : 0) + (newest.includes(l.n) ? 1 : 0) + r() }; })).sort((a, b) => b.w - a.w);
  const one = [], rest = []; for (const x of pool) (one.some((y) => y.n === x.n) ? rest : one).push(x);   // mỗi bài 1 câu trước, thiếu mới lấy câu thứ 2
  return [...one, ...rest].slice(0, max).sort((a, b) => a.n - b.n || a.k - b.k);
}
// Tra câu: tìm không dấu theo cả tiếng Việt và tiếng Anh, lọc theo nhóm
const plain = (s) => String(s).replace(/[Đđ]/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function find(q = "", g = -1) {
  const w = plain(q).split(/\s+/).filter(Boolean);
  return LESSONS.filter((l) => !l.test && (g < 0 || l.g === g)).map((l) => ({ l, p: l.p.filter((p) => { const h = plain(p[0] + " " + p[1] + " " + l.t); return w.every((x) => h.includes(x)); }) })).filter((x) => x.p.length);
}
export { LESSONS, GROUPS, ORAL, lesson };
