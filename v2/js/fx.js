// D73 ✨ Hiệu ứng động theo giao diện: lớp phủ không chặn bấm, chỉ chuyển động transform / opacity (nhẹ máy).
// Tắt được ở 🎨 Đổi giao diện; máy bật "Giảm chuyển động" thì không chạy.
const KEY = "thidua-v2-fx";
const still = window.matchMedia?.("(prefers-reduced-motion: reduce)");
export const fxOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export function setFx(on) { try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, "off"); } catch { /* bỏ qua */ } }

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// mỗi chủ đề: [loại hạt, số hạt trên điện thoại]
const SETS = {
  tet: [["dao", 7], ["mai", 6], ["lixi", 2]],
  noel: [["snow", 22], ["flake", 7]],
  tgdd: [["spark", 14]],
  topzone: [["glint", 10]],
  mwg: [["bubble", 11]],
};
const TEXT = { lixi: "🧧", flake: "❄" };
let layer = null, timer = 0, cur = "";

function particle(kind) {
  const p = document.createElement("span"), i = document.createElement("i");
  p.className = "fx-p fx-" + kind;
  const twinkle = kind === "spark" || kind === "glint";
  const size = { dao: rnd(9, 16), mai: rnd(10, 16), lixi: rnd(16, 21), snow: rnd(3, 8), flake: rnd(11, 18), spark: rnd(9, 17), glint: rnd(7, 13), bubble: rnd(8, 24) }[kind];
  const dur = twinkle ? rnd(3.5, 7) : kind === "bubble" ? rnd(13, 24) : kind === "snow" ? rnd(8, 16) : rnd(10, 19);
  p.style.cssText = `left:${rnd(0, 97).toFixed(1)}%;${twinkle ? `top:${rnd(4, 90).toFixed(1)}%;` : ""}--s:${size.toFixed(1)}px;--d:${dur.toFixed(1)}s;--w:-${rnd(0, dur).toFixed(1)}s;--x:${rnd(-60, 60).toFixed(0)}px;--r:${pick([-1, 1]) * rnd(180, 520) | 0}deg`;
  if (TEXT[kind]) i.textContent = TEXT[kind];
  p.append(i);
  return p;
}

// pháo hoa giao diện Tết: nổ ở nửa trên màn hình, tự dọn
function firework() {
  if (!layer || document.hidden) return;
  const b = document.createElement("div"), color = pick(["#ffd35a", "#ff5a4f", "#ff8fb1", "#ffb300"]);
  b.className = "fx-boom";
  b.style.cssText = `left:${rnd(15, 85).toFixed(0)}%;top:${rnd(10, 42).toFixed(0)}%;--c:${color}`;
  for (let k = 0; k < 16; k++) { const s = document.createElement("i"); s.style.cssText = `--a:${k * 22.5}deg;--l:${rnd(34, 76).toFixed(0)}px`; b.append(s); }
  layer.append(b);
  setTimeout(() => b.remove(), 1600);
}

export function runFx(theme) {
  const want = fxOn() && !still?.matches ? theme : "";
  document.documentElement.classList.toggle("fx-off", !fxOn());   // tắt cả vệt sáng / tuyết nền trên thẻ
  if (want === cur && (!want || layer?.isConnected)) return;
  clearInterval(timer); layer?.remove(); layer = null; cur = want;
  if (!want || !SETS[want]) return;
  layer = document.createElement("div");
  layer.id = "fx"; layer.setAttribute("aria-hidden", "true");
  const wide = window.innerWidth > 860 ? 1.6 : 1;
  for (const [kind, n] of SETS[want]) for (let k = 0; k < Math.round(n * wide); k++) layer.append(particle(kind));
  document.body.append(layer);
  if (want === "tet") { setTimeout(firework, 900); setTimeout(firework, 1500); timer = setInterval(() => { firework(); setTimeout(firework, 450); }, 8000); }
}
still?.addEventListener?.("change", () => { const t = document.documentElement.dataset.theme; if (t) runFx(t); });
