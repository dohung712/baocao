// D139: nội dung 30 bài đủ và khớp khuôn, chấm câu nói, ra đề, tra câu, tin nhắc
import assert from "node:assert/strict";
import { LESSONS, GROUPS, judge, heard, words, num, quiz, session, find, alike, progress, longMins, review, reviewNow, sampleReview, tiles, weakOf, skill, verdict, oralSet, phrase, ORAL } from "../../v2/js/lib-english.js";
import { digestText, enLine, enMissText, enWarnText } from "../functions/_shared/dayplan-lib.ts";
assert.equal(LESSONS.length, 30); LESSONS.forEach((l, i) => assert.equal(l.n, i + 1));
const seen = new Set();
for (const l of LESSONS) {
  assert.ok(l.t && l.goal && GROUPS[l.g], `bài ${l.n} thiếu tên / nhóm`);
  if (l.test) continue;
  assert.equal(l.p.length, 6, `bài ${l.n}: 6 câu`); assert.equal(l.q.length, 2, `bài ${l.n}: 2 câu đối đáp`); assert.ok(l.d.length >= 5 && l.tip.length >= 2, `bài ${l.n}`);
  for (const [en, vi] of l.p) { assert.ok(!seen.has(en), "trùng câu: " + en); seen.add(en); assert.ok(/^[\x20-\x7e]+$/.test(en), "câu Anh có ký tự lạ: " + en); assert.ok(vi && vi !== en); assert.ok(en.split(" ").length <= 12, "câu dài quá: " + en); }
  for (const [w, en, vi] of l.d) assert.ok("kn".includes(w) && /^[\x20-\x7e]+$/.test(en) && vi, `hội thoại bài ${l.n}`);
  for (const q of l.q) { assert.equal(q.length, 4); assert.equal(new Set(q).size, 4); }
}
assert.deepEqual([...new Set(LESSONS.filter((l) => !l.test).map((l) => l.g))].sort(), [0, 1, 2, 3, 4], "đủ 5 nhóm chủ đề");
const txt = JSON.stringify(LESSONS); assert.doesNotMatch(txt, /—/); assert.match(txt, /we don't offer tax refund/);
// chấm câu nói
assert.equal(heard("Can I help you?", "can I help you").pct, 100);
assert.equal(heard("It's twenty-five million dong.", "it's 25 million dong").pct, 100);
assert.equal(heard("It's nine hundred ninety thousand dong.", "its 990,000 dong").pct, 100);
assert.equal(heard("It supports eSIM.", "it supports e-sim").pct, 100); assert.equal(heard("Welcome to TopZone.", "welcome to top zone").pct, 100);
// câu có tên mẫu "Linh.": NV nói tên của mình, không được chấm chữ này
{ const T = "My name is Linh.", s = "my name is huong"; assert.ok(LESSONS[0].p.some((p) => p[0] === T), "đổi câu mẫu thì sửa SELF trong lib-english.js"); assert.deepEqual([heard(T, s).pct, heard(T, s).ok, heard(T, "hello there").pct], [100, [true, true, true, true], 0]);
  const j = judge(T, { pts: [-0.2, -0.1, -0.5, -16], said: s }); assert.deepEqual([j.pct, j.pass, j.ok, j.sure], [100, true, [true, true, true, true], false], "chưa dừng ngay sau chữ is, để NV nói hết tên"); assert.equal(judge(T, { pts: [-0.2, -9, -0.5, -16], said: "my nine is hoa" }).pct, 67); assert.deepEqual(judge(T, { pts: [-12, -13, -11, -1], said: "" }), { none: true }); }
const h = heard("Please insert your card here.", "please your car here"); assert.equal(h.pct, 60); assert.deepEqual(h.ok, [true, false, true, false, true]);
assert.equal(heard("Cash or card?", "").pct, 0); assert.equal(num(25500000), "twenty five million five hundred thousand"); assert.deepEqual(words("Repair takes 15 days"), ["repair", "takes", "fifteen", "days"]);
// ra đề: 3 lựa chọn khác nhau, đáp án đúng nằm trong đó; bài kiểm tra 16 câu
for (let k = 0; k < 40; k++) for (const l of LESSONS) {
  const q = quiz(l.n); assert.equal(q.length, l.test ? 16 : 8, "số câu bài " + l.n);
  for (const x of q) { assert.equal(new Set(x.opts).size, 3, `bài ${l.n} trùng lựa chọn: ${x.opts}`); assert.ok(x.a >= 0); assert.equal(x.opts[x.a], x.k === "nghe" ? x.vi : x.en); }
}
const TAX = [{ en: "The price includes tax.", vi: "Giá đã gồm thuế." }, { en: "The price already includes tax.", vi: "Giá đã gồm thuế rồi." }]; assert.ok(alike(...TAX));
for (let k = 0; k < 200; k++) for (const n of [8, 21, 30]) for (const x of quiz(n)) if (x.k !== "dap") for (const key of ["en", "vi"]) assert.ok(!(TAX.some((t) => t[key] === x.opts[x.a]) && x.opts.includes(TAX[0][key]) && x.opts.includes(TAX[1][key])), "2 đáp án cùng đúng");
assert.equal(session(15).p.length, 8); assert.ok(session(30).d.length >= 5); assert.equal(session(3).p.length, 6);
// tra câu không dấu
assert.ok(find("hoan thue").some((x) => x.l.n === 21)); assert.ok(find("deposit", 4).every((x) => x.l.g === 4)); assert.equal(find("xyzxyz").length, 0);
// D141 tiến độ của NV: xong đúng hạn, học bù, được miễn, còn nợ, bài hôm nay
const P = progress([{ n: 1, done: "x", score: 88, secs: 600 }, { n: 2, done: "x", score: 100, secs: 540, missed: true }, { n: 3, done: "x", score: 100, secs: 0, missed: true, excused: true }, { n: 4, missed: true }, { n: 5 }]);
assert.deepEqual([P.done, P.left, P.avg, P.mins, P.onTime, P.due], [3, 27, 96, 19, 1, 3]); assert.deepEqual(P.cells.slice(0, 6).map((c) => c.st), ["ok", "late", "ok", "owe", "now", ""]); assert.equal(P.cells.length, 30); assert.deepEqual(P.cells.slice(1, 4).map((c) => c.score), [100, 100, null]);
assert.deepEqual([progress().avg, progress().due, progress([], 15).cells.length], [null, 0, 15]); assert.deepEqual([longMins(9), longMins(60), longMins(137)], ["9 phút", "1 giờ", "2 giờ 17 phút"]);
// D144 ôn câu cũ: quên trước (tối đa 3), xen kẽ câu mới với câu tới hạn, bỏ câu chưa tới hạn; hôm nay hỏi rồi thì trừ ra
const T = "2026-12-28", C = (n, i, o = {}) => ({ n, i, due: "2026-12-27", last: null, box: 0, ...o });
const key = (l) => l.map((x) => x.n + "." + x.i).join(" ");
assert.equal(key(review([0, 1, 2, 3, 4, 5].map((i) => C(1, i)), T)), "1.0 1.1 1.2 1.3 1.4"); assert.equal(review([], T).length, 0); assert.equal(review([C(1, 0, { due: "2026-12-29" })], T).length, 0);
assert.equal(key(review([C(1, 0, { last: true, box: 1 }), C(1, 1, { last: true, box: 1 }), C(3, 0), C(3, 1), C(2, 5, { last: false })], T)), "2.5 3.0 1.0 3.1 1.1");
assert.equal(review([0, 1, 2, 3, 4, 5].map((i) => C(2, i, { last: false })), T).length, 5, "chỉ còn câu quên thì vẫn đủ 5"); assert.equal(review([C(2, 0)], T)[0].en, "What are you looking for?");
assert.equal(reviewNow({ today: T, rule: { review: 5 }, cards: [C(1, 0, { at: T, due: "2026-12-31", last: true }), C(1, 1, { at: T, due: "2026-12-29", last: false }), ...[2, 3, 4, 5].map((i) => C(1, i))] }).length, 3); assert.equal(reviewNow({ today: T }).length, 0);
assert.equal(sampleReview(1).length, 0); assert.ok(sampleReview(15).every((x) => x.n < 15 && x.en && x.vi)); assert.deepEqual(tiles("Hello! Welcome to TopZone."), ["hello", "Welcome", "to", "TopZone"]); assert.deepEqual(tiles("I'm here if you need me.")[0], "I'm");
for (const l of LESSONS) for (const p of l.p) assert.equal(heard(p[0], tiles(p[0]).join(" ")).pct, 100, "xếp chữ: " + p[0]);
const W = weakOf([C(1, 0, { say: 40, bad: [1] }), C(1, 1, { last: false, miss: 2 }), C(1, 2, { say: 90 }), C(1, 3, { say: 40, last: true })]); assert.equal(key(W), "1.1 1.0"); assert.deepEqual(W[1].words, ["Welcome"]);
assert.deepEqual(skill([C(1, 0, { say: 50, last: true }), C(1, 1, { say: 100, last: false }), C(1, 2)]), { said: 2, say: 75, asked: 2, know: 1 }); assert.equal(skill().say, null);
// D144 kết luận nắm bài: thiếu số thì không kết luận
assert.equal(verdict().t, "Chưa đủ dữ liệu"); assert.equal(verdict({ asked: 5, know: 4 }).st, "ok"); assert.deepEqual(verdict({ asked: 10, know: 5, oral: { ok: 2, total: 5 } }).why, ["kiểm tra miệng đạt 2/5", "chỉ nhớ 5/10 câu cũ"]); assert.equal(verdict({ asked: 4, know: 0 }).st, ""); assert.equal(verdict({ oral: { ok: 3, total: 5 } }).st, "ok");
// D144 kiểm tra miệng: đủ bản dịch, chỉ lấy bài đã học, 5 bài khác nhau, ưu tiên câu yếu / câu lần trước chưa đạt
for (const l of LESSONS) if (!l.test) { assert.equal(ORAL[l.n].length, 2); ORAL[l.n].forEach(([a, c, i], k) => { assert.ok(c && l.p[i], "bài " + l.n); assert.equal(!a, l.q[k][0].startsWith("("), "bài " + l.n); }); }
for (let k = 0; k < 50; k++) { const s = oralSet({ done: [1, 2, 3, 4, 5, 6, 7, 15], weak: [{ n: 2, i: 3 }], oral: [{ items: [{ n: 1, k: 1, ok: false }, { n: 6, k: 0, ok: true }] }] }); assert.equal(new Set(s.map((x) => x.n)).size, 5); assert.ok(s.some((x) => x.n === 2 && x.k === 0) && s.some((x) => x.n === 1 && x.k === 1) && !s.some((x) => x.n === 6 && x.k === 0)); }
assert.equal(oralSet({ done: [1, 2] }).length, 4); assert.equal(oralSet({ done: [15] }).length, 0);
// tin nhắc
assert.equal(enLine({ n: 3, c: 1, hm: "23:00" }), "Tiếng Anh: bài 3, xong trước 23:00"); assert.match(enLine({ n: 2, c: 2, hm: "23:00" }), /2 bài, học bù bài 2 trước/);
assert.match(digestText({ k: "shift", jobs: [{ title: "A", hm: "21:00" }], en: { n: 1, c: 1, hm: "23:00" } }).body, /Tiếng Anh: bài 1/);
assert.match(enWarnText({ n: 3, hm: "23:00", owe: 0, week_miss: 1 }).body, /khoá đăng ký bận \/ OFF 1 tuần/); assert.match(enWarnText({ n: 4, hm: "23:00", owe: 1, week_miss: 2 }).title, /Còn 2 bài/);
assert.match(enMissText({ n: 4, k: 4, d: "2026-12-24", lock_from: "2026-12-28", lock_to: "2027-01-10" }).body, /28\/12 tới 10\/01.*xét cho OFF ca.*Học bù bài 4/); assert.doesNotMatch(enMissText({ n: 1, k: 1, d: "2026-12-24", done: true }).body, /Học bù/);
console.log("✅ english: 30 bài, " + seen.size + " câu mẫu, chấm và ra đề đúng");
