// D147 phần tính của bộ nghe tiếng Anh chạy ngay trên máy: đổi tần số → phổ mel → chạy mạng (asr/nghe.wasm) → dò câu mẫu trong tiếng nói.
//   Không đụng DOM: chạy trong nghe-worker.js, thử bằng supabase/tests/english_nghe_test.mjs. Nguồn mô hình, cách dựng, số đo: v2/asr/README.md
export const SR = 16000, MAX_SEC = 12;
const N = 512, WIN = 400, HOP = 160, MEL = 80, D = 176, C = 1025, CP = 1032, BLANK = 1024;

// Đổi về 16 kHz bằng bộ lọc sinc (điện thoại thu ở 44,1 hoặc 48 kHz). Hệ số tính sẵn theo từng vị trí lẻ: 48 kHz chỉ có 1 bộ, 44,1 kHz có 160 bộ
const SET = new Map(), gcd = (a, b) => (b ? gcd(b, a % b) : a);
function taps(from) {
  if (SET.has(from)) return SET.get(from);
  const fc = Math.min(1, SR / from) * 0.95, w = Math.ceil(16 / Math.min(1, SR / from)), n = SR / gcd(SR, from), out = [];
  for (let q = 0; q < n; q++) out.push(Float32Array.from({ length: 2 * w + 1 }, (_, j) => { const d = ((q * from) % SR) / SR - (j - w); return Math.abs(d) > w ? 0 : (d ? Math.sin(Math.PI * fc * d) / (Math.PI * d) : fc) * (0.5 + 0.5 * Math.cos((Math.PI * d) / w)); }));
  SET.set(from, out); return out;
}
export function resample(x, rate) {
  const from = Math.round(rate); if (from === SR) return x;
  const T = taps(from), w = (T[0].length - 1) / 2, out = new Float32Array(Math.floor((x.length * SR) / from));
  for (let i = 0; i < out.length; i++) { const b = Math.floor((i * from) / SR), c = T[i % T.length], o = w - b, z = Math.min(x.length - 1, b + w); let s = 0; for (let j = Math.max(0, b - w); j <= z; j++) s += x[j] * c[j + o]; out[i] = s; }
  return out;
}
// Biết lúc nào bắt đầu nói, lúc nào nói xong: so từng khúc 20 ms với tiếng ồn nền và với chính giọng đang nói. Đưa vào từng đoạn tiếng, trả { lv: 0..1 để vẽ vạch, on: đã có người nói, at: nói từ giây nào, end }
//   end: "im" = nói rồi im 1,8 giây · "het" = quá dài so với câu mẫu · "vang" = 7 giây chưa ai nói
export function gate(rate, words = 8) {
  const B = Math.round(rate / 50), E = [], most = 50 * Math.min(11, 3 + 0.7 * words); let acc = 0, k = 0, on = -1, last = 0, hot = 0, n = 0;
  const step = (x) => {
    let top = -99;
    for (let i = 0; i < x.length; i++) {
      acc += x[i] * x[i]; if (++k < B) continue;
      const e = 10 * Math.log10(acc / B + 1e-10); acc = k = 0; n++; E.push(e); if (E.length > 200) E.shift(); top = Math.max(top, e);
      const s = Float64Array.from(E).sort(), lim = Math.max(s[Math.floor(s.length * 0.1)] + 9, s[Math.floor(s.length * 0.95)] - 20, -58);
      hot = e > lim ? hot + 1 : 0; if (hot >= 3) { last = n; if (on < 0 && hot >= 4) on = n - 4; }
    }
    return { lv: Math.max(0, Math.min(1, (top + 55) / 40)), on: on >= 0, at: Math.max(0, on) / 50, end: on < 0 ? (n > 350 ? "vang" : "") : n - on > most ? "het" : n - last > 90 ? "im" : "" };
  };
  step.again = () => { if (n < 350) on = -1; };   // vừa rồi chỉ là tiếng ồn: nghe tiếp
  return step;
}
const hz = (m) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15))), TOP = 15 + (Math.log(SR / 2000) / Math.log(6.4)) * 27;
const BANK = (() => {
  const p = Array.from({ length: MEL + 2 }, (_, i) => hz((TOP * i) / (MEL + 1)));
  return Array.from({ length: MEL }, (_, m) => { const l = []; for (let k = 0; k <= N / 2; k++) { const f = (k * SR) / N, v = Math.min((f - p[m]) / (p[m + 1] - p[m]), (p[m + 2] - f) / (p[m + 2] - p[m + 1])); if (v > 0) l.push([k, (v * 2) / (p[m + 2] - p[m])]); } return l; });
})();
const HANN = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)), SIN = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let s = 2; s <= N; s <<= 1) for (let i = 0, h = s >> 1, d = N / s; i < N; i += s) for (let k = 0; k < h; k++) {
    const c = COS[k * d], q = -SIN[k * d], a = i + k, b = a + h, x = re[b] * c - im[b] * q, y = re[b] * q + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}
