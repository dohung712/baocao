// D76 ✏️ Sửa ca: NV đổi ca / thấy ca trong tool chưa đúng → nhập ca đúng là đổi ngay (D131), từ hôm qua tới 2 tuần; riêng đổi thành OFF thì QL duyệt.
// PG: mở lịch tuần PG — tự sửa tuần sau tới 22:00 Chủ nhật, quá hạn thì gửi QL duyệt. Ngày đã sửa mang dấu ↔.
import { esc, toast, modal, vnToday, addDays, dm, dow } from "./ui.js";
import { sb, rpc, setting, staffById, errMsg, isManager } from "./store.js";
import { slotText } from "./lib-shift.js";

const isPg = (id) => { const s = staffById(id); return !!s && (setting("PG_DEPTS", ["PG"]) || ["PG"]).includes(s.dept); };

export async function pendingFix(staffId) {
  if (!staffId) return new Map();
  const { data } = await sb.from("agent_items").select("data").eq("kind", "shift_fix").eq("status", "open").eq("staff_id", staffId);
  return new Map((data || []).map((x) => [x.data?.d, x.data]));
}

// Dải "Lịch ca 7 ngày": ⏳ = đang chờ QL duyệt · ↔ = đã sửa
export function weekStrip(shifts, pend, today = vnToday()) {
  const slots = setting("SHIFT_SLOTS", []) || [];
  return `<div class="td-week">${shifts.map((x) => { const p = pend?.get(x.d); return `<span class="${x.d === today ? "on" : ""} ${x.slots?.length ? "" : "off"} ${p ? "wait" : ""}"><b>${dow(x.d)} ${dm(x.d)}${x.fixed_at ? " ↔" : ""}</b>${x.slots?.length ? esc(slotText(x.slots, slots, x.ranges).replace(/ · /g, "\n")) : "OFF"}${p ? `<em>⏳ chờ duyệt: ${esc(p.new || "")}</em>` : ""}</span>`; }).join("")}</div>`;
}

