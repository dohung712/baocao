// D147: phần micro của bộ nghe riêng (nghe.js) với micro giả và luồng chấm giả: iPhone mở micro mà không có tiếng, bị ngắt giữa chừng, từ chối, thoát lúc đang mở, máy sập
import assert from "node:assert/strict";
const K = 25, real = setTimeout, now = performance.now.bind(performance); globalThis.setTimeout = (f, ms, ...a) => real(f, ms / K, ...a); performance.now = () => now() * K; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let M = {}, streams = [], ctxs = 0, jobs = [], store = {}, W = 0;
const media = () => { const t = { on: true, stop() { this.on = false; } }, s = { k: streams.length + 1, t, getTracks: () => [t], getAudioTracks: () => [t] }; streams.push(s); return s; }, open = () => streams.filter((s) => s.t.on).length;
Object.defineProperty(globalThis, "navigator", { value: { mediaDevices: { getUserMedia: async () => { await wait(200); if (M.treo) return new Promise(() => {}); if (M.deny) throw Object.assign(new Error("no"), { name: M.deny }); return media(); } } }, configurable: true });
globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} }; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
// micro giả: mỗi 256 ms gửi 1 đoạn. M.at(giây, micro thứ mấy, bộ đọc thứ mấy) → độ to, null = không gửi gì
class AC { constructor() { this.k = ++ctxs; this.sampleRate = 16000; } resume() { return Promise.resolve(); } close() { clearInterval(this.T); return Promise.resolve(); } createMediaStreamSource(s) { this.s = s; return { connect() {}, disconnect() {} }; }
  createScriptProcessor(size) { let i = 0; const n = { connect: () => { this.T = setInterval(() => { if (!this.s.t.on) return; const v = M.at((i++ * size) / 16000, this.s.k, this.k); if (v !== null) n.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(size).map(() => (Math.random() - 0.5) * v) } }); }, 256 / K); }, disconnect() {} }; return n; } }
class Wk { constructor() { W++; } postMessage(q) { jobs.push(q.op); real(() => { if (M.boom) return this.onmessage({ data: { id: q.id, err: M.boom, msg: "x" } }); if (q.op === "nap") { this.onmessage({ data: { moc: true } }); this.onmessage({ data: { moc: false } }); return this.onmessage({ data: { id: q.id, ms: 5 } }); }
  const big = q.pcm.filter((v) => Math.abs(v) > 0.02).length / 16000; this.onmessage({ data: { id: q.id, pts: q.shown.map((_, i) => (big > (i + 1) * 0.2 ? 0 : -12)), said: "", big, ms: 3 } }); }, 1); } terminate() { W--; } }
globalThis.window = { AudioContext: AC, Worker: Wk, DecompressionStream: class {}, WebAssembly }; globalThis.Worker = Wk;
const N = await import("../../v2/js/nghe.js"), S = ["a", "b", "c", "d"]; assert.ok(N.can());
const go = async (o = {}) => { streams = []; ctxs = 0; jobs = []; const t = performance.now(); let ready = 0; try { const r = await N.listen(S, { ready: () => { ready = performance.now() - t; o.ready?.(); }, view: (r) => (r.pts.every((v) => v > -7) ? "du" : r.big > 0.05 ? "co" : ""), ...o.more }); return { ...r, all: r.pts.every((v) => v > -7), ready, t: performance.now() - t }; } catch (e) { return { code: e.code, ready, t: performance.now() - t }; } finally { assert.equal(open(), 0, "xong thì micro phải tắt"); } };
const talk = (a, b) => (t) => (t >= a && t < b ? 0.2 : 0.002);
await N.load(); assert.deepEqual([N.box.on, store["v2-nghe"]], [true, "{}"], "nạp xong thì xoá dấu phòng sập máy");
M = { at: talk(1, 9) }; let r = await go(); assert.ok(r.all && r.t < 5000 && r.ready > 0, "đủ cả câu thì dừng luôn dù còn tiếng " + JSON.stringify(r)); assert.ok(N.known());
M = { at: talk(1, 1.6) }; r = await go(); assert.ok(!r.all && r.pts[0] === 0 && r.t > 2500 && r.t < 6500, "nói thiếu rồi im thì chấm phần đã nói " + JSON.stringify(r));
M = { at: () => 0.002 }; r = await go(); assert.ok(r.big === 0 && r.t > 6500 && r.t < 9500, "không nói thì chờ khoảng 7 giây");
M = { at: talk(0.5, 1.4) }; r = await go({ ready: () => wait(1800).then(N.finish) }); assert.ok(r.pts[0] === 0 && r.t < 3200, "chạm lần nữa thì chấm ngay " + JSON.stringify(r));
M = { at: (t, mic) => (mic === 1 ? 0 : talk(0.3, 9)(t)) }; r = await go(); assert.deepEqual([r.all, streams.length], [true, 2], "micro chỉ trả số 0 thì tự mở lại, NV không phải bấm lại");
M = { at: (t, mic, ctx) => (ctx < 3 ? null : talk(0.3, 9)(t)) }; r = await go(); assert.deepEqual([r.all, streams.length, ctxs], [true, 1, 3], "bộ đọc không chạy thì nối lại");
M = { at: () => null }; r = await go(); assert.deepEqual([r.code, r.ready, ctxs], ["tat", 0, 3], "không bao giờ có tiếng thì báo micro bận"); M = { at: () => 0 }; r = await go(); assert.equal(r.code, "tat", "chỉ toàn số 0 thì cũng là micro bận");
M = { at: (t) => (t < 1.3 ? talk(0.3, 9)(t) : null) }; r = await go(); assert.equal(r.pts[0], 0, "đang nói mà bị ngắt thì chấm phần đã thu");
M = { deny: "NotAllowedError" }; r = await go(); assert.equal(r.code, "NotAllowedError"); M = { treo: true }; r = await go(); assert.ok(r.code === "treo" && r.t > 19000 && r.t < 24000, "micro không trả lời thì báo sau 20 giây " + JSON.stringify(r)); M = { at: talk(1, 9) };
{ const p = go(); N.cancel(); r = await p; assert.equal(r.code, "aborted"); await wait(400); assert.equal(open(), 0, "thoát lúc đang mở micro: mở xong là tắt ngay"); } { const p = go(); await wait(1500); N.cancel(); assert.equal((await p).code, "aborted"); }
M = { at: talk(1, 9), boom: "mang" }; N.rest(); assert.equal(W, 0, "rời trang thì đóng luồng chấm"); r = await go(); assert.equal(r.code, "mang"); assert.ok(N.can(), "mạng yếu thì lần sau thử lại"); M.boom = ""; assert.ok((await go()).all);
M.boom = "may"; N.rest(); r = await go(); assert.deepEqual([r.code, N.can()], ["may", false], "máy không chạy được thì chuyển cách khác");
store["v2-nghe"] = JSON.stringify({ n: 2, t: Date.now() }); const N2 = await import("../../v2/js/nghe.js?2"); assert.equal(N2.can(), false, "sập 2 lần liền thì nghỉ"); store["v2-nghe"] = JSON.stringify({ n: 2, t: Date.now() - 8 * 864e5 }); assert.ok(N2.can(), "7 ngày sau thử lại");
console.log("✅ english_mic: micro iPhone trả số 0, bị ngắt, bị từ chối, thoát giữa chừng, máy sập đều xử lý đúng");
