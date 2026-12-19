// B16d Phân tích NV từ thẻ BI: đang tập trung gì · hiệu quả khai thác · thi đua · trả chậm · tăng giảm (so tháng trước, TB 3 tháng, lần đọc trước).
// Số so sánh "TB" = trung bình nhóm in trên thẻ BI. NV chỉ xem được thẻ của mình (RLS bi_files), QL xem mọi NV.
import { esc, fmt, dm } from "./ui.js";

const n = (x) => (x === null || x === undefined || x === "" || isNaN(Number(x)) ? null : Number(x));
const f1 = (x) => (x === null ? "—" : fmt(x, Math.abs(x) >= 100 ? 0 : 1));
const pc = (x) => (x === null ? "—" : fmt(x, 0) + "%");
const sign = (x, unit = "") => (x === null ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${f1(Math.abs(x))}${unit}`);
const vs = (v, avg) => (n(v) !== null && n(avg) ? ((n(v) - n(avg)) * 100) / n(avg) : null);   // % so với TB
const isInst = (name) => /trả\s*chậm|tra\s*cham|trả\s*góp|homecredit|fe\s*credit|fecredit|home\s*credit|shinhan|mcredit|samsung\s*f\+|kredivo|hd\s*saison/i.test(name || "");

// Tính mọi chỉ số + nhận định từ 1 thẻ (cur) và thẻ đọc trước đó (prev, có thể null)
export function analyze(cur, prev) {
  const d = cur?.data || {}, s = d.staff || {};
  const el = n(d.days_elapsed), tot = n(d.days_total), dt = n(s.revenue_qd), mt = n(s.revenue_target);
  const fc = dt !== null && el && tot ? (dt / el) * tot : null, left = el && tot ? Math.max(0, tot - el) : null;
  const gap = mt !== null && dt !== null ? Math.max(0, mt - dt) : null;
  // Tháng: cột DT QĐ từng tháng; tháng hiện tại so theo TỐC ĐỘ (dự kiến cả tháng) với tháng trước & TB 3 tháng trước
  const mon = [...(d.monthly || [])].filter((x) => n(x.value) !== null && /^\d{4}-\d{2}$/.test(String(x.month || ""))).sort((a, b) => (a.month < b.month ? -1 : 1));
  const curM = d.month || (cur?.data_through || "").slice(0, 7);
  const before = mon.filter((x) => x.month < curM), lastM = before[before.length - 1] || null;
  const avg3 = before.length ? before.slice(-3).reduce((a, x) => a + Number(x.value), 0) / before.slice(-3).length : null;
  const vsLast = fc !== null && lastM ? ((fc - Number(lastM.value)) * 100) / Number(lastM.value) : null;
  const vs3 = fc !== null && avg3 ? ((fc - avg3) * 100) / avg3 : null;
  const mix = [...(d.category_mix || [])].filter((x) => n(x.pct) !== null).sort((a, b) => b.pct - a.pct);
  const eff = [...(d.efficiency || [])].map((x) => ({ name: String(x.name || "").replace(/^%\s*/, ""), pct: n(x.pct) }));
  const effStrong = eff.filter((x) => x.pct !== null && x.pct >= 100).sort((a, b) => b.pct - a.pct);
  const effWeak = eff.filter((x) => x.pct !== null && x.pct < 50).sort((a, b) => a.pct - b.pct);
  const progs = [...(d.programs || [])].filter((x) => n(x.pct) !== null).map((x) => ({ name: x.name, pct: Number(x.pct) })).sort((a, b) => b.pct - a.pct);
  const near = progs.filter((x) => x.pct >= 70 && x.pct < 100), push = progs.filter((x) => x.pct < 100).slice(0, 3);
  const instProgs = progs.filter((x) => isInst(x.name)), instNoData = (d.nodata_programs || []).filter(isInst);
  // So với lần đọc trước (thẻ cũ hơn của cùng NV)
  let delta = null;
  if (prev?.data?.staff) {
    const ps = prev.data.staff, pd = prev.data_through, days = pd && cur.data_through ? Math.round((Date.parse(cur.data_through) - Date.parse(pd)) / 864e5) : null;
    const pp = new Map((prev.data.programs || []).map((x) => [String(x.name), n(x.pct)]));
    const moves = progs.map((x) => ({ name: x.name, d: pp.get(String(x.name)) !== undefined && pp.get(String(x.name)) !== null ? x.pct - pp.get(String(x.name)) : null })).filter((x) => x.d !== null && x.d !== 0).sort((a, b) => b.d - a.d);
    const sameMonth = (prev.data.month || pd?.slice(0, 7)) === curM;
    delta = { from: pd, days, sameMonth, dt: sameMonth && n(ps.revenue_qd) !== null && dt !== null ? dt - n(ps.revenue_qd) : null,
      contest: n(ps.contest_pct) !== null && n(s.contest_pct) !== null ? n(s.contest_pct) - n(ps.contest_pct) : null,
      target: n(ps.pct_target) !== null && n(s.pct_target) !== null ? n(s.pct_target) - n(ps.pct_target) : null,
      up: moves.filter((x) => x.d > 0).slice(0, 3), down: moves.filter((x) => x.d < 0).slice(-3).reverse() };
  }
  // Nhận định (ngắn, dễ hành động)
  const say = [];
  const dtVs = vs(dt, s.revenue_avg), tgVs = n(s.pct_target) !== null && n(s.pct_target_avg) !== null ? n(s.pct_target) - n(s.pct_target_avg) : null;
  if (dt !== null) say.push({ lv: dtVs === null ? "info" : dtVs >= 0 ? "ok" : "bad", t: `💰 DT QĐ ${f1(dt)} tr${dtVs !== null ? ` — ${dtVs >= 0 ? "cao hơn" : "thấp hơn"} TB nhóm ${f1(Math.abs(dtVs))}%` : ""}${mt ? ` · % target ${pc(n(s.pct_target))}${tgVs !== null ? ` (TB ${pc(n(s.pct_target_avg))})` : ""}` : ""}${gap ? ` · còn thiếu ${f1(gap)} tr → cần ${f1(gap / Math.max(1, left || 1))} tr/ngày để đủ 100%` : mt ? " · ✅ đã đạt MT" : ""}` });
  if (vsLast !== null || vs3 !== null) say.push({ lv: (vsLast ?? vs3) >= 0 ? "ok" : "bad", t: `📈 Tốc độ tháng này (dự kiến ${f1(fc)} tr) ${vsLast !== null ? `${vsLast >= 0 ? "tăng" : "giảm"} ${f1(Math.abs(vsLast))}% so với tháng trước (${f1(Number(lastM.value))} tr)` : ""}${vs3 !== null ? `${vsLast !== null ? ", " : ""}${vs3 >= 0 ? "cao hơn" : "thấp hơn"} TB 3 tháng ${f1(Math.abs(vs3))}%` : ""}` });
  if (mix.length) {
    const weakCat = mix.filter((x) => x.pct < 5).map((x) => x.name);
    say.push({ lv: mix[0].pct >= 70 ? "warn" : "info", t: `🧭 Đang tập trung: ${esc(mix[0].name)} ${pc(mix[0].pct)}${mix[1] ? `, ${esc(mix[1].name)} ${pc(mix[1].pct)}` : ""}${mix[0].pct >= 70 ? " — quá dồn 1 ngành hàng" : ""}${weakCat.length ? ` · còn yếu: ${weakCat.map(esc).join(", ")}` : ""}` });
  }
  if (eff.length) say.push({ lv: effStrong.length >= effWeak.length ? "ok" : "warn", t: `⚡ Hiệu quả khai thác (100% = TB): mạnh ${effStrong.length ? effStrong.slice(0, 3).map((x) => `${esc(x.name)} ${pc(x.pct)}`).join(", ") : "chưa có mục nào ≥ TB"}${effWeak.length ? ` · yếu ${effWeak.slice(0, 4).map((x) => `${esc(x.name)} ${pc(x.pct)}`).join(", ")}` : ""}` });
  if (n(s.contest_pct) !== null || progs.length) {
    const cAvg = n(s.contest_store_avg);
    say.push({ lv: n(s.contest_pct) !== null && cAvg !== null ? (n(s.contest_pct) >= cAvg ? "ok" : "bad") : "info", t: `🏁 Thi đua ${pc(n(s.contest_pct))}${cAvg !== null ? ` (TB siêu thị ${pc(cAvg)})` : ""}${s.contest_total ? ` · đạt ${s.contest_passed ?? 0}/${s.contest_total}` : ""}${near.length ? ` · sát nút: ${near.map((x) => `${esc(x.name)} ${pc(x.pct)}`).join(", ")}` : ""}${push.length && !near.length ? ` · gần nhất: ${push.map((x) => `${esc(x.name)} ${pc(x.pct)}`).join(", ")}` : ""}${(d.nodata_programs || []).length ? ` · ⚠️ chưa bán (0%): ${d.nodata_programs.map(esc).join(", ")}` : n(s.contest_nodata) ? ` · ${s.contest_nodata} môn chưa có số` : ""}` });
  }
  { const ip = n(s.installment_pct), ia = n(s.installment_avg);
    const focus = instProgs.length ? instProgs.map((x) => `${esc(x.name)} ${pc(x.pct)}`).join(", ") : "";
    if (ip !== null || instProgs.length || instNoData.length)
      say.push({ lv: ip !== null && ia !== null ? (ip >= ia ? "ok" : "bad") : instProgs.some((x) => x.pct >= 70) ? "ok" : instNoData.length ? "bad" : "info",
        t: `💳 Trả chậm: ${ip !== null ? `tỷ trọng ${pc(ip)}${ia !== null ? ` (TB ${pc(ia)})` : ""}` : "chưa có tỷ trọng trên thẻ"}${focus ? ` · thi đua: ${focus}` : ""}${instNoData.length ? ` · chưa có số: ${instNoData.map(esc).join(", ")}` : ""} — ${instProgs.some((x) => x.pct >= 70) || (ip !== null && ia !== null && ip >= ia) ? "có tập trung" : "chưa tập trung"}` });
  }
  if (n(s.erp_per_hour) !== null) { const v = vs(s.erp_per_hour, s.erp_per_hour_avg); say.push({ lv: v === null ? "info" : v >= 0 ? "ok" : "bad", t: `⚙️ Năng suất: điểm thưởng / giờ công ${fmt(n(s.erp_per_hour))}${v !== null ? ` (${v >= 0 ? "+" : "−"}${f1(Math.abs(v))}% so TB)` : ""}${n(s.dtqd_per_hour) !== null ? ` · ĐTQĐ / giờ công ${fmt(n(s.dtqd_per_hour), 2)}${n(s.dtqd_per_hour_avg) !== null ? ` (TB ${fmt(n(s.dtqd_per_hour_avg), 2)})` : ""}` : ""}` }); }
  if (delta && (delta.dt !== null || delta.contest !== null)) say.push({ lv: (delta.dt ?? delta.contest) >= 0 ? "ok" : "bad", t: `🔁 So lần đọc trước (số tới ${dm(delta.from)}${delta.days ? `, ${delta.days} ngày` : ""}): ${delta.dt !== null ? `DT ${sign(delta.dt, " tr")}${delta.days ? ` (~${f1(delta.dt / delta.days)} tr/ngày)` : ""}` : ""}${delta.contest !== null ? `${delta.dt !== null ? " · " : ""}thi đua ${sign(delta.contest, " điểm %")}` : ""}${delta.up.length ? ` · tăng: ${delta.up.map((x) => `${esc(x.name)} ${sign(x.d, "%")}`).join(", ")}` : ""}` });
  const topMix = mix[0] ? `${mix[0].name} ${fmt(mix[0].pct, 0)}%` : "";
  return { d, s, el, tot, dt, mt, fc, gap, left, mon, curM, lastM, avg3, vsLast, vs3, mix, eff, effStrong, effWeak, progs, near, push, instProgs, instNoData, delta, say, topMix, dtVs };
}

// Dòng tóm tắt cho bảng NV (store.js): tập trung · trả chậm · thi đua · so tháng trước
export function summaryCells(card) {
  const a = analyze(card, null), s = a.s;
  return {
    focus: a.topMix || "—",
    inst: n(s.installment_pct) !== null ? `${fmt(n(s.installment_pct), 0)}%` : a.instProgs.length ? a.instProgs.slice(0, 2).map((x) => `${x.name.replace(/^Trả chậm\s*/i, "").split(/[,(]/)[0].trim()} ${fmt(x.pct, 0)}%`).join(" · ") : "—",
    contest: n(s.contest_pct) !== null ? `${fmt(n(s.contest_pct), 0)}%${n(s.contest_store_avg) !== null ? ` / TB ${fmt(n(s.contest_store_avg), 0)}%` : ""}` : "—",
    vsLast: a.vsLast, contestCls: n(s.contest_pct) !== null && n(s.contest_store_avg) !== null ? (n(s.contest_pct) >= n(s.contest_store_avg) ? "pos" : "neg") : "",
  };
}

// D130: phần hiển thị nằm ở staff-full.js (mọi số của 1 NV trong 1 trang); giữ tên cũ cho các trang đang gọi
export async function openStaffInsight(staffId) { return (await import("./staff-full.js")).openStaffFull(staffId); }