export async function openShiftFix(staffId, done) {
  if (!staffId) return;
  if (isPg(staffId)) {
    await modal(`<h3>✏️ Sửa lịch làm việc PG</h3><div id="sfPg"><div class="empty small">Đang tải…</div></div><div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button></div>`,
      { onOpen: (b) => { import("./pg-week.js").then((m) => m.pgWeekCard(b.querySelector("#sfPg"), staffId)).catch((e) => toast(errMsg(e), 4000)); } });
    return done?.();
  }
  const today = vnToday(), days = [...Array(15)].map((_, i) => addDays(today, i - 1)), slots = setting("SHIFT_SLOTS", []) || [], mgr = isManager();
  const [{ data, error }, pend] = await Promise.all([sb.from("shifts").select("d,slots,ranges,fixed_at").eq("staff_id", staffId).gte("d", days[0]).lte("d", days[14]), pendingFix(staffId)]);
  if (error) return toast(errMsg(error), 5000);
  const cur = new Map((data || []).map((x) => [x.d, x.slots || []])), edit = new Map();
  const txt = (l) => (l === undefined ? "chưa có lịch" : l.length ? slotText(l, slots) : "OFF");
  const same = (d, v) => { const c = cur.get(d); return v.off ? c !== undefined && !c.length : c !== undefined && c.join() === v.list.join(); };
  const changed = () => [...edit].filter(([d, v]) => (v.off || v.list.length) && (!same(d, v) || pend.has(d))).sort(([a], [b]) => a.localeCompare(b));
  const valOf = (d) => { if (edit.has(d)) return edit.get(d); const p = pend.get(d), c = p ? p.slots || [] : cur.get(d); return { off: c !== undefined && !c.length, list: [...(c || [])] }; };
  let sel = today, note = "";
  const body = () => {
    const v = valOf(sel), p = pend.get(sel), ch = changed();
    return `<div class="sf-days">${days.map((d) => `<button type="button" data-sf="${d}" class="${d === sel ? "on" : ""} ${edit.has(d) && !same(d, edit.get(d)) ? "ed" : ""}">${dow(d)}<small>${dm(d)}</small>${pend.has(d) ? "<i>⏳</i>" : ""}</button>`).join("")}</div>
      <p class="sf-cur">Tool đang ghi <b>${dow(sel)} ${dm(sel)}</b>: ${esc(txt(cur.get(sel)))}${p ? `<span>⏳ Đang chờ QL duyệt: ${esc(p.new || "")}</span>` : ""}</p>
      <p class="small" style="margin:8px 0 4px"><b>Ca đúng của ngày này</b></p>
      <div class="sf-slots">${[1, 2, 3, 4, 5, 6].map((i) => `<button type="button" data-sfs="${i}" class="${!v.off && v.list.includes(i) ? "on" : ""}" aria-pressed="${!v.off && v.list.includes(i)}">Ca ${i}<small>${esc(slots[i - 1] || "")}</small></button>`).join("")}
        <button type="button" data-sfs="off" class="off ${v.off ? "on" : ""}" aria-pressed="${v.off}">OFF<small>nghỉ</small></button></div>
      ${ch.length ? `<ul class="sf-sum">${ch.map(([d, x]) => `<li><b>${dow(d)} ${dm(d)}</b>: ${esc(txt(cur.get(d)))} → <b>${esc(x.off ? "OFF" : slotText(x.list, slots))}</b></li>`).join("")}</ul>` : `<p class="tiny muted">Chọn ngày, bấm đúng các ca bạn làm. Đổi nhiều ngày thì chọn lần lượt rồi lưu 1 lần.</p>`}${!mgr && ch.some(([, x]) => x.off) ? `<p class="small neg">Ngày đổi thành OFF phải chờ quản lý duyệt, ca cũ giữ nguyên tới lúc đó.</p>` : ""}`;
  };
  const v = await modal(`<h3>✏️ Sửa ca ${mgr ? "" : "của tôi"}</h3><div id="sfBody">${body()}</div>
    <label>Lý do ${mgr ? "(không bắt buộc)" : "(quản lý xem được)"}<input id="sfNote" maxlength="150" placeholder="VD: đổi ca với bạn cùng quầy"></label>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="ok" id="sfOk">${mgr ? "💾 Cập nhật" : "Lưu ca đúng"}</button></div>`,
    { onOpen: (b) => {
      b.querySelector("#sfOk").addEventListener("click", () => { note = b.querySelector("#sfNote").value.trim(); }, true);
      b.querySelector("#sfBody").addEventListener("click", (e) => {
        const d = e.target.closest("[data-sf]"), s = e.target.closest("[data-sfs]");
        if (!d && !s) return;
        const x = b.querySelector(".sf-days").scrollLeft;
        if (d) sel = d.dataset.sf;
        else {
          const cv = valOf(sel), n = { off: cv.off, list: [...cv.list] };
          if (s.dataset.sfs === "off") { n.off = !n.off; n.list = []; }
          else { const i = Number(s.dataset.sfs); n.off = false; n.list = n.list.includes(i) ? n.list.filter((k) => k !== i) : [...n.list, i].sort(); }
          edit.set(sel, n);
        }
        b.querySelector("#sfBody").innerHTML = body();
        b.querySelector(".sf-days").scrollLeft = x;
      });
    } });
  if (v !== "ok") return;
  const list = changed().map(([d, x]) => ({ d, off: x.off, slots: x.off ? [] : x.list }));
  if (!list.length) return toast("Chưa đổi ca nào", 3000);
  try { const r = await rpc("shift_fix", { p_staff: staffId, p_days: list, p_note: note }); toast((r.pending ? "📨 " : "✅ ") + r.message, 5500); done?.(); }
  catch (x) { toast(errMsg(x), 6000); }
}