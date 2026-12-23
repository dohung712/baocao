// D147 bộ nghe riêng, phần chạy trên trang: tải sẵn, mở micro ngay trong cú chạm, tự biết lúc nói xong rồi gửi tiếng sang nghe-worker.js chấm.
//   Vì sao có: iPhone iOS 27 chỉ nhận giọng được ở lần bấm đầu, các lần sau máy "điếc" (lỗi WebKit 321436) nên NV đọc đúng vẫn báo sai.
//   Tiếng nói không rời khỏi máy và không được lưu. Mô hình, cách dựng, số đo: v2/asr/README.md
import { gate } from "./lib-nghe.js";
const AC = window.AudioContext || window.webkitAudioContext, KEY = "v2-nghe", DAY = 864e5;
const fail = (code, m = code) => Object.assign(new Error(m), { code });
const mem = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } }, keep = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* bỏ qua */ } };
// Máy sập lúc chạy bộ nghe thì trang tự mở lại: đánh dấu trước khi chạy, chạy xong mới xoá. Sập 2 lần liền thì nghỉ 7 ngày, dùng cách khác
const risk = (on) => { const { mic, n = 0 } = mem(); keep(on ? { mic, n: n + 1, t: Date.now() } : { mic }); };
const simd = () => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; } };
const HAS = !!(AC && globalThis.navigator?.mediaDevices?.getUserMedia && window.Worker && window.DecompressionStream && window.WebAssembly && simd());
let off = false; export const can = () => HAS && !off && !((mem().n || 0) >= 2 && Date.now() - mem().t < 7 * DAY);

// ---------- luồng chấm ----------
export const box = { on: false, pct: -1, ms: 0 };   // on: sẵn sàng chấm · pct: % đã tải, -1 = không phải tải qua mạng
let W = null, seq = 0, nap = null, see = null, first = true; const jobs = new Map();
export const watch = (f) => { see = f; };   // gọi mỗi khi box đổi
function drop(e) { W?.terminate(); W = nap = null; first = true; box.on = false; box.pct = -1; const l = [...jobs.values()]; jobs.clear(); l.forEach((j) => j.no(e)); }
function ask(m, tr = []) {
  if (!W) {
    W = new Worker(new URL("./nghe-worker.js", import.meta.url), { type: "module" });
    W.onmessage = ({ data: d }) => {
      if (d.tai !== undefined) { box.pct = d.tai; return see?.(box); } if (d.moc !== undefined) return risk(d.moc);
      const j = jobs.get(d.id); jobs.delete(d.id); if (j) d.err ? j.no(fail(d.err, d.msg)) : j.ok(d);
    };
    W.onerror = (e) => drop(fail(e.message ? "may" : "mang", e.message || "không mở được luồng chấm"));
  }
  return new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no }); W.postMessage({ ...m, id }, tr); });
}
export const ahead = () => { if (can() && !box.on) ask({ op: "tai" }).catch(() => {}); };   // tải trước cho lần học tới, chưa chiếm bộ nhớ
export const load = () => (nap ||= ask({ op: "nap" }).then((r) => { box.on = true; box.ms = r.ms; see?.(box); }).catch((e) => { nap = null; if (e.code === "may") off = true; throw e; }));
export const rest = () => { if (W) drop(fail("aborted")); };   // rời trang thì trả bộ nhớ
async function score(pcm, rate, shown) {
  await load(); const mark = first; if (mark) risk(true);   // lần chấm đầu cũng là lúc dễ sập
  try { const r = await ask({ op: "nghe", pcm, rate, shown }, [pcm.buffer]); first = false; return r; } catch (e) { if (e.code === "may") off = true; throw e; } finally { if (mark) risk(false); }
}

