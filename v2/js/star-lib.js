// D159 (25/12/2026, chủ quản chốt) ⭐ Sao tự động: tên nhóm môn, câu luật, đọc lệnh nhắn "sao …", soạn tin cho quản lý và nhân viên.
// Chỉ tính chữ, không gọi mạng. File này có 2 bản GIỐNG HỆT nhau: v2/js/star-lib.js (trang web) và supabase/functions/_shared/star-lib.js (máy chủ), star_auto_test.mjs so hai bản.
// CFG phải khớp mức mặc định trong hàm SQL _star_cfg (bài thử so luôn).
export const CFG = { on: false, trial_from: "2099-01-01", from: "2099-01-01", at: "10:00", max_push: 3, half: 50, m15_from: 3, m2_from: 5,
  cap_item: 500, cap_job: 300, job_late: 50, job_miss: 100, no_report: 300, no_report_hm: "12:00", busy: 100, x2_days: [5, 6, 7],
  push: [500, 250], near: [300, 100], care: [200, 100], hard: [200, 0], keep: [100, 0], done: [0, 0] };
export const starCfg = (v) => ({ ...CFG, ...(v && typeof v === "object" ? v : {}) });
export const GROUPS = [["push", "Chủ lực"], ["near", "Gần về số"], ["care", "Quan tâm"], ["hard", "Khó"], ["keep", "Giữ nhịp"], ["done", "Đã về"]];
export const gName = (g) => (GROUPS.find((x) => x[0] === g) || ["", "Quan tâm"])[1];
export const starOn = (c, d) => !!c.on && d >= c.from;
export const starTrial = (c, d) => !!c.on && d >= c.trial_from && d < c.from;
const f0 = (n) => Math.round(Number(n) || 0).toLocaleString("vi-VN");
export const dmS = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const amt = (b, p) => (!Number(b) && !Number(p) ? "không cộng, không trừ" : `+${f0(b)}${Number(p) ? ` / −${f0(p)}` : ", không trừ"}`);
export const itemKey = (s) => String(s || "").replace(/Đ/g, "D").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Luật cho nhân viên: [tiêu đề, câu giải thích]
export const rules = (c, late = 100) => [
  ["Bán đủ target ngày", "Nhận đủ sao của nhóm môn."],
  [`Bán từ ${c.half}% target ngày`, "Nhận nửa số sao, không bị trừ."],
  ["Thứ 6, thứ 7, chủ nhật", "Sao thưởng nhân đôi. Mức trừ giữ nguyên."],
  ["Ngày đầu chưa bán được", "Chưa trừ. Từ ngày thứ 2 liên tiếp mới trừ. Có bán nhưng ít thì trừ nửa."],
  ["Chưa bán được kéo dài", `Từ ngày thứ ${c.m15_from + 1} trừ gấp rưỡi, từ ngày thứ ${c.m2_from + 1} trừ gấp đôi. Mỗi ngày trừ tối đa ${f0(c.cap_item)} sao cho mọi môn.`],
  ["Việc được giao", `Nộp trễ trừ ${f0(c.job_late)}, bỏ lỡ trừ ${f0(c.job_miss)}. Mỗi ngày tối đa ${f0(c.cap_job)} sao.`],
  ["Báo cáo cuối ngày", `Nộp trễ trừ ${f0(late)}, trễ thêm lần nào trong tháng thì trừ thêm ${f0(late)} lần đó. Có ca mà tới ${c.no_report_hm} hôm sau chưa báo cáo thì trừ ${f0(c.no_report)}.`],
  ["Đăng ký bận", `Mỗi ngày trừ ${f0(c.busy)} sao. Bỏ đăng ký thì trả lại.`],
  ["Khi còn 0 sao", "Không bị trừ thêm, nhưng chưa đăng ký bận được. Có sao lại là mở ngay."],
];

