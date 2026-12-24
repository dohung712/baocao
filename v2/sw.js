// Service worker: nhận thông báo đẩy (việc mới, nhắc hạn, quá hạn), mở tool khi bấm vào thông báo, và lưu đệm code (D57).
// D57 mở tool nhanh: trang index luôn hỏi mạng trước (biết ngay bản mới); js / css lưu theo bản app.js?v=N → bản cũ lấy ngay trên máy,
//   bản mới thì tải lại toàn bộ. Mỗi file lấy từ máy vẫn được hỏi lại ngầm (phòng khi quên tăng số bản). Không đụng dữ liệu Supabase.
// D13b: báo lại cho tool máy đã nhận / NV bấm mở / NV gạt tắt (mã ack trong thông báo, không gửi thông tin cá nhân).
self.addEventListener("install", () => self.skipWaiting());
const META = "v2-meta", LIB = "v2-lib", scope = new URL(self.registration.scope);
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  await self.clients.claim();
  // D149: tool để mở từ hôm trước vẫn chạy code cũ, không biết hỏi bản mới → 1 lần duy nhất, mở lại các cửa sổ tool đang ẩn. Từ bản này wake.js tự lo
  if (await caches.has("v2-wake")) return;
  const had = (await caches.keys()).some((k) => k.startsWith("v2-app-")); await caches.open("v2-wake"); if (!had) return;
  for (const c of await self.clients.matchAll({ type: "window" })) {
    const u = new URL(c.url), rel = u.origin === scope.origin && u.pathname.startsWith(scope.pathname) ? u.pathname.slice(scope.pathname.length) : "?";
    // KHÔNG await: trang mở lại phải chờ sw kích hoạt xong mới tải được, chờ nhau là trang trắng vài phút
    if (c.visibilityState === "hidden" && (rel === "" || rel === "index.html")) c.navigate(c.url).catch(() => { /* máy không cho: lần mở sau */ });
  }
})()));

let ver = null; const checked = new Map();
const verKey = new Request(scope.href + "__ver");
async function getVer() { if (ver) return ver; const r = await (await caches.open(META)).match(verKey); ver = r ? await r.text() : null; return ver; }
async function setVer(v) {
  if (!v || v === (await getVer())) return;
  ver = v; checked.clear(); await (await caches.open(META)).put(verKey, new Response(v));
  for (const k of await caches.keys()) if (k.startsWith("v2-app-") && k !== "v2-app-" + v) await caches.delete(k);
}
const limit = (p, ms) => Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error("timeout")), ms))]);
async function page(req) {
  const key = new Request(scope.href + "__index"), meta = await caches.open(META), old = await meta.match(key);
  const net = fetch(scope.href, { cache: "no-cache", credentials: "same-origin" }).then(async (r) => {
    if (!r.ok) return r;
    const copy = r.clone(), m = (await r.clone().text()).match(/app\.js\?v=(\d+)/);
    if (m) { await setVer(m[1]); await meta.put(key, copy); }
    return r;
  });
  if (!old) return net;
  try { const r = await limit(net, 4000); return r.ok ? r : old; } catch { net.catch(() => {}); return old; }   // mạng yếu / mất mạng → mở bản trên máy
}
async function asset(e, req) {
  const v = await getVer(); if (!v) return fetch(req);
  const c = await caches.open("v2-app-" + v), hit = await c.match(req.url);
  const pull = () => fetch(req.url, { cache: "no-cache" }).then(async (r) => { if (r.ok) await c.put(req.url, r.clone()); return r; });
  if (!hit) return pull();
  if (Date.now() - (checked.get(req.url) || 0) > 6e5) { checked.set(req.url, Date.now()); e.waitUntil(new Promise((ok) => setTimeout(ok, 4000)).then(pull).catch(() => {})); }
  return hit;
}
async function lib(req) {   // thư viện đúng số bản trên CDN: không đổi nội dung
  const c = await caches.open(LIB), hit = await c.match(req.url);
  if (hit) return hit;
  const r = await fetch(req); if (r.ok && r.type !== "opaque") await c.put(req.url, r.clone()); return r;
}
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const u = new URL(req.url), mine = u.origin === scope.origin && u.pathname.startsWith(scope.pathname), rel = mine ? u.pathname.slice(scope.pathname.length) : "";
  const safe = (p) => e.respondWith(p.catch(() => fetch(req)));
  if (req.mode === "navigate") { if (mine && (rel === "" || rel === "index.html")) safe(page(req)); return; }
  if (mine && /^(js|css)\/.+\.(js|css)$/.test(rel)) return safe(asset(e, req));
  if (u.origin === "https://cdn.jsdelivr.net" && /^\/npm\/(@supabase\/|tslib\/)/.test(u.pathname)) return safe(lib(req));
});

function ack(a, ev) {
  if (!a || !a.u || !a.t) return Promise.resolve();
  // text/plain: không cần hỏi trước CORS; lỗi mạng thì bỏ qua
  return fetch(a.u, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ mode: "ack", t: a.t, e: ev }), keepalive: true }).catch(() => {});
}

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Thi Đua 351", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || "Thi Đua 351", {
      body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "icons/icon-192.png", badge: "icons/badge-96.png",
      data: { url: d.url || "./#today", ack: d.ack || null, nid: d.nid || null }, vibrate: [120, 60, 120],
    }),
    ack(d.ack, "deliver"),
  ]));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // D50: kèm ?nid= → tool mở lại đúng thông báo này trong 🔔 Thông báo (đọc lại được nội dung)
  const u = new URL(e.notification.data?.url || "./#today", self.registration.scope);
  if (e.notification.data?.nid) u.searchParams.set("nid", String(e.notification.data.nid));
  const url = u.href;
  e.waitUntil(Promise.all([ack(e.notification.data?.ack, "click"), (async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope)) { await c.focus(); try { await c.navigate(url); } catch { /* trang khác nguồn */ } return; }
    }
    await self.clients.openWindow(url);
  })()]));
});

// NV vuốt bỏ thông báo không mở (Android / máy tính; iPhone không báo sự kiện này)
self.addEventListener("notificationclose", (e) => {
  e.waitUntil(ack(e.notification.data?.ack, "close"));
});
