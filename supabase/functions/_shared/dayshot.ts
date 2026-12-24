// D122 Ảnh tổng kết ngày mỗi siêu thị (22:00): lấy số liệu → SVG (dayshot-svg.ts) → PNG (resvg-wasm) → lưu kho thidua-v2/dayshot/
//  → bảng day_shots (NV / PG xem ở 🏠 Ca của tôi) → Telegram gửi ảnh cho QL (chuyển LINE) + thông báo đẩy QL và NV / PG của siêu thị.
import { initWasm, Resvg } from "npm:@resvg/resvg-wasm@2.6.2";
import { rest, rpc, addDays, tgFetch, URL_BASE, KEY } from "./common.ts";
import { pushMany } from "./webpush.ts";
import { shotSvg, type ShotData, type CardCell } from "./dayshot-svg.ts";

const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const dayStart = (d: string) => encodeURIComponent(`${d}T00:00:00+07:00`);
const APP = "https://dohung712.github.io/baocao/v2/";
// như _rt_store trong SQL
export function storeOf(dept: string) {
  const u = String(dept || "").toUpperCase().replace(/Đ/g, "D").replace(/\s/g, "");
  return u.includes("TGD") ? "TGDD" : u.includes("TOPZONE") || u.includes("AAR") ? "TOPZONE" : u.startsWith("PG") ? "PG" : u;
}
const STORES: Record<string, string> = { TGDD: "TGDĐ 933", TOPZONE: "Topzone 10341" };

// cam kết: như commit-table.js (levelOf / projOf)
const ABBR: [RegExp, string][] = [[/Bảo hiểm NCC/i, "BH NCC"], [/Bảo hiểm Tổng/i, "BH Tổng"], [/Loa Phụ Kiện/i, "Loa PK"], [/Homecredit/i, "TC Home Credit"], [/Trả chậm FE/i, "TC FE/SS"],
  [/Android/i, "ĐT Android"], [/Vivo/i, "Vivo-Realme"], [/OPPO/i, "OPPO"], [/Avapos|SIM/i, "Avapos"], [/Cho vay/i, "Vay & thẻ"], [/Đồng hồ/i, "Đồng hồ"], [/Laptop/i, "Laptop"], [/Topzone/i, "Topzone"]];
const itemShort = (n: string) => { const a = ABBR.find(([re]) => re.test(n)); return a ? a[1] : n.length > 14 ? n.slice(0, 13) + "…" : n; };
const isCm = (r: any) => r.status === "committed" || r.status === "reported";
function projOf(r: any, next: string | null) {
  const cur = Number(r.cur_pct ?? r.pct_now); if (!isFinite(cur)) return null;
  const thr = r.cur_through || null, e = thr ? Number(String(thr).slice(8, 10)) : null;
  if (!e || !next) return cur;
  const left = Math.max(0, Math.round((Date.parse(next) - Date.parse(thr)) / 864e5) - 1);
  return Math.round((cur + (cur / e) * left) * 10) / 10;
}
export function levelOf(r: any, next: string | null): "done" | "near" | "far" {
  const tg = Number(r.target_pct), pj = projOf(r, next);
  if (r.achieved_at) return "done";
  if (!isCm(r) || !isFinite(tg) || pj === null) return "far";
  if (Number(r.cur_pct ?? r.pct_now) >= tg) return "done";
  return tg - pj <= 30 || pj / tg >= 0.75 ? "near" : "far";
}
const fmtPct = (v: unknown) => { const n = Number(v); return isFinite(n) ? String(Math.round(n)) : "?"; };

