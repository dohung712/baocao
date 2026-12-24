// D149 sw.js: máy đã dùng tool từ trước thì lần cập nhật này mở lại các cửa sổ tool ĐANG ẨN, đúng 1 lần. node supabase/tests/sw_test.mjs
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const code = readFileSync(new URL("../../v2/sw.js", import.meta.url), "utf8"), U = "https://a.test/baocao/v2/";
async function run(names, windows) {
  const on = {}, went = [], store = new Set(names);
  const self = { registration: { scope: U }, skipWaiting() {}, addEventListener: (k, f) => { on[k] = f; },
    clients: { claim: async () => {}, matchAll: async () => windows.map(([url, visibilityState, bad]) => ({ url, visibilityState, navigate: (u) => { if (bad) return Promise.reject(new TypeError("không cho")); went.push(u); return new Promise(() => {}); } })) } };   // không bao giờ xong: activate mà chờ là treo (trình duyệt thật cũng vậy)
  const caches = { has: async (k) => store.has(k), keys: async () => [...store], open: async (k) => { store.add(k); return { match: async () => {}, put: async () => {} }; }, delete: async (k) => store.delete(k) };
  vm.runInNewContext(code, { self, caches, URL, console, setTimeout, clearTimeout, fetch: async () => { throw new Error("không gọi mạng"); }, Response, Request, Promise });
  await new Promise((ok, no) => { on.activate({ waitUntil: (p) => p.then(ok, no) }); setTimeout(() => no(new Error("activate chờ navigate: trang sẽ bị treo")), 2000).unref(); });
  return { went, store: [...store] };
}
const W = [[U + "#today", "hidden"], [U, "visible"], [U + "index.html#health", "hidden", true], [U + "index.html#jobs", "hidden"], [U + "inpopup.html", "hidden"], ["https://a.test/baocao/v3/", "hidden"]];
let r = await run(["v2-app-176", "v2-meta"], W);
assert.deepEqual(r.went, [U + "#today", U + "index.html#jobs"], "chỉ mở lại cửa sổ tool đang ẩn; 1 cửa sổ không cho thì bỏ qua"); assert.ok(r.store.includes("v2-wake"));
r = await run(["v2-app-177", "v2-meta", "v2-wake"], W); assert.deepEqual(r.went, [], "các bản sau: wake.js tự lo, không đụng tới cửa sổ nào");
r = await run([], W); assert.deepEqual(r.went, [], "máy mới"); assert.ok(r.store.includes("v2-wake"));
console.log("sw_test: đạt");
