// CV → 📅 Lịch bận (làm lại 23/11/2026, D12d): đăng ký bận / OFF theo tuần trên điện thoại (bận theo đúng Ca 1–6 của tool sắp ca),
// nối với lịch ca: file ca mới đọc vào → so với lịch bận → báo chỗ xếp nhầm (Telegram "shiftcheck" + thông báo QL + tab Đối chiếu).
import { $, esc, toast, confirmBox, vnToday, vnHM, addDays, weekStart, dmy, dm, dow, shortName } from "../ui.js";
import { busyRulesHtml, whyBox, whyModal } from "../star-card.js";   // D159
import { reasons } from "../busy-why.js";   // D160
import { sb, S, rpc, isManager, visibleStaff, staffById, setting, errMsg, isNetErr } from "../store.js";

const SL = () => { const s = setting("SHIFT_SLOTS", []); return Array.isArray(s) ? s : []; };
const rng = (x) => { const s = [...(x || [])].sort((a, b) => a - b), g = []; for (const v of s) { const l = g[g.length - 1]; if (l && v === l[1] + 1) l[1] = v; else g.push([v, v]); } return g.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", "); };
const tm = (x) => { const s = [...(x || [])].sort((a, b) => a - b); if (!s.length) return ""; const t1 = String(SL()[s[0] - 1] || "").split("-")[0], t2 = String(SL()[s[s.length - 1] - 1] || "").split("-")[1]; return t1 && t2 ? `${t1}–${t2}` : ""; };
const lockOn = () => setting("BUSY_LOCK_ENABLED", true) === true || setting("BUSY_LOCK_ENABLED", true) === "true";
// Hạn đăng ký cho tuần bắt đầu wk (thứ 2): BUSY_DEADLINE_HM thứ 5 tuần trước (D65; tuần trước mốc BUSY_THU_FROM còn hạn thứ 6)
export function deadline(wk) { const thu = wk >= String(setting("BUSY_THU_FROM", "2026-12-14")), day = addDays(wk, thu ? -4 : -3), hm = setting("BUSY_DEADLINE_HM", "22:00"), t = vnToday(); return { day, label: thu ? "thứ 5" : "thứ 6", hm, passed: t > day || (t === day && vnHM() >= hm) }; }

let W = { wk: null, staff: null, pend: new Set() };   // pend: ngày đã bấm "Bận" nhưng chưa chọn ca (D119: bận phải chọn ca mới lưu)