// Số liệu cho 1 ngày, theo từng siêu thị
export async function shotData(date: string, cfg: Record<string, any>, comboStatus: (rows: any[], now?: string) => any[]): Promise<ShotData[]> {
  const pgStore = String(cfg.DAYSHOT_PG_STORE || "TGDD").toUpperCase();
  const month = date.slice(0, 8) + "01", prev = addDays(date, -1);
  const [staff, combo, rounds, board, boardY] = await Promise.all([
    rest("staff?select=id,name,dept&hidden=eq.false&order=sort,id"),
    rest(`jobs?select=id,staff_id,title,due_at,status,late_min,done_staff,combo,checklist&excused=eq.false&combo=not.is.null&due_at=gte.${dayStart(date)}&due_at=lt.${dayStart(addDays(date, 1))}&limit=3000`),
    rest(`commit_rounds?select=id,round_date,next_date&round_date=lte.${date}&order=round_date.desc&limit=1`),
    rpc("score_board", { p_from: month, p_to: date, p_full: false }),
    prev >= month ? rpc("score_board", { p_from: month, p_to: prev, p_full: false }) : Promise.resolve([]),
  ]) as any[][];
  const rd = rounds[0] || null;
  const cms: any[] = rd ? await rest(`commitments?select=staff_id,item,status,target_pct,cur_pct,pct_now,cur_through,achieved_at&round_id=eq.${rd.id}&order=item`) : [];
  const grpOf = (dept: string) => { const s = storeOf(dept); return s === "PG" ? pgStore : s; };
  const out: ShotData[] = [];
  for (const key of Object.keys(STORES)) {
    const people = (staff as any[]).filter((s) => grpOf(s.dept) === key);
    const ids = new Set(people.map((s) => String(s.id))), nm = (id: string) => short(people.find((s) => String(s.id) === id)?.name || id);
    const st = comboStatus((combo as any[]).filter((j) => ids.has(String(j.staff_id)) && j.combo?.k && j.combo.k !== "nhac"), new Date().toISOString());
    const cards = st.map((r: any) => ({ name: nm(String(r.staff_id)), cards: r.cards.map((c: any) => ({ k: c.k, st: c.st, miss: c.miss.slice(0, 6) })) as CardCell[] }));
    const commit = rd ? {
      round: `đợt ${dm(rd.round_date)}${rd.next_date ? " – " + dm(rd.next_date) : ""}`,
      rows: people.map((p) => {
        const l = cms.filter((c) => String(c.staff_id) === String(p.id));
        const items = l.map((c) => {
          const lv = levelOf(c, rd.next_date), cur = c.cur_pct ?? c.pct_now;
          return { lv, t: `${itemShort(String(c.item))} ${lv === "done" ? fmtPct(cur) + "%" : `${fmtPct(cur)}% › ${isCm(c) ? fmtPct(c.target_pct) : "?"}%`}`, o: { done: 2, near: 1, far: 0 }[lv] };
        }).sort((a, b) => a.o - b.o).map(({ lv, t }) => ({ lv, t }));
        return { name: short(p.name), items };
      }).filter((r) => r.items.length),
    } : null;
    const rankIn = (b: any[]) => {
      const l = b.filter((r) => ids.has(String(r.staff_id))).sort((a, b) => Number(b.total) - Number(a.total));
      const m = new Map<string, number>(); l.forEach((r, i) => m.set(String(r.staff_id), i > 0 && Number(r.total) === Number(l[i - 1].total) ? m.get(String(l[i - 1].staff_id))! : i + 1));
      return { l, m };
    };
    const now = rankIn(board as any[]), yd = rankIn(boardY as any[]);
    const rank = now.l.map((r) => { const p = now.m.get(String(r.staff_id))!, q = yd.m.get(String(r.staff_id)); return { pos: p, name: short(r.name), total: Number(r.total) || 0, delta: q === undefined ? null : q - p }; });
    out.push({ store: key, title: STORES[key], date: `${DOW[new Date(date + "T00:00:00Z").getUTCDay()]} ${dm(date)}/${date.slice(0, 4)}`, cards, commit, rank, month: date.slice(5, 7) + "/" + date.slice(0, 4) });
  }
  return out;
}

// ---- vẽ PNG ----
let ready: Promise<Uint8Array[]> | null = null;
const FONTS = [
  ["https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/bevietnampro/BeVietnamPro-Regular.ttf", "https://cdn.jsdelivr.net/fontsource/fonts/be-vietnam-pro@5.1.0/vietnamese-400-normal.ttf"],
  ["https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/bevietnampro/BeVietnamPro-Bold.ttf", "https://cdn.jsdelivr.net/fontsource/fonts/be-vietnam-pro@5.1.0/vietnamese-700-normal.ttf"],
];
async function get(urls: string[]) {
  for (const u of urls) { try { const r = await fetch(u); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch { /* thử nguồn sau */ } }
  throw new Error("Không tải được font cho ảnh tổng kết.");
}
function prepare() {
  return (ready ||= (async () => {
    await initWasm(fetch("https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm"));
    return Promise.all(FONTS.map(get));
  })().catch((e) => { ready = null; throw e; }));
}
export async function renderPng(svg: string) {
  const fonts = await prepare();
  const r = new Resvg(svg, { fitTo: { mode: "zoom", value: 1.5 }, font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: "Be Vietnam Pro" }, background: "#ffffff" });
  return r.render().asPng();
}