// ---------- nghe 1 câu ----------
let cur = null;
export const cancel = () => cur?.("aborted"), finish = () => cur?.("cham");   // finish: NV chạm lần nữa = nói xong
// shown: các chữ của câu mẫu · ready: micro đã mở · level(0..1): độ to để vẽ · busy: đã thu xong, đang chấm · view(r): "du" = đủ cả câu, dừng luôn · "co" = có nghe thấy · "" = chưa ra gì
// Trả { pts, said, ms: chấm mất bao lâu, wait: mở micro mất bao lâu, secs: dài mấy giây }. Phải gọi ngay trong cú chạm thì iPhone mới cho mở micro
export function listen(shown, { ready, level, busy, view = () => "co" } = {}) {
  cancel();
  return new Promise((ok, no) => {
    const t0 = performance.now(), buf = []; let st = "mo", stream = null, ctx = null, src = null, node = null, G = null, q = null, T = 0, rate = 0, n = 0, loud = false, run = false, next = 0, plugs = 0, wait = 0, t1 = 0, again = false;
    const unplug = () => { clearTimeout(T); if (node) node.onaudioprocess = null; try { src?.disconnect(); node?.disconnect(); } catch { /* bỏ qua */ } try { ctx?.close()?.catch?.(() => {}); } catch { /* bỏ qua */ } ctx = src = node = null; };
    const shut = () => { unplug(); document.removeEventListener("visibilitychange", hide); stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); };   // nhả micro ngay để loa đọc mẫu to lại
    const end = (e, r) => { if (st === "xong") return; st = "xong"; shut(); if (cur === stop) cur = null; e ? no(e) : ok({ ...r, wait, secs: Math.round((n * 10) / rate) / 10 }); };
    const hide = () => { if (document.visibilityState === "hidden") stop("aborted"); };
    const pcm = () => {   // bỏ khoảng lặng trước khi nói
      const from = q?.on ? Math.max(0, Math.round((q.at - 0.4) * rate)) : 0, x = new Float32Array(Math.max(0, n - from)); let p = 0, o = 0;
      for (const b of buf) { const a = Math.max(0, from - p); if (a < b.length) { x.set(b.subarray(a), o); o += b.length - a; } p += b.length; } return x;
    };
    const stop = (why) => {
      if (why === "aborted") return end(fail("aborted")); if (st !== "nghe") return;
      st = "cham"; shut(); if (!loud) return end(fail("tat", "micro không có tiếng")); busy?.(); score(pcm(), rate, shown).then((r) => end(null, r), end);
    };
    const peek = (last) => {   // vừa nghe vừa chấm thử: đủ cả câu thì dừng luôn, khỏi chờ im lặng (cửa hàng ồn thì không bao giờ im)
      run = true; score(pcm(), rate, shown).then((r) => { run = false; next = n + rate * 0.4; if (st !== "nghe") return; const v = view(r); if (v === "du" || (last && v)) end(null, r); else if (last) G.again(); }, (e) => { run = false; next = Infinity; if (last) end(e); });
    };
    const feed = (e) => {
      const x = new Float32Array(e.inputBuffer.getChannelData(0)); if (st !== "mo" && st !== "nghe") return; clearTimeout(T); T = setTimeout(stall, 1500); n += x.length; buf.push(x);
      if (!loud && !(loud = x.some((v) => v !== 0)) && !again && performance.now() - t1 > 1000) { again = true; reopen(); }
      if (st === "mo" && (loud || performance.now() - t1 > 2500)) { st = "nghe"; wait = Math.round(performance.now() - t0); keep({ ...mem(), mic: 1 }); ready?.(); }
      q = G(x); if (st !== "nghe") return; level?.(q.lv);
      if (q.end === "im" && box.on && n < rate * 7) { if (!run) peek(true); } else if (q.end) stop(q.end); else if (q.on && box.on && !run && n >= next && n - q.at * rate > rate * 0.6) peek(false);
    };
    const stall = () => {   // 1,5 giây không có tiếng nào gửi về: bộ đọc bị hệ thống ngắt. Đang nói dở thì chấm phần đã thu, chưa nói thì nối lại
      if (st === "nghe" && q?.on) return stop("dut"); unplug(); if (++plugs < 3) plug(); else end(fail("tat", "micro không gửi tiếng"));
    };
    const plug = () => {   // tạo sau khi micro đã mở để khớp tần số đang dùng (tai nghe, loa ngoài)
      try {
        ctx = new AC(); ctx.resume?.()?.catch?.(() => {}); rate = ctx.sampleRate; G = gate(rate, shown.length); n = next = 0; q = null; buf.length = 0; src = ctx.createMediaStreamSource(stream); node = ctx.createScriptProcessor(4096, 1, 1); node.onaudioprocess = feed; src.connect(node); node.connect(ctx.destination); T = setTimeout(stall, 1500);
      } catch (e) { end(fail("tat", e.message)); }
    };
    const take = (s) => {
      stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = s; if (st !== "mo" && st !== "nghe") return s.getTracks().forEach((t) => t.stop());
      s.getAudioTracks().forEach((t) => { t.onended = () => (st === "mo" ? end(fail("tat", "micro bị ngắt")) : stop("dut")); }); t1 = performance.now(); unplug(); plug();
    };
    const reopen = () => navigator.mediaDevices.getUserMedia({ audio: true }).then(take, () => {});   // iPhone có lúc mở micro mà chỉ trả toàn số 0: mở lại 1 lần trong lúc cái cũ còn chạy thì máy không hỏi lại
    cur = stop; document.addEventListener("visibilitychange", hide); let open; try { open = navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return end(fail(e.name || "lỗi", e.message)); }
    T = setTimeout(() => end(fail("treo", "đợi mở micro quá 20 giây")), 20000);   // NV chưa bấm Cho phép, hoặc máy không trả lời
    open.then(take, (e) => end(fail(e.name || "lỗi", e.message))); load().catch(() => {});   // chưa sẵn sàng thì nạp luôn trong lúc NV nói
  });
}
export const known = () => !!mem().mic;   // máy này đã từng mở được micro
