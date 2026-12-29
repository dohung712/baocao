// Kết nối Supabase + bộ nhớ dữ liệu dùng chung + đồng bộ realtime
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.76.0/+esm";
import { applyMe, filterStaff, viewAsHeader } from "./viewas.js";

export const SUPABASE_URL = "https://iauxgnnybhzqeirnqaen.supabase.co";
export const SUPABASE_KEY = "sb_publishable_NRvEe2l11DFIHjQZzQinIQ_ASSaVsyX";
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "thidua-v2-auth" },
  realtime: { params: { eventsPerSecond: 5 } },
  // D72: đang "Xem như" → truy vấn dữ liệu mang header để máy chủ hạ đúng quyền vai đó
  global: { fetch: (url, opt = {}) => { const va = String(url?.url || url).includes("/rest/v1/") && viewAsHeader(); if (!va) return net(url, opt); const h = new Headers(opt.headers); h.set("x-view-as", va); return net(url, { ...opt, headers: h }); } },
});
// D149 mạng chập chờn: câu ĐỌC (GET / HEAD) và lượt đổi phiên đăng nhập chờ tối đa 15 giây, không để treo mãi; câu đọc hỏng thì tự thử lại 1 lần.
// Câu ghi (POST) giữ nguyên: thử lại có thể ghi 2 lần.
const NET_MS = 15000;
async function net(url, opt = {}) {
  const u = String(url?.url || url), read = u.includes("/rest/v1/") && /^(GET|HEAD)$/i.test(opt.method || "GET");
  if (!read && !u.includes("/auth/v1/token")) return fetch(url, opt);
  for (let n = 0; ; n++) {
    const c = new AbortController(), sig = opt.signal; let slow = false;
    if (sig?.aborted) c.abort(); else sig?.addEventListener("abort", () => c.abort(), { once: true });
    const t = setTimeout(() => { slow = true; c.abort(); }, NET_MS);
    try { return await fetch(url, { ...opt, signal: c.signal }); }
    catch (e) { if (sig?.aborted || n || !read) throw slow ? new TypeError("Failed to fetch (quá 15 giây)") : e; await new Promise((r) => setTimeout(r, 800)); }
    finally { clearTimeout(t); }
  }
}

export const S = {
  user: null, me: null,           // me = dòng memberships của người đang đăng nhập
  settings: {}, staff: [], items: [], locked: new Set(),
  pending: { proposals: 0, changes: 0 },
};
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (what) => listeners.forEach((fn) => { try { fn(what); } catch (e) { console.error(e); } });
export const poke = emit;   // D149 wake.js báo trang đang mở tự tải lại ("wake")

export const isOwner = () => S.me?.role === "owner";
export const isManager = () => ["owner", "manager"].includes(S.me?.role);
export const roleLabel = (r) => ({ owner: "Quản lý", manager: "Quản lý", employee: "Nhân viên" }[r] || r);   // D18: Admin = owner + is_admin (js/roles.js)

// D149: mỗi trình duyệt báo mất mạng một kiểu (iPhone: "Load failed", "The network connection was lost.")
const NET_ERR = /Failed to fetch|NetworkError|Load failed|network connection was lost|appears to be offline|could not connect to the server|timed? ?out|quá \d+ giây|AbortError|aborted a request|aborted without reason|(operation was|fetch is) aborted/i;
const BUSY = /statement timeout|lock timeout|canceling statement/i;
export const isNetErr = (e) => { const m = String(e?.message || e || ""); return NET_ERR.test(m) && !BUSY.test(m); };
export function errMsg(e) {
  const m = e?.message || e?.error_description || String(e || "Lỗi");
  if (BUSY.test(m)) return "Máy chủ đang bận, thử lại sau ít phút.";
  if (isNetErr(e)) return "Mất kết nối mạng, thử lại sau.";
  if (/JWT|token is expired/i.test(m)) return "Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.";
  return m.replace(/^.*?ERROR:\s*/, "");
}
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
export async function rpc(fn, args) { return q(sb.rpc(fn, args)); }