// ---- lưu + gửi ----
async function upload(path: string, png: Uint8Array) {
  const h = { apikey: KEY, Authorization: "Bearer " + KEY };
  const up = await fetch(`${URL_BASE}/storage/v1/object/thidua-v2/${path}`, { method: "POST", headers: { ...h, "Content-Type": "image/png", "x-upsert": "true" }, body: png });
  if (!up.ok) throw new Error("Lưu ảnh lỗi: " + (await up.text()).slice(0, 120));
  const sg = await fetch(`${URL_BASE}/storage/v1/object/sign/thidua-v2/${path}`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 120 }) });
  const j = await sg.json(); if (!j.signedURL) throw new Error("Không tạo được link ảnh.");
  return `${URL_BASE}/storage/v1${j.signedURL}`;
}
async function tgPhoto(token: string, chat: string, png: Uint8Array, caption: string) {
  const fd = new FormData();
  fd.append("chat_id", chat); fd.append("caption", caption); fd.append("parse_mode", "HTML");
  fd.append("photo", new Blob([png], { type: "image/png" }), "tong-ket.png");
  const r = await tgFetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: fd });
  const j = await r.json(); if (!j.ok) throw new Error("Telegram: " + (j.description || r.status));
}

// tạo ảnh 2 siêu thị, lưu bảng day_shots; opt.tg = {token, chats}: gửi ảnh Telegram; opt.push: thông báo đẩy QL + NV / PG
export async function dayShotRun(date: string, cfg: Record<string, any>, comboStatus: (rows: any[], now?: string) => any[], opt: { tg?: { token: string; chats: string[] }; push?: boolean } = {}) {
  const data = await shotData(date, cfg, comboStatus), res: { store: string; url: string; bad: number }[] = [];
  for (const d of data) {
    const png = await renderPng(shotSvg(d));
    const url = await upload(`dayshot/${date}-${d.store}.png`, png);
    const bad = d.cards.filter((r) => r.cards.some((c) => c.st === "bad")).length;
    await rest("day_shots?on_conflict=d,store", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ d: date, store: d.store, url, info: { bad, people: d.cards.length, top: d.rank[0]?.name || null } }) });
    if (opt.tg) for (const c of opt.tg.chats) await tgPhoto(opt.tg.token, c, png, `🖼️ <b>${d.title}</b> · tổng kết ${d.date}${bad ? ` · ${bad} người còn thiếu việc` : " · đủ việc"}\nChuyển ảnh này vào nhóm LINE siêu thị.`);
    res.push({ store: d.store, url, bad });
  }
  if (opt.push) {
    const staff: any[] = await rest("staff?select=id,dept&hidden=eq.false");
    const mgr: any[] = await rest("memberships?select=staff_id,role&active=eq.true&role=in.(owner,manager)&staff_id=not.is.null");
    const pgStore = String(cfg.DAYSHOT_PG_STORE || "TGDD").toUpperCase(), mg = new Set(mgr.map((m) => String(m.staff_id)));
    for (const s of staff) if (/QU[ẢA]N\s*L[ÝY]/i.test(String(s.dept))) mg.add(String(s.id));
    const list: { staff_id: string; data: any }[] = [...mg].map((id) => ({ staff_id: id, data: { title: "🖼️ Ảnh tổng kết ngày đã có", body: `${res.map((r) => `${STORES[r.store]}: ${r.bad ? r.bad + " người thiếu việc" : "đủ việc"}`).join(" · ")}. Mở để chuyển vào LINE.`, url: APP + "#today", tag: "dayshot", kind: "dayshot" } }));
    for (const s of staff) {
      const g = storeOf(s.dept) === "PG" ? pgStore : storeOf(s.dept);
      if (!STORES[g] || mg.has(String(s.id))) continue;
      list.push({ staff_id: String(s.id), data: { title: `🖼️ Tổng kết hôm nay · ${STORES[g]}`, body: "Xem việc theo thẻ, cam kết và xếp hạng của siêu thị.", url: APP + "#today", tag: "dayshot", kind: "dayshot" } });
    }
    await pushMany(list).catch(() => {});
  }
  return res;
}
