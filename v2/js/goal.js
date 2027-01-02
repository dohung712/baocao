// D75 🚩 Mục tiêu chung của siêu thị (cao hơn 100%), áp cho mọi NV × mọi môn thi đua + doanh thu.
//   Giữ nguyên target và % theo BI; "Đạt" / điểm / sao / xếp hạng vẫn tính mốc 100%.
//   Mức chung chỉ dùng để: đích cần bán, còn thiếu, cần/ngày, cảnh báo chậm và vòng cam kết.
//   Cài đặt STORE_GOAL = { pct, rev, items: { "tên môn không dấu": pct }, months: { "2026-12": { pct, rev, mon: { TGD, AAR } } } } — chưa lưu thì 120%.
//   D124 (19/12/2026): đích đặt riêng từng tháng — có trong months thì dùng, không có thì theo pct chung (vd 12/2026 = 115%, các tháng sau 130%).
import { sb, S, setting, loadSettings, errMsg } from "./store.js";
import { esc, fmt, modal, toast } from "./ui.js";
import { monGoal, revDay } from "./week-lib.js";

export const GOAL_DEFAULT = 120;
const nk = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const clamp = (v, d) => { const x = Number(v); return v !== "" && v !== null && v !== undefined && Number.isFinite(x) && x >= 100 && x <= 300 ? x : d; };
export const ymNow = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 7);   // tháng hiện tại, giờ VN
export function goalCfg(ym = ymNow()) {
  const g = setting("STORE_GOAL", {}) || {}, months = g.months && typeof g.months === "object" ? g.months : {}, m = months[ym] || {};
  const base = clamp(g.pct, GOAL_DEFAULT), own = clamp(m.pct, null), pct = own ?? base;
  return { pct, rev: clamp(m.rev, own ?? clamp(g.rev, base)), base, months, items: g.items && typeof g.items === "object" ? g.items : {} };
}
// D124 mức MIN của từng NV (% target BI): QL chưa đặt thì theo đích doanh thu của tháng đó (D177). STAFF_MIN = { "2026-12": { all: 115, "<mã NV>": 120 } }
export function minOf(id, ym = ymNow()) {
  const m = (setting("STAFF_MIN", {}) || {})[ym] || {}, ok = (v) => { const x = Number(v); return v !== null && v !== undefined && v !== "" && x >= 50 && x <= 300 ? x : null; };
  return ok(m[id]) ?? ok(m.all) ?? goalCfg(ym).rev;
}
export const goalOf = (name) => { const c = goalCfg(); return clamp(c.items[nk(name)], c.pct); };
export const revGoal = () => goalCfg().rev;
export const monOf = (ch) => monGoal(setting("STORE_GOAL", {}), ymNow(), ch);   // D176 số môn phải đạt tháng này, chưa đặt thì null
// Đích cần bán theo mục tiêu (target là số nguyên thì làm tròn lên)
export function aim(target, goal) { const t = Number(target) || 0, v = (t * goal) / 100; return Number.isInteger(t) ? Math.ceil(v - 1e-9) : Math.round(v * 100) / 100; }
export const gapTo = (actual, target, goal) => Math.max(0, aim(target, goal) - (Number(actual) || 0));

// Thanh tiến độ: hết thanh = mục tiêu siêu thị · vạch đậm = tiến độ chuẩn · vạch xanh = mốc đạt 100%
export function gbar(pct, pace, goal = 100) {
  const p = Number(pct) || 0, s = Math.max(100, goal), need = (pace * s) / 100, c = p >= s || p >= need ? "" : p >= need * 0.7 ? "mid" : "low";
  return `<div class="eb"><div class="bar ${c}"><i style="width:${Math.max(0, Math.min(100, (p * 100) / s))}%"></i></div>${pace < 100 ? `<u style="left:${pace}%"></u>` : ""}${s > 100 ? `<s style="left:${10000 / s}%"></s>` : ""}</div>`;
}
export function goalNote() {
  const c = goalCfg(), own = Object.values(c.items).filter((v) => clamp(v, 0)).length;
  if (c.pct <= 100 && c.rev <= 100 && !own) return "";
  return `<p class="goal-note">Mục tiêu chung của siêu thị: <b>${fmt(c.pct)}%</b>${c.rev !== c.pct ? ` · doanh thu <b>${fmt(c.rev)}%</b>` : ""}${own ? ` · ${own} môn đặt riêng` : ""}<span>Đạt 100% vẫn tính “Đạt” — bán thêm tới đích để bù cho môn / bạn chưa đạt.</span></p>`;
}
const money = (x) => fmt(x, x >= 100 ? 0 : 1);
// Dòng mục tiêu dưới 1 khối doanh thu: p = { actual, target, el, tot, fcPct } · g = đích (% target), cần mỗi ngày tính ở week-lib.js dayGoal
export function goalRevLine(p, g = revGoal()) {
  if (!p?.target || g <= 100) return "";
  const gap = gapTo(p.actual, p.target, g), d = revDay(p, g);
  return `<p class="goal-line">🚩 Đích <b>${fmt(g)}%</b> = ${money(aim(p.target, g))} tr · ${gap ? `còn ${money(gap)}` : "đã về đích"}${d ? ` · cần <b>${money(d.need)} tr</b>/ngày` : ""}</p>`;
}

