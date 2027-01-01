// D17 🤖 Xếp ca tự động (🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca, quản lý)
//   Ưu tiên: 1 OFF > 2 lịch bận (NV đăng ký ở CV → Lịch bận) > 3 rule QL (⚙️ Rule xếp ca, lưu XEPCA_CFG — sửa được bất cứ lúc nào)
//   Luồng: chọn siêu thị + tuần → 🤖 Xếp tự động → bấm ô để sửa tay → ✅ Duyệt = file .xlsx vào Drive "02 - Lịch ca làm việc" + lưu lịch ca
//   Sau duyệt: trợ lý Claude (máy chủ quản) nhập ca vào HRM "Phân ca ngày", xong thì đánh dấu 🏢 Đã nhập HRM.
//   D117 (17/12, chủ quản): nằm ở 🗓️ Ca làm việc → 🤖 Xếp ca & sửa ca. Sửa ô bất cứ lúc nào (cả tuần đã duyệt) = bản nháp, ô ✏️ = NV chưa thấy;
//   1 nút 🚀 Lưu & chạy ca lên HRM = duyệt (file Drive + lịch ca trong tool → NV thấy) rồi mở HRM. File Drive nạp SAU bản tool xếp → bảng theo file (file đè hết).
import { $, $$, esc, toast, modal, confirmBox, vnToday, addDays, dm, dow, dmy, shortName, weekStart, monthStart } from "../ui.js";
import { sb, S, rpc, callFn, setting, visibleStaff, errMsg, depts, loadSettings } from "../store.js";
import { solve, report, sheetAoa, importRows, slotHours, parsePat, learnPrefs, kindOf, carryOf, shortH } from "../lib-xepca.js";
import { parseCaSheet, weeksFromShifts, learnProfile, learnSummary } from "../lib-xepca-learn.js";

const err = (e) => toast(errMsg(e), 5000);
const X = { store: "", week: addDays(weekStart(vnToday()), 7), plan: null, grid: {}, rows: [], dirty: false, showCfg: false };
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
const range = (x) => { const s = [...(x || [])].sort((a, b) => a - b), g = []; for (const v of s) { const l = g[g.length - 1]; if (l && v === l[1] + 1) l[1] = v; else g.push([v, v]); } return g.map(([a, b]) => (a === b ? a : a + "–" + b)).join(","); };
const cfgNow = () => { const c = setting("XEPCA_CFG", null); return c && typeof c === "object" ? JSON.parse(JSON.stringify(c)) : { max_day_h: 9, min_off: 1, count_pos: ["All In One"], pairs: [], stores: [] }; };

let XLSX = null;
async function xlsxB64(aoa, merges) {
  XLSX ||= await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs");
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!merges"] = merges;
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "base64", bookType: "xlsx" });
}

