import assert from "node:assert/strict";
const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v) };
const { recordUse, byUsage, useCounts } = await import("../js/usage.js");
const now = Date.now(), day = 864e5;
recordUse("A@x.vn", "jobs", now - 20 * day); recordUse("A@x.vn", "plan", now - day); recordUse("A@x.vn", "plan", now); recordUse("A@x.vn", "duyet", now);
const list = [{ id: "jobs" }, { id: "duyet" }, { id: "plan" }, { id: "fanpage" }];
assert.deepEqual(byUsage(list, "a@x.vn", now).map((p) => p.id), ["plan", "duyet", "jobs", "fanpage"]);   // jobs quá 14 ngày không tính; bằng nhau giữ thứ tự
assert.deepEqual(byUsage(list, "khac@x.vn", now).map((p) => p.id), ["jobs", "duyet", "plan", "fanpage"]);   // mỗi tài khoản riêng
console.log("usage OK");
