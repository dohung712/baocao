// D159 Sao tự động: đọc lệnh nhắn, tin gửi, 2 bản giống nhau, mức mặc định khớp SQL. node supabase/tests/star_auto_test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CFG, parseStar, planText, staffNote, rules, starCfg, setText, cfgText, starOn, starTrial } from "../functions/_shared/star-lib.js";
const rd = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
assert.equal(rd("../../v2/js/star-lib.js"), rd("../functions/_shared/star-lib.js"), "2 bản phải giống hệt");
const mig = rd("../migrations/20261115002250_v2_star_auto.sql"), sqlCfg = JSON.parse(mig.match(/select '(\{"on": false[\s\S]*?\})'::jsonb/)[1]);
assert.deepEqual(sqlCfg, CFG, "mức mặc định khớp SQL");
const both = ["Laptop", "Loa", "Điện thoại Samsung", "Điện thoại OPPO", "Trả chậm FE Credit", "Sạc dự phòng", "iPhone 17"], items = [...both.map((name) => ({ dept: "TGDĐ", name })), { dept: "Topzone", name: "Laptop" }, { dept: "Topzone", name: "Trả chậm Homecredit" }];
const P = (t) => parseStar(t, items);
for (const [t, want] of [["sao", { k: "list" }], ["/sao", { k: "list" }], ["Sao duyệt", { k: "ok" }], ["sao ok", { k: "ok" }],
  ["sao laptop chủ lực", { k: "set", name: "Laptop", depts: ["TGDĐ", "Topzone"], g: "push", bonus: null, pen: null }],
  ["sao Laptop lên chủ lực topzone", { k: "set", name: "Laptop", depts: ["Topzone"], g: "push", bonus: null, pen: null }],
  ["đổi sao oppo sang gần về số", { k: "set", name: "Điện thoại OPPO", depts: ["TGDĐ"], g: "near", bonus: null, pen: null }],
  ["sao loa 400 200", { k: "set", name: "Loa", depts: ["TGDĐ"], g: null, bonus: 400, pen: 200 }], ["sao loa 1.000/200", { k: "set", name: "Loa", depts: ["TGDĐ"], g: null, bonus: 1000, pen: 200 }],
  ["sao loa +400 -200", { k: "set", name: "Loa", depts: ["TGDĐ"], g: null, bonus: 400, pen: 200 }], ["sao homecredit khó", { k: "set", name: "Trả chậm Homecredit", depts: ["Topzone"], g: "hard", bonus: null, pen: null }],
  ["sao iphone 17 chủ lực", { k: "set", name: "iPhone 17", depts: ["TGDĐ"], g: "push", bonus: null, pen: null }], ["sao iphone 17 500 250", { k: "set", name: "iPhone 17", depts: ["TGDĐ"], g: null, bonus: 500, pen: 250 }],
  ["sao laptop đã về", { k: "set", name: "Laptop", depts: ["TGDĐ", "Topzone"], g: "done", bonus: null, pen: null }],
  ["sao chủ lực 600 300", { k: "cfg", set: { push: [600, 300] } }], ["sao việc trễ 70", { k: "cfg", set: { job_late: 70 } }], ["sao không báo cáo 200", { k: "cfg", set: { no_report: 200 } }], ["sao đăng ký bận 50", { k: "cfg", set: { busy: 50 } }], ["sao bỏ lỡ việc 150", null],
  ["sao hôm nay Trâm chưa nộp báo cáo?", null], ["sao kê ngân hàng gửi trước 17h", null], ["Sáng mai họp 8h", null], ["giao Trâm kiểm loa", null], ["sao laptop bán chậm vậy", null]])
  assert.deepEqual(P(t), want, t);
assert.equal(P("sao điện thoại chủ lực").k, "ask"); assert.match(P("sao điện thoại chủ lực").msg, /Samsung[\s\S]*OPPO/); assert.equal(P("/sao tủ lạnh chủ lực").k, "ask"); assert.equal(P("/sao abc").k, "ask"); assert.equal(P("sao việc trễ").k, "ask");
const c = starCfg({ on: true, trial_from: "2026-12-28", from: "2027-01-01" });
assert.ok(starTrial(c, "2026-12-28") && !starOn(c, "2026-12-31") && starOn(c, "2027-01-01") && !starTrial(c, "2027-01-01") && !starTrial(c, "2026-12-27"));
const p = { dept: "TGDĐ", d_from: "2027-01-04", data_to: "2027-01-03", stale: false, rows: [{ name: "Laptop", g: "push", bonus: 500, pen: 250, fc: 71.25, pct: 20, gain: 1, g0: "push" }, { name: "Loa", g: "near", bonus: 350, pen: 100, fc: 90 }, { name: "Vé", g: "done", bonus: 0, pen: 0, pct: 104, fc: 150 }, { name: "Mới", g: "care", bonus: 200, pen: 100, fc: null }] };
const t = planText(p, c, false); for (const s of ["Chủ lực (+500 / −250)", "Laptop: dự kiến 71,3%", "Loa: dự kiến 90%, mức riêng +350 / −100", "Đã về (không cộng, không trừ)", "Vé: lũy kế 104%", "chưa có số BI", "Laptop: chỉ tăng 1%", "Tới 10:00"]) assert.ok(t.includes(s), s + "\n" + t);
assert.ok(planText({ ...p, stale: true }, c, true).includes("xem thử")); assert.ok(!/undefined|null|NaN/.test(t + JSON.stringify(rules(c)) + staffNote(p, c, true).body + staffNote(p, c, false).body));
assert.match(setText({ item: "Loa", dept: "TGDĐ", g: "care", bonus: 200, pen: 100, where: "now" }, c), /từ hôm nay/); assert.match(cfgText({ push: [600, 300] }), /Nhóm Chủ lực: \+600 \/ −300/); assert.match(cfgText({ busy: 50 }), /trừ 50 sao/);
console.log("star_auto_test OK");