// phổ mel đúng như lúc luyện mô hình: nhấn âm cao 0,97 · cửa sổ 25 ms, bước 10 ms · log · chuẩn hóa từng dải (nói to hay nhỏ đều như nhau)
function mel(x) {
  const T = 1 + Math.floor(x.length / HOP), o = new Float32Array(T * MEL), re = new Float64Array(N), im = new Float64Array(N), at = (i) => (i <= 0 || i >= x.length ? (i ? 0 : x[0]) : x[i] - 0.97 * x[i - 1]);
  for (let t = 0; t < T; t++) {
    re.fill(0); im.fill(0); for (let i = 0; i < WIN; i++) re[i + 56] = at(t * HOP - 200 + i) * HANN[i]; fft(re, im);
    for (let m = 0; m < MEL; m++) { let s = 0; for (const [k, v] of BANK[m]) s += v * (re[k] * re[k] + im[k] * im[k]); o[t * MEL + m] = Math.log(s + 2 ** -24); }
  }
  for (let m = 0; m < MEL; m++) {
    let a = 0, q = 0; for (let t = 0; t < T; t++) a += o[t * MEL + m]; a /= T; for (let t = 0; t < T; t++) q += (o[t * MEL + m] - a) ** 2; q = Math.sqrt(q / Math.max(1, T - 1)) + 1e-5;
    for (let t = 0; t < T; t++) o[t * MEL + m] = (o[t * MEL + m] - a) / q;
  }
  return { o, T };
}
// Nạp mạng: wasm + file trọng số đã giải nén (cuối file là 1024 mảnh từ). Trả hàm (tiếng 16 kHz, các chữ của câu mẫu) → { pts, said }
export async function engine(wasm, raw) {
  const { instance } = await WebAssembly.instantiate(wasm, {}), e = instance.exports, room = (n) => { const p = e.lay(n); if (!p) throw new Error("hết bộ nhớ"); return p; };
  const r = room(raw.length); new Uint8Array(e.memory.buffer).set(raw, r); const used = e.nap(r), list = new TextDecoder().decode(raw.subarray(used)).split("\n"); if (list.length !== BLANK) throw new Error("file mô hình sai");
  const P = 25 * MAX_SEC + 2, tab = new Float32Array((2 * P - 1) * D), pe = room(tab.length * 4);   // bảng vị trí: giữa là 0, trước là dương
  for (let m = 0; m < 2 * P - 1; m++) for (let i = 0; i < D; i += 2) { const v = (P - 1 - m) * Math.exp((-i * Math.log(10000)) / D); tab[m * D + i] = Math.sin(v); tab[m * D + i + 1] = Math.cos(v); }
  new Float32Array(e.memory.buffer, pe, tab.length).set(tab); const cut = pieces(list); if (!e.cho(25 * MAX_SEC + 1)) throw new Error("hết bộ nhớ");   // xin đủ bộ nhớ ngay từ đầu, lúc chấm không phải xin thêm
  const net = (x) => {   // điểm từng mảnh từ theo khung 40 ms, 0 = mạnh nhất khung đó
    const { o, T } = mel(x.length > MAX_SEC * SR ? x.subarray(0, MAX_SEC * SR) : x), t = (((T - 1) >> 1) >> 1) + 1; if (!e.cho(t)) throw new Error("hết bộ nhớ");
    new Float32Array(e.memory.buffer, r, o.length).set(o); const p = e.nghe(r, T, pe, P); if (!p) throw new Error("hết bộ nhớ"); return { p: new Float32Array(e.memory.buffer, p, t * CP), t };   // vùng trọng số thô đã bung xong nên dùng lại làm chỗ chứa phổ mel
  };
  return (x, shown) => { if (x.length < SR / 5) return { pts: shown.map(() => -20), said: "" }; const s = net(x); return { pts: align(s, shown.map((w) => ways(w).flatMap(cut))), said: text(s, list) }; };
}

