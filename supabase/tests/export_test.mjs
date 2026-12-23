// D134 nút "Tải 5 ảnh": node --experimental-strip-types --no-warnings supabase/tests/export_test.mjs
//   exportImages(cfg, true, true) chỉ dựng và trả ảnh: không gửi Drive, không ghi nhật ký, thiếu số thì báo tên phần thiếu
import assert from "node:assert/strict";
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_URL" ? "http://db.test" : "khoa-thu") } };
const calls = []; let heads = [];
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace("http://db.test/rest/v1/", ""); calls.push((init.method || "GET") + " " + path.split("?")[0]);
  const out = path.startsWith("bi_files?select=id,kind") ? heads : path.startsWith("bi_files?select=id,data") ? heads.map((h) => ({ id: h.id, data: h.data }))
    : path.startsWith("staff?") ? [{ id: "1", name: "Nguyễn Văn An", dept: "TGDĐ" }, { id: "2", name: "Trần Thị Bình", dept: "Topzone" }] : [];
  return new Response(JSON.stringify(out), { status: 200 });
};
const { exportImages } = await import("../functions/_shared/exports.ts"), { vnParts, addDays } = await import("../functions/_shared/common.ts");
const today = vnParts().date, y = addDays(today, -1), y2 = addDays(today, -2); let id = 0;
const programs = [["Laptop", 20, 60], ["Phụ kiện", 90, 100], ["Tai nghe", 5, 40]].map(([name, actual, target]) => ({ name, unit: "DT", actual, target, forecast: (actual * 130) / target }));
const file = (kind, channel, data, o = {}) => ({ id: ++id, kind, channel, staff_id: null, data_through: y, view: "month", n: data.programs?.[0]?.name || null, hold: null, data, ...o });
const all = (d = y) => [file("store_revenue", "TGD", { revenue: { dt_qd: 1800, target: 3000 } }), file("store_revenue", "AAR", { revenue: { dt_qd: 5000, target: 7000 } }, { data_through: d }), file("store_contest", "TGD", { programs }), file("store_contest", "AAR", { programs }),
  file("staff_card", null, { staff: { revenue_qd: 200, revenue_target: 300, contest_total: 3 }, programs: [{ name: "Laptop", pct: 70 }] }, { staff_id: "1" })];
const names = ["1 Doanh thu", "2 Thi đua TGDĐ", "3 Thi đua Topzone", "4 Nhân viên và xếp hạng", "5 Mốc thứ 2"].map((n) => `${today} ${n}`);

heads = all(); let r = await exportImages({}, true, true);
assert.deepEqual(r.files.map((f) => f.name), names, "đủ 5 ảnh, đúng tên");
assert.ok(r.files.every((f) => f.svg.startsWith("<svg") && f.w === 1200 && f.h > 200 && !/NaN|undefined/.test(f.svg)), "ảnh dựng được"); assert.deepEqual(r.missing, [], "đủ số");
assert.ok(calls.every((c) => /^GET (bi_files|staff|week_picks)$/.test(c)), "chỉ đọc số, không ghi nhật ký và không gọi Drive: " + calls.join(", "));
heads = all(y2); r = await exportImages({}, true, true);
assert.deepEqual([r.files.length, r.missing], [5, ["Doanh thu Topzone"]], "thiếu số vẫn đủ 5 ảnh và báo tên phần thiếu");
r = await exportImages({ DAY_EXPORT: false }, true, true); assert.equal(r.files.length, 5, "tắt tự xuất thì nút vẫn dùng được");
heads = []; assert.equal(await exportImages({}, true, true), null, "chưa có số nào");
console.log("export_test: đạt");
