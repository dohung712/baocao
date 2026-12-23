// D139 Tiếng Anh Topzone: phần tính toán thuần (không đụng giao diện, thử bằng supabase/tests/english_lib_test.mjs)
//   words / heard: chấm câu nói theo số từ đúng · quiz: ra đề từ câu mẫu · session: các bước của 1 bài · find: tra câu
import { LESSONS, GROUPS, lesson } from "./en-lessons.js";

export const PASS = 80, SAY_OK = 60;   // % đúng để qua bài · % từ nghe được để coi là nói tốt
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export function num(n) {   // máy nghe thường trả số "25" thay vì "twenty-five"
  if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + num(n % 100) : "");
  if (n < 1e6) return num(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + num(n % 1000) : "");
  return num(Math.floor(n / 1e6)) + " million" + (n % 1e6 ? " " + num(n % 1e6) : "");
}
const SAME = { okay: "ok", colours: "colors", colour: "color", wifi: "wi fi", esim: "e sim", esims: "e sim", gb: "gigabytes", gigabyte: "gigabytes", topzone: "top zone", ipad: "i pad", iphone: "i phone", airpods: "air pods", macbook: "mac book", installments: "instalments", installment: "instalments", usd: "us dollars" };
export function words(s) {
  return String(s).toLowerCase().replace(/[’']/g, "").replace(/(\d)[.,](?=\d{3})/g, "$1").replace(/%/g, " percent ").replace(/(\d+)\s*gb\b/g, "$1 gigabytes").replace(/\d+/g, (d) => (d.length < 10 ? ` ${num(Number(d))} ` : d))
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).flatMap((w) => (SAME[w] || w).split(" "));
}
// Chấm: từ nào của câu mẫu có trong câu máy nghe được (đúng thứ tự). Trả { pct, ok: [true/false theo từng chữ hiển thị] }
export function heard(target, said) {
  const shown = target.split(/\s+/), a = [], own = [];
  shown.forEach((t, i) => words(t).forEach((w) => { a.push(w); own.push(i); }));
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
  const l = lesson(n); if (!l.test) return { p: l.p, d: l.d };
  const src = range(l); return { p: shuffle(src, r).slice(0, 8).map((x) => x.p[Math.floor(r() * x.p.length)]), d: src[Math.floor(r() * src.length)].d };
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
// Tra câu: tìm không dấu theo cả tiếng Việt và tiếng Anh, lọc theo nhóm
const plain = (s) => String(s).replace(/[Đđ]/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function find(q = "", g = -1) {
  const w = plain(q).split(/\s+/).filter(Boolean);
  return LESSONS.filter((l) => !l.test && (g < 0 || l.g === g)).map((l) => ({ l, p: l.p.filter((p) => { const h = plain(p[0] + " " + p[1] + " " + l.t); return w.every((x) => h.includes(x)); }) })).filter((x) => x.p.length);
}
export { LESSONS, GROUPS, lesson };
