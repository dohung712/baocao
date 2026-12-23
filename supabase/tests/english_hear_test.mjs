// D145: các kiểu trả kết quả giọng nói của điện thoại. Đọc đúng thì không kiểu nào được ra 0%
import assert from "node:assert/strict";
import { best, heard } from "../../v2/js/lib-english.js";
const T = "Please take your time."; let ev = [], opt = {}, stops = 0, aborts = 0, spoke = false;
const R = (l) => l.map(([t, f = true]) => Object.assign([].concat(t).map((x) => ({ transcript: x, confidence: f ? 0.9 : 0 })), { isFinal: f }));
globalThis.window = { speechSynthesis: { get speaking() { return spoke; }, cancel() { spoke = false; }, getVoices: () => [], addEventListener() {} } };
const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms / 50, ...a);   // tua nhanh 50 lần
window.SpeechRecognition = function () {
  this.start = () => { if (opt.throw) throw Object.assign(new Error("x"), { name: "InvalidStateError" }); real(() => { this.onstart?.(); this.onaudiostart?.(); for (const x of ev) this.onresult?.({ results: R(x), resultIndex: 0 }); if (opt.err) this.onerror?.({ error: opt.err }); if (!opt.hang) this.onend?.(); }, 2); };
  this.stop = () => { stops++; if (!opt.dead) real(() => this.onend?.(), 1); }; this.abort = () => { aborts++; };
};
const { hear, hush, canHear } = await import("../../v2/js/en-audio.js");
const run = async (e, o = {}) => { ev = e; opt = o; try { return best(T, await hear(o.ready)); } catch (x) { return { code: x.code, msg: x.message }; } }, S = "please take your time";
for (const [k, e, o] of [["bình thường", [[[S]]]], ["đoạn đầu rỗng", [[[""], [S]]]], ["chia 2 đoạn", [[["please"], ["take your time"]]]], ["lần cuối rỗng", [[[S, false]], [[""]]]], ["chỉ có kết quả tạm", [[["please", false]], [[S, false]]]], ["nói lặp 2 lần", [[[S + " " + S]]]], ["cách nghe thứ 3 mới đúng", [[[["please take her time", "police take", S]]]]], ["không báo kết thúc", [[[S, false]]], { hang: true }], ["không báo kết thúc, dừng cũng không trả lời", [[[S, false]]], { hang: true, dead: true }]])
  assert.equal((await run(e, o)).pct, 100, k);
assert.ok(stops >= 2 && aborts >= 1);
// không nghe ra chữ nào: báo lỗi nghe, không có điểm
for (const [e, o, c] of [[[[[""]]], {}, "im-lặng"], [[], {}, "im-lặng"], [[], { hang: true, dead: true }, "im-lặng"], [[], { err: "no-speech" }, "no-speech"], [[], { throw: true }, "InvalidStateError"]]) { const r = await run(e, o); assert.equal(r.code, c); assert.equal(r.pct, undefined); assert.match(r.msg, /chưa nghe được/); }
assert.ok(canHear(), "im lặng thì vẫn cho thử micro"); let n = 0; spoke = true; assert.equal((await run([[[S]]], { ready: () => n++ })).pct, 100); assert.ok(n >= 1, "báo lúc micro mở");
{ ev = []; opt = { hang: true }; const p = hear().catch((e) => e.code); hush(); assert.equal(await p, "aborted", "bấm Nghe thì dừng thu"); }
assert.deepEqual([(await run([], { err: "audio-capture" })).code, canHear()], ["audio-capture", true]); await run([], { err: "audio-capture" }); assert.equal(canHear(), false, "micro hỏng 2 lần thì chuyển sang tự đọc");
// chấm
assert.deepEqual(best(T, ["Bơ li tếch do thai"]), { vn: true, none: false }); assert.deepEqual(best(T, ["", " "]), { vn: false, none: true }); assert.equal(best(T, ["banana"]).far, true); assert.equal(best(T, ["please"]).far, false); assert.equal(best(T, ["mời bạn", S]).pct, 100);
for (const [a, b] of [["I'm here if you need me.", "I am here if you need me"], ["It's brand new and sealed.", "it is brand new and sealed"], ["I'm sorry, we don't offer tax refund.", "I’m sorry we do not offer tax refund"], ["You can't use it for a tax refund at the airport.", "you cannot use it for a tax refund at the airport"]]) assert.equal(heard(a, b).pct, 100, a);
console.log("✅ english_hear: 9 kiểu trả kết quả đều ra 100%, máy không nghe được thì không chấm");