// Các cách đọc của 1 chữ hiển thị: "iPhone" → iphone / i phone · "don't" → don't / do not · "twenty-five" → twenty five · "US" → us / u s
const SHORT = { "i'm": "i am", "it's": "it is", "that's": "that is", "what's": "what is", "here's": "here is", "there's": "there is", "you're": "you are", "we're": "we are", "they're": "they are", "i'll": "i will", "we'll": "we will", "you'll": "you will", "i'd": "i would", "i've": "i have", "we've": "we have", "you've": "you have", "let's": "let us",
  "don't": "do not", "doesn't": "does not", "didn't": "did not", "can't": "can not", "won't": "will not", "isn't": "is not", "aren't": "are not", okay: "ok" };
export function ways(w) {
  const s = w.replace(/[’‘]/g, "'").replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ""), low = s.toLowerCase(), o = new Set([low.replace(/-/g, " ")]);
  if (/-/.test(s)) o.add(low.replace(/-/g, "")); if (/[a-z][A-Z]/.test(s)) o.add(s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/-/g, " ").toLowerCase()); if (/^[A-Z]{2,4}$/.test(s)) o.add(low.split("").join(" ")); if (SHORT[low]) o.add(SHORT[low]);
  return [...o].filter(Boolean);
}
// Cắt 1 cách đọc thành mảnh từ, trả vài cách ghép ít mảnh nhất: máy hay ghép "▁c + ard" chứ không phải "▁car + d"
export function pieces(list) {
  const id = new Map(list.map((x, i) => [x, i])), one = (w) => {
    const s = "▁" + w, at = Array.from({ length: s.length + 1 }, () => []); at[0].push([]);
    for (let i = 1; i <= s.length; i++) { for (let j = Math.max(0, i - 12); j < i; j++) { const k = id.get(s.slice(j, i)); if (k !== undefined) for (const q of at[j]) at[i].push([...q, k]); } at[i].sort((x, y) => x.length - y.length); at[i].length = Math.min(at[i].length, 12); }
    const l = at[s.length]; return l.filter((x) => x.length <= l[0].length + 1).slice(0, 8);
  };
  return (way) => way.split(" ").map(one).reduce((a, b) => a.flatMap((x) => (a.length > 1 ? b.slice(0, 3) : b).map((y) => [...x, ...y])), [[]]);
}
// Dò câu mẫu: mỗi chữ có nhiều cách ghép, tìm đường đi hợp với tiếng nói nhất. Trả điểm từng chữ (0 = nghe rõ, càng âm càng không thấy)
function align({ p, t }, shown) {
  const tok = [BLANK], own = [-1], pre = [[]]; let ends = [0];   // trạng thái 0 = khoảng lặng đầu
  shown.forEach((l, w) => {
    const next = [];
    for (const v of l) { let from = ends; for (const k of v) { const a = tok.length; tok.push(k, BLANK); own.push(w, -1); pre.push(from.filter((s) => tok[s] !== k), [a]); from = [a, a + 1]; } next.push(...from); }
    if (next.length) ends = next;
  });
  const S = tok.length, back = Array.from({ length: t }, () => new Int32Array(S)); let a = new Float64Array(S).fill(-1e9), b = new Float64Array(S);
  for (let s = 0; s < S; s++) if (!s || (tok[s] !== BLANK && pre[s].includes(0))) a[s] = p[tok[s]];
  for (let i = 1; i < t; i++) { for (let s = 0; s < S; s++) { let v = a[s], k = s; for (const q of pre[s]) if (a[q] > v) { v = a[q]; k = q; } b[s] = v + p[i * CP + tok[s]]; back[i][s] = k; } [a, b] = [b, a]; }
  let s = ends[0]; for (const e of ends) if (a[e] > a[s]) s = e; if (a[s] < -1e8) return shown.map(() => -20);   // tiếng ngắn hơn câu mẫu
  const top = new Map(); for (let i = t - 1; i >= 0; i--) { if (own[s] >= 0) top.set(s, Math.max(top.get(s) ?? -99, p[i * CP + tok[s]])); s = back[i][s]; }
  const sum = shown.map(() => [0, 0]); for (const [q, v] of top) { sum[own[q]][0] += v; sum[own[q]][1]++; }
  return sum.map(([v, n]) => (n ? Math.round((v / n) * 100) / 100 : -20));
}
function text({ p, t }, list) {   // câu máy nghe tự do, không dựa vào câu mẫu
  const o = []; let last = -1;
  for (let i = 0; i < t; i++) { let k = 0; for (let j = 1; j < C; j++) if (p[i * CP + j] > p[i * CP + k]) k = j; if (k !== last && k !== BLANK) o.push(list[k]); last = k; }
  return o.join("").replace(/▁/g, " ").trim();
}