// Chủ quản chỉnh mức chung / doanh thu / riêng từng môn
export async function editGoal() {
  if (S.me?.role !== "owner") { toast("Chỉ chủ quản được đổi mục tiêu siêu thị", 3500); return false; }
  const ym = ymNow(), c = goalCfg(ym);
  const { data } = await sb.from("store_contest").select("name").eq("branch", "TỔNG").order("sort");
  const focus = Object.values(setting("PUSH_FOCUS", {}) || {}).flatMap((m) => (Array.isArray(m) ? m : Object.values(m || {}).flat()));
  const names = [...new Map([...(data || []).map((r) => r.name), ...(S.items || []).map((i) => i.name), ...focus].filter(Boolean).map((n) => [nk(n), n])).entries()];
  const v = await modal(`<h3>🚩 Mục tiêu chung của siêu thị</h3><form>
    <div class="fields"><label>Tháng này ${ym.slice(5)}/${ym.slice(0, 4)} (%)<input name="pct" type="number" inputmode="numeric" min="100" max="300" step="1" required value="${c.pct}"></label>
    <label>Các tháng sau (%)<input name="base" type="number" inputmode="numeric" min="100" max="300" step="1" required value="${c.base}"></label>
    <label>Doanh thu tháng này nếu khác (%)<input name="rev" type="number" inputmode="numeric" min="100" max="300" step="1" value="${c.rev === c.pct ? "" : c.rev}" placeholder="theo mức chung"></label>
    ${[["TGD", "TGDĐ"], ["AAR", "Topzone"]].map(([k, n]) => `<label>${n}: số môn phải đạt tháng này<input name="mon${k}" type="number" inputmode="numeric" min="1" max="99" step="1" value="${monOf(k) ?? ""}" placeholder="nửa số môn + 1"></label>`).join("")}</div>
    <details class="goal-items"><summary>Đặt riêng cho từng môn (để trống = theo mức chung)</summary><div class="goal-list">${names.map(([k, n], i) => `<label><span>${esc(n)}</span><input name="g${i}" type="number" inputmode="numeric" min="100" max="300" step="1" value="${esc(c.items[k] ?? "")}" placeholder="—"></label>`).join("")}</div></details>
    <p class="small muted">Đặt 100% = tắt. % theo BI, điểm, sao, xếp hạng không đổi. Vòng cam kết mở từ bây giờ tính theo mục tiêu mới.</p></form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
  if (!v) return false;
  const pct = clamp(v.pct, null), base = clamp(v.base, null), rev = clamp(v.rev, null);
  if (!pct || !base) { toast("Mục tiêu phải từ 100% đến 300%", 4000); return false; }
  const items = {}, mon = Object.fromEntries(["TGD", "AAR"].map((k) => [k, Number(v["mon" + k]) || 0]).filter(([, n]) => n > 0));
  names.forEach(([k], i) => { const x = clamp(v["g" + i], null); if (x) items[k] = x; });
  const { error } = await sb.from("settings").upsert({ key: "STORE_GOAL", value: { pct: base, rev: null, items, months: { ...c.months, [ym]: { pct, ...(rev ? { rev } : {}), ...(Object.keys(mon).length ? { mon } : {}) } } }, updated_by: S.me.email, updated_at: new Date().toISOString() });
  if (error) { toast(errMsg(error), 5000); return false; }
  await loadSettings();
  toast(`✅ Tháng này ${pct}%, các tháng sau ${base}%`, 3500);
  return true;
}