// ---------- Lệnh nhắn ----------
const G_WORDS = [["push", ["chu luc", "push", "day manh"]], ["near", ["gan ve so", "gan ve"]], ["care", ["quan tam", "binh thuong"]], ["hard", ["kho"]], ["keep", ["giu nhip"]], ["done", ["da ve so", "da ve"]]];
const CFG_WORDS = [["no_report", ["khong bao cao"]], ["job_miss", ["bo lo", "viec bo lo", "khong lam viec"]], ["job_late", ["viec tre", "tre viec", "cong viec tre"]], ["busy", ["dang ky ban", "ban viec", "lich ban"]], ["cap_job", ["toi da viec", "tran viec"]], ["cap_item", ["toi da mon", "tran mon"]], ["max_push", ["so mon chu luc"]]];
const cut = (t, w) => ` ${t} `.replace(` ${w} `, " ").replace(/\s+/g, " ").trim();
const has = (t, w) => ` ${t} `.includes(` ${w} `);
// items: [{ dept, name }] · trả null nếu không phải lệnh sao · { k: "list" | "ok" | "cfg" | "set" | "ask" }
export function parseStar(text, items) {
  const raw = String(text || "").trim(), m = raw.match(/^(\/sao|(?:đổi |chỉnh |sửa |cho |doi |chinh |sua )?sao)(?=$|[\s:,])\s*[:,]?\s*/i); if (!m) return null;
  const force = m[1].startsWith("/"), rest = raw.slice(m[0].length).replace(/(\d)[.](\d{3})(?!\d)/g, "$1$2"), no = (msg) => (force ? { k: "ask", msg } : null);
  const nums = [...rest.matchAll(/(^|[\s/+\-−])(\d{1,4})(?=$|[\s/,;*⭐]|sao)/g)].map((x) => [Number(x[2]), x.index + x[1].length]);
  let t = itemKey(rest);
  if (!t || /^(danh sach|xem|hom nay|tuan nay)$/.test(t)) return { k: "list" };
  if (/^(duyet|ok|dong y|ap dung)( luon| het| tat ca)?$/.test(t)) return { k: "ok" };
  let dept = ""; for (const [w, d] of [["topzone", "Topzone"], ["top zone", "Topzone"], ["tgdd", "TGDĐ"], ["the gioi di dong", "TGDĐ"]]) if (has(t, w)) { dept = d; t = cut(t, w); }
  const words = t.replace(/\b(sang|len|xuong|thanh|vao|nhom|mon|muc|thuong|phat|tru|cong|sao|la|con|doi|ve muc)\b/g, " ").replace(/\s+/g, " ").trim();
  const bare = (s) => s.replace(/\b\d+\b/g, " ").replace(/\s+/g, " ").trim();
  for (const [key, ws] of CFG_WORDS) for (const w of ws) if (bare(words) === w || bare(t) === w) return nums.length === 1 ? { k: "cfg", set: { [key]: nums[0][0] } } : { k: "ask", msg: `Bạn muốn đổi thành bao nhiêu? Ví dụ: sao ${w === "bo lo" ? "bỏ lỡ" : w === "viec tre" ? "việc trễ" : "bận việc"} 100` };
  let g = "", rem = words;
  for (const [id, ws] of G_WORDS) { for (const w of ws) if (new RegExp(`(^| )${w}( \\d+)*$`).test(rem)) { g = id; const i = ` ${rem}`.lastIndexOf(` ${w}`); rem = (rem.slice(0, i) + rem.slice(i + w.length)).replace(/\s+/g, " ").trim(); break; } if (g) break; }
  const pair = nums.slice(-2).map((x) => x[0]);
  if (g && g !== "done" && !bare(rem)) return pair.length === 2 ? { k: "cfg", set: { [g]: pair } } : no(`Đổi mức nhóm ${gName(g)}: nhắn đủ 2 số, ví dụ: /sao ${gName(g).toLowerCase()} 600 300`);
  // môn: khớp nguyên tên trước, rồi khớp mọi từ; số cuối câu là mức sao, số nằm trong tên môn thì giữ
  const list = items.filter((x) => !dept || x.dept === dept), names = [...new Set(list.map((x) => x.name))];
  const find = (q) => { if (!q) return []; const ex = names.filter((n) => itemKey(n) === q); if (ex.length) return ex; const qs = q.split(" "); return names.filter((n) => { const ws = itemKey(n).split(" "); return qs.every((w) => ws.some((x) => x === w || (w.length > 2 && x.startsWith(w)))); }); };
  const tail = rem.match(/^(.*?)((?: \d+){1,2})$/), tries = g ? [[rem, []]] : [];
  if (tail) { const ns = tail[2].trim().split(" ").map(Number); tries.push([tail[1].trim(), ns]); if (ns.length === 2) tries.push([`${tail[1].trim()} ${ns[0]}`, [ns[1]]]); }
  for (const [q, ns] of tries) {
    const hit = find(q); if (!hit.length) continue;
    if (hit.length > 1) return { k: "ask", msg: `Có ${hit.length} môn khớp, bạn nhắn rõ hơn giúp mình:\n${hit.slice(0, 8).map((x) => "• " + x).join("\n")}` };
    if (!g && !ns.length) continue;
    return { k: "set", name: hit[0], depts: [...new Set(list.filter((x) => x.name === hit[0]).map((x) => x.dept))], g: g || null, bonus: ns.length ? ns[0] : null, pen: ns.length > 1 ? ns[1] : null };
  }
  return no(g || nums.length ? `Mình không tìm thấy môn trong câu “${rest.trim()}”.` : HELP);
}
export const HELP = `Nhắn như sau:
• sao laptop chủ lực
• sao oppo gần về số topzone
• sao loa 400 200 (thưởng 400, trừ 200)
• sao chủ lực 600 300 (đổi mức cả nhóm)
• sao việc trễ 50 · sao bỏ lỡ 100 · sao không báo cáo 300 · sao bận việc 100
• sao duyệt (áp dụng danh sách ngay)
• /sao (xem danh sách đang chạy)`;

