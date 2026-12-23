// D139 Tiếng Anh Topzone: đọc câu mẫu (speechSynthesis) và nghe NV nói. Tool không ghi âm, không gửi tiếng đi đâu.
//   D147: chấm bằng bộ nghe riêng chạy ngay trên máy (nghe.js). Máy không chạy được mới dùng bộ nhận giọng của trình duyệt (SpeechRecognition)
import { best, judge } from "./lib-english.js";
import * as own from "./nghe.js";
const synth = window.speechSynthesis, SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let voice = null, micOff = false, cur = null;   // cur: hàm dừng micro đang nghe
const GOOD = /samantha|google us english|aria|jenny|ava|allison|zira/i;
function pickVoice() { const l = synth?.getVoices?.() || [], us = l.filter((v) => /^en[-_]us/i.test(v.lang)), en = l.filter((v) => /^en/i.test(v.lang)); voice = us.find((v) => GOOD.test(v.name)) || us[0] || en[0] || null; }
if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }
export const canSay = () => !!synth;
export const canHear = () => !micOff && Date.now() > pause && (own.can() || !!SR);
export function hush() { try { synth?.cancel(); } catch { /* bỏ qua */ } cur?.(); }   // tắt cả giọng đọc lẫn micro đang nghe
// Đọc 1 câu, xong khi đọc hết (tối đa 12 giây, có máy không báo kết thúc)
export function say(text, slow = false) {
  if (!synth) return Promise.resolve(false);
  hush(); if (!voice) pickVoice();
  return new Promise((ok) => {
    const u = new SpeechSynthesisUtterance(text), t = setTimeout(() => ok(true), 12000), end = (v) => { clearTimeout(t); ok(v); };
    u.lang = voice?.lang || "en-US"; if (voice) u.voice = voice; u.rate = slow ? 0.6 : 0.92; u.onend = () => end(true); u.onerror = () => end(false);
    synth.speak(u);
  });
}
// ---------- Nghe 1 câu ----------
// hear(câu mẫu, { ready, level, busy }) → { pct, ok, said, pass, far } | { none } | { vn }. Lỗi thì ném lỗi tiếng Việt (e.code), không bao giờ trả câu rỗng để bị chấm 0%
//   ready: micro mở thật, lúc đó mới bảo NV nói · level(0..1): độ to · busy: thu xong, đang chấm. Gọi thẳng trong cú chạm, trước đó không được await
let noMic = 0, deny = 0, pause = 0, tell = null; const IOS = /iP(hone|ad|od)/.test(globalThis.navigator?.userAgent || "") || (globalThis.navigator?.platform === "MacIntel" && globalThis.navigator.maxTouchPoints > 1);
const OFF = ["NotAllowedError", "SecurityError", "NotFoundError", "not-allowed", "service-not-allowed", "language-not-supported"], BUSY = "Micro đang bận hoặc bị tắt tiếng. Bạn tắt app đang dùng micro rồi thử lại.";
const NO = IOS ? "Máy chưa cho tool dùng micro. Bạn đóng hẳn tool rồi mở lại, khi máy hỏi dùng micro thì bấm Cho phép." : "Máy chưa cho tool dùng micro. Bạn bấm biểu tượng bên trái địa chỉ web, mở Quyền, bật Micro rồi tải lại trang.";
const TELL = { network: "Mạng yếu, chưa nghe được. Bạn thử lại.", mang: "Mạng yếu, chưa tải xong bộ nghe. Bạn thử lại.", may: "Máy chưa chấm được lần này. Bạn thử lại.", NotAllowedError: NO, SecurityError: NO, "not-allowed": NO, NotFoundError: "Máy này không có micro.", "service-not-allowed": "Máy chưa bật nhận giọng nói. iPhone thì vào Cài đặt, Bàn phím, bật Đọc chính tả rồi mở lại tool.", "audio-capture": BUSY, tat: BUSY, treo: "Máy chưa mở được micro. Máy có hỏi dùng micro thì bạn bấm Cho phép, không thấy hỏi thì đóng hẳn tool rồi mở lại.", NotReadableError: BUSY, AbortError: BUSY, InvalidStateError: BUSY };
const oops = (code) => {
  if (code === "NotAllowedError" && !deny++) return Object.assign(new Error("Máy chưa cho dùng micro. Bạn bấm micro lần nữa rồi chọn Cho phép."), { code });   // lỡ bấm từ chối: chạm lại thì máy hỏi lại
  if (OFF.includes(code)) micOff = true; let more = "";   // vẫn không được phép thì thôi hẳn; micro bận 2 lần liền thì nghỉ 1 phút, NV tự đọc to
  if (["audio-capture", "tat", "treo", "NotReadableError", "AbortError"].includes(code) && ++noMic >= 2) { noMic = 0; pause = Date.now() + 60000; more = " Tạm thời bạn đọc to theo mẫu."; }
  return Object.assign(new Error((TELL[code] || "Máy chưa nghe được tiếng của bạn. Bạn đợi hiện chữ Đang nghe rồi nói to, gần máy hơn.") + more), { code });
};
export const onHear = (f) => { tell = f; };   // mỗi lần nghe xong báo { how: "may" | "web", res, pct, … } để ghi nhật ký kỹ thuật, không có tiếng nói
export async function hear(target, on = {}) {
  const talking = !!synth?.speaking, mine = own.can(), how = mine ? "may" : "web"; hush();
  try {
    const x = await (mine ? ownHear(target, on) : webHear(on, talking)), r = mine ? judge(target, x) : best(target, x); noMic = deny = 0;
    tell?.({ how, res: r.none || r.vn ? "im" : r.far ? "xa" : "ok", pct: r.pct ?? null, ms: x.ms, wait: x.wait, secs: x.secs }); return r;
  } catch (e) { const code = e.code || e.name || "lỗi"; if (code !== "aborted") tell?.({ how, res: code, msg: e.message }); throw code === "aborted" ? Object.assign(new Error(""), { code }) : oops(code); }
}
export const enough = () => { own.finish(); web?.(); };   // NV chạm lần nữa: nói xong rồi
function ownHear(target, on) {
  const p = own.listen(target.split(/\s+/), { ...on, view: (x) => { const r = judge(target, x); return r.sure ? "du" : r.none || r.far ? "" : "co"; } }); cur = own.cancel; return p.finally(() => { if (cur === own.cancel) cur = null; });
}
// Bộ nhận giọng của trình duyệt. D145: điện thoại trả kết quả rất khác nhau (đoạn đầu rỗng, chia nhiều đoạn, lần cuối rỗng, không báo kết thúc) nên gom hết các đoạn không rỗng
//   D147 iPhone iOS 27: phiên nào bị stop() / abort() thì mọi phiên sau đều "điếc" (WebKit 321436). Nên trên iPhone không bao giờ cắt ngang, chờ phiên cũ tự xong, và cho máy đọc 1 câu ngắn ngay trước khi mở micro
let web = null, old = null;
async function webHear({ ready }, talking) {
  if (IOS) {
    let gone = false; const me = () => { gone = true; }, left = () => { if (gone) throw Object.assign(new Error(""), { code: "aborted" }); };
    cur = me; await Promise.race([old, new Promise((r) => setTimeout(r, 6000))]); left(); cur = null; const p = say("Your turn."); cur = me; await p; left();
  }
  return new Promise((ok, no) => {
    const r = new SR(), got = [], T = {}; let err = "", over = false, bye = null; const cut = (k) => { if (!IOS) try { r[k](); } catch { /* bỏ qua */ } };
    const later = (k, f, ms) => { clearTimeout(T[k]); T[k] = setTimeout(f, ms); };
    const add = (t) => { const v = String(t || "").replace(/\s+/g, " ").trim(), k = got.indexOf(v); if (!v) return; if (k >= 0) got.splice(k, 1); got.unshift(v); };
    const finish = () => {
      if (over) return; over = true; Object.values(T).forEach(clearTimeout); r.onresult = r.onerror = r.onstart = r.onaudiostart = null; r.onend = bye; if (cur === halt) cur = null; web = null;
      got.length ? ok(got) : no(Object.assign(new Error(err), { code: err || "im-lặng" }));
    };
    const halt = () => { err = "aborted"; got.length = 0; cut("abort"); finish(); };   // NV bấm Nghe hoặc rời câu này
    const stop = () => { if (IOS && !got.length) return; cut("stop"); later("end", () => { cut("abort"); finish(); }, IOS ? 0 : 1500); };   // có máy không bao giờ báo kết thúc
    r.lang = "en-US"; r.interimResults = true; r.maxAlternatives = 4; r.continuous = false;
    r.onresult = (e) => {
      const L = Array.from(e.results, (x) => Array.from(x, (y) => y.transcript));
      L.forEach((x) => [...x].reverse().forEach(add)); add(L.map((x) => x[0] || "").join(" "));
      if (got.length) later("quiet", stop, 2500);   // nói xong 2,5 giây mà máy chưa tự dừng thì dừng giúp
    };
    r.onstart = () => later("ready", () => ready?.(), 500); r.onaudiostart = () => { clearTimeout(T.ready); ready?.(); };
    if (IOS) old = new Promise((z) => { bye = z; }); r.onerror = (e) => { err = e.error || "lỗi"; }; r.onend = () => { bye?.(); finish(); };
    const start = () => { if (over) return; try { r.start(); later("max", IOS ? finish : stop, IOS ? 15000 : 10000); } catch (e) { err = e.name || "lỗi"; bye?.(); finish(); } };
    cur = halt; web = stop; if (talking && !IOS) later("start", start, 250); else start();   // vừa tắt giọng đọc mẫu: chờ loa nhả ra rồi mới mở micro
  });
}
