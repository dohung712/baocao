// D151 lượt đề xuất cam kết buổi sáng chạy trọn với kho dữ liệu giả: môn trống lâu nhất lên đầu, bảng thi đua bị ghi trùng dòng không làm 1 môn bị giao 2 lần, hàm lấy chuỗi hỏng thì vẫn có đề xuất
import assert from "node:assert/strict";
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_URL" ? "http://db.test" : "khoa-thu") } };
const RealDate = Date, FIX = RealDate.parse("2026-12-23T23:10:00Z"); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [FIX])); } static now() { return FIX; } };   // 06:10 ngày 24/12 giờ VN
let broken = false, posts = []; const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
const sc = [["Loa", 100, 40], ["OPPO", 100, 50], ["Laptop", 100, 60], ["Laptop", 100, 60]].map(([name, target, actual]) => ({ name, type: "DOANH THU", target, actual, forecast: actual * 1.35, branch: "TGD" }));
const progs = (loa) => [{ name: "Loa", pct: loa }, { name: "OPPO", pct: 50 }, { name: "Laptop", pct: 55 }], day = (i) => `2026-12-${i}`, data = { days_elapsed: 23, days_total: 31, staff: { revenue_qd: 400, revenue_target: 741, contest_total: 3 }, programs: progs(20) };
globalThis.fetch = async (url, init = {}) => {
  const p = decodeURIComponent(String(url)).replace("http://db.test/rest/v1/", ""), m = init.method || "GET";
  if (p === "rpc/_streak_data") return broken ? J({ message: "hỏng" }, 500) : J({ today: day(24), from: "2026-11-23", alias: {}, items: ["Loa", "OPPO", "Laptop"], staff: [{ id: "1", name: "A", dept: "TGDĐ" }], off: [], commits: [], cards: [18, 19, 20, 21, 22, 23].map((i) => ({ s: "1", d: day(i), r: i * 10, t: 741, n: 3, p: progs(20).map((x) => [x.name, x.name === "Loa" ? 20 : x.pct + i]), z: [] })) });
  if (m !== "GET") { posts.push({ p, m, b: JSON.parse(init.body) }); return new Response(null, { status: 204 }); }
  if (p.startsWith("staff?")) return J([{ id: "1", dept: "TGDĐ" }]);
  if (p.startsWith("bi_files?select=id,staff_id,month")) return J([{ id: 7, staff_id: "1", month: "2026-12", data_through: day(23), hold: null }]);
  if (p.startsWith("bi_files?select=id,staff_id,channel")) return J([{ id: 7, staff_id: "1", channel: "TGD", month: "2026-12", data_through: day(23), data }]);
  if (p.startsWith("bi_files?select=kind,channel")) return J([{ kind: "store_revenue", channel: "TGD", data_through: day(23), processed_at: day(23) + "T23:00:00Z", rev: { dt_qd: 1600, target: 2964, forecast: 2100 }, n: null }, { kind: "store_contest", channel: "TGD", data_through: day(23), processed_at: day(23) + "T23:00:00Z", n: "Loa" }]);
  if (p.startsWith("bi_files?select=channel")) return J([{ channel: "TGD", data_through: day(23) }]);
  if (p.startsWith("shifts?")) return J([24, 25, 26, 27].map((i) => ({ staff_id: "1", d: day(i), slots: [1, 2, 3], ranges: null })));
  if (p.startsWith("store_contest?")) return J(sc);
  return J([]);
};
const { dayPlanTick } = await import("../functions/_shared/dayplan.ts"), cfg = { CONTEST_BI_SPLIT: { "TGDĐ": 4 }, SHIFT_SLOTS: ["07:30-09:00", "09:00-12:00", "12:00-15:00", "15:00-18:00"] };
const go = async () => { posts = []; const r = await dayPlanTick(cfg); assert.deepEqual(r, { plan: 1 }); return posts[0].b[0].items; };
let l = await go(); assert.equal(l[0].n, "Loa"); assert.equal(l[0].dry, 5, "19 tới 23"); assert.ok(l[0].q > 0); assert.equal(new Set(l.map((x) => x.n)).size, l.length, "không trùng môn: " + l.map((x) => x.n)); assert.ok(l.length >= 2 && l.length <= 4);
broken = true; l = await go(); assert.ok(l.length >= 2 && !l.some((x) => x.dry), "chuỗi hỏng vẫn có đề xuất như cũ"); console.log("day_tick_test: đạt");