const pct = (v) => (v == null ? "" : `${String(Math.round(Number(v) * 10) / 10).replace(".", ",")}%`);
export const why = (r) => (r.g === "done" ? `lũy kế ${pct(r.pct)}` : r.fc == null ? "chưa có số BI" : `dự kiến ${pct(r.fc)}${r.foc ? ", trọng tâm tháng" : ""}`);
export const stuck = (rows) => rows.filter((r) => r.g0 === "push" && r.gain != null && Number(r.gain) < 3 && r.g !== "done");
// Tin đề xuất cho quản lý (1 siêu thị)
export function planText(p, c, trial) {
  const L = [`⭐ Đề xuất nhóm môn ${p.dept}, từ ${dmS(p.d_from)}`];
  for (const [g, n] of GROUPS) { const l = p.rows.filter((r) => r.g === g); if (!l.length) continue;
    L.push("", `${n} (${amt(c[g][0], c[g][1])})`, ...l.map((r) => `• ${r.name}: ${why(r)}${r.bonus !== c[g][0] || r.pen !== c[g][1] ? `, mức riêng ${amt(r.bonus, r.pen)}` : ""}`)); }
  const s = stuck(p.rows); if (s.length) L.push("", "Tuần trước tăng sao mà số chưa nhúc nhích:", ...s.map((r) => `• ${r.name}: chỉ tăng ${pct(r.gain)}`));
  if (p.stale) L.push("", `⚠️ ${p.data_to ? `Số BI mới nhất là ngày ${dmS(p.data_to)}` : "Chưa có số BI"}. Mình giữ nhóm cũ cho môn thiếu số.`);
  L.push("", trial ? `Đây là bản xem thử. Từ ${dmS(c.from)} mới tính thật.` : `Tới ${c.at} bạn chưa trả lời thì mình tự áp dụng.`, "Muốn đổi thì nhắn, ví dụ: sao laptop chủ lực");
  return L.join("\n");
}
export const setText = (r, c) => `✅ ${r.item} (${r.dept}): ${gName(r.g)}, ${amt(r.bonus, r.pen)}${r.where === "now" ? ". Có hiệu lực từ hôm nay." : r.where === "trial" ? `. Mới là bản xem thử, ${dmS(c.from)} mới tính thật.` : `. Đã sửa vào danh sách chờ, ${c.at} áp dụng.`}`;
const CFG_NAME = { cap_item: "Trừ tối đa mỗi ngày cho các môn", cap_job: "Trừ tối đa mỗi ngày cho công việc", job_late: "Nộp việc trễ", job_miss: "Bỏ lỡ việc", no_report: "Không báo cáo", busy: "Mỗi ngày đăng ký bận", max_push: "Số môn chủ lực tối đa", at: "Giờ tự áp dụng" };
export const cfgText = (set) => Object.entries(set).map(([k, v]) => `✅ ${CFG_NAME[k] || `Nhóm ${gName(k)}`}: ${Array.isArray(v) ? amt(v[0], v[1]) : typeof v === "number" && k !== "max_push" ? `trừ ${f0(v)} sao` : v}. ${Array.isArray(v) ? "Tính cho danh sách kế tiếp, danh sách đang chạy giữ nguyên." : "Có hiệu lực ngay."}`).join("\n");
// Tin cho nhân viên khi danh sách được áp dụng
export function staffNote(p, c, trial) {
  const l = p.rows.filter((r) => r.g === "push").map((r) => r.name);
  if (trial) return { title: `Luật sao mới từ ${dmS(c.from)}`, body: `Chủ lực +${f0(c.push[0])}, T6 đến CN nhân đôi, bán nửa target vẫn có sao. Bấm để xem đủ luật.` };
  return { title: `Môn chủ lực từ ${dmS(p.d_from)}`, body: l.length ? `${l.join(", ")}: bán đủ target ngày được +${f0(c.push[0])} sao. Bấm để xem các môn khác.` : "Tuần này chưa có môn chủ lực. Bấm để xem sao từng môn." };
}