export async function xepTab(body, alive) {
  const cfg = cfgNow(), slots = setting("SHIFT_SLOTS", []), hours = slotHours(slots);
  const stores = cfg.stores || [];
  if (!stores.some((s) => s.code === X.store)) X.store = stores[0]?.code || "";
  const store = stores.find((s) => s.code === X.store);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(X.week, i));
  const staffAll = store ? visibleStaff().filter((s) => s.dept === store.dept) : [];
  const ids = staffAll.map((s) => s.id);

  const [pr, br, posr, wr, hr] = ids.length ? await Promise.all([
    sb.from("shift_plans").select("*").eq("store", X.store).eq("week", X.week).maybeSingle(),
    sb.from("busy").select("*").in("staff_id", ids).gte("busy_date", days[0]).lte("busy_date", days[6]),
    sb.from("shifts").select("staff_id,d,pos").in("staff_id", ids).neq("pos", "").gte("d", addDays(X.week, -60)).order("d", { ascending: false }).limit(500),
    sb.from("shifts").select("staff_id,d,slots,source,updated_at").in("staff_id", ids).gte("d", days[0]).lte("d", days[6]),
    // D120: 4 tuần trước (học NV thích sáng / tối) + CN tuần trước (tính liên tiếp, tối → Ca 1 sang T2)
    sb.from("shifts").select("staff_id,d,slots").in("staff_id", ids).gte("d", addDays(X.week, -28)).lt("d", X.week).limit(3000),
  ]) : [{}, {}, {}, {}, {}];
  if (!alive()) return;
  const busyAll = br.data || [];
  // D37: OFF hợp lệ = đã gửi BCNB và (top thi đua HOẶC top doanh thu trong siêu thị — lũy kế tháng HOẶC T2–T5 tuần hiện tại) hoặc QL đã duyệt
  const topN = Number(store?.off_top) || 2, offs = busyAll.filter((b) => b.type === "OFF" || b.need_ok);   // D131: siêu thị dưới đích thì cả lịch bận cũng phải duyệt
  let tops = null;
  if (offs.some((b) => !b.need_ok && b.bcnb && b.off_ok == null)) tops = await offTops(staffAll.map((s) => s.id), topN);
  if (!alive()) return;
  const offSt = (b) => { const bn = b.type === "OFF" ? "OFF" : `bận ca ${(b.shifts || []).join(", ")}`;
    if (b.need_ok) return b.off_ok === true ? { ok: true, k: "qlok", t: `✅ Đã duyệt ${bn}` } : b.off_ok === false ? { ok: false, k: "qlno", t: `⛔ Không duyệt ${bn}` } : { ok: false, k: "wait", t: `⏳ Xin ${bn}, siêu thị dưới đích, chờ quản lý duyệt${b.type === "OFF" && !b.bcnb ? " (chưa gửi BCNB)" : ""}` };
    if (b.type !== "OFF") return { ok: true };
    if (!b.bcnb) return { ok: false, k: "nobcnb", t: "⛔ Chưa gửi BCNB — không xếp OFF" };
    if (b.off_ok === true) return { ok: true, k: "qlok", t: "✅ QL đã duyệt OFF" };
    if (b.off_ok === false) return { ok: false, k: "qlno", t: "⛔ QL không duyệt OFF" };
    const w = tops?.why.get(b.staff_id); if (w) return { ok: true, k: "top", t: `✅ BCNB + ${w}` };
    return { ok: false, k: "wait", t: tops ? `⏳ Đã gửi BCNB, chưa top ${topN} — chờ QL duyệt` : "⏳ Đã gửi BCNB — chưa xét được xếp hạng, chờ QL duyệt" }; };
  const busy = busyAll.filter((b) => offSt(b).ok);
  // Bộ phận từng NV: chỉnh tay trong rule (cfg.pos) > lịch ca gần nhất
  const pos = {}; for (const r of posr.data || []) pos[r.staff_id] ||= r.pos;
  Object.assign(pos, cfg.pos || {});
  const counts = (id) => { const p = norm(pos[id]); return !p || (cfg.count_pos || []).some((k) => k && p.includes(norm(k))); };
  const team = staffAll.filter((s) => counts(s.id)), others = staffAll.filter((s) => !counts(s.id));
  const rowsNow = [...team, ...others].map((s) => ({ id: s.id, name: s.name, pos: pos[s.id] || "" }));

  // Bản nháp đã lưu > lịch ca đang có trong tool (tuần này) > trống
  // D117: file ca (HRM / Drive) nạp SAU lần lưu bản này → bảng lấy theo lịch ca hiện tại (file đè hết)
  const liveRows = wr.data || [], live = new Map(liveRows.map((r) => [r.staff_id + "|" + r.d, r.slots || []]));
  if (!X.dirty || X.loaded !== X.store + X.week) {
    X.plan = pr.data || null; X.loaded = X.store + X.week; X.dirty = false; X.fromFile = null;
    X.grid = {};
    const pt = X.plan ? Math.max(Date.parse(X.plan.updated_at || 0) || 0, Date.parse(X.plan.approved_at || 0) || 0) : 0;
    const newer = X.plan ? liveRows.filter((r) => Date.parse(r.updated_at) > pt + 120e3).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)) : [];
    if (X.plan && !newer.length) Object.assign(X.grid, X.plan.grid || {});
    else for (const r of liveRows) X.grid[r.staff_id + "|" + r.d] = r.slots || [];
    if (newer.length) X.fromFile = { source: newer[0].source, at: newer[0].updated_at };
  }
  // ô khác lịch ca NV đang thấy (✏️ chưa lên HRM) — chỉ tính khi tuần này đã có lịch ca trong tool
  const same = (a, b) => [...(a || [])].sort().join() === [...(b || [])].sort().join();
  const changed = new Set(liveRows.length ? Object.keys(X.grid).filter((k) => ids.includes(k.split("|")[0]) && days.includes(k.split("|")[1]) && !same(X.grid[k], live.get(k))) : []);
  X.rows = rowsNow;
  const hist = hr.data || [], dPrev = addDays(X.week, -1), prev = {};
  for (const r of hist) if (r.d === dPrev) prev[r.staff_id] = r.slots || [];
  const prefs = learnPrefs(hist); X.autoPref = prefs;
  const carry = carryOf(hist.filter((r) => r.d >= addDays(X.week, -28) && r.d < X.week), team.map((s) => s.id));   // D173: bù 4 tuần
  const kx = { prev, prefs, carry };
  const rep = store ? report({ days, staff: team, grid: X.grid, cfg, store, slots, busy, ...kx }) : null;
  // D120: ô cam = 2 ngày liền cùng loại / tối (Ca 6) → Ca 1 hôm sau / ngày quá ngắn trong tuần có ngày ≥ 13h
  const KN = { S: "sáng", T: "tối", U: "đúp" }, flag = new Map();
  const addF = (k, t) => flag.set(k, (flag.has(k) ? flag.get(k) + " · " : "") + t);
  for (const x of rep?.consec || []) addF(x.id + "|" + x.d, `2 ngày ${KN[x.kind] || ""} liên tiếp`);
  for (const x of rep?.lateEarly || []) addF(x.id + "|" + x.d, "hôm trước làm tới 22h → Ca 1");
  for (const x of rep?.under || []) addF(x.id + "|" + x.d, `ngày ngắn ${x.h}h (dưới ${shortH(cfg)}h)`);
  for (const x of rep?.shortLong || []) addF(x.id + "|" + x.d, `ngày ngắn ${x.h}h trong tuần có ngày ≥ 13h`);
  const bmap = new Map(busyAll.map((b) => [b.staff_id + "|" + b.busy_date, b]));
  const offRows = offs.map((b) => ({ b, s: offSt(b) })).sort((a, z) => a.b.busy_date.localeCompare(z.b.busy_date));
  const pairOf = new Map(); for (const h of rep?.pairHits || []) { pairOf.set(h.a + "|" + h.d, h); pairOf.set(h.b + "|" + h.d, h); }
  const nm = (id) => shortName(staffAll.find((s) => s.id === id)?.name || id);
  const st = X.plan?.status === "approved" && !X.dirty ? "approved" : X.plan || X.dirty ? "draft" : "none";
  const hasGrid = Object.values(X.grid).some((g) => g?.length);

  body.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>🤖 Xếp ca tự động</h3>
      <button class="btn small" type="button" data-wk="-7">‹</button><b>Tuần ${dm(days[0])} – ${dm(days[6])}</b><button class="btn small" type="button" data-wk="7">›</button>
      <div class="chips">${stores.map((s) => `<button type="button" class="chip ${s.code === X.store ? "on" : ""}" data-store="${esc(s.code)}">${esc(s.code)} · ${esc(s.name || "")}</button>`).join("")}</div></div>
    <p class="small muted">Ưu tiên: <b>1 OFF</b> → <b>2 lịch bận</b> NV đăng ký (📅 Lịch bận / OFF)${cfg.off_registered_only === true ? " · NV không đăng ký OFF thì luôn đi làm" : ""} → <b>3 rule quản lý</b> (⚙️ bên dưới). Chỉ đếm người bộ phận <b>${esc((cfg.count_pos || []).join(", "))}</b> vào số người mỗi ca; ${store?.learned && cfg.use_learned !== false ? "xếp giống <b>lịch cũ đã học</b> (📚 bên dưới), rule chỉ để hạn chế" : `mỗi ngày ${cfg.gap_ok === true ? "1 khối ca (được ca gãy)" : "1 khối ca liền"} ${esc(cfg.min_day_h ?? 4)}–${esc(cfg.max_day_h)}h${cfg.off_registered_only === true ? "" : `, ít nhất ${esc(cfg.min_off)} ngày OFF / tuần`}`}, chia đều giờ. Bấm ô để sửa tay.</p>
    ${!store ? `<div class="banner warn"><div>Chưa cấu hình siêu thị — mở ⚙️ Rule xếp ca bên dưới.</div></div>` : !staffAll.length ? `<div class="banner warn"><div>Không có NV nào thuộc bộ phận <b>${esc(store.dept || "(trống)")}</b> — chọn đúng bộ phận cho siêu thị trong ⚙️ Rule xếp ca.</div></div>` : `
    <div class="row" style="margin-bottom:8px">
      <button class="btn ${hasGrid ? "" : "primary"}" type="button" id="xpRun">${hasGrid ? "🔁 Xếp lại (lịch khác)" : "🤖 Xếp tự động"}</button>
      ${hasGrid ? `<button class="btn primary" type="button" id="xpGo" title="Lưu file Drive + lịch ca trong tool (NV thấy) rồi mở HRM để nhập">🚀 Lưu & chạy ca lên HRM${changed.size ? ` (${changed.size} ô ✏️)` : ""}</button><button class="btn" type="button" id="xpDl">⬇️ Tải file</button><button class="btn" type="button" id="xpClear">🧹 Xoá ca NV All In One</button>` : ""}
      <span class="small">${st === "approved" ? `✅ Đã duyệt ${esc(dmy((X.plan.approved_at || "").slice(0, 10)))} · ${X.plan.file_url ? `<a href="${esc(X.plan.file_url)}" target="_blank" rel="noopener">file Drive</a>` : ""} · ${X.plan.hrm_at ? `🏢 Đã nhập HRM ${esc(dmy(X.plan.hrm_at.slice(0, 10)))}${X.plan.hrm_result?.cells ? ` (${X.plan.hrm_result.cells} ô, ${X.plan.hrm_result.saved} ngày)` : ""} <button class="btn small ghost" type="button" id="xpHrmGo">🚀 Nhập lại lên HRM</button>` : `🏢 Chưa nhập HRM <button class="btn small ghost" type="button" id="xpHrm">Đánh dấu đã nhập tay</button>${X.plan.hrm_result?.error ? `<br><span class="small" style="color:var(--bad)">Lần nhập trước dừng: ${esc(X.plan.hrm_result.error)}</span>` : ""}`}` : st === "draft" ? `📝 Bản nháp${X.dirty ? " (đang lưu…)" : ""} — ${changed.size ? `<b>${changed.size} ô ✏️ NV chưa thấy</b>, bấm 🚀 khi sửa xong` : X.fromFile || liveRows.length ? "NV đang thấy đúng bảng này" : "NV chưa thấy, bấm 🚀 khi sửa xong"}` : ""}</span></div>
    ${X.fromFile ? `<div class="banner warn"><div>📥 Bảng đang theo <b>lịch ca từ file ${esc(X.fromFile.source || "")}</b> (nạp ${esc(dmy(X.fromFile.at.slice(0, 10)))}, sau bản tool xếp). Sửa ô rồi 🚀 để đưa bản sửa lên HRM.</div></div>` : ""}
    ${rep && hasGrid ? `<div class="banner ${rep.short.length || rep.busyHits.length ? "warn" : "ok"}"><div>
      ${rep.busyHits.length ? `<b>⛔ ${rep.busyHits.length} chỗ trùng OFF / bận</b>: ${rep.busyHits.map((h) => `${dow(h.d)} ${esc(nm(h.id))}`).join(", ")}<br>` : ""}
      ${rep.short.length ? `<b>⚠️ Thiếu ${rep.missingHours} giờ-người</b> (${rep.short.length} ô đỏ dưới bảng) — ${cfg.no_short === true ? "không đủ NV dù đã xếp hết người còn lại (do OFF / bận đã đăng ký hoặc giờ tối đa / ngày): duyệt bớt OFF, nhờ NV đổi giờ bận hoặc sửa tay" : "không đủ NV cho rule; có thể tăng giờ tối đa / ngày, giảm ngày OFF tối thiểu hoặc giảm số người ca"}.` : "✅ Đủ người mọi ca."}
      ${cfg.off_registered_only === true && rep.over.length ? `<br>➕ Dư ${rep.over.length} lượt-ca (ô cam dưới bảng) — NV không đăng ký OFF nên vẫn xếp đi làm.` : ""}
      ${rep.unregOff?.length ? `<br>🛌 OFF chưa đăng ký: ${rep.unregOff.map((x) => `${dow(x.d)} ${esc(nm(x.id))}`).join(", ")}` : ""}
      ${rep.avoided?.length ? `<br>🚫 Khối hạn chế ${esc(patTxt(cfg.avoid))}: ${rep.avoided.map((x) => `${dow(x.d)} ${esc(nm(x.id))}`).join(", ")}` : ""}
      ${rep.pairHits.length ? `<br>👥 ${rep.pairHits.length} ngày cặp “trái ca” vẫn làm chung: ${rep.pairHits.map((h) => `${dow(h.d)} ${esc(nm(h.a))} + ${esc(nm(h.b))} (ca ${h.slots.join(",")})`).join(", ")}` : ""}
      ${rep.longDays.length ? `<br>⏱️ Quá ${esc(cfg.max_day_h)}h/ngày: ${rep.longDays.map((x) => `${dow(x.d)} ${esc(nm(x.id))} ${x.h}h`).join(", ")}` : ""}
      ${rep.fewSlots.length ? `<br>⛔ Ngày làm ít hơn ${esc(cfg.min_slots ?? 2)} ca:${rep.fewSlots.map((x) => `${dow(x.d)} ${esc(nm(x.id))}`).join(", ")}` : ""}
      ${(cfg.prefer || []).length ? `<br>🧩 ${rep.nonPref.length ? `${rep.nonPref.length} ngày-người không theo khối ưu tiên ${esc((cfg.prefer || []).join(" / "))} (để đủ người) — chưa ưng thì bấm 🔁 Xếp lại` : `Mọi ngày đều theo khối ưu tiên ${esc((cfg.prefer || []).join(" / "))}`}` : ""}
      ${rep.shortDays.length ? `<br>⏳ Dưới ${esc(cfg.min_day_h ?? 4)}h/ngày: ${rep.shortDays.map((x) => `${dow(x.d)} ${esc(nm(x.id))} ${x.h}h`).join(", ")}` : ""}
      ${rep.noOff.length ? `<br>😴 Thiếu ngày OFF: ${rep.noOff.map((x) => esc(nm(x.id))).join(", ")}` : ""}
      ${rep.fair ? `<br>⚖️ Công bằng: ☀️ sáng (tính cả OFF) chênh ${rep.fair.morningGap}${rep.fair.morningGap > 1 ? " ⚠️" : " ✅"} · 🌙 tối chênh ${rep.fair.eveningGap}${rep.fair.eveningGap > 1 ? " ⚠️" : " ✅"} · 🔁✂️ đúp chênh ${rep.fair.doubleGap}${rep.fair.doubleGap > 1 ? " ⚠️" : " ✅"} ngày · giờ tuần (NV đi đủ ngày) chênh ${rep.fair.hourGap}h${rep.fair.hourGap > hourGapOf(cfg) && hourGapOf(cfg) > 0 ? " ⚠️" : " ✅"}` : ""}
      ${rep.fair?.offAvg?.length ? `<br>🛌 NV có OFF, giờ TB mỗi ngày so với NV đi đủ (${rep.fair.fullAvg}h, cần hơn 1–3h): ${rep.fair.offAvg.map((x) => `${esc(nm(x.id))} ${x.diff > 0 ? "+" : ""}${x.diff}h${x.ok ? " ✅" : " ⚠️"}`).join(", ")}` : ""}
      ${rep.under?.length ? `<br>🟧 Ngày dưới ${shortH(cfg)}h: ${rep.under.map((x) => `${dow(x.d)} ${esc(nm(x.id))} ${x.h}h`).join(", ")}` : ""}
      ${cfg.carry4 !== false && Object.keys(carry).length ? `<br>📆 4 tuần trước so với TB (🔁✂️ ngày dài / gãy · 🌙 tối), tuần này bù lại: ${team.filter((s) => carry[s.id]).map((s) => `${esc(nm(s.id))} 🔁✂️${carry[s.id].U > 0 ? "+" : ""}${carry[s.id].U} 🌙${carry[s.id].T > 0 ? "+" : ""}${carry[s.id].T}`).join(" · ")}` : ""}
      ${rep.consec?.length ? `<br>🟧 2 ngày liền cùng loại: ${rep.consec.map((x) => `${dow(x.d)} ${esc(nm(x.id))} (${KN[x.kind] || ""})`).join(", ")}` : ""}
      ${rep.lateEarly?.length ? `<br>🟧 Tối (tới 22h) → Ca 1 hôm sau: ${rep.lateEarly.map((x) => `${dow(x.d)} ${esc(nm(x.id))}`).join(", ")}` : ""}
      ${rep.shortLong?.length ? `<br>🟧 Ngày ngắn trong tuần có ngày ≥ 13h: ${rep.shortLong.map((x) => `${dow(x.d)} ${esc(nm(x.id))} ${x.h}h`).join(", ")}` : ""}
      ${rep.gaps.length && cfg.gap_ok !== true ? `<br>✂️ Ca không liền: ${rep.gaps.map((x) => `${dow(x.d)} ${esc(nm(x.id))}`).join(", ")}` : ""}</div></div>` : ""}
    <div class="tbl-wrap"><table class="nosort jb-grid"><thead><tr><th>NV</th><th class="num">Giờ</th>${days.map((d) => `<th class="num">${dow(d)}<br>${dm(d)}</th>`).join("")}</tr></thead><tbody>
    ${X.rows.map((r, i) => { const counted = i < team.length; const tot = days.reduce((t, d) => t + (X.grid[r.id + "|" + d] || []).reduce((s, x) => s + hours[x - 1], 0), 0);
      return `${i === team.length && others.length ? `<tr><td colspan="9" class="tiny muted">Không đếm vào số người (QL / Trưởng ca / bộ phận khác) — vẫn ghi vào file để nhập HRM</td></tr>` : ""}
      <tr><td style="white-space:nowrap">${esc(shortName(r.name))}<div class="tiny muted">${esc((r.pos || "chưa rõ bộ phận").replace(/^BP\s*/i, "").replace(/\s*-\s*ĐMX$/i, ""))}</div></td><td class="num">${Math.round(tot * 10) / 10}${(() => { const pp = counted && rep?.per.find((p) => p.id === String(r.id)); return pp && pp.s !== undefined ? `<div class="tiny muted" style="white-space:nowrap" title="Số ngày ☀️ sáng · 🌙 tối · 🔁 dài · ✂️ gãy">☀️${pp.s} 🌙${pp.t}${pp.d ? ` 🔁${pp.d}` : ""}${pp.g ? ` ✂️${pp.g}` : ""}</div>` : ""; })()}</td>
      ${days.map((d) => { const g = X.grid[r.id + "|" + d] || [], b = bmap.get(r.id + "|" + d), bo = b ? offSt(b) : null, bad = b && bo.ok && g.length && (b.type === "OFF" || !b.shifts?.length || g.some((x) => b.shifts.includes(x))), pr2 = counted && pairOf.get(r.id + "|" + d);
        const ed = changed.has(r.id + "|" + d), was = live.get(r.id + "|" + d), fl = counted && flag.get(r.id + "|" + d);
        return `<td class="num ${g.length ? "" : "c-off"} ${bad ? "c-bad" : ""}" data-cell="${esc(r.id)}|${d}" style="cursor:pointer${ed ? ";outline:2px dashed var(--warn,#b26a00);outline-offset:-3px" : ""}${fl ? ";box-shadow:inset 0 0 0 2px #f59e0b;background:#fff7ed" : ""}" title="${fl ? "🟧 " + esc(fl) + " · " : ""}${ed ? `✏️ Đã sửa — NV đang thấy ${was?.length ? "Ca " + range(was) : "OFF"}, bấm 🚀 để cập nhật · ` : ""}${b ? (b.type === "OFF" ? "Đăng ký OFF · " + bo.t : "Bận ca " + (b.shifts?.join(",") || "cả ngày")) : ""}">${ed ? "✏️" : ""}${g.length ? esc(range(g)) : "OFF"}${b ? `<div class="tiny">${b.type === "OFF" ? (bo.ok ? "🛌OFF" : bo.k === "wait" ? "🛌⏳" : "🛌✗") : "⏳" + (b.shifts?.length ? b.shifts.join(",") : "bận")}</div>` : ""}${pr2 ? " 👥" : ""}</td>`; }).join("")}</tr>`; }).join("")}
    </tbody><tfoot>${[1, 2, 3, 4, 5, 6].map((x) => `<tr><td class="tiny">Ca ${x} <span class="muted">${esc(slots[x - 1] || "")}</span></td><td></td>${days.map((d) => { const c = rep?.cover[d]?.[x - 1] || { need: 0, have: 0 };
        return `<td class="num tiny" style="${c.have < c.need ? "background:var(--bad-bg,#fde2e2);color:var(--bad,#b42318);font-weight:600" : c.have > c.need ? "background:var(--warn-soft,#fff1dc);color:var(--warn,#b26a00);font-weight:600" : ""}">${c.have}/${c.need}</td>`; }).join("")}</tr>`).join("")}</tfoot></table></div>
    <p class="tiny muted">Dòng cuối: số người All In One đã xếp / cần (đỏ = thiếu, cam = dư). ✏️ viền cam = đã sửa, NV chưa thấy (🚀 để cập nhật) · 🛌 OFF hợp lệ · 🛌⏳ xin OFF chờ QL duyệt · 🛌✗ xin OFF không được xếp · ⏳ bận ca · 👥 cặp trái ca đang trùng giờ · ô đỏ = trùng lịch bận · 🟧 ô viền cam = 2 ngày liền cùng loại / tối → Ca 1 / ngày quá ngắn (rê chuột xem lý do). ☀️ / 🌙 / 🔁 / ✂️ dưới cột Giờ: số ngày sáng / tối / dài / gãy.</p>
    ${rep ? statsTable(rep, cfg) : ""}`}
  </div>
  ${store && offRows.length ? `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>🛌 Xin OFF / bận cần xét tuần này (${offRows.length})</h3><span class="small muted">Tự xếp OFF khi đã gửi BCNB + top ${topN} thi đua hoặc doanh thu (lũy kế tháng hoặc T2–T5 tuần hiện tại)</span></div>
    ${offRows.map(({ b, s }) => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding:6px 0"><span><b>${dow(b.busy_date)} ${dm(b.busy_date)}</b> · ${esc(nm(b.staff_id))} — <span class="small">${esc(s.t)}</span></span>
      <span class="row" style="gap:4px">${s.k === "wait" || s.k === "qlno" ? `<button class="btn small primary" type="button" data-offok="${esc(b.staff_id)}|${b.busy_date}|1">✅ Duyệt</button>` : ""}${s.k === "wait" || s.k === "qlok" ? `<button class="btn small" type="button" data-offok="${esc(b.staff_id)}|${b.busy_date}|0">⛔ Không</button>` : ""}${s.k === "qlok" || s.k === "qlno" ? `<button class="btn small ghost" type="button" data-offok="${esc(b.staff_id)}|${b.busy_date}|">Xét lại</button>` : ""}</span></div>`).join("")}
    ${tops?.err ? `<p class="tiny neg">Không đọc được xếp hạng: ${esc(tops.err)}</p>` : ""}
    <p class="tiny muted">Duyệt / không duyệt xong bấm 🔁 Xếp lại để lịch cập nhật. NV chưa gửi BCNB thì tool không xếp OFF (QL muốn cho nghỉ thì bấm ô để sửa tay).</p></div>` : ""}
  ${store ? learnCard(store, cfg) : ""}
  <div class="card"><div class="card-h"><h3>⚙️ Rule xếp ca</h3><button class="btn small" type="button" id="xpCfgT">${X.showCfg ? "Thu gọn" : "Mở"}</button></div>
    ${X.showCfg ? cfgForm(cfg, slots) : `<p class="small muted">Giờ ${esc(cfg.min_day_h ?? 4)}–${esc(cfg.max_day_h)}h/ngày · ≥ ${esc(cfg.min_slots ?? 2)} ca/ngày làm · ưu tiên ${esc(patTxt(cfg.prefer) || "—")}${(cfg.avoid || []).length ? ` · hạn chế ${esc(patTxt(cfg.avoid))}` : ""} · ca gãy ${cfg.gap_ok === true ? "được" : "không"} · ${cfg.off_registered_only === true ? "chỉ OFF khi NV đăng ký" : `OFF ≥ ${esc(cfg.min_off)} ngày/tuần`}${cfg.no_short === true ? " · tuyệt đối đủ người" : ""} · dư tối đa ${esc(cfg.max_over ?? 0)} người/ca (${({ chat: "chặt", vua: "vừa", mem: "mềm" })[cfg.over_level || "chat"]}) · công bằng sáng / tối / đúp ${cfg.fair_kinds !== false ? "bật" : "tắt"} · hạn chế liên tiếp ${cfg.no_consec !== false ? "bật" : "tắt"} · tối → Ca 1 ${cfg.late_early !== false ? "hạn chế" : "tắt"} · giờ tuần chênh ≤ ${hourGapOf(cfg) || "—"}h · ${(cfg.pairs || []).length} cặp trái ca · ${stores.length} siêu thị. Bấm Mở để gõ rule bằng chữ (AI tự hiểu) hoặc sửa thông số.</p>${(cfg.rule_notes || []).length ? `<p class="small" style="margin-bottom:0"><b>📝 Rule đang dùng:</b></p>${ruleNotes(cfg)}` : ""}`}
  </div>`;

  const save = async () => {
    const r2 = report({ days, staff: team, grid: X.grid, cfg, store, slots, busy, ...kx });
    const r = await rpc("xepca_save", { p_store: X.store, p_week: X.week, p_grid: X.grid, p_rows: X.rows,
      p_stats: { missing: r2.missingHours, short: r2.short.length, pairs: r2.pairHits.length, busy: r2.busyHits.length, per: r2.per.map((p) => [p.id, p.hours]) } });
    X.dirty = false; X.loaded = ""; return r;
  };
  const redraw = () => xepTab(body, alive);

  body.oninput = (e) => { const tx = e.target.closest("[data-rtx]"); if (tx && X.rules?.[Number(tx.dataset.rtx)]) X.rules[Number(tx.dataset.rtx)].t = tx.value; };
  body.onchange = async (e) => {
    if (e.target.id === "xlUse") { const c = JSON.parse(JSON.stringify(cfg)); c.use_learned = e.target.checked; try { await rpc("xepca_cfg_save", { p_cfg: c }); await loadSettings(); toast(e.target.checked ? "Bật học theo lịch cũ" : "Tắt học theo lịch cũ", 2500); } catch (x) { err(x); } return redraw(); }
    if (e.target.id === "xlFile" && e.target.files?.length) {
      try {
        XLSX ||= await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs");
        const weeks = [], names = [], idset = new Set(ids.map(String));
        for (const fl of e.target.files) {
          const wb = XLSX.read(await fl.arrayBuffer(), { type: "array" });
          const w = parseCaSheet(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }), vnToday());
          if (!w) { toast(`Bỏ qua ${fl.name}: không đúng bố cục file ca`, 4000); continue; }
          if (w.rows.filter((r) => idset.has(r.id)).length * 2 < w.rows.length) { toast(`Bỏ qua ${fl.name}: không phải NV siêu thị ${X.store}`, 4000); continue; }
          weeks.push(w); names.push(fl.name);
        }
        if (weeks.length) await saveLearn(cfg, X.store, weeks, `${weeks.length} file: ${names.join(", ")}`);
      } catch (x) { err(x); }
      return redraw();
    }
  };
  body.onkeydown = (e) => { if (e.target.id === "xcNew" && e.key === "Enter") { e.preventDefault(); $("#xcAdd")?.click(); } };
  body.onclick = async (e) => {
    const w = e.target.closest("[data-wk]"); if (w) { X.week = addDays(X.week, Number(w.dataset.wk)); X.dirty = false; return redraw(); }
    const sc = e.target.closest("[data-store]"); if (sc) { X.store = sc.dataset.store; X.dirty = false; return redraw(); }
    if (e.target.closest("#xpHrmGo")) { await hrmGo(); return; }
    const oo = e.target.closest("[data-offok]");
    if (oo) { const [sid, d, v] = oo.dataset.offok.split("|"); try { const r = await rpc("busy_off_decide", { p_staff: sid, p_date: d, p_ok: v === "" ? null : v === "1" }); if (r.text) callFn("push", { mode: "send", ids: [sid], title: "📋 Kết quả duyệt", body: r.text, tag: "agent-res" }).catch(() => {}); toast(r.message + " — bấm 🔁 Xếp lại để cập nhật lịch", 4000); } catch (x) { err(x); } return redraw(); }
    // D37 📚 học theo lịch cũ
    if (e.target.closest("#xlDb")) {
      const b = e.target.closest("#xlDb"); b.disabled = true; b.textContent = "Đang học…";
      try { const q = await sb.from("shifts").select("staff_id,d,slots,pos").in("staff_id", ids).gte("d", addDays(X.week, -42)).lt("d", X.week).limit(3000);
        if (q.error) throw q.error;
        const list = (q.data || []).map((r) => ({ ...r, pos: r.pos || pos[r.staff_id] || "" }));
        await saveLearn(cfg, X.store, weeksFromShifts(list, weekStart), `lịch ca trong tool 6 tuần trước ${dm(X.week)}`);
      } catch (x) { err(x); }
      return redraw();
    }
    if (e.target.closest("#xlNeed")) {
      const k = (cfg.stores || []).findIndex((s) => s.code === X.store), L = cfg.stores[k]?.learned;
      if (!L?.need || !(await confirmBox("Dùng số người học được?", "Thay bảng “Số người cần mỗi ca” của siêu thị này bằng số người thường có mặt trong lịch cũ (sửa tay lại được).", "Dùng"))) return;
      const c = JSON.parse(JSON.stringify(cfg)); c.stores[k].need = JSON.parse(JSON.stringify(L.need));
      try { const r = await rpc("xepca_cfg_save", { p_cfg: c }); await loadSettings(); toast(r.message, 3000); } catch (x) { err(x); }
      return redraw();
    }
    const chip = e.target.closest("[data-rchip]"); if (chip && X.rules) { X.rules.push({ t: chip.dataset.rchip, on: true }); return redraw(); }
    if (e.target.closest("#xpHrm")) { try { const r = await rpc("xepca_hrm_done", { p_id: X.plan.id }); toast(r.message); X.loaded = ""; } catch (x) { err(x); } return redraw(); }
    if (e.target.closest("#xpCfgT")) { X.showCfg = !X.showCfg; X.rules = null; return redraw(); }
    // D35: danh sách rule — bật / tắt, xoá, thêm (lưu khi AI đọc lại → Áp dụng, hoặc 💾 Lưu rule)
    const ron = e.target.closest("[data-ron]"); if (ron) { X.rules[Number(ron.dataset.ron)].on = ron.checked; const tx = $(`[data-rtx="${ron.dataset.ron}"]`); if (tx) tx.style.cssText = `width:auto;${ron.checked ? "" : "opacity:.5;text-decoration:line-through"}`; return; }
    const rdel = e.target.closest("[data-rdel]"); if (rdel) { X.rules.splice(Number(rdel.dataset.rdel), 1); return redraw(); }
    if (e.target.closest("#xcAdd")) { const v = $("#xcNew").value.trim(); if (!v) return toast("Gõ rule mới trước đã"); X.rules.push({ t: v, on: true }); return redraw(); }
    if (e.target.closest("#xpCfgSave")) return saveCfg(cfg, redraw);
    if (e.target.closest("#xpRuleAI")) {
      const b = e.target.closest("#xpRuleAI"), text = (X.rules || []).filter((r) => r.on && r.t.trim()).map((r) => r.t.trim()).join("\n");
      if (!text) return toast("Gõ rule trước đã");
      b.disabled = true; b.textContent = "🤖 AI đang đọc…";
      try { const r = await callFn("tasks", { mode: "xepca_rules", text }); X.preview = { cfg: r.cfg, unsupported: r.unsupported || [] }; if ($("#xpRulePrev")) $("#xpRulePrev").innerHTML = previewBox(X.preview, cfg); }
      catch (x) { err(x); }
      if ($("#xpRuleAI")) { b.disabled = false; b.textContent = "🤖 AI đọc rule"; }
      return;
    }
    if (e.target.closest("#xpRuleCancel")) { X.preview = null; $("#xpRulePrev").innerHTML = ""; return; }
    if (e.target.closest("#xpRuleApply") && X.preview) {
      try { const pc = { ...X.preview.cfg, rule_items: (X.rules || []).filter((r) => r.t.trim()) }; const r = await rpc("xepca_cfg_save", { p_cfg: pc }); X.preview = null; X.rules = null; await loadSettings(); toast(r.message + " — bấm 🤖 Xếp tự động để xếp theo rule mới", 4000); } catch (x) { err(x); }
      return redraw();
    }
    if (e.target.closest("#xpPairAdd")) { const c = readCfg(cfg); c.pairs.push(["", ""]); await rpc("xepca_cfg_save", { p_cfg: c }).catch(err); await loadSettings(); return redraw(); }
    const pd = e.target.closest("[data-pdel]"); if (pd) { const c = readCfg(cfg); c.pairs.splice(Number(pd.dataset.pdel), 1); await rpc("xepca_cfg_save", { p_cfg: c }).catch(err); await loadSettings(); return redraw(); }
    if (e.target.closest("#xpRun")) {
      if (X.plan?.status === "approved" && !(await confirmBox("Xếp lại tuần đã duyệt?", "Bản đã duyệt sẽ quay về nháp, phải duyệt lại (và nhập lại HRM).", "Xếp lại"))) return;
      const b = e.target.closest("#xpRun"); b.disabled = true; b.textContent = "Đang xếp…";
      await new Promise((r) => setTimeout(r, 30));
      const res = solve({ days, staff: team, busy, cfg, store, slots, ...kx, seed: (Date.now() % 2147483647) || 1 });   // mỗi lần bấm 1 lịch khác (rule 24/11: chưa đạt thì bấm sắp lại)
      for (const s of team) for (const d of days) X.grid[s.id + "|" + d] = res.grid[s.id + "|" + d];
      X.dirty = true;
      try { await save(); toast(res.short.length ? `Đã xếp — còn thiếu ${res.missingHours} giờ-người (xem ô đỏ)` : "Đã xếp đủ người mọi ca", 4000); } catch (x) { err(x); }
      return redraw();
    }
    if (e.target.closest("#xpClear")) { if (!(await confirmBox("Xoá ca NV All In One tuần này?", "Chỉ xoá trong bản nháp, chưa đụng tới lịch ca đã lưu.", "Xoá", true))) return; for (const s of team) for (const d of days) X.grid[s.id + "|" + d] = []; X.dirty = true; try { await save(); } catch (x) { err(x); } return redraw(); }
    const cell = e.target.closest("[data-cell]");
    if (cell) {
      const [id, d] = cell.dataset.cell.split("|"), g = X.grid[id + "|" + d] || [], b = bmap.get(id + "|" + d);
      const v = await modal(`<h3>${esc(nm(id))} · ${dow(d)} ${dmy(d)}</h3>${b ? `<p class="small" style="color:var(--warn)">${b.type === "OFF" ? "🛌 NV đã đăng ký OFF ngày này" : "⏳ NV bận ca " + (b.shifts?.join(", ") || "(chưa ghi ca — coi như cả ngày)")}</p>` : ""}
        <form><div class="fields">${[1, 2, 3, 4, 5, 6].map((x) => `<label class="chk"><input type="checkbox" name="c${x}" ${g.includes(x) ? "checked" : ""}> Ca ${x} <span class="tiny muted">${esc(slots[x - 1] || "")}</span></label>`).join("")}</div></form>
        <div class="modal-actions"><button class="btn" data-v="off">OFF cả ngày</button><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
      if (!v) return;
      X.grid[id + "|" + d] = v === "off" ? [] : [1, 2, 3, 4, 5, 6].filter((x) => v["c" + x]);
      X.dirty = true; try { await save(); } catch (x) { err(x); } return redraw();
    }
    if (e.target.closest("#xpDl")) {
      const { aoa, merges } = sheetAoa({ days, rows: X.rows, grid: X.grid, slots });
      const b64 = await xlsxB64(aoa, merges), a = document.createElement("a");
      a.href = "data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64," + b64; a.download = fileName(days); document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    // D117: 1 nút — có ô sửa / chưa duyệt → duyệt (file Drive + lịch ca trong tool, NV thấy ngay) rồi mở HRM; đã khớp → chỉ mở HRM
    if (e.target.closest("#xpGo")) {
      const need = st !== "approved" || changed.size > 0 || X.dirty || !!X.fromFile;   // bảng đang theo file mới hơn bản đã duyệt → lưu lại để HRM nhận đúng bảng
      if (need) {
        const r2 = report({ days, staff: team, grid: X.grid, cfg, store, slots, busy, ...kx });
      if (r2.busyHits.length && !(await confirmBox("Còn xếp trùng OFF / bận", `${r2.busyHits.length} chỗ trùng lịch NV đã đăng ký (ưu tiên 1–2). Vẫn duyệt?`, "Vẫn duyệt", true))) return;
      if (!(await confirmBox(`Lưu & chạy ca ${X.store} tuần ${dm(days[0])} lên HRM?`, `Lưu file <b>${esc(fileName(days))}</b> vào Drive “02 - Lịch ca làm việc”, cập nhật lịch ca trong tool (NV thấy ngay)${r2.short.length ? ` · ⚠️ còn thiếu ${r2.missingHours} giờ-người` : ""}.`, "🚀 Lưu & chạy"))) return;
      }
      const w = window.open("about:blank", "_blank");   // mở ngay sau lần bấm (trước khi chờ mạng) để trình duyệt không chặn
      const b = e.target.closest("#xpGo"); b.disabled = true; b.textContent = need ? "Đang lưu…" : "Đang mở HRM…";
      try {
        if (need) {
          const saved = await save();
          const { aoa, merges } = sheetAoa({ days, rows: X.rows, grid: X.grid, slots });
          const up = await callFn("tasks", { mode: "shift_put", name: fileName(days), data: await xlsxB64(aoa, merges) });
          const im = await rpc("shift_import", { p_rows: importRows({ days, rows: X.rows, grid: X.grid, slots }), p_source: up.file.name, p_file: { id: up.file.id, updated: up.file.updated || "", unmatched: 0 } });
          await rpc("xepca_approve", { p_id: saved.id, p_file: { id: up.file.id, url: up.file.url } });
          X.plan = { ...(X.plan || {}), id: saved.id, status: "approved" }; X.loaded = "";
          toast("✅ " + im.message + " — NV đã thấy lịch mới", 5000); await loadSettings();
        }
        await hrmGo(w);
      } catch (x) { try { w?.close(); } catch { /* bỏ qua */ } err(x); }
      return redraw();
    }
  };
  function fileName(ds) { return `CA LAM VIEC ${X.store} ${ds[0].slice(8, 10)}-${ds[0].slice(5, 7)} den ${ds[6].slice(8, 10)}-${ds[6].slice(5, 7)}.xlsx`; }
}

// ---------- ⚙️ Rule xếp ca ----------
const DN = ["", "T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const patTxt = (a) => (Array.isArray(a) ? a : []).join(", ");
function ruleNotes(cfg) {
  const n = Array.isArray(cfg.rule_notes) ? cfg.rule_notes : [];
  return n.length ? `<ul class="small" style="margin:4px 0 0 18px">${n.map((x) => `<li><b>${esc(x.rule)}</b> → ${esc(x.meaning)}</li>`).join("")}</ul>` : "";
}
function previewBox(p, cfg) {
  if (!p) return "";
  const keys = [["max_over", "Dư tối đa mỗi ca"], ["over_level", "Mức giữ đúng số người"], ["fair_morning", "Công bằng ngày làm sáng"], ["fair_double", "Công bằng ca gãy (chênh ≤ 1)"], ["fair_kinds", "Công bằng sáng / tối / đúp"], ["no_consec", "Hạn chế 2 ngày liền cùng loại"], ["late_early", "Hạn chế tối → Ca 1"], ["hour_gap", "Giờ tuần chênh tối đa"], ["off_fair", "NV có OFF: giờ TB mỗi ngày hơn 1–3h"], ["short_h", "Tránh ngày dưới (giờ)"], ["dup_break", "Ngày dài: ưu tiên nghỉ giữa Ca 3"], ["carry4", "Bù sáng / tối / đúp 4 tuần"], ["short_long", "Tránh ngày ngắn khi có ngày ≥ 13h"], ["gap_ok", "Cho ca gãy"], ["avoid", "Khối hạn chế"], ["off_registered_only", "Chỉ OFF khi NV đăng ký"], ["no_short", "Tuyệt đối đủ người"], ["nv_pref", "NV thích sáng / tối"], ["max_day_h", "Giờ tối đa / ngày"], ["min_day_h", "Giờ tối thiểu / ngày làm"], ["min_slots", "Số ca tối thiểu / ngày làm"], ["min_off", "Ngày OFF tối thiểu"], ["prefer", "Khối ưu tiên"], ["forbid", "Khối cấm"], ["count_pos", "Bộ phận được đếm"], ["pairs", "Cặp trái ca"]];
  const show = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k, x]) => `${shortName(visibleStaff().find((s) => s.id === k)?.name || k)}: ${({ S: "sáng", T: "tối", none: "không" })[x] || x}`).join(", ") || "(không)" : Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? x.join(" ↔ ") : x)).join(", ") || "(không)" : v ?? "(mặc định)");
  const ch = keys.filter(([k]) => JSON.stringify(p.cfg[k] ?? null) !== JSON.stringify(cfg[k] ?? null)).map(([k, l]) => `<li>${esc(l)}: ${esc(show(cfg[k]))} → <b>${esc(show(p.cfg[k]))}</b></li>`);
  const needCh = (p.cfg.stores || []).some((s, i) => JSON.stringify(s.need) !== JSON.stringify(cfg.stores?.[i]?.need)) ? `<li>Số người cần mỗi ca: <b>có thay đổi</b> (xem bảng sau khi áp dụng)</li>` : "";
  return `<div class="banner ${p.unsupported.length ? "warn" : "ok"}" style="margin-top:8px"><div>
    <b>🤖 AI hiểu rule như sau:</b>${ruleNotes(p.cfg) || " (không có)"}
    <b>Thay đổi cấu hình:</b>${ch.length || needCh ? `<ul class="small" style="margin:4px 0 0 18px">${ch.join("")}${needCh}</ul>` : " không đổi gì."}
    ${p.unsupported.length ? `<b>⚠️ Chưa làm được / cần xem lại:</b><ul class="small" style="margin:4px 0 0 18px">${p.unsupported.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    <div class="row" style="margin-top:6px"><button class="btn primary small" type="button" id="xpRuleApply">✅ Áp dụng</button><button class="btn small" type="button" id="xpRuleCancel">Bỏ</button></div></div></div>`;
}
const hourGapOf = (cfg) => (cfg.hour_gap === undefined || cfg.hour_gap === null || cfg.hour_gap === "" ? 4 : Number(cfg.hour_gap) || 0);
const onOff = (id, label, on, txt) => `<label>${esc(label)}<select id="${id}"><option value="1" ${on ? "selected" : ""}>${esc(txt)}</option><option value="0" ${on ? "" : "selected"}>Tắt</option></select></label>`;
const KIND_TXT = { S: "☀️ Sáng", T: "🌙 Tối" };
// D120: bảng thống kê từng NV — số ngày theo loại, giờ tuần, ngày ngắn / dài nhất, sở thích
function statsTable(rep, cfg) {
  const per = rep.per || []; if (!per.length) return "";
  const rg = (k) => { const v = per.map((p) => (k === "s" ? p.s + p.off : p[k])); return Math.max(...v) - Math.min(...v); }, hot = (k) => (rg(k) > 1 ? ' style="color:var(--warn,#b26a00);font-weight:600"' : "");
  const dup = per.map((p) => p.d + p.g), dupHot = Math.max(...dup) - Math.min(...dup) > 1 ? ' style="color:var(--warn,#b26a00);font-weight:600"' : "";
  const hg = hourGapOf(cfg), hHot = hg > 0 && rg("hours") > hg ? ' style="color:var(--warn,#b26a00);font-weight:600"' : "";
  return `<h4 style="margin:10px 0 4px">📊 Thống kê từng NV</h4><div class="tbl-wrap"><table class="nosort"><thead><tr><th>NV</th><th class="num" title="Sáng: khối liền, không Ca 5/6 — số trong ngoặc tính cả ngày OFF (1 OFF = 1 ngày sáng)">☀️ (+OFF)</th><th class="num" title="Tối: khối liền có Ca 5/6, không Ca 1/2">🌙</th><th class="num" title="Dài: khối liền có cả Ca 1/2 và Ca 5/6">🔁</th><th class="num" title="Gãy: khối không liền">✂️</th><th class="num">OFF</th><th class="num">Giờ tuần</th><th class="num">Ngày ngắn–dài</th><th>Thích</th></tr></thead><tbody>
    ${per.map((p, i) => `<tr><td style="white-space:nowrap">${esc(shortName(p.name))}</td><td class="num"${hot("s")}>${p.s}${p.off ? ` <span class="tiny muted">(${p.s + p.off})</span>` : ""}</td><td class="num"${hot("t")}>${p.t}</td><td class="num"${dupHot}>${p.d}</td><td class="num"${dupHot}>${p.g}</td><td class="num">${p.off}</td><td class="num"${hHot}>${p.hours}</td><td class="num">${p.days ? `${p.minDay}–${p.maxDay}h` : "—"}</td><td class="tiny">${KIND_TXT[p.pref] || "—"}${cfg.nv_pref?.[p.id] ? "" : p.pref ? " (tự học)" : ""}</td></tr>`).join("")}
  </tbody></table></div><p class="tiny muted">1 ngày OFF tính như 1 ngày sáng (OFF 2 ngày → chỉ cần 1 ngày sáng). Cam = chênh quá mức (☀️ + OFF / 🌙 / đúp > 1 ngày, giờ tuần > ${esc(hg)}h). Đúp = 🔁 dài + ✂️ gãy. "Thích" tự học từ 4 tuần trước, QL sửa ở ⚙️ Rule xếp ca.</p>`;
}
// D120: sở thích từng NV (Tự động = học từ lịch 4 tuần trước)
function prefTable(cfg) {
  const dset = new Set((cfg.stores || []).map((s) => s.dept).filter(Boolean)), auto = X.autoPref || {};
  const staff = visibleStaff().filter((s) => dset.has(s.dept));
  if (!staff.length) return "";
  return `<h4 style="margin:14px 0 4px">☀️🌙 NV thích làm sáng / tối</h4><p class="tiny muted">Chỉ là ưu tiên nhẹ — sau đủ người và công bằng. Tự động = tool học từ lịch 4 tuần trước.</p>
    <div class="fields">${staff.map((s) => { const v = cfg.nv_pref?.[s.id] || ""; return `<label>${esc(shortName(s.name))} <span class="tiny muted">${esc(s.dept)}</span><select class="xc-nvpref" data-id="${esc(s.id)}">
      <option value="" ${v ? "" : "selected"}>Tự động${auto[s.id] ? ` (đang: ${KIND_TXT[auto[s.id]]})` : " (chưa rõ)"}</option><option value="S" ${v === "S" ? "selected" : ""}>☀️ Thích sáng</option><option value="T" ${v === "T" ? "selected" : ""}>🌙 Thích tối</option><option value="none" ${v === "none" ? "selected" : ""}>Không ưu tiên</option></select></label>`; }).join("")}</div>`;
}
function cfgForm(cfg, slots) {
  const staff = visibleStaff(), opt = (v) => `<option value="">— chọn NV —</option>${staff.map((s) => `<option value="${esc(s.id)}" ${String(v) === s.id ? "selected" : ""}>${esc(s.name)} (${esc(s.id)})</option>`).join("")}`;
  if (!X.rules) X.rules = ruleItems(cfg);
  return `<div class="banner info" style="margin-bottom:10px"><div><b>Thứ tự ưu tiên khi xếp:</b> 1. OFF hợp lệ (BCNB + top / QL duyệt)${cfg.off_registered_only === true ? " — không đăng ký OFF thì luôn đi làm" : ""} · 2. Lịch bận (theo ca) · 3. <b>Đủ người mỗi ca</b>${cfg.no_short === true ? " (tuyệt đối)" : ""} · 4. <b>Không dư người</b> (theo mức bên dưới${cfg.off_registered_only === true ? "; dư vì không ai đăng ký OFF thì để dư" : ""}) · 5. 📚 Giống lịch cũ (nếu bật) · 6. Rule bên dưới — chỉ để <b>hạn chế</b>, không bắt buộc · 7. Công bằng ☀️ sáng (1 ngày OFF = 1 ngày sáng) / 🌙 tối / đúp (🔁 dài + ✂️ gãy) chênh ≤ 1 ngày · hạn chế 2 ngày liền cùng loại · hạn chế tối (22h) → Ca 1 · giờ tuần chênh ≤ ${esc(hourGapOf(cfg) || "—")}h · 8. NV thích sáng / tối (bảng cuối).</div></div>
    <h4 style="margin:0 0 4px">📝 Rule bằng chữ</h4>
    <p class="small muted">Mỗi dòng 1 rule. Tick ☑ để dùng, bỏ tick để tạm tắt, sửa chữ trực tiếp, ✕ để xoá, ô cuối hoặc nút ＋ gợi ý để thêm rule. Sửa xong bấm 🤖 AI đọc lại → xem AI hiểu đúng chưa → ✅ Áp dụng.</p>
    <div id="xcRules">${X.rules.map((r, i) => `<div class="row xc-rule" style="margin-bottom:4px;flex-wrap:nowrap"><input type="checkbox" data-ron="${i}" ${r.on ? "checked" : ""} title="Bật / tắt rule"><input class="grow" data-rtx="${i}" value="${esc(r.t)}" style="width:auto;${r.on ? "" : "opacity:.5;text-decoration:line-through"}"><button class="btn small ghost" type="button" data-rdel="${i}" title="Xoá rule">✕</button></div>`).join("")}</div>
    <div class="row" style="flex-wrap:nowrap"><input id="xcNew" class="grow" style="width:auto" placeholder="＋ Thêm rule mới, VD: Ca 3 không dư người · T7 CN ca 5 cần 3 người · Thy và Nhân trái ca"><button class="btn small" type="button" id="xcAdd">＋ Thêm</button></div>
    <div class="chips" style="margin-top:4px">${["Ưu tiên ca 123 / 456", "Hạn chế dư người ca 3", "T7 CN ca 5 cần 3 người", "Ca gãy 2+45 chỉ dùng khi thiếu người", "Hạn chế ngày làm 4 ca", "Mỗi NV ít nhất 1 ngày OFF nếu đủ người"].filter((x) => !X.rules.some((r) => r.t === x)).map((x) => `<button type="button" class="chip" data-rchip="${esc(x)}">＋ ${esc(x)}</button>`).join("")}</div>
    <div class="row" style="margin-top:6px"><button class="btn primary small" type="button" id="xpRuleAI">🤖 AI đọc lại rule đang bật</button></div>
    <div id="xpRulePrev">${previewBox(X.preview, cfg)}</div>
    <h4 style="margin:14px 0 4px">🔧 Thông số (AI điền, hoặc sửa tay)</h4>
    <div class="fields">
      <label>Giờ tối đa / ngày<input id="xcMax" type="number" min="1" max="15" step="0.5" value="${esc(cfg.max_day_h)}"></label>
      <label>Giờ tối thiểu / ngày làm<input id="xcMin" type="number" min="0" max="15" step="0.5" value="${esc(cfg.min_day_h ?? 4)}"></label>
      <label>Số ca tối thiểu / ngày làm<input id="xcSlots" type="number" min="1" max="6" value="${esc(cfg.min_slots ?? 2)}"></label>
      <label>Khối ca ưu tiên (VD 1-3, 4-6)<input id="xcPref" value="${esc(patTxt(cfg.prefer))}"></label>
      <label>Khối ca hạn chế (dùng khi cần, VD 1-2, 3-6)<input id="xcAvoid" value="${esc(patTxt(cfg.avoid))}"></label>
      <label>Khối ca cấm (VD 1-2)<input id="xcForbid" value="${esc(patTxt(cfg.forbid))}"></label>
      <label>Ca gãy (làm sáng, về, chiều lên lại)<select id="xcGap"><option value="1" ${cfg.gap_ok === true ? "selected" : ""}>Cho phép (vẫn ưu tiên khối liền)</option><option value="0" ${cfg.gap_ok !== true ? "selected" : ""}>Không — mỗi ngày 1 khối ca liền</option></select></label>
      <label>OFF khi NV không đăng ký<select id="xcOffReg"><option value="1" ${cfg.off_registered_only === true ? "selected" : ""}>Không xếp OFF (dư người vẫn để dư)</option><option value="0" ${cfg.off_registered_only !== true ? "selected" : ""}>Tool được tự xếp OFF</option></select></label>
      <label>Thiếu người<select id="xcNoShort"><option value="1" ${cfg.no_short === true ? "selected" : ""}>Tuyệt đối không thiếu (nặng nhất)</option><option value="0" ${cfg.no_short !== true ? "selected" : ""}>Cố gắng đủ người</option></select></label>
      <label>Ngày OFF tối thiểu / tuần<input id="xcOff" type="number" min="0" max="6" value="${esc(cfg.min_off)}"></label>
      <label>Dư tối đa mỗi ca (người)<input id="xcOverMax" type="number" min="0" max="5" value="${esc(cfg.max_over ?? 0)}"></label>
      <label>Mức giữ đúng số người<select id="xcOverLv">${[["chat", "Chặt — không dư (ưu tiên hơn khối ca)"], ["vua", "Vừa"], ["mem", "Mềm — cho dư thoải mái"]].map(([v, l]) => `<option value="${v}" ${(cfg.over_level || "chat") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${onOff("xcFairK", "Công bằng ☀️ sáng / 🌙 tối / đúp", cfg.fair_kinds !== false, "Bật — mỗi loại chênh tối đa 1 ngày (theo số ngày đi làm)")}
      ${onOff("xcConsec", "2 ngày liền cùng loại (sáng-sáng, tối-tối, đúp-đúp)", cfg.no_consec !== false, "Hạn chế (tính cả CN tuần trước → T2)")}
      ${onOff("xcLate", "Hôm trước làm tới 22h → hôm sau Ca 1", cfg.late_early !== false, "Hạn chế — ưu tiên vào từ Ca 2")}
      ${onOff("xcShortLong", "Ngày < 4.5h khi tuần có ngày ≥ 13h", cfg.short_long !== false, "Hạn chế")}
      ${onOff("xcOffFair", "Chia giờ khi có NV OFF", cfg.off_fair !== false, "NV OFF tổng giờ ít hơn, TB mỗi ngày hơn 1–3h")}
      ${onOff("xcBreak", "Ngày buộc phải làm dài", cfg.dup_break !== false, "Ưu tiên nghỉ giữa Ca 3 (12 + 45 / 456)")}
      ${onOff("xcCarry", "Bù sáng / tối / ngày dài theo 4 tuần trước", cfg.carry4 !== false, "Bật")}
      <label>Tránh ngày làm dưới (giờ, 0 = tắt)<input id="xcShortH" type="number" min="0" max="12" step="0.5" value="${esc(shortH(cfg))}"></label>
      <label>Tổng giờ tuần các NV đi đủ ngày chênh tối đa (giờ, 0 = tắt)<input id="xcHourGap" type="number" min="0" max="40" step="0.5" value="${esc(hourGapOf(cfg))}"></label>
      <label>Bộ phận được đếm số người (cách nhau dấu phẩy)<input id="xcPos" value="${esc((cfg.count_pos || []).join(", "))}"></label></div>
    <h4 style="margin:12px 0 4px">👥 Cặp “trái ca” (không làm chung giờ nếu có thể)</h4>
    ${(cfg.pairs || []).map((p, i) => `<div class="row xc-pair" style="margin-bottom:4px"><select class="xpA">${opt(p[0])}</select> ↔ <select class="xpB">${opt(p[1])}</select><button class="btn small" type="button" data-pdel="${i}">✕</button></div>`).join("")}
    <button class="btn small" type="button" id="xpPairAdd">＋ Thêm cặp</button>
    ${prefTable(cfg)}
    ${(cfg.stores || []).map((s, k) => `<h4 style="margin:14px 0 4px">🏬 ${esc(s.code)}</h4><div class="fields xc-store" data-k="${k}">
        <label>Tên<input class="xsName" value="${esc(s.name || "")}"></label>
        <label>Bộ phận NV trong tool<select class="xsDept">${["", ...depts()].map((d) => `<option ${d === s.dept ? "selected" : ""} value="${esc(d)}">${esc(d || "— chọn —")}</option>`).join("")}</select></label></div>
      <div class="tbl-wrap"><table class="nosort xc-need" data-k="${k}"><thead><tr><th>Số người</th>${[1, 2, 3, 4, 5, 6].map((x) => `<th class="num">Ca ${x}<div class="tiny muted">${esc(slots[x - 1] || "")}</div></th>`).join("")}</tr></thead><tbody>
      ${[1, 2, 3, 4, 5, 6, 7].map((d) => `<tr><td>${DN[d]}</td>${[0, 1, 2, 3, 4, 5].map((x) => `<td><input class="xn" data-d="${d}" data-x="${x}" type="number" min="0" max="20" style="width:52px" value="${esc(s.need?.[d]?.[x] ?? 0)}"></td>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("")}
    <div class="row" style="margin-top:10px"><button class="btn primary" type="button" id="xpCfgSave">💾 Lưu rule</button></div>`;
}
function readCfg(cfg) {
  const c = JSON.parse(JSON.stringify(cfg));
  if (!$("#xcMax")) return c;
  c.max_day_h = Number($("#xcMax").value) || 9; c.min_day_h = Math.max(0, Number($("#xcMin").value) || 0);
  c.min_slots = Math.max(1, Math.min(6, Number($("#xcSlots").value) || 1));
  const pats = (s) => s.split(/[,;\s]+/).map((x) => parsePat(x)).filter(Boolean).map((p) => `${p[0]}-${p[p.length - 1]}`);
  c.prefer = pats($("#xcPref").value); c.forbid = pats($("#xcForbid").value);
  if ($("#xcAvoid")) { c.avoid = pats($("#xcAvoid").value); c.gap_ok = $("#xcGap").value === "1"; c.off_registered_only = $("#xcOffReg").value === "1"; c.no_short = $("#xcNoShort").value === "1"; }
  if (X.rules) { c.rule_items = X.rules.filter((r) => r.t.trim()); c.text_rules = c.rule_items.filter((r) => r.on).map((r) => r.t.trim()).join("\n"); }
  c.max_over = Math.max(0, Math.min(5, Number($("#xcOverMax")?.value) || 0)); c.over_level = $("#xcOverLv")?.value || "chat";
  if ($("#xcFairK")) { c.fair_kinds = $("#xcFairK").value === "1"; c.no_consec = $("#xcConsec").value === "1"; c.late_early = $("#xcLate").value === "1"; c.short_long = $("#xcShortLong").value === "1"; c.hour_gap = Math.max(0, Math.min(40, Number($("#xcHourGap").value) || 0)); }
  if ($("#xcOffFair")) { c.off_fair = $("#xcOffFair").value === "1"; c.dup_break = $("#xcBreak").value === "1"; c.carry4 = $("#xcCarry").value === "1"; c.short_h = Math.max(0, Math.min(12, Number($("#xcShortH").value) || 0)); }
  if ($$(".xc-nvpref").length) { c.nv_pref = {}; for (const s of $$(".xc-nvpref")) if (s.value) c.nv_pref[s.dataset.id] = s.value; }
  c.min_off = Number($("#xcOff").value) || 0;
  c.count_pos = $("#xcPos").value.split(",").map((x) => x.trim()).filter(Boolean);
  c.pairs = $$(".xc-pair").map((r) => [r.querySelector(".xpA").value, r.querySelector(".xpB").value]);
  for (const box of $$(".xc-store")) { const s = c.stores[Number(box.dataset.k)]; s.name = box.querySelector(".xsName").value.trim(); s.dept = box.querySelector(".xsDept").value; }
  for (const t of $$(".xc-need")) { const s = c.stores[Number(t.dataset.k)]; s.need = {}; for (const i of t.querySelectorAll(".xn")) { (s.need[i.dataset.d] ||= [0, 0, 0, 0, 0, 0])[Number(i.dataset.x)] = Math.max(0, Number(i.value) || 0); } }
  return c;
}
async function saveCfg(cfg, redraw) {
  const c = readCfg(cfg); c.pairs = c.pairs.filter(([a, b]) => a && b && a !== b);
  try { const r = await rpc("xepca_cfg_save", { p_cfg: c }); await loadSettings(); toast(r.message); redraw(); } catch (x) { err(x); }
}

// ---------- D34 🚀 Sắp ca lên HRM: mã dùng 1 lần → mở Phân ca ngày → dấu trang ⚡ Nhập ca tool tự nhập ----------
const HRM_URL = "https://newinsite.thegioididong.com/office/phan-ca-ngay";
const BOOKMARK = `javascript:(function(){var s=document.createElement('script');s.src='https://dohung712.github.io/baocao/v2/hrm-nhapca.js?'+Date.now();document.body.appendChild(s);})()`;
async function hrmGo(w0) {
  const w = w0 || window.open("about:blank", "_blank");   // mở trước khi chờ mạng để trình duyệt không chặn cửa sổ
  try {
    const r = await rpc("hrm_token_create", { p_plan: X.plan.id });
    const url = `${HRM_URL}#toolca=${r.token}`;
    if (w) w.location.href = url;
    let seen = false; try { seen = localStorage.getItem("thidua-v2-hrmbm") === "1"; } catch { /* bỏ qua */ }
    const v = await modal(`<h3>🚀 Sắp ca lên HRM</h3>
      <p class="small">Đã mở trang <b>Phân ca ngày</b> (tab mới) cho siêu thị <b>${esc(X.store)}</b>, tuần <b>${esc(dmy(X.week))}</b>.${w ? "" : ` Trình duyệt chặn cửa sổ — <a href="${esc(url)}" target="_blank" rel="noopener">bấm vào đây để mở</a>.`}</p>
      <ol class="small" style="padding-left:18px;margin:6px 0">
        <li>Đăng nhập HRM nếu được hỏi (chọn đúng tài khoản có quyền phân ca).</li>
        <li>Bấm dấu trang <b>⚡ Nhập ca tool</b> trên thanh dấu trang → tool tự chọn siêu thị, nhập 7 ngày (chỉ NV All In One), Cập nhật từng ngày, báo kết quả.</li>
      </ol>
      <div class="banner ${seen ? "ok" : "warn"}" style="margin-top:8px"><div>${seen ? "Đã cài dấu trang? Nếu mất, kéo lại nút dưới đây." : "<b>Lần đầu:</b> bật thanh dấu trang (Ctrl+Shift+B) rồi <b>kéo nút dưới đây thả lên thanh dấu trang</b>."}
        <div style="margin-top:8px"><a class="btn primary" href="${BOOKMARK}" onclick="event.preventDefault()" title="Kéo thả lên thanh dấu trang">⚡ Nhập ca tool</a></div>
        <p class="tiny muted" style="margin:6px 0 0">Mã dùng trong 12 giờ, chỉ cho bản lịch đã duyệt này. Điện thoại không có thanh dấu trang — làm trên máy tính.</p></div></div>
      <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn primary" data-v="ok">Đã cài dấu trang</button></div>`);
    if (v === "ok") { try { localStorage.setItem("thidua-v2-hrmbm", "1"); } catch { /* bỏ qua */ } }
  } catch (x) { if (w) w.close(); err(x); }
}
// D35: rule bằng chữ dạng danh sách [{ t, on }] (cũ: text_rules nhiều dòng)
function ruleItems(cfg) {
  if (Array.isArray(cfg.rule_items) && cfg.rule_items.length) return cfg.rule_items.map((r) => ({ t: String(r.t || ""), on: r.on !== false }));
  return String(cfg.text_rules || "").split("\n").map((x) => x.trim()).filter(Boolean).map((t) => ({ t, on: true }));
}

// ---------- D37 🛌 xét top cho OFF ----------
// Top thi đua (🏅 Điểm, score_board.total) hoặc top doanh thu trong nhóm NV của siêu thị; kỳ: lũy kế tháng HOẶC T2–T5 tuần hiện tại
async function offTops(ids, n) {
  const t = vnToday(), wk = weekStart(t), set = new Set(ids.map(String)), why = new Map();
  const periods = [["lũy kế tháng", monthStart(t), t], ["T2–T5 tuần này", wk, addDays(wk, 3) < t ? addDays(wk, 3) : t]];
  try {
    for (const [lab, from, to] of periods) {
      if (to < from) continue;
      const rows = (await rpc("score_board", { p_from: from, p_to: to, p_full: false })).filter((r) => set.has(String(r.staff_id)));
      for (const [key, name] of [["total", "thi đua"], ["revenue", "doanh thu"]]) {
        for (const r of rows) {
          const v = Number(r[key]) || 0, rk = 1 + rows.filter((o) => (Number(o[key]) || 0) > v).length;
          if (v > 0 && rk <= n && !why.has(String(r.staff_id))) why.set(String(r.staff_id), `top ${rk} ${name} ${lab}`);
        }
      }
    }
    return { why };
  } catch (x) { return { why, err: errMsg(x) }; }
}

// ---------- D37 📚 Học theo lịch cũ ----------
async function saveLearn(cfg, code, weeks, src) {
  const L = learnProfile(weeks, cfg.count_pos || ["All In One"], src);
  if (!L) return toast("Không có tuần nào có ca của NV được đếm để học", 4000);
  const c = JSON.parse(JSON.stringify(cfg)), k = (c.stores || []).findIndex((s) => s.code === code);
  if (k < 0) return toast("Chưa cấu hình siêu thị này", 4000);
  c.stores[k].learned = L; if (c.use_learned === undefined) c.use_learned = true;
  const r = await rpc("xepca_cfg_save", { p_cfg: c }); await loadSettings();
  toast(`📚 ${r.message} — đã học ${L.weeks.length} tuần. Bấm 🔁 Xếp lại để xếp theo lịch đã học.`, 5000);
}
function learnCard(store, cfg) {
  const L = store.learned, on = cfg.use_learned !== false && !!L;
  const needRow = (n) => [1, 2, 3, 4, 5, 6, 7].map((d) => (n?.[d] || n?.[String(d)] || [0, 0, 0, 0, 0, 0]).join("")).join(" · ");
  const diff = L?.need && needRow(L.need) !== needRow(store.need);
  return `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>📚 Học theo lịch cũ</h3>
      <label class="chk small"><input type="checkbox" id="xlUse" ${on ? "checked" : ""} ${L ? "" : "disabled"}> Dùng khi xếp</label></div>
    ${L ? `<p class="small" style="margin:0 0 4px">Đã học <b>${L.weeks?.length || 0} tuần</b> (${esc((L.weeks || []).map((w) => dm(w)).join(", "))}) · ${esc(L.src || "")}</p>
      <p class="small" style="margin:0 0 4px">Khối ca hay dùng — ${esc(learnSummary(L))}</p>
      <p class="small muted" style="margin:0 0 4px">Trung bình mỗi NV / tuần: ${esc(L.avg_h)} giờ · ${esc(L.off_rate)} ngày OFF · ${esc(L.morning)} ngày làm sáng.</p>
      <p class="tiny muted" style="margin:0 0 6px">Số người thường có mặt (T2 → CN, Ca 1–6): <b>${esc(needRow(L.need))}</b>${diff ? ` · đang cài: ${esc(needRow(store.need))} <button class="btn small ghost" type="button" id="xlNeed">👥 Dùng số người học được</button>` : " ✅ khớp bảng đang cài"}</p>`
      : `<p class="small muted">Chưa học. Tool sẽ học khối ca anh hay xếp (123 / 456, ca gãy 2+45, 12+56, ngày 4 ca cuối tuần…) và số người mỗi ca.</p>`}
    <p class="tiny muted" style="margin:0 0 6px">Khi bật: tool xếp giống lịch cũ (khối hay dùng được ưu tiên, khối hiếm chỉ dùng khi thiếu người). Rule ⚙️ bên dưới chỉ để <b>hạn chế</b>, không bắt buộc — riêng OFF hợp lệ, lịch bận, khối cấm và số ca tối thiểu vẫn giữ.</p>
    <div class="row"><button class="btn small" type="button" id="xlDb">📚 Học lại từ lịch ca trong tool (6 tuần)</button>
      <label class="btn small" style="cursor:pointer">📂 Học từ file Excel<input type="file" id="xlFile" accept=".xlsx,.xls" multiple hidden></label></div></div>`;
}
