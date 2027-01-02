// Phông: máy ở siêu thị và nút Tải 5 ảnh dùng Segoe UI; ảnh Telegram (D135) dùng Be Vietnam Pro, rộng hơn chừng 5%: chữ sát mép phải chừa chỗ.
// D132 (19/12/2026) 5 ảnh xuất mỗi sáng vào Dropbox — phần dựng hình (SVG), không gọi mạng, thử riêng được.
//   1 Doanh thu · 2 Thi đua TGDĐ · 3 Thi đua Topzone · 4 Nhân viên và xếp hạng · 5 MỤC TIÊU. Máy ở siêu thị vẽ thành PNG (Tool 2027\Xuat-Anh).
//   Màu: xanh = vượt trội, vàng = trung bình, đỏ = cảnh báo
import { money } from "./dayplan-lib.ts";
const W = 1200, PAD = 44, FONT = "'Segoe UI', Arial, sans-serif";
const C: any = { g: "#2a83e9", y: "#ffc53d", r: "#d3261c", ink: "#16202e", muted: "#5c6879", line: "#dfe5ec", bg: "#f2f5f9" }, ON: any = { g: "#ffffff", y: "#3a2300", r: "#ffffff" }, TX: any = { g: "#1463bd", y: "#855300", r: "#b81d14" };
const x = (s: any) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tw = (s: any, size: any) => [...String(s)].reduce((a: any, c: any) => a + (/[A-ZĐÂÊÔƠƯ&%]/.test(c) ? 0.68 : /[ilj.,:'|!()]/.test(c) ? 0.3 : c === " " ? 0.28 : /\d/.test(c) ? 0.56 : 0.57), 0) * size;
const fit = (s: any, size: any, max: any) => { if (tw(s, size) <= max) return String(s); const t = [...String(s)]; while (t.length > 1 && tw(t.join("") + "…", size) > max) t.pop(); return t.join("").trim() + "…"; };
const wrap = (s: any, size: any, max: any) => { const out: any[] = []; let cur = ""; for (const w of String(s).split(" ")) { const n = cur ? cur + " " + w : w; if (cur && tw(n, size) > max) { out.push(cur); cur = w; } else cur = n; } if (cur) out.push(cur); return out; };
const T = (px: any, py: any, s: any, size: any, fill: any = C.ink, w: any = 400, anchor: any = "start") => `<text x="${px}" y="${py}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}">${x(s)}</text>`;
const R = (px: any, py: any, w: any, h: any, fill: any, rx: any = 0) => `<rect x="${px}" y="${py}" width="${Math.max(0, w)}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const pct = (v: any) => (v === null || v === undefined ? "—" : Math.round(v) + "%"), dm = (d: any) => (d ? `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}` : "");
const amt = (v: any, sl: any) => (sl ? String(Math.ceil(v - 1e-9)) : money(v));
const zone = (v: any, goal: any) => (v >= goal ? "g" : v >= 100 ? "y" : "r"), monZone = (v: any) => (v >= 100 ? "g" : v >= 70 ? "y" : "r");
const ZN: any = { g: "Vượt trội", y: "Trung bình", r: "Cảnh báo" };

// khung chung: dải tiêu đề, dòng thiếu số, thân ảnh. body(y) trả về [các hình, y cuối]
function page(title: any, d: any, note: any, body: any) {
  const o: any[] = [R(0, 0, W, 128, "#1256a8"), T(PAD, 62, title, 40, "#ffffff", 700), T(PAD, 102, note, 24, "#d6e7fc"), T(W - PAD, 62, `${d.dow} ${dm(d.date)}/${String(d.date).slice(0, 4)}`, 28, "#ffffff", 700, "end"), T(W - PAD, 102, "351 Nguyễn Hữu Thọ", 22, "#d6e7fc", 400, "end")];
  let y = 128;
  if (d.missing.length) {
    const l = wrap(`Chưa có số ngày ${dm(d.through)}: ${d.missing.join(", ")}. Phần này đang dùng số cũ gần nhất.`, 23, (W - PAD * 2) * 0.88);
    o.push(R(0, y, W, l.length * 32 + 24, "#fff1c9")); l.forEach((s: any, i: any) => o.push(T(PAD, y + 37 + i * 32, s, 23, "#5c3b00", 600))); y += l.length * 32 + 24;
  }
  const [b, end] = body(y + 32), H = Math.round(end + 36);
  return { w: W, h: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">${R(0, 0, W, H, C.bg)}${o.join("")}${b.join("")}</svg>` };
}
const only = (d: any, re: any) => ({ ...d, missing: d.missing.filter((m: any) => re.test(m)) });   // mỗi ảnh chỉ báo thiếu phần của nó
const none = (y: any, s: any): any => [[R(PAD, y, W - PAD * 2, 120, "#ffffff", 20), T(W / 2, y + 70, s, 26, C.muted, 400, "middle")], y + 120];

