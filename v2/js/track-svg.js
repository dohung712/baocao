// D158 (25/12/2026, chủ quản) Ảnh phần "Theo dõi" của trang Sức khỏe: doanh thu từng ngày + mỗi siêu thị 1 bảng môn × nhân viên.
//   Vẽ ngay trên máy đang mở tool, cùng khung và màu với export-svg.ts (bộ ảnh máy chủ dựng). Chỉ dựng SVG, không gọi mạng.
import { DRY, brief, dryTxt } from "./streak-lib.js";
import { tr } from "./bi-brief.js";

const PAD = 44, FONT = "'Segoe UI', Arial, sans-serif", C = { g: "#2a83e9", y: "#ffc53d", r: "#d3261c", ink: "#16202e", muted: "#5c6879", line: "#dfe5ec", bg: "#f2f5f9", low: "#f8dbd9", soft: "#bcd8f8", off: "#e8ecf2" }, TX = { g: "#1463bd", y: "#855300", r: "#b81d14" };
const x = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tw = (s, z) => [...String(s)].reduce((a, c) => a + (/[A-ZĐÂÊÔƠƯ&%]/.test(c) ? 0.68 : /[ilj.,:'|!()]/.test(c) ? 0.3 : c === " " ? 0.28 : /\d/.test(c) ? 0.56 : 0.57), 0) * z;
const fit = (s, z, max) => { if (tw(s, z) <= max) return String(s); const t = [...String(s)]; while (t.length > 1 && tw(t.join("") + "…", z) > max) t.pop(); return t.join("").trim() + "…"; };
const T = (px, py, s, z, fill = C.ink, w = 400, a = "start") => `<text x="${px}" y="${py}" font-size="${z}" font-weight="${w}" fill="${fill}" text-anchor="${a}">${x(s)}</text>`;
const R = (px, py, w, h, fill, rx = 0) => `<rect x="${px}" y="${py}" width="${Math.max(0, w)}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`, short = (n) => String(n).trim().split(/\s+/).slice(-2).join(" "), one = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], wd = (d) => DOW[new Date(d + "T00:00:00Z").getUTCDay()];

function page(title, note, today, W, body) {
  const o = [R(0, 0, W, 128, "#1256a8"), T(PAD, 62, title, 40, "#ffffff", 700), T(PAD, 102, note, 24, "#d6e7fc"), T(W - PAD, 62, `${wd(today)} ${dm(today)}/${today.slice(0, 4)}`, 28, "#ffffff", 700, "end"), T(W - PAD, 102, "351 Nguyễn Hữu Thọ", 22, "#d6e7fc", 400, "end")];
  const [b, end] = body(160), H = Math.round(end + 36);
  return { w: W, h: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">${R(0, 0, W, H, C.bg)}${o.join("")}${b.join("")}</svg>` };
}
const legend = (y, l) => { let px = PAD + 4; return l.map(([f, t, st]) => { const s = `<rect x="${px}" y="${y - 18}" width="22" height="22" rx="5" fill="${f}"${st ? ` stroke="${C.muted}" stroke-dasharray="4 3"` : ""}/>${T(px + 32, y, t, 21, C.muted)}`; px += 32 + tw(t, 21) * 1.08 + 34; return s; }).join(""); };

// Doanh thu: mỗi bạn 1 hàng, mỗi ngày 1 ô
function revImg(people, txt, today) {
  const days = people[0].days, n = days.length, W = 1200, X = PAD + 24, cx = X + 250, cw = (W - PAD - 24 - 170 - cx) / n, h = 62, small = cw < 40;
  return page("Theo dõi doanh thu", `Số ngày bán từ mức min trở lên, ${txt}`, today, W, (y0) => {
    const o = [], l = [...people].sort((a, b) => b.rev.ok / (b.rev.n || 1) - a.rev.ok / (a.rev.n || 1)); let y = y0;
    o.push(R(PAD, y, W - PAD * 2, l.length * h + 78, "#ffffff", 20), T(X, y + 44, "Nhân viên", 20, C.muted, 600), T(W - PAD - 24, y + 44, "Ngày đạt", 20, C.muted, 600, "end"));
    days.forEach((d, i) => { const mx = cx + cw * i + cw / 2; if (!small) o.push(T(mx, y + 32, wd(d), 17, C.muted, 400, "middle"), T(mx, y + 54, Number(d.slice(8)), 19, C.muted, 600, "middle")); else if (i % 3 === 0) o.push(T(mx, y + 48, Number(d.slice(8)), 17, C.muted, 600, "middle")); }); y += 66;
    l.forEach((p, i) => {
      const yy = y + i * h, r = p.rev, k = r.n ? (r.ok / r.n >= 0.6 ? "g" : r.ok / r.n >= 0.4 ? "y" : "r") : "";
      o.push(R(X, yy, W - PAD * 2 - 48, 1.5, C.line), T(X, yy + 30, fit(short(p.name), 24, 236), 24, C.ink, 600), T(X, yy + 53, `${p.dept}, bán ${tr(r.sum)}`, 17, C.muted));
      r.cells.forEach((c, j) => { const px = cx + cw * j + 2; o.push(c.k === "na" ? `<rect x="${px}" y="${yy + 12}" width="${cw - 4}" height="38" rx="7" fill="none" stroke="${C.line}" stroke-width="2"/>` : R(px, yy + 12, cw - 4, 38, c.k === "ok" ? "#1256a8" : c.k === "low" ? C.low : C.off, 7)); if (!small) o.push(T(cx + cw * j + cw / 2, yy + 38, c.k === "off" ? "–" : c.k === "na" ? "?" : Math.round(c.g / c.w), 19, c.k === "ok" ? "#ffffff" : C.ink, 700, "middle")); });
      o.push(T(W - PAD - 24, yy + 34, `${r.ok}/${r.n}`, 28, TX[k] || C.muted, 800, "end"), T(W - PAD - 24, yy + 55, r.pre ? `kỳ trước ${r.pre.ok}/${r.pre.n}` : r.n ? `${r.good ? "đạt" : "hụt"} liền ${r.run}` : "chưa có số", 16, C.muted, 400, "end"));
    });
    y += l.length * h + 52; o.push(legend(y, [["#1256a8", "Đạt min"], [C.low, "Chưa đạt"], [C.off, "OFF"], ["none", "Chưa có số", 1]]), T(W - PAD - 4, y, "Đơn vị triệu đồng", 20, C.muted, 400, "end"));
    return [o, y];
  });
}
// Thi đua 1 siêu thị: hàng = môn, cột = nhân viên. Ô = % target bán được trong kỳ; đỏ = đang trống từ 3 ngày
function conImg(people, dept, txt, today) {
  const l = people.filter((p) => p.dept === dept), M = new Map(); for (const p of l) for (const i of p.items) { if (!M.has(i.k)) M.set(i.k, { name: i.name, by: new Map() }); M.get(i.k).by.set(p.id, i); }
  if (!l.length || !M.size) return null;
  const rows = [...M.values()].map((m) => ({ ...m, bad: [...m.by.values()].filter((i) => i.flag).length })).sort((a, b) => b.bad - a.bad || a.name.localeCompare(b.name, "vi")), nw = 330, cw = Math.max(104, Math.min(150, 730 / l.length)), W = Math.max(1200, Math.round(PAD * 2 + 48 + nw + cw * l.length + 120)), X = PAD + 24, cx = X + nw, h = 60, step = (W - PAD - 24 - 110 - cx) / l.length;
  return page(`Theo dõi thi đua ${dept}`, `% target tháng từng bạn bán được, ${txt}`, today, W, (y0) => {
    const o = []; let y = y0; o.push(R(PAD, y, W - PAD * 2, rows.length * h + 136, "#ffffff", 20), T(X, y + 48, "Môn thi đua", 20, C.muted, 600), T(W - PAD - 24, y + 48, "Bạn trống", 20, C.muted, 600, "end"));
    l.forEach((p, i) => { const w = short(p.name).split(" "), mx = cx + step * i + step / 2; o.push(T(mx, y + 34, fit(w[0], 20, step - 8), 20, C.ink, 600, "middle"), T(mx, y + 58, fit(w.slice(1).join(" "), 20, step - 8), 20, C.ink, 700, "middle")); }); y += 72;
    rows.forEach((m, i) => {
      const yy = y + i * h; o.push(R(X, yy, W - PAD * 2 - 48, 1.5, C.line), T(X, yy + 38, fit(brief(m.name), 23, nw - 24), 23, C.ink, 600));
      l.forEach((p, j) => { const it = m.by.get(p.id), px = cx + step * j + 4, mx = cx + step * j + step / 2; if (!it) return o.push(T(mx, yy + 38, "–", 20, C.muted, 400, "middle"));
        const hot = it.flag, f = hot ? C.r : it.gain > 0 ? (it.fc >= 100 ? C.g : C.soft) : C.low; o.push(R(px, yy + 8, step - 8, 44, f, 8), T(mx, yy + 37, hot ? dryTxt(it) : it.gain > 0 ? `${one(it.gain)}%` : "0", 20, hot || f === C.g ? "#ffffff" : C.ink, 700, "middle")); });
      o.push(T(W - PAD - 24, yy + 40, m.bad || "0", 26, m.bad ? TX.r : C.muted, 800, "end"));
    });
    y += rows.length * h; o.push(R(X, y, W - PAD * 2 - 48, 1.5, C.line), T(X, y + 40, "Môn cần đẩy", 22, C.muted, 700)); l.forEach((p, j) => o.push(T(cx + step * j + step / 2, y + 41, p.flags.length, 26, p.flags.length ? TX.r : C.muted, 800, "middle")));
    y += 104; o.push(legend(y, [[C.g, "Có số, dự kiến từ 100%"], [C.soft, "Có số, dự kiến dưới 100%"], [C.low, "Chưa ra số trong kỳ"], [C.r, `Trống từ ${DRY} ngày`]]));
    return [o, y];
  });
}
export function trackFiles(people, txt, today, from = 6) {
  if (!people.length) return [];
  return [["Theo dõi doanh thu", revImg(people, txt, today)], ["Theo dõi thi đua TGDĐ", conImg(people, "TGDĐ", txt, today)], ["Theo dõi thi đua Topzone", conImg(people, "Topzone", txt, today)]].filter(([, i]) => i).map(([n, i], j) => ({ name: `${today} ${from + j} ${n}`, ...i }));
}
