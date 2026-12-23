// D145: các kiểu trả kết quả giọng nói của điện thoại. Đọc đúng thì không kiểu nào được ra 0%
// D147: đường dự phòng (máy không chạy được bộ nghe riêng) trên iPhone iOS 27: phiên nào bị cắt thì mọi phiên sau đều điếc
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
const run = async (e, o = {}) => { ev = e; opt = o; try { return await hear(T, o); } catch (x) { return { code: x.code, msg: x.message }; } }, S = "please take your time";
for (const [k, e, o] of [["bình thường", [[[S]]]], ["đoạn đầu rỗng", [[[""], [S]]]], ["chia 2 đoạn", [[["please"], ["take your time"]]]], ["lần cuối rỗng", [[[S, false]], [[""]]]], ["chỉ có kết quả tạm", [[["please", false]], [[S, false]]]], ["nói lặp 2 lần", [[[S + " " + S]]]], ["cách nghe thứ 3 mới đúng", [[[["please take her time", "police take", S]]]]], ["không báo kết thúc", [[[S, false]]], { hang: true }], ["không báo kết thúc, dừng cũng không trả lời", [[[S, false]]], { hang: true, dead: true }]])
  assert.equal((await run(e, o)).pct, 100, k);
assert.ok(stops >= 2 && aborts >= 1);
// không nghe ra chữ nào: báo lỗi nghe, không có điểm
for (const [e, o, c] of [[[[[""]]], {}, "im-lặng"], [[], {}, "im-lặng"], [[], { hang: true, dead: true }, "im-lặng"], [[], { err: "no-speech" }, "no-speech"], [[], { throw: true }, "InvalidStateError"]]) { const r = await run(e, o); assert.equal(r.code, c); assert.equal(r.pct, undefined); assert.match(r.msg, /chưa nghe được|Micro đang bận/); }
assert.ok(canHear(), "im lặng thì vẫn cho thử micro"); let n = 0; spoke = true; assert.equal((await run([[[S]]], { ready: () => n++ })).pct, 100); assert.ok(n >= 1, "báo lúc micro mở");
{ ev = []; opt = { hang: true }; const p = hear(T).catch((e) => e.code); hush(); assert.equal(await p, "aborted", "bấm Nghe thì dừng thu"); }
assert.deepEqual([(await run([], { err: "audio-capture" })).code, canHear()], ["audio-capture", true]); await run([], { err: "audio-capture" }); assert.equal(canHear(), false, "micro hỏng 2 lần thì chuyển sang tự đọc");
// chấm
assert.deepEqual(best(T, ["Bơ li tếch do thai"]), { vn: true, none: false }); assert.deepEqual(best(T, ["", " "]), { vn: false, none: true }); assert.equal(best(T, ["banana"]).far, true); assert.equal(best(T, ["please"]).far, false); assert.equal(best(T, ["mời bạn", S]).pct, 100);
for (const [a, b] of [["I'm here if you need me.", "I am here if you need me"], ["It's brand new and sealed.", "it is brand new and sealed"], ["I'm sorry, we don't offer tax refund.", "I’m sorry we do not offer tax refund"], ["You can't use it for a tax refund at the airport.", "you cannot use it for a tax refund at the airport"]]) assert.equal(heard(a, b).pct, 100, a);
// iPhone iOS 27 (WebKit 321436): phiên thứ 2 trở đi chỉ nghe được nếu mở ngay sau khi máy đọc xong 1 câu; phiên nào bị stop / abort, hoặc mở chồng, thì từ đó về sau điếc hẳn
{ let deaf = false, count = 0, open = false, primed = false, cuts = 0, mode = "nói", said = 0;
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15" }, configurable: true }); globalThis.SpeechSynthesisUtterance = function (t) { this.text = t; };
  window.speechSynthesis = { speaking: false, cancel() {}, getVoices: () => [], addEventListener() {}, speak(u) { said++; real(() => { primed = true; real(() => { primed = false; }, 3); u.onend?.(); }, 3); } };
  window.SpeechRecognition = function () {
    this.start = () => { if (open) deaf = true; open = true; const ok = !deaf && (count++ === 0 || primed), im = mode === "im"; real(() => { this.onaudiostart?.(); if (ok && !im) this.onresult?.({ results: R([[S]]), resultIndex: 0 }); real(() => { open = false; if (!ok || im) this.onerror?.({ error: "no-speech" }); this.onend?.(); }, ok ? 60 : 20); }, 2); };
    this.stop = this.abort = () => { cuts++; deaf = true; };
  };
  const I = await import("../../v2/js/en-audio.js?ios"), go = async () => { try { return (await I.hear(T)).pct; } catch (e) { return e.code; } };
  for (let i = 1; i <= 4; i++) assert.equal(await go(), 100, `iPhone lần ${i}`); assert.ok(said >= 4, "đọc 1 câu ngắn trước khi mở micro");
  mode = "im"; assert.equal(await go(), "no-speech"); mode = "nói"; assert.equal(await go(), 100, "im lặng 1 lần rồi nói lại vẫn nghe được");
  { const p = go(); await new Promise((r) => real(r, 9)); I.hush(); assert.equal(await p, "aborted"); } { const p = go(); I.hush(); assert.equal(await p, "aborted", "bỏ ngay lúc chưa mở"); } assert.equal(await go(), 100, "đang nghe bấm Nghe mẫu rồi nói lại vẫn nghe được"); assert.deepEqual([cuts, deaf], [0, false], "không bao giờ cắt ngang phiên nghe"); }
console.log("✅ english_hear: 9 kiểu trả kết quả đều ra 100%, máy không nghe được thì không chấm, iPhone iOS 27 nghe được nhiều lần liền");