// s = { name, rev: { a, t, to, gap, need, pace, fc, goal, old } | null }
export function revImg(d: any) {
  return page("Doanh thu 2 siêu thị", only(d, /^Doanh thu/), `Số BI tới hết ${dm(d.revThrough) || "chưa có"}, doanh thu quy đổi`, (y0: any) => {
    const o: any[] = []; let y = y0;
    for (const s of d.stores) {
      const r = s.rev;
      if (!r) { const e = none(y, `${s.name}: chưa có ảnh Doanh thu`); o.push(...e[0]); y = e[1] + 24; continue; }
      const k = zone(r.fc, r.goal), f = ON[k], top = Math.max(r.goal * 1.2, Math.min(r.fc * 1.05, 220)), bw = W - PAD * 2 - 72, X = PAD + 36;
      o.push(R(PAD, y, W - PAD * 2, 400, C[k], 26), T(X, y + 54, s.name, 34, f, 700), T(W - X, y + 54, r.old ? "Tháng trước" : ZN[k], 28, f, 700, "end"));
      o.push(T(X, y + 94, r.old ? "Cả tháng đạt" : "Dự kiến cuối tháng", 24, f, 600), T(X - 4, y + 196, pct(r.fc), 106, f, 800));
      if (!r.old) o.push(T(W - X, y + 94, "Hôm nay cần bán", 24, f, 600, "end"), T(W - X, y + 180, money(r.need), 78, f, 800, "end"));
      o.push(`<rect x="${X}" y="${y + 250}" width="${bw}" height="18" rx="9" fill="#000000" fill-opacity="0.2"/>`, R(X, y + 250, (bw * Math.min(top, r.fc)) / top, 18, f, 9), R(X + (bw * r.goal) / top - 2, y + 241, 4, 36, f), T(X + (bw * r.goal) / top, y + 232, `Đích ${pct(r.goal)}`, 23, f, 700, "middle"));
      [["Đã bán", money(r.a)], ["Đích tháng", money(r.to)], ["Còn thiếu", r.gap ? money(r.gap) : "0"], ["Đang bán mỗi ngày", money(r.pace)]].forEach((q: any, i: any) => o.push(T(X + (bw / 4) * i, y + 322, q[0], 22, f, 600), T(X + (bw / 4) * i, y + 364, q[1], 36, f, 800)));
      y += 424;
    }
    return [o, y - 24];
  });
}
// s.con = { total, now, want, through, all: [{ name, fc, actual, target, sl, day, hint }] }
export function conImg(d: any, s: any) {
  const c = s.con;
  return page(`Thi đua ${s.name}`, only(d, new RegExp(`^Thi đua ${s.name}$`)), c ? `Số BI tới hết ${dm(c.through)}, dự kiến cuối tháng từng môn` : "Chưa có số", (y0: any) => {
    if (!c) return none(y0, `${s.name}: chưa có ảnh Thi đua`);
    const o: any[] = [], n: any = { g: 0, y: 0, r: 0 }; c.all.forEach((m: any) => { n[monZone(m.fc)]++; });
    let y = y0, px = PAD; const big = `${c.now}/${c.total}`, tx = PAD + tw(big, 76) + 22, full = c.now >= c.want;
    o.push(T(PAD, y + 62, big, 76, C.ink, 800), T(tx, y + 34, "môn dự kiến từ 100%", 27, C.ink, 600), T(tx, y + 68, full ? `Đã đủ mốc ${c.want} môn` : `Mốc cần ${c.want} môn, còn thiếu ${c.want - c.now}`, 25, full ? TX.g : TX.r, 700)); y += 92;
    for (const q of [["g", "Đạt"], ["y", "Gần đạt"], ["r", "Còn xa"]]) { const k = q[0]; if (!n[k]) continue; const w = ((W - PAD * 2) * n[k]) / c.total; o.push(R(px, y, w - 4, 62, C[k], 10), T(px + 16, y + 41, w > 170 ? `${n[k]} ${q[1]}` : n[k], 28, ON[k], 700)); px += w; }
    y += 84; const h = 82, X = PAD + 24, bx = X + 430, bw = 390, at100 = bx + (bw * 100) / 150;
    o.push(R(PAD, y, W - PAD * 2, c.all.length * h + 44, "#ffffff", 20), T(at100, y + 30, "100%", 19, C.muted, 600, "middle")); y += 38;
    c.all.forEach((m: any, i: any) => {
      const k = monZone(m.fc), yy = y + i * h; if (i) o.push(R(X, yy, W - PAD * 2 - 48, 1.5, C.line));
      o.push(T(X, yy + 36, fit(m.name, 25, 392), 25, C.ink, 600), T(X, yy + 64, `Đã ${amt(m.actual, m.sl)} / ${amt(m.target, m.sl)}`, 20, C.muted), R(bx, yy + 26, bw, 28, "#e8ecf2", 4), R(bx, yy + 26, (bw * Math.min(150, m.fc)) / 150, 28, C[k], 4), R(at100 - 1.5, yy + 18, 3, 44, C.ink));
      o.push(T(bx + bw + 106, yy + 51, pct(m.fc), 32, TX[k], 800, "end"), T(W - PAD - 24, yy + 38, m.day, 25, C.ink, 700, "end"), T(W - PAD - 24, yy + 64, m.hint, 18, C.muted, 400, "end"));
    });
    return [o, y + c.all.length * h + 6];
  });
}
// d.people = [{ name, dept, fc, min, need, ok, total, avg }]
export function staffImg(d: any) {
  const P = d.people;
  return page("Nhân viên và xếp hạng", { ...d, missing: d.oldCards || [] }, "Doanh thu dự kiến cuối tháng và số môn thi đua dự kiến từ 100%", (y0: any) => {
    if (!P.length) return none(y0, "Chưa có thẻ BI nhân viên tháng này");
    const o: any[] = []; let y = y0; const bw = (W - PAD * 2 - 24) / 2;
    const rev = P.filter((p: any) => p.fc !== null).sort((a: any, b: any) => b.fc - a.fc), con = P.filter((p: any) => p.total).sort((a: any, b: any) => b.ok / b.total - a.ok / a.total || b.avg - a.avg);
    const box = (px: any, py: any, t: any, l: any, k: any, v: any) => {
      o.push(R(px, py, bw, 54 + l.length * 58 + 6, "#ffffff", 14), R(px, py, bw, 54, C[k], 14), R(px, py + 40, bw, 14, C[k]), T(px + 22, py + 37, t, 25, ON[k], 700));
      l.forEach((p: any, i: any) => { const yy = py + 54 + i * 58; if (i) o.push(R(px + 22, yy, bw - 44, 1.5, C.line)); o.push(T(px + 22, yy + 40, p.pos, 26, C.muted, 700), T(px + 62, yy + 40, fit(p.name, 26, 250), 26, C.ink, 600), T(px + bw - 130, yy + 39, p.dept, 19, C.muted, 400, "end"), T(px + bw - 22, yy + 41, v(p), 31, TX[k], 800, "end")); });
    };
    const ends = (l: any) => { const z = l.map((p: any, i: any) => ({ ...p, pos: i + 1 })), k = Math.min(3, Math.floor(z.length / 2)); return [z.slice(0, k), k ? z.slice(z.length - k).reverse() : []]; };
    const both = (t: any, l: any, v: any) => { const e = ends(l), a = e[0], b = e[1]; if (!a.length) return; box(PAD, y, `Top ${a.length} ${t}`, a, "g", v); box(PAD + bw + 24, y, `Bottom ${b.length} ${t}`, b, "r", v); y += 54 + a.length * 58 + 30; };
    both("doanh thu", rev, (p: any) => pct(p.fc)); both("thi đua", con, (p: any) => `${p.ok}/${p.total}`);
    if (!rev.length) return [o, y];
    const h = 62, X = PAD + 22, bx = X + 400, w2 = 300, top = Math.max(140, Math.min(220, Math.max(...rev.map((p: any) => p.fc))));
    o.push(R(PAD, y, W - PAD * 2, rev.length * h + 58, "#ffffff", 20));
    [["Tất cả nhân viên", X, "start"], ["Dự kiến cuối tháng", bx, "start"], ["Cần mỗi ngày", W - PAD - 160, "end"], ["Môn đạt", W - PAD - 22, "end"]].forEach((q: any) => o.push(T(q[1], y + 36, q[0], 20, C.muted, 600, q[2]))); y += 52;
    rev.forEach((p: any, i: any) => {
      const k = zone(p.fc, p.min), yy = y + i * h;
      o.push(R(X, yy, W - PAD * 2 - 44, 1.5, C.line), T(X, yy + 41, i + 1, 23, C.muted, 700), T(X + 42, yy + 41, fit(p.name, 25, 250), 25, C.ink, 600), T(bx - 20, yy + 40, p.dept, 18, C.muted, 400, "end"), R(bx, yy + 20, w2, 24, "#e8ecf2", 4), R(bx, yy + 20, (w2 * Math.min(top, p.fc)) / top, 24, C[k], 4), R(bx + (w2 * p.min) / top - 1.5, yy + 13, 3, 38, C.ink));
      o.push(T(bx + w2 + 96, yy + 42, pct(p.fc), 29, TX[k], 800, "end"), T(W - PAD - 160, yy + 41, p.need ? money(p.need) : "—", 25, C.ink, 600, "end"), T(W - PAD - 22, yy + 41, p.total ? `${p.ok}/${p.total}` : "—", 27, C.ink, 700, "end"));
    });
    y += rev.length * h + 36; o.push(T(X, y, "Vạch đậm là mức min của từng bạn.", 20, C.muted));
    return [o, y];
  });
}
// s.wr = weekRev(...), s.wc = weekCon(...)
export function weekImg(d: any) {
  return page("MỤC TIÊU", d, d.end ? `Từ nay tới hết ${dm(d.end)}, còn ${d.left} ngày bán` : "Chờ số của tháng mới", (y0: any) => {
    const o: any[] = []; let y = y0; const bw = (W - PAD * 2 - 24) / 2, px = PAD + bw + 24;
    const tile = (at: any, k: any, l: any) => o.push(R(at, y, bw, 236, C[k], 22), T(at + 28, y + 44, l[0], 23, ON[k], 600), T(at + 26, y + 122, l[1], 72, ON[k], 800), T(at + 28, y + 172, l[2], 27, ON[k], 700), T(at + 28, y + 208, l[3], 20, ON[k], 600));
    const wait = (at: any, t: any) => o.push(R(at, y, bw, 236, "#ffffff", 22), T(at + bw / 2, y + 124, t, 24, C.muted, 400, "middle"));
    for (const s of d.stores) {
      const r = s.wr, c = s.wc; o.push(T(PAD, y + 30, s.name, 34, C.ink, 800)); y += 50;
      if (c) tile(PAD, c.now >= c.want ? "g" : "r", [`Thi đua: môn dự kiến từ 100%`, `${c.now}/${c.want} môn`, c.now >= c.want ? "Đủ mốc, giữ đừng để rớt" : `Còn thiếu ${c.want - c.now} môn`, `Mốc ${c.want} trên tổng ${c.total} môn`]); else wait(PAD, "Chưa có số thi đua tháng này");
      if (r) tile(px, r.fc >= r.goal ? "g" : r.fc >= 100 ? "y" : "r", [`Doanh thu: dự kiến cả tháng, mốc ${pct(r.goal)}`, pct(r.fc), r.ok ? "Đã đủ cho sáng thứ 2" : `Hôm nay cần ${money(s.rev.need)}`, r.ok ? `Hôm nay cần ${money(s.rev.need)}, đang bán ${money(r.pace)}/ngày` : `Mốc: ${money(r.gap)} tới hết ${dm(r.end)}, đang bán ${money(r.pace)}/ngày`]); else wait(px, "Chưa có số doanh thu tháng này");
      y += 260;
      if (c) {
        const l = c.pick.filter((m: any) => m.need > 0), h = 58; o.push(R(PAD, y, W - PAD * 2, 56 + Math.max(1, l.length) * h, "#ffffff", 20));
        [[`Môn cần bán để đủ ${c.want} môn`, PAD + 24, "start"], ["Dự kiến", W - PAD - 420, "end"], ["Mỗi ngày", W - PAD - 210, "end"], [`Tới hết ${dm(c.end)}`, W - PAD - 24, "end"]].forEach((q: any) => o.push(T(q[1], y + 36, q[0], 21, C.muted, 600, q[2]))); y += 50;
        if (!l.length) o.push(T(PAD + 24, y + 38, "Các môn đã chọn đều đủ số tới hết tuần.", 24, C.ink));
        l.forEach((m: any, i: any) => { const yy = y + i * h; o.push(R(PAD + 24, yy, W - PAD * 2 - 48, 1.5, C.line), T(PAD + 24, yy + 38, fit(m.name, 25, 560), 25, C.ink, 600), T(W - PAD - 420, yy + 39, pct(m.fc), 26, TX[monZone(m.fc)], 700, "end"), T(W - PAD - 210, yy + 39, m.sl && m.per < 1 ? "dưới 1" : amt(m.per, m.sl), 27, C.ink, 800, "end"), T(W - PAD - 24, yy + 39, amt(m.need, m.sl), 26, C.ink, 600, "end")); });
        y += Math.max(1, l.length) * h + 34;
      }
      y += 10;
    }
    return [o, y - 10];
  });
}
// D137 Đánh giá Google Topzone. g = greview_export() = { stat, yest: [{ name, hits, ok, off }], week }
export function greviewImg(d: any, g: any) {
  const s = g.stat || {}, num = (v: any) => String(Math.round(Number(v) * 10) / 10).replace(".", ",");
  return page("Đánh giá Google Topzone", { ...d, missing: [] }, s.total === null || s.total === undefined ? "Chưa nhập số" : `Số trên Google Maps ngày ${dm(s.at)}, hạn ${dm(s.to)}/${String(s.to).slice(0, 4)}`, (y0: any) => {
    if (s.total === null || s.total === undefined) return none(y0, "Quản lý chưa nhập số đánh giá");
    const o: any[] = []; let y = y0; const k = s.total >= s.goal || (s.fc ?? 0) >= s.goal ? "g" : (s.fc ?? 0) >= s.goal * 0.7 ? "y" : "r", f = ON[k], X = PAD + 36, bw = W - PAD * 2 - 72;
    o.push(R(PAD, y, W - PAD * 2, 366, C[k], 26), T(X, y + 54, "Tổng đánh giá", 26, f, 600), T(X - 4, y + 160, s.total, 110, f, 800), T(X + tw(s.total, 110) + 16, y + 160, `/ ${s.goal}`, 44, f, 700));
    o.push(T(W - X, y + 54, "Cần thêm mỗi ngày", 26, f, 600, "end"), T(W - X, y + 144, s.total >= s.goal ? "Đã đủ" : num(s.need), 80, f, 800, "end"));
    o.push(`<rect x="${X}" y="${y + 200}" width="${bw}" height="18" rx="9" fill="#000000" fill-opacity="0.2"/>`, R(X, y + 200, bw * Math.min(1, s.total / s.goal), 18, f, 9));
    [[s.prev ? `Tăng từ ${dm(s.prev)}` : "Tăng", s.gain === null || s.gain === undefined ? "Chưa có" : (s.gain > 0 ? "+" : "") + s.gain], ["Đang được mỗi ngày", s.pace === null || s.pace === undefined ? "Chưa có" : num(s.pace)], [`Dự kiến tới ${dm(s.to)}`, s.fc ?? "Chưa có"], ["Điểm sao", s.rating ? num(s.rating) : "Chưa có"]].forEach((q: any, i: any) => o.push(T(X + (bw / 4) * i, y + 276, q[0], 22, f, 600), T(X + (bw / 4) * i, y + 322, q[1], 38, f, 800)));
    y += 390;
    if (s.low > 0) { o.push(R(PAD, y, W - PAD * 2, 64, "#fff1c9", 14), T(X, y + 41, `Có ${s.low} đánh giá 1–3 sao mới, cần trả lời trong ngày`, 25, "#5c3b00", 700)); y += 88; }
    const l = g.yest || [], wk = new Map((g.week || []).map((p: any) => [p.id, p])), h = 62;
    if (!l.length) return [o, y - 24];
    o.push(R(PAD, y, W - PAD * 2, l.length * h + 60, "#ffffff", 20));
    [["Đánh giá từng bạn hôm qua", X, "start"], ["Khách mở mã", W - PAD - 430, "end"], ["Đã duyệt", W - PAD - 230, "end"], ["Duyệt 7 ngày", W - PAD - 24, "end"]].forEach((q: any) => o.push(T(q[1], y + 38, q[0], 20, C.muted, 600, q[2]))); y += 54;
    l.forEach((p: any, i: any) => {   // xanh = có đánh giá đã duyệt, vàng = có khách mở mã, đỏ = chưa có khách nào
      const yy = y + i * h, off = p.off && !p.hits && !p.ok, z = p.ok ? "g" : p.hits ? "y" : "r", w: any = wk.get(p.id) || {};
      o.push(R(X - 12, yy, W - PAD * 2 - 48, 1.5, C.line), T(X, yy + 41, fit(String(p.name).trim().split(/\s+/).slice(-2).join(" "), 26, 330), 26, C.ink, 600), T(W - PAD - 430, yy + 41, off ? "Nghỉ" : p.hits || 0, 26, off ? C.muted : C.ink, 700, "end"));
      o.push(T(W - PAD - 230, yy + 42, p.ok || 0, 30, off ? C.muted : TX[z], 800, "end"), T(W - PAD - 24, yy + 41, w.ok || 0, 26, C.ink, 700, "end"));
    });
    y += l.length * h + 40; o.push(T(X, y, "Khách mở mã do máy đếm. Đã duyệt = quản lý thấy đánh giá trên map.", 21, C.muted));
    return [o, y];
  });
}
