// D137 Tiếng Anh Topzone: đọc câu mẫu (speechSynthesis) và nghe NV nói (SpeechRecognition). Trình duyệt tự nhận giọng, tool không ghi âm, không lưu tiếng.
const synth = window.speechSynthesis, SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let voice = null, micOff = false;
const GOOD = /samantha|google us english|aria|jenny|ava|allison|zira/i;
function pickVoice() { const l = synth?.getVoices?.() || [], us = l.filter((v) => /^en[-_]us/i.test(v.lang)), en = l.filter((v) => /^en/i.test(v.lang)); voice = us.find((v) => GOOD.test(v.name)) || us[0] || en[0] || null; }
if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }
export const canSay = () => !!synth;
export const canHear = () => !!SR && !micOff;
export function hush() { try { synth?.cancel(); } catch { /* bỏ qua */ } }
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
// Nghe 1 câu: trả các cách máy nghe được. Lỗi micro → ném lỗi tiếng Việt; máy không cho dùng micro thì chuyển sang tự đọc
export function hear() {
  hush();
  return new Promise((ok, no) => {
    const r = new SR(); let got = null, err = "";
    r.lang = "en-US"; r.interimResults = false; r.maxAlternatives = 4; r.continuous = false;
    const t = setTimeout(() => { try { r.stop(); } catch { /* bỏ qua */ } }, 9000);
    r.onresult = (e) => { got = [...e.results[0]].map((x) => x.transcript); };
    r.onerror = (e) => { err = e.error || "lỗi"; };
    r.onend = () => { clearTimeout(t); if (got) return ok(got);
      if (["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(err)) { micOff = true; return no(new Error("Máy chưa cho dùng micro. Bạn đọc to theo mẫu rồi bấm Mình đã đọc to.")); }
      no(new Error(err === "network" ? "Mạng yếu, chưa nghe được. Bạn thử lại." : "Chưa nghe rõ. Bạn nói to, gần máy hơn rồi thử lại.")); };
    try { r.start(); } catch (e) { clearTimeout(t); no(e); }
  });
}
