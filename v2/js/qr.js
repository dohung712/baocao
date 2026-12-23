// Tạo mã QR (D138), không cần thư viện ngoài: byte mode, mức sửa lỗi Q (25%), bản 1–6 = tối đa 74 ký tự ASCII.
// qrSvg vẽ ô góc VUÔNG: bo tròn 3 ô góc làm nhiều máy không quét được (đã đo 23/12).
const SPEC = [null, [13, [13]], [22, [22]], [18, [17, 17]], [26, [24, 24]], [18, [15, 15, 16, 16]], [24, [19, 19, 19, 19]]];   // bản → [số byte sửa lỗi / khối, byte dữ liệu từng khối]
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function ecc(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const h = Array(g.length + 1).fill(0); g.forEach((c, j) => { h[j] ^= c; h[j + 1] ^= mul(c, EXP[i]); }); g = h; }
  const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
}
const MASK = [(y, x) => (y + x) % 2 === 0, (y) => y % 2 === 0, (y, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0,
  (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0, (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0];
function score(m) {
  const n = m.length; let p = 0, dark = 0; const lines = [...m, ...m.map((_, i) => m.map((r) => r[i]))];
  for (const l of lines) {
    for (let i = 0, run = 1; i < n; i++, run++) if (i === n - 1 || l[i + 1] !== l[i]) { if (run >= 5) p += run - 2; run = 0; }
    const s = l.map(Number).join(""); for (const t of ["10111010000", "00001011101"]) for (let i = s.indexOf(t); i >= 0; i = s.indexOf(t, i + 1)) p += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}
export function qrMatrix(text) {
  const by = [...new TextEncoder().encode(text)], v = SPEC.findIndex((s) => s && s[1].reduce((a, b) => a + b) >= by.length + 2); if (v < 0) throw new Error("Link quá dài cho mã QR");
  const [en, bl] = SPEC[v], cap = bl.reduce((a, b) => a + b), n = 17 + 4 * v;
  let bits = "0100" + by.length.toString(2).padStart(8, "0") + by.map((b) => b.toString(2).padStart(8, "0")).join(""); bits += "0".repeat(Math.min(4, cap * 8 - bits.length)); bits += "0".repeat((8 - (bits.length % 8)) % 8);
  const d = bits.match(/.{8}/g).map((b) => parseInt(b, 2)); for (let i = 0; d.length < cap; i++) d.push(i % 2 ? 17 : 236);
  let at = 0; const db = bl.map((k) => d.slice(at, (at += k))), eb = db.map((b) => ecc(b, en)), out = [];
  for (let i = 0; i < Math.max(...bl); i++) for (const b of db) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < en; i++) for (const b of eb) out.push(b[i]);
  const m = Array.from({ length: n }, () => Array(n).fill(false)), fix = Array.from({ length: n }, () => Array(n).fill(false)), set = (y, x, c) => { if (y >= 0 && x >= 0 && y < n && x < n) { m[y][x] = !!c; fix[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [Y, X] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) { const r = Math.max(Math.abs(y - 3), Math.abs(x - 3)); set(Y + y, X + x, r === 3 || r < 2); }
  if (v > 1) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(n - 7 + y, n - 7 + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  const fmt = (k) => {   // Q = 11
    const f = (3 << 3) | k; let r = f << 10; for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10); const c = ((f << 10) | r) ^ 0x5412, b = (i) => (c >> i) & 1;
    for (let i = 0; i < 6; i++) set(i, 8, b(i)); set(7, 8, b(6)); set(8, 8, b(7)); set(8, 7, b(8)); for (let i = 9; i < 15; i++) set(8, 14 - i, b(i));
    for (let i = 0; i < 8; i++) set(8, n - 1 - i, b(i)); for (let i = 8; i < 15; i++) set(n - 15 + i, 8, b(i)); set(n - 8, 8, 1);
  };
  fmt(0); let k = 0;
  for (let x = n - 1, up = true; x > 0; x -= 2, up = !up) { if (x === 6) x--; for (let i = 0; i < n; i++) for (const c of [x, x - 1]) { const y = up ? n - 1 - i : i; if (!fix[y][c]) { m[y][c] = k < out.length * 8 && ((out[k >> 3] >> (7 - (k & 7))) & 1) === 1; k++; } } }
  let best = null, low = Infinity;
  const raw = m.map((r) => [...r]);
  for (let q = 0; q < 8; q++) { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fix[y][x]) m[y][x] = raw[y][x] !== MASK[q](y, x); fmt(q); const s = score(m); if (s < low) { low = s; best = m.map((r) => [...r]); } }
  return best;
}
// eyes = màu 3 ô góc, logo = chữ trong vòng tròn ở giữa (che khoảng 5% mã, mức Q chịu được)
export function qrSvg(text, { eyes = ["#111", "#111", "#111"], logo = "", quiet = 3.5 } = {}) {
  const m = qrMatrix(text), n = m.length, eye = (y, x) => (y < 7 && (x < 7 || x >= n - 7)) || (y >= n - 7 && x < 7); let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x] && !eye(y, x)) { let e = x; while (e + 1 < n && m[y][e + 1] && !eye(y, e + 1)) e++; d += `M${x} ${y}h${e - x + 1}v1.01h-${e - x + 1}z`; x = e; }
  const c = n / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-quiet} ${-quiet} ${n + 2 * quiet} ${n + 2 * quiet}" shape-rendering="crispEdges" fill="#111" role="img" aria-label="Mã QR"><path d="M${-quiet} ${-quiet}h${n + 2 * quiet}v${n + 2 * quiet}h${-(n + 2 * quiet)}z" fill="#fff"/><path d="${d}"/>${[[0, 0], [0, n - 7], [n - 7, 0]].map(([y, x], i) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" fill="none" stroke="${eyes[i]}"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="${eyes[i]}"/>`).join("")}${logo ? `<g shape-rendering="auto"><circle cx="${c}" cy="${c}" r="4.1" fill="#fff"/><circle cx="${c}" cy="${c}" r="3.6" fill="#0068ff"/><text x="${c}" y="${c + 0.95}" font-family="Segoe UI,Arial,sans-serif" font-size="2.9" font-weight="700" fill="#fff" text-anchor="middle">${logo}</text></g>` : ""}</svg>`;
}
