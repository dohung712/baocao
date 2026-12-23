// D139 Tiếng Anh Topzone: đọc câu mẫu (speechSynthesis) và nghe NV nói (SpeechRecognition). Trình duyệt tự nhận giọng, tool không ghi âm, không lưu tiếng.
const synth = window.speechSynthesis, SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let voice = null, micOff = false, cur = null;   // cur: hàm dừng micro đang nghe
const GOOD = /samantha|google us english|aria|jenny|ava|allison|zira/i;
function pickVoice() { const l = synth?.getVoices?.() || [], us = l.filter((v) => /^en[-_]us/i.test(v.lang)), en = l.filter((v) => /^en/i.test(v.lang)); voice = us.find((v) => GOOD.test(v.name)) || us[0] || en[0] || null; }
if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }
export const canSay = () => !!synth;
export const canHear = () => !!SR && !micOff;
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
// Nghe 1 câu: trả mọi cách máy nghe được, mới nhất trước. Lỗi micro → ném lỗi tiếng Việt (e.code); máy không cho dùng micro thì chuyển sang tự đọc
// D145: điện thoại trả kết quả rất khác nhau (đoạn đầu rỗng, chia nhiều đoạn, lần cuối rỗng, không báo kết thúc) nên gom hết các đoạn không rỗng.
//   Máy không nghe ra chữ nào thì là lỗi nghe, không bao giờ trả câu rỗng để bị chấm 0%
let noMic = 0;
const OFF = ["not-allowed", "service-not-allowed", "language-not-supported"];
const TELL = { network: "Mạng yếu, chưa nghe được. Bạn thử lại.", "service-not-allowed": "Máy chưa bật nhận giọng nói. iPhone thì vào Cài đặt, Bàn phím, bật Đọc chính tả rồi mở lại tool.", "audio-capture": "Micro đang bận. Bạn tắt app đang dùng micro rồi thử lại." };
export function hear(ready) {   // ready: gọi khi micro mở thật, lúc đó mới bảo NV nói
  const talking = !!synth?.speaking; hush();
  return new Promise((ok, no) => {
    const r = new SR(), got = [], T = {}; let err = "", over = false;
    const later = (k, f, ms) => { clearTimeout(T[k]); T[k] = setTimeout(f, ms); };
    const add = (t) => { const v = String(t || "").replace(/\s+/g, " ").trim(), k = got.indexOf(v); if (!v) return; if (k >= 0) got.splice(k, 1); got.unshift(v); };
    const finish = () => {
      if (over) return; over = true; Object.values(T).forEach(clearTimeout); r.onresult = r.onerror = r.onend = r.onstart = r.onaudiostart = null; if (cur === halt) cur = null;
      if (got.length) { noMic = 0; return ok(got); }
      const code = err || "im-lặng"; if (code === "audio-capture") noMic++; if (OFF.includes(code) || noMic >= 2) micOff = true;
      const e = new Error(TELL[code] || (micOff ? "Máy chưa cho dùng micro. Bạn đọc to theo mẫu rồi bấm Mình đã đọc to." : "Máy chưa nghe được tiếng của bạn. Bạn đợi hiện chữ Đang nghe rồi nói to, gần máy hơn.")); e.code = code; no(e);
    };
    const halt = () => { err = "aborted"; got.length = 0; try { r.abort(); } catch { /* bỏ qua */ } finish(); };   // NV bấm Nghe hoặc rời câu này
    const stop = () => { try { r.stop(); } catch { /* bỏ qua */ } later("end", () => { try { r.abort(); } catch { /* bỏ qua */ } finish(); }, 1500); };   // có máy không bao giờ báo kết thúc
    r.lang = "en-US"; r.interimResults = true; r.maxAlternatives = 4; r.continuous = false;
    r.onresult = (e) => {
      const L = Array.from(e.results, (x) => Array.from(x, (y) => y.transcript));
      L.forEach((x) => [...x].reverse().forEach(add)); add(L.map((x) => x[0] || "").join(" "));
      if (got.length) later("quiet", stop, 2500);   // nói xong 2,5 giây mà máy chưa tự dừng thì dừng giúp
    };
    r.onstart = () => later("ready", () => ready?.(), 500); r.onaudiostart = () => { clearTimeout(T.ready); ready?.(); };
    r.onerror = (e) => { err = e.error || "lỗi"; }; r.onend = finish;
    const start = () => { if (over) return; try { r.start(); later("max", stop, 10000); } catch (e) { err = e.name || "lỗi"; finish(); } };
    cur = halt; if (talking) later("start", start, 250); else start();   // vừa tắt giọng đọc mẫu: chờ loa nhả ra rồi mới mở micro
  });
}
