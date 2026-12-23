// D147 bộ nghe chạy ở luồng riêng để màn hình không đứng. Tải 1 lần (8,7 MB) rồi cất trên máy; tiếng nói chỉ nằm trong bộ nhớ, chấm xong là bỏ.
//   Nhận { id, op: "tai" chỉ tải về | "nap" sẵn sàng chấm | "nghe", pcm, rate, shown } · trả { id, … } hoặc { id, err: "mang" | "may" }
//   Báo dọc đường: { tai: % } khi phải tải qua mạng · { moc: true | false } trước và sau lúc nạp vào bộ nhớ (nghe.js dùng để biết máy có bị sập không)
import { engine, resample } from "./lib-nghe.js";
const V = 1, BOX = "v2-nghe-" + V, SIZE = 8674124, FILES = ["nghe.wasm", "nghe-en.dat"];   // đổi mô hình thì tăng V và sửa SIZE = đúng số byte của nghe-en.dat
const at = (f) => new URL(`../asr/${f}?v=${V}`, import.meta.url).href, fail = (code, m) => Object.assign(new Error(m), { code });
let got = null, E = null, making = null;

async function pull(f, tell) {   // 25 giây không thêm được byte nào thì coi là mất mạng
  const stop = new AbortController(); let T = 0, n = 0; const wait = () => { clearTimeout(T); T = setTimeout(() => stop.abort(), 25000); }; wait();
  try {
    const r = await fetch(at(f), { signal: stop.signal }); if (!r.ok) throw new Error("tải " + r.status);
    const rd = r.body.getReader(), l = []; for (;;) { const { done, value } = await rd.read(); if (done) break; l.push(value); n += value.length; tell?.(n); wait(); }
    const b = new Uint8Array(n); let o = 0; for (const x of l) { b.set(x, o); o += x.length; } return b;
  } catch (e) { throw fail("mang", String(e)); } finally { clearTimeout(T); }
}
async function get() {
  let box = null; try { box = await caches.open(BOX); for (const k of await caches.keys()) if (k.startsWith("v2-nghe-") && k !== BOX) await caches.delete(k); } catch { /* máy không cho cất thì mỗi lần mở phải tải lại */ }
  try { const l = await Promise.all(FILES.map(async (f) => { const r = await box?.match(at(f)); return r && new Uint8Array(await r.arrayBuffer()); })); if (l[0] && l[1]?.length === SIZE) return l; } catch { /* bản cất hỏng thì tải lại */ }
  let last = -1; const l = await Promise.all(FILES.map((f, i) => pull(f, i ? (n) => { const p = Math.min(99, Math.floor((n * 100) / SIZE)); if (p > last) postMessage({ tai: (last = p) }); } : null)));
  if (l[1].length !== SIZE) throw fail("mang", "tải thiếu " + l[1].length);
  try { await Promise.all(FILES.map((f, i) => box?.put(at(f), new Response(l[i])))); } catch { /* hết chỗ thì thôi */ } return l;
}
const files = () => (got ||= get().catch((e) => { got = null; throw e; }));
async function make() {
  const [w, d] = await files(); postMessage({ moc: true });
  try { return await engine(w, new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())); }
  catch (e) { try { await caches.delete(BOX); } catch { /* bỏ qua */ } throw e; } finally { got = null; postMessage({ moc: false }); }
}
onmessage = async ({ data: q }) => {
  try {
    const t = performance.now(); if (q.op === "tai") { if (!E) await files(); return postMessage({ id: q.id }); }
    E ||= await (making ||= make().finally(() => { making = null; })); if (q.op === "nap") return postMessage({ id: q.id, ms: Math.round(performance.now() - t) });
    const t1 = performance.now(), r = E(resample(q.pcm, q.rate), q.shown); postMessage({ id: q.id, ...r, ms: Math.round(performance.now() - t1) });
  } catch (e) { postMessage({ id: q.id, err: e.code || "may", msg: String(e?.message || e).slice(0, 100) }); }
};