// ---------- 📝 Đăng ký theo tuần ----------
export async function busyWeek(bz, redraw) {
  const today = vnToday(), thisWk = weekStart(today);
  if (!W.wk) W.wk = deadline(addDays(thisWk, 7)).passed ? addDays(thisWk, 14) : addDays(thisWk, 7);
  const staff = isManager() ? (W.staff && visibleStaff().some((s) => s.id === W.staff) ? W.staff : (S.me.staff_id && visibleStaff().some((s) => s.id === S.me.staff_id) ? S.me.staff_id : visibleStaff()[0]?.id)) : S.me.staff_id;
  W.staff = staff;
  if (!staff) { bz.innerHTML = `<div class="empty">Tài khoản chưa gắn mã nhân viên.</div>`; return; }
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(W.wk, i)), max = Number(setting("BUSY_MAX_STORE", 2)), myDept = staffById(staff)?.dept || "";
  const [bq, sq, cq, gate, why] = await Promise.all([
    sb.from("busy").select("*").gte("busy_date", days[0]).lte("busy_date", days[6]),
    sb.from("shifts").select("d,slots").eq("staff_id", staff).gte("d", days[0]).lte("d", days[6]),
    rpc("shift_conflicts", { p_from: days[0], p_to: days[6] }).catch(() => []),
    rpc("busy_gate", { p_staff: staff }).catch(() => null),   // D131
    isManager() ? null : rpc("busy_why", { p_staff: staff }).catch(() => null),   // D160
  ]);
  // D131: siêu thị dự kiến dưới đích thì NV đăng ký phải chờ quản lý duyệt; nhận cam kết trễ từ lần 3 thì khoá tuần
  const mgr = isManager(), need = !mgr && !!gate?.need, weekLock = (gate?.locks || []).includes(W.wk), P0 = (v) => `${Math.round(v)}%`;
  const okNote = (b) => (b.off_ok === true ? `<p class="bw-ok ok">Quản lý đã duyệt.</p>` : b.off_ok === false ? `<p class="bw-ok bad">Quản lý không duyệt. Ngày này bạn đi làm bình thường.</p>` : `<p class="bw-ok wait"><b>Quản lý CHƯA DUYỆT.</b> Chưa tính là đăng ký thành công.</p>`);
  const gateHtml = weekLock ? `<div class="banner bad"><div><b>Tuần này bị khoá đăng ký bận / OFF</b>${esc((gate.why?.[W.wk] || "Bạn nhận cam kết trễ từ 3 lần trong tháng").replace(/^Bạn /, mgr ? "Bạn này " : "Bạn "))}. ${mgr ? "Bạn vẫn đăng ký hộ được." : "Cần nghỉ thì gặp quản lý."}</div></div>`
    : gate?.need ? `<div class="banner bad"><div><b>Siêu thị đang bottom, cần nỗ lực cải thiện doanh thu và hiệu quả để đăng ký OFF</b>Siêu thị dự kiến ${P0(gate.fc)}, đích ${P0(gate.goal)}. ${mgr ? "Bạn này" : "Bạn"} dự kiến ${gate.mine == null ? "chưa có số" : P0(gate.mine)}. Đăng ký bận / OFF phải chờ quản lý duyệt mới thành công${gate.mine == null ? "" : `; cá nhân dự kiến từ ${P0(gate.goal)} trở lên thì đăng ký như bình thường`}.</div></div>` : "";
  const all = (bq.data || []).filter((b) => !staffById(b.staff_id)?.hidden);
  const mine = new Map(all.filter((b) => b.staff_id === staff).map((b) => [b.busy_date, b]));
  const sh = new Map((sq.data || []).map((x) => [x.d, x.slots || []]));
  const conf = new Map((Array.isArray(cq) ? cq : []).filter((c) => c.staff_id === staff).map((c) => [c.d, c]));
  // D37: OFF chỉ được xếp khi đã gửi BCNB + top thi đua / doanh thu (top của siêu thị NV, XEPCA_CFG.stores[].off_top), chưa top thì QL duyệt
  const xc = setting("XEPCA_CFG", null), topN = (xc?.stores || []).find((s) => s.dept && s.dept === staffById(staff)?.dept)?.off_top || 2;
  const offNote = (b) => !b.bcnb ? `<p class="tiny neg" style="margin:4px 0 0">⛔ Chưa gửi BCNB → tool <b>không xếp OFF</b> ngày này.</p>`
    : b.off_ok === true ? `<p class="tiny pos" style="margin:4px 0 0">✅ Quản lý đã duyệt OFF.</p>` : b.off_ok === false ? `<p class="tiny neg" style="margin:4px 0 0">⛔ Quản lý không duyệt OFF ngày này.</p>`
    : `<p class="tiny muted" style="margin:4px 0 0">⏳ Đang top ${topN} thi đua hoặc doanh thu → tự được xếp OFF; chưa top thì quản lý xét duyệt.</p>`;
  const dl = deadline(W.wk), late = !mgr && lockOn() && dl.passed, locked = late || (!mgr && weekLock);
  // D160: nhân viên bị chặn thì nói rõ đang vướng gì; bấm vào ngày bị chặn cũng hiện lại
  const ctx = { wk: W.wk, today, gate, why, dl, late, max, dept: myDept }, block = mgr ? [] : reasons(ctx), hard = block.some((r) => r.k !== "star");
  // số người khác cùng siêu thị đã đăng ký: nhân viên lấy số máy chủ đếm (không đọc được hồ sơ người khác)
  const others = (d) => (why?.taken ? Number(why.taken[d]) || 0 : all.filter((x) => x.busy_date === d && x.staff_id !== staff && !(x.need_ok && x.off_ok === false) && (staffById(x.staff_id)?.dept || "") === myDept).length);
  const isFull = (d) => !mgr && !mine.has(d) && others(d) >= max;
  const dayWhy = (d, type) => (mgr ? [] : reasons({ ...ctx, d, type, full: isFull(d), hasBan: mine.get(d)?.type === "BAN" }));
  const wkBtn = (off, label) => { const w = addDays(thisWk, off); return `<button type="button" data-bw="${w}" class="${w === W.wk ? "on" : ""}">${label}<small>${dm(w)}–${dm(addDays(w, 6))}</small></button>`; };
  bz.innerHTML = `<div class="card bw">
    <div class="seg bw-weeks">${wkBtn(0, "Tuần này")}${wkBtn(7, "Tuần sau")}${wkBtn(14, "2 tuần nữa")}</div>
    ${isManager() ? `<label class="small" style="margin-top:8px">Nhân viên<select id="bwStaff">${visibleStaff().map((s) => `<option value="${esc(s.id)}" ${s.id === staff ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>` : ""}
    ${block.length ? whyBox(block, hard ? "Bạn chưa đăng ký được tuần này vì" : "Bạn chưa đăng ký bận được vì") : ""}
    ${lockOn() && !late ? `<div class="banner ${late ? "bad" : "warn"} bw-dl"><div>${late ? `🔒 Đã quá hạn đăng ký tuần này (${esc(dl.hm)} ${dl.label} ${dm(dl.day)}) — nhờ quản lý đăng ký hộ.` : `⏰ Hạn đăng ký tuần ${dm(W.wk)}–${dm(days[6])}: <b>${esc(dl.hm)} ${dl.label} ${dm(dl.day)}</b>. Sau hạn chỉ quản lý sửa được.`}</div></div>` : ""}
    ${weekLock && !mgr ? "" : gateHtml}
    ${gate?.fee && !mgr && gate.star > 0 ? `<div class="banner warn"><div><b>Mỗi ngày đăng ký bận trừ ${gate.fee} sao</b>Bạn đang có ${gate.star.toLocaleString("vi-VN")} sao. Bỏ đăng ký thì trả lại. OFF không trừ sao.</div></div>` : ""}
    <p class="tiny muted" style="margin:6px 0 2px">Chọn từng ngày: <b>Đi làm</b> · <b>OFF</b> (nghỉ cả ngày) · <b>Bận</b> (bắt buộc chọn ca bận, chưa chọn ca thì chưa lưu). Mỗi siêu thị mỗi ngày tối đa <b>${max} người</b> đăng ký bận / OFF. Tool sắp ca dựa vào đây; khi có lịch ca mới, tool tự báo nếu bị xếp vào giờ bận.</p>
    <p class="tiny" style="margin:2px 0">🛌 <b>Xin OFF:</b> phải viết <b>báo cáo nội bộ (BCNB)</b> xin OFF rồi tick “Đã gửi BCNB”. Đang <b>top ${topN}</b> thi đua hoặc doanh thu (lũy kế từ ngày 1, hoặc T2–T5 tuần này) → được xếp OFF; chưa top thì quản lý xét duyệt. Chưa gửi BCNB thì có đăng ký cũng không xếp OFF.</p>
    <details class="st-d bw-why" ${block.length ? "open" : ""}><summary>Khi nào không đăng ký bận được?</summary><div class="st">${busyRulesHtml()}</div></details>
    <div class="bw-days">${days.map((d) => {
      const b = mine.get(d) || {}, has = mine.has(d), st = W.pend.has(d) ? "BAN" : has ? (b.type === "OFF" ? "OFF" : "BAN") : "";
      const n = others(d) + (has ? 1 : 0), full = isFull(d);
      const ro = locked || (!isManager() && d < today), s = sh.get(d), c = conf.get(d);
      return `<div class="bw-day ${st ? "has-" + st.toLowerCase() : ""} ${c ? "conf" : ""}" data-bd="${d}">
        <div class="bw-h"><b>${dow(d)} ${dm(d)}</b><span class="tiny muted">${n}/${max} người ${esc(myDept)} đăng ký</span></div>
        <div class="seg bw-type">${[["", "Đi làm"], ["OFF", "OFF"], ["BAN", "Bận"]].map(([v, l]) => `<button type="button" data-bt="${v}" class="${st === v ? "on" : ""}${v && st !== v && dayWhy(d, v).length ? " bw-no" : ""}" ${(ro || (full && v)) && (mgr || !v) ? "disabled" : ""}>${l}</button>`).join("")}</div>
        ${st === "BAN" ? `<div class="bw-ca">${[1, 2, 3, 4, 5, 6].map((i) => `<label class="${(b.shifts || []).includes(i) ? "on" : ""}"><input type="checkbox" value="${i}" ${(b.shifts || []).includes(i) ? "checked" : ""} ${ro ? "disabled" : ""}><b>Ca ${i}</b><small>${esc(SL()[i - 1] || "")}</small></label>`).join("")}</div>
          ${!(b.shifts || []).length ? `<p class="tiny neg" style="margin:4px 0 0">⚠️ Chọn ít nhất 1 ca bận — chưa chọn ca thì <b>chưa đăng ký</b>.</p>` : ""}` : ""}
        ${st === "OFF" ? `<label class="chk bw-bcnb" style="margin-top:6px"><input type="checkbox" data-bcnb="${d}" ${b.bcnb ? "checked" : ""} ${ro ? "disabled" : ""}> 📝 Đã gửi BCNB xin OFF</label>${b.need_ok ? "" : offNote(b)}` : ""}
        ${has && b.need_ok ? okNote(b) : ""}
        ${full ? `<p class="tiny neg" style="margin:4px 0 0">🔒 Ngày này đã đủ ${max} người — liên hệ quản lý.</p>` : ""}
        ${s ? `<p class="tiny ${c ? "neg" : "muted"} bw-sh">🗓️ Lịch ca: ${s.length ? `Ca ${rng(s)} · ${tm(s)}` : "OFF"}${c ? ` — ⚠️ trùng ${c.kind === "off" ? "ngày OFF" : c.kind === "ban" ? `giờ bận (Ca ${rng(c.overlap)})` : "ngày bận"}` : ""}</p>` : ""}
      </div>`; }).join("")}</div></div>`;
  bz.onclick = async (e) => {
    const w = e.target.closest("[data-bw]"); if (w) { W.wk = w.dataset.bw; W.pend.clear(); return redraw(); }
    const t = e.target.closest("[data-bt]"); if (!t || t.disabled) return;
    const d = t.closest("[data-bd]").dataset.bd, v = t.dataset.bt, cur = mine.get(d);
    if (v && cur?.type !== v) { const r = dayWhy(d, v); if (r.length) return void whyModal(r, `${dow(d)} ${dm(d)}: bạn chưa đăng ký ${v === "OFF" ? "OFF" : "bận"} được`); }
    else if (!mgr && (locked || d < today)) return;
    if (v === "BAN") { if (cur?.type === "BAN") return; if (!cur) { W.pend.add(d); return redraw(); } }   // chưa lưu tới khi chọn ca
    W.pend.delete(d);
    if (!cur && !v) return redraw();
    if ((cur ? cur.type : "") === v && v !== "BAN") return;
    if (v === "BAN") { W.pend.add(d); return redraw(); }   // đang OFF → Bận: chọn ca rồi mới lưu
    await save(d, v || "NONE", [], redraw);
  };
  bz.onchange = async (e) => {
    if (e.target.id === "bwStaff") { W.staff = e.target.value; W.pend.clear(); return redraw(); }
    const bc = e.target.closest("[data-bcnb]");
    if (bc) { try { const r = await rpc("busy_bcnb", { p_staff: staff, p_date: bc.dataset.bcnb, p_bcnb: bc.checked }); toast("✅ " + r.message, 3000); } catch (x) { toast(errMsg(x), 5000); } return redraw(); }
    const box = e.target.closest(".bw-ca"); if (!box) return;
    const d = box.closest("[data-bd]").dataset.bd, sel = [...box.querySelectorAll("input:checked")].map((i) => Number(i.value));
    if (!sel.length) { toast(mine.get(d) ? "Phải giữ ít nhất 1 ca bận — muốn bỏ thì bấm Đi làm" : "Chọn ít nhất 1 ca bận", 3500); if (mine.get(d)) return redraw(); return; }
    W.pend.delete(d);
    await save(d, "BAN", sel, redraw);
  };
  async function save(d, type, shifts, done) {
    if (need && type !== "NONE" && !(await confirmBox("Siêu thị đang bottom", `Cần nỗ lực cải thiện doanh thu và hiệu quả để đăng ký OFF. Ngày ${dm(d)} chỉ được tính khi <b>quản lý duyệt</b>. Gửi quản lý duyệt?`, "Gửi quản lý duyệt"))) return done();
    try { const r = await rpc("busy_set", { p_staff: staff, p_date: d, p_type: type, p_shifts: shifts }); if (r.status === "full" && !mgr) whyModal([{ t: r.message }], `${dow(d)} ${dm(d)}: bạn chưa đăng ký được`); else toast((r.status === "full" ? "⛔ " : r.pending ? "⏳ " : "✅ ") + r.message, r.pending ? 6000 : 3000); }
    catch (x) { if (mgr || isNetErr(x)) toast(errMsg(x), 5000); else whyModal([{ t: errMsg(x) }], `${dow(d)} ${dm(d)}: bạn chưa đăng ký được`); }
    done();
  }
}

// ---------- ⚠️ Đối chiếu lịch ca với lịch bận ----------
export async function busyCheck(bz) {
  const today = vnToday(), from = weekStart(today), to = addDays(from, 20), last = setting("SHIFT_LAST", null);
  const list = await rpc("shift_conflicts", { p_from: from, p_to: to }).catch((x) => { toast(errMsg(x), 5000); return []; });
  const L = Array.isArray(list) ? list : [];
  const what = (c) => c.kind === "off" ? "đăng ký <b>OFF</b>" : c.kind === "ban" ? `bận <b>Ca ${rng(c.busy)}</b> (${tm(c.busy)})` : "bận nhưng <b>chưa ghi ca</b>";
  bz.innerHTML = `<div class="card"><div class="card-h"><h2>⚠️ Đối chiếu lịch ca với lịch bận / OFF</h2><span class="small muted">${dm(from)} – ${dm(to)}</span></div>
    <p class="small muted">Tool sắp ca bỏ file vào Drive → tool đọc (30 phút / lần) → tự so với lịch bận NV đã đăng ký. Chỗ trùng được báo ngay qua Telegram và thông báo cho quản lý.</p>
    ${last ? `<p class="small">File lịch ca gần nhất: <b>${esc(last.source || "")}</b> · ${last.from ? dm(last.from) + " – " + dm(last.to) : ""} · đọc lúc ${last.at ? new Date(last.at).toLocaleString("vi-VN") : "?"}</p>` : `<p class="small muted">Chưa có file lịch ca nào.</p>`}
    ${L.length ? `<div class="banner bad"><div><b>${L.length} chỗ xếp ca trùng lịch bận / OFF</b> — sửa ở tool sắp ca rồi bỏ file mới vào Drive.</div></div>
      <div class="bw-conf">${L.map((c) => `<div class="bw-ci"><b>${dow(c.d)} ${dm(c.d)}</b><span><b>${esc(shortName(c.name))}</b>: ${what(c)} nhưng được xếp <b>Ca ${rng(c.slots)}</b> (${tm(c.slots)})${c.kind === "ban" ? ` → trùng Ca ${rng(c.overlap)}` : ""}</span></div>`).join("")}</div>`
      : `<div class="banner ok"><div>✅ Lịch ca ${dm(from)} – ${dm(to)} không trùng lịch bận / OFF nào.</div></div>`}
  </div>`;
}