export async function loadMe() {
  // D57: lấy người dùng từ phiên đã lưu trên máy (khỏi chờ 1 lượt mạng) — quyền vẫn do máy chủ kiểm tra ở mọi truy vấn
  const { data: { session } } = await sb.auth.getSession(), user = session?.user || null;
  S.user = user;
  if (!user) { S.me = null; return null; }
  const rows = await q(sb.from("memberships").select("*").eq("email", (user.email || "").toLowerCase()).eq("active", true));
  S.realMe = rows[0] || null;
  S.me = applyMe(S.realMe);   // chủ quản đang "👁️ Xem như" NV / QL → giao diện theo vai trò đó (viewas.js)
  return S.me;
}

export async function loadSettings() {
  const rows = await q(sb.from("settings").select("key,value"));
  S.settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  emit("settings");
}
export async function loadStaff(meP = null) {
  S.allStaff = await q(sb.from("staff_stars").select("*").order("sort").order("name"));
  if (meP?.then) await meP;   // lúc mở tool: tải song song với tài khoản, lọc sau khi biết vai trò
  S.staff = filterStaff(S.allStaff, S.me);
  emit("staff");
}
export async function loadItems() {
  S.items = await q(sb.from("items").select("*").order("sort").order("id"));
  emit("items");
}
export async function loadLocked() {
  const rows = await q(sb.from("locked_dates").select("d").order("d", { ascending: false }));
  S.locked = new Set(rows.map((r) => r.d));
  emit("locked");
}
export async function loadPending() {
  if (!isManager()) return;
  const [p, c, h, a] = await Promise.all([
    sb.from("extra_proposals").select("id", { count: "exact", head: true }).eq("status", "Chờ duyệt"),
    sb.from("change_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    sb.from("hot_bonuses").select("id", { count: "exact", head: true }).eq("status", "Chờ duyệt"),
    (setting("PHOTO_FLAG_ON", true) === false ? sb.from("agent_items").select("id", { count: "exact", head: true }).eq("status", "open").eq("needs_decision", true).neq("kind", "photo_flag") : sb.from("agent_items").select("id", { count: "exact", head: true }).eq("status", "open").eq("needs_decision", true)),
  ]);
  S.pending = { proposals: p.count || 0, changes: c.count || 0, hot: h.count || 0, agent: a.count || 0 };
  emit("pending");
}
// D57 mở tool: mọi thứ tải cùng lúc thay vì nối đuôi
export async function loadStart() {
  const meP = loadMe(), rest = Promise.all([loadSettings(), loadStaff(meP), loadItems(), loadLocked()]);
  rest.catch(() => {});
  const me = await meP; if (!me) return null;
  await rest; loadPending().catch(() => {});
  return me;
}
export async function loadAll() {
  await Promise.all([loadSettings(), loadStaff(), loadItems(), loadLocked(), loadPending()]);
}

// 30/11/2026 BXH chỉ xếp bộ phận All In One (RANK_POS): lọc dòng BXH theo rank_pool() — null = không lọc
export async function rankFilter(rows) {
  let pool = null; try { pool = await rpc("rank_pool"); } catch { /* máy chủ chưa có hàm → không lọc */ }
  if (!Array.isArray(pool)) return rows || [];
  const set = new Set(pool), out = (rows || []).filter((r) => set.has(r.staff_id));
  // score_board có sẵn hạng → xếp lại sau khi lọc (hạng bằng nhau giữ bằng nhau)
  if (out.some((r) => typeof r.rank === "number")) { let k = 0, prev = null; [...out].sort((a, b) => a.rank - b.rank).forEach((r, i) => { if (r.rank !== prev) { k = i + 1; prev = r.rank; } r.rank = k; }); }
  return out;
}
export const setting = (k, d) => (S.settings[k] === undefined || S.settings[k] === null ? d : S.settings[k]);
export const visibleStaff = () => S.staff.filter((s) => !s.hidden);
export const staffById = (id) => S.staff.find((s) => s.id === id) || S.allStaff?.find((s) => s.id === id);
export const staffEmail = (id) => `nv${String(id).trim().toLowerCase()}@thidua351.vn`;
// Ẩn trang / chức năng theo vai trò (chủ quản luôn thấy tất cả)
// D20: HIDE2 = { "<khoá>": { label, hide: ["*"] | ["PG", "Topzone", …] } } — "*" = mọi NV, còn lại = NV thuộc các bộ phận đó.
// Khoá theo cấp: trang ("cv") › tab ("cv.tiktok") › mục ("today.s.doanh-thu-sieu-thi"); ẩn cấp cha là ẩn luôn cấp con.
export function isHidden(id) {
  if (S.me?.role === "owner" || S.me?.role === "manager") return false;   // D18: Admin / Quản lý luôn thấy đủ chức năng
  const h2 = S.settings.HIDE2 || {}, dept = staffById(S.me?.staff_id)?.dept || "";
  const hit = (k) => { const e = h2[k]; return !!e && Array.isArray(e.hide) && (e.hide.includes("*") || (dept && e.hide.includes(dept))); };
  const parts = String(id).split(".");
  for (let i = parts.length; i > 0; i--) if (hit(parts.slice(0, i).join("."))) return true;
  const old = (S.settings.HIDE || {}).employee;   // cách cũ (trước D20)
  return Array.isArray(old) && old.includes(id);
}
export const hiddenPages = () => [];
export const depts = () => [...new Set(S.staff.map((s) => s.dept).filter(Boolean))].sort();

// ---------- Realtime ----------
let channel, liveCb = () => {};
export function onLive(fn) { liveCb = fn; }
export function startRealtime() {
  if (channel) sb.removeChannel(channel);
  // D55: nhiều người nộp báo cáo cùng lúc → gom lại, tối đa 1 lần tải danh sách nhân viên + sao mỗi 10 giây
  let stT = null, stAt = 0;
  const staffSoon = () => { if (stT) return; stT = setTimeout(() => { stT = null; stAt = Date.now(); loadStaff().catch(console.error); }, Math.max(0, stAt + 10000 - Date.now())); };
  const refresh = {
    staff: loadStaff, items: loadItems, settings: loadSettings, locked_dates: loadLocked,
    daily_results: () => { staffSoon(); emit("results"); },
    extra_proposals: () => { loadPending(); staffSoon(); emit("proposals"); },
    change_requests: () => { loadPending(); emit("changes"); },
    store_contest: () => emit("contest"), bi_files: () => emit("contest"), bi_proposals: () => { emit("contest"); emit("score"); },
    hot_bonuses: () => { loadPending(); emit("proposals"); },
    fund_tx: () => emit("cv"),
    tasks: () => emit("cv"), task_acks: () => emit("cv"),
    tiktok_submissions: () => { staffSoon(); emit("cv"); }, cleaning: () => emit("cv"), clean_zones: () => emit("cv"), clean_zone_checks: () => emit("cv"), busy: () => emit("cv"), roadshow: () => { emit("cv"); emit("media"); },
    staff_targets: () => emit("targets"),
    star_adjustments: () => { staffSoon(); emit("score"); }, revenue_entries: () => emit("score"), item_adjustments: () => emit("score"), media_reports: () => emit("score"), media_days: () => emit("media"), monthly_targets: () => emit("score"),
    ratings: () => emit("score"), violations: () => emit("score"),
    jobs: () => emit("jobs"), job_types: () => emit("jobs"), shifts: () => emit("jobs"),
    agent_items: () => { loadPending(); emit("agent"); },
    tickers: () => emit("ticker"),
  };
  const timers = {};
  channel = sb.channel("thidua-v2");
  for (const table of Object.keys(refresh)) {
    channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
      clearTimeout(timers[table]); timers[table] = setTimeout(() => Promise.resolve().then(refresh[table]).catch(console.error), 400);
    });
  }
  let joined = false;   // D149: nối lại sau khi rớt → trong lúc rớt có thể đã lỡ thay đổi, app.js gọi wake()
  channel.subscribe((status) => { const ok = status === "SUBSCRIBED", again = ok && joined; if (ok) joined = true; liveCb(ok, again); });
}
export function stopRealtime() { if (channel) sb.removeChannel(channel); channel = null; }

// ---------- Gọi Edge Function ----------
export const notify = (body) => callFn("notify", body);
export async function callFn(name, body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(SUPABASE_URL + "/functions/v1/" + name, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: "Bearer " + (session?.access_token || "") },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ status: "error", message: "Máy chủ không phản hồi (" + r.status + ")" }));
  if (j.status !== "success") throw new Error(j.message || "Không thực hiện được.");
  return j;
}
