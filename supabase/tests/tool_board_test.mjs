// D183: nút công cụ không được dẫn nhầm trang. Nút "cv:x" phải có tab thật, hoặc được app.js (oldMedia) dẫn sang Truyền thông.
//   (cv.js, jobs.js gặp tab lạ thì mở tab đầu tiên, nên bấm TikTok từng có thể ra trang Vệ sinh)
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const rd = (f) => readFileSync(new URL("../../v2/js/" + f, import.meta.url), "utf8");
const app = rd("app.js"), tools = rd("tools.js"), emp = rd("pages/emp.js"), cv = rd("pages/cv.js"), jobs = rd("pages/jobs.js"), media = rd("pages/media.js");
const list = (src, re) => [...src.matchAll(re)].map((m) => m[1]);

const moved = Object.fromEntries([...app.match(/t = \{([^}]*)\}\[localStorage/)[1].matchAll(/"?([\w:]+)"?: "(\w+)"/g)].map((m) => [m[1], m[2]]));
const subs = list(media.match(/const SUBS = (\[\[.*?\]\])/)[1], /\["(\w+)"/g);
for (const [k, t] of Object.entries(moved)) assert.ok(subs.includes(t), `${k} dẫn tới tab Truyền thông không có: ${t}`);

// Quản lý: LIST trong tools.js
const dropped = new Set(list(rd("simplify.js").match(/CV_DROPPED = new Set\((\[.*?\])\)/)[1], /"(\w+)"/g));
const jobTabs = new Set(list(jobs.match(/const GROUPS = \[([\s\S]*?)\n\];/)[1], /\["([\w:]+)", "/g));
const J = list(tools, /J\("([\w:]+)"\)/g); assert.ok(J.length > 10);
for (const k of J) assert.ok(moved[k] || jobTabs.has(k), `Công cụ của quản lý dẫn tới tab không có: ${k}`);

// Nhân viên: APPS trong emp.js
const apps = list(emp.match(/const APPS = \[([\s\S]*?)\n\];/)[1], /\["([\w:]+)", "/g), cvTabs = new Set(list(cv.match(/const TABS = (\[\[.*?\]\]);/)[1], /\["(\w+)", "/g));
for (const k of apps.filter((x) => x.startsWith("cv:")).map((x) => x.slice(3))) assert.ok(moved[k] || (cvTabs.has(k) && !dropped.has(k)), `Nút của nhân viên dẫn tới mục không có: cv:${k}`);
const pages = new Set(list(app, /\{ id: "(\w+)", icon/g));
for (const k of apps.filter((x) => !x.startsWith("cv:") && x !== "theme")) assert.ok(pages.has(k), `Nút của nhân viên dẫn tới trang không có: ${k}`);
for (const k of list(tools, /P\("(\w+)"\)/g)) assert.ok(pages.has(k), `Công cụ của quản lý dẫn tới trang không có: ${k}`);
console.log(`bảng công cụ: ${J.length} mục việc, ${apps.length} nút nhân viên đều có trang`);
