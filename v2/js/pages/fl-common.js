// D166 Dùng chung cho các tab của 📄 Tờ rơi: dữ liệu đã tải (F), tên khu / tuyến, bản đồ khu
import { esc, modal, toast, shortName, vnToday, addDays } from "../ui.js";
import { errMsg, staffById, visibleStaff, rpc } from "../store.js";
import { roadKm } from "../lib-flyer.js";

export const F = { B: null, H: null, C: null, today: vnToday(), draft: null };   // B = flyer_board · H = flyer_hub · C = flyer_cust_list · draft = đợt đang soạn
export const err = (e) => toast(errMsg(e), 5000);
export const km = (n) => (Math.round(n * 10) / 10).toLocaleString("vi-VN") + " km";
export const money = (n) => Math.round(n).toLocaleString("vi-VN") + "đ";
export const short = (n) => (n >= 1e6 ? (n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tr" : n >= 1e3 ? Math.round(n / 1e3).toLocaleString("vi-VN") + "k" : String(Math.round(n)));   // ô số nhỏ trên điện thoại
export const nm = (id) => shortName(staffById(id)?.name || id);
export const place = (k) => F.H?.places.find((p) => p.k === k);
export const placeName = (k) => place(k)?.n || (k ? k.slice(2) : "Không rõ khu");
export const codeTag = (k) => `<span class="fl-code ${place(k) ? "" : "x"}">${esc(place(k)?.code || "?")}</span>`;
const vnDay = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(t));
export async function loadCusts(force = false) { if (!F.C || force) F.C = (await rpc("flyer_cust_list")).map((c) => ({ ...c, day: vnDay(c.created_at) })); return F.C; }

// Khu = { place, name, code, roads, owners } theo thứ tự mã tem
export function areas() {
  const by = new Map(); for (const r of F.H?.roads || []) by.set(r.a, [...(by.get(r.a) || []), r]);
  return (F.H?.places || []).filter((p) => p.k.startsWith("a:")).map((p) => ({ place: p.k, name: p.n, code: p.code, roads: by.get(p.n) || [] }));
}
export const routes = () => (F.B?.routes || []).map((r) => ({ ...r, place: "r:" + r.id }));
export const owners = () => { const ok = new Set(visibleStaff().map((s) => s.id)), o = {}; for (const x of F.H?.owners || []) if (ok.has(x.s)) (o[x.a] ||= []).push(x.s); return o; };
export const payText = (roads) => { const n = {}; for (const r of roads) for (const m of String(r.pay || "").matchAll(/\b(\d{1,2})\s*[-–]\s*(\d{1,2})\b/g)) { const k = `${+m[1]}-${+m[2]}`; n[k] = (n[k] || 0) + 1; } return Object.entries(n).filter(([, v]) => v >= Math.max(2, roads.length * 0.15)).sort((a, b) => parseInt(a[0]) - parseInt(b[0])).map(([k]) => k).join(", "); };
export const kmOf = (roads) => roads.reduce((a, r) => a + roadKm(r), 0);

// Nhóm nút chọn 1 trong n (dùng trong form): giá trị nằm ở input ẩn
export const pick = (name, label, opts, v = "") => `<fieldset class="fl-opt"><legend>${esc(label)}</legend><input type="hidden" name="${name}" value="${esc(v)}"><div class="fl-pick" data-pick="${name}">${opts.map(([k, t]) => `<button type="button" data-k="${esc(k)}" aria-pressed="${k === v}" class="${k === v ? "on" : ""}">${esc(t)}</button>`).join("")}</div></fieldset>`;
export function bindPick(box, onChange = () => {}) {
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick] button"); if (!b) return; const g = b.parentElement;
    g.querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    g.parentElement.querySelector("input").value = b.dataset.k; onChange(g.dataset.pick, b.dataset.k);
  });
}
export const backQuick = () => [[addDays(F.today, 1), "Mai"], [addDays(F.today, 3), "3 ngày"], [addDays(F.today, 7), "1 tuần"]];

// ---------- Bản đồ (Leaflet + OpenStreetMap, tải khi bấm) ----------
let leafP = null;
const leaf = () => leafP ||= new Promise((ok, no) => {
  if (window.L) return ok(window.L);
  const c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.append(c);
  const s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; s.onload = () => ok(window.L); s.onerror = () => { leafP = null; no(new Error("Không tải được bản đồ, kiểm tra mạng.")); }; document.head.append(s);
});
const COL = ["#1a73e8", "#e8710a", "#1e8e3e", "#c2185b", "#7b3ff2", "#00838f", "#8d5a00", "#d93025", "#455a64", "#5e8f00", "#ad1457", "#00695c"];
// parts = [{ label, roads }] → mỗi phần 1 màu, đường đánh số theo thứ tự đi
export async function mapModal(title, parts, note = "") {
  const list = parts.flatMap((p, k) => p.roads.map((r, i) => ({ r, i: i + 1, col: COL[k % COL.length] })));
  modal(`<h3>🗺️ ${esc(title)}</h3>${note ? `<p class="small muted">${esc(note)}</p>` : ""}
    ${parts.length > 1 ? `<div class="fl-key">${parts.map((p, k) => `<span><i style="background:${COL[k % COL.length]}"></i>${esc(p.label)} · ${p.roads.length} đường</span>`).join("")}</div>` : ""}
    <div id="flMap" class="fl-map"></div>
    ${parts.map((p) => `${parts.length > 1 ? `<h3 style="margin:12px 0 6px">${esc(p.label)}</h3>` : ""}<ol class="fl-roads">${p.roads.map((r) => `<li>${/^https:\/\//.test(r.u || "") ? `<a href="${esc(r.u)}" target="_blank" rel="noopener">${esc(r.n)}</a>` : esc(r.n)}</li>`).join("")}</ol>`).join("")}
    <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button></div>`, { onOpen: async (b) => {
    let L; try { L = await leaf(); } catch (e) { const m = b.querySelector("#flMap"); if (m) m.outerHTML = `<div class="banner warn"><div>${esc(errMsg(e))}</div></div>`; return; }
    if (!b.querySelector("#flMap")) return;
    const pts = list.filter((x) => x.r.c), map = L.map("flMap"); L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    for (const { r, i, col } of pts) {
      (r.p || []).forEach((s) => L.polyline(s, { color: col, weight: 5, opacity: 0.85 }).addTo(map));
      L.marker(r.c, { icon: L.divIcon({ className: "", iconSize: [24, 24], iconAnchor: [12, 12], html: `<div style="width:24px;height:24px;border-radius:50%;background:${col};color:#fff;font:700 12px/24px system-ui;text-align:center;box-shadow:0 0 0 2px #fff">${i}</div>` }) }).addTo(map).bindPopup(`<b>${i}. ${esc(r.n)}</b>`);
    }
    if (pts.length) map.fitBounds(pts.flatMap((x) => (x.r.p?.length ? x.r.p.flat() : [x.r.c])), { padding: [24, 24] }); else map.setView([16.0405, 108.2125], 14);
    setTimeout(() => map.invalidateSize(), 120);
  } });
}
