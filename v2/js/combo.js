// D122 THẺ GỘP của NV (chủ quản chốt 18/12, áp dụng từ T2 21/12): mỗi ngày tối đa 5 thẻ thay cho ~11 thẻ lẻ
//   🌅 Đầu ca · 📣 Truyền thông · 🎯 Thi đua · 🧹 Vệ sinh tuần · 🌙 Cuối ca
// Mỗi dòng của thẻ là 1 việc (jobs.combo = {k, m, sh}): tick · check (tick từng mục) · photo (ảnh) · yn (Không phát sinh / Có + ảnh) · att (ảnh hoặc link)
// Dòng chung (👥): 1 người tick là xong cho cả ca, ghi tên người làm. Nộp: tick các dòng → 📤 Gửi (combo_submit) — gửi được từng phần.
import { $$, esc, toast, modal, vnToday, shortName } from "./ui.js";
import { S, rpc, errMsg, staffById, isManager } from "./store.js";
import { vnAt, whenTxt, minsTxt, stateOf, STATE, prepPhoto, uploadPhoto, thumb } from "./jobs-common.js";

export const CARDS = { dau: ["🌅", "Đầu ca"], tt: ["📣", "Truyền thông"], td: ["🎯", "Thi đua"], vs: ["🧹", "Vệ sinh tuần"], cuoi: ["🌙", "Cuối ca"], vscn: ["🧽", "Vệ sinh cuối ngày"] };
const ORDER = Object.keys(CARDS);
export const isCombo = (j) => !!(j && j.combo && CARDS[j.combo.k]);
const nm = (id) => shortName(staffById(id)?.name || id);
const short = (t, n = 70) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };

// Gom việc thẻ gộp thành thẻ (theo NV + loại + ngày hạn). Trả về { cards, rest } — rest = việc thường
export function splitCombo(jobs) {
  const by = new Map(), rest = [], notes = [];
  for (const j of jobs || []) {
    if (j?.combo?.k === "nhac") { if (j.status === "todo") notes.push(j); continue; }   // việc nhắc (đăng ký vệ sinh): dòng nhắc, không phải thẻ
    if (!isCombo(j)) { rest.push(j); continue; }
    const key = `${j.combo.k}|${vnAt(j.due_at).date}|${j.staff_id}`;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(j);
  }
  return { cards: [...by.entries()].map(([k, l]) => cardOf(k, l)).sort((a, b) => a.date.localeCompare(b.date) || ORDER.indexOf(a.k) - ORDER.indexOf(b.k)), rest, notes };
}
function cardOf(key, items) {
  const [k, date, staff_id] = key.split("|");
  items.sort((a, b) => Number(!!b.combo?.sh) - Number(!!a.combo?.sh) || Date.parse(a.due_at) - Date.parse(b.due_at) || a.id - b.id);
  const todo = items.filter((j) => j.status === "todo" && !j.excused);
  const dues = (todo.length ? todo : items).map((j) => Date.parse(j.due_at));
  const starts = todo.map((j) => (j.start_at ? Date.parse(j.start_at) : 0));
  const own = items.filter((j) => j.status === "done" && (!j.done_staff || j.done_staff === j.staff_id));
  return {
    _card: true, id: "c:" + key, key, k, date, staff_id, items, title: `${CARDS[k][0]} ${CARDS[k][1]}`,
    due_at: new Date(todo.length ? Math.min(...dues) : Math.max(...dues)).toISOString(),
    start_at: todo.length && Math.min(...starts) > 0 ? new Date(Math.min(...starts)).toISOString() : null,
    status: todo.length ? "todo" : items.some((j) => j.status === "missed") ? "missed" : "done",
    late_min: Math.max(0, ...own.map((j) => Number(j.late_min) || 0)), penalty: items.reduce((a, j) => a + (Number(j.penalty) || 0), 0),
    done_at: items.map((j) => j.done_at).filter(Boolean).sort().pop() || null, n: items.length, nDone: items.length - todo.length, seen_at: items.every((j) => j.seen_at) ? items[0].seen_at : null,
  };
}
const label = (j) => (j.combo?.m === "check" ? short(j.checklist?.join(" · "), 80) : short(j.title));

// Thẻ trong danh sách (giống jobCard)
export function comboCard(c, { today = vnToday(), who = false } = {}) {
  const st = stateOf(c), [ic, lb, cls] = STATE[st];
  const lock = c.status === "todo" && c.start_at && Date.parse(c.start_at) > Date.now();
  const left = c.items.filter((j) => j.status === "todo" && !j.excused).map(label);
  const extra = st === "over" ? `trễ ${minsTxt(Math.floor((Date.now() - Date.parse(c.due_at)) / 60000))}` : st === "soon" ? `còn ${minsTxt(Math.max(1, Math.floor((Date.parse(c.due_at) - Date.now()) / 60000)))}` : st === "late" ? `xong trễ ${minsTxt(c.late_min)}` : "";
  return `<button type="button" class="jb-card st-${st} cb-card" data-combo="${esc(c.key)}">
    <span class="jb-ic">${CARDS[c.k][0]}</span>
    <span class="jb-main"><b>${CARDS[c.k][1]} · ${c.nDone}/${c.n} mục</b>
      <span class="jb-meta">${who ? esc(nm(c.staff_id)) + " · " : ""}${lock ? `🔒 mở ${whenTxt(c.start_at, today)} · ` : ""}hạn ${whenTxt(c.due_at, today)}${left.length ? ` · còn: ${esc(left.slice(0, 3).join(", "))}${left.length > 3 ? "…" : ""}` : ""}${extra ? ` · <span class="jb-x">${extra}</span>` : ""}</span></span>
    <span class="pill ${cls}">${ic} ${lb}</span></button>`;
}

// ---------- form các dòng (dùng trong hộp thẻ và bước 1 của 📝 Báo cáo cuối ngày) ----------
//   mountCombo(el, card) → { collect(all), submit(all) }; all = phải xong hết các dòng đang mở (báo cáo cuối ngày)
export function mountCombo(el, c) {
  const P = new Map();   // ảnh mới chọn theo dòng (i) / "td" = ảnh chung thẻ Thi đua
  const now = Date.now(), td = c.k === "td";
  const isOpen = (j) => !j.start_at || Date.parse(j.start_at) <= now;
  const photoBox = (i, need) => `<div class="jb-photos cb-ph" data-ph="${i}"></div>
      <div class="row cb-pbtn"><label class="btn small">📷 Chụp<input type="file" accept="image/*" capture="environment" data-cam="${i}" hidden></label>
        <label class="btn small">🖼️ Chọn ảnh<input type="file" accept="image/*" multiple data-pick="${i}" hidden></label><span class="tiny muted">${need}</span></div>`;
  const row = (j, i) => {
    const m = j.combo?.m || "tick", sh = j.combo?.sh ? `<span class="cb-sh" title="1 người làm là xong cho cả ca">👥 chung</span>` : "";
    const det = String(j.detail || "").replace(/^📷 Báo cáo:\s*/, "").split("\n")[0];
    const head = `<div class="cb-h"><b>${esc(m === "check" ? short(j.title, 60) : j.title)}</b>${sh}</div>${det && m !== "check" ? `<div class="tiny muted cb-d">${esc(short(det, 110))}</div>` : ""}`;
    if (j.status !== "todo" || j.excused) {
      const who = staffById(j.done_staff)?.name ? nm(j.done_staff) : String(j.note || "").split(" đã làm")[0] || j.done_staff;   // NV không xem được tên người khác → lấy từ ghi chú
      const by = j.done_staff && j.done_staff !== j.staff_id ? `👥 ${esc(who)} đã làm cho cả ca` : j.status === "done" ? `✅ Xong${j.done_at ? " " + whenTxt(j.done_at) : ""}` : j.excused ? "🆓 Được miễn" : "❌ Bỏ lỡ";
      return `<div class="cb-it done">${head}<div class="small cb-st">${by}${/phát sinh/i.test(j.note || "") ? ` · ${esc(j.note.replace(/^.*·\s*/, ""))}` : ""}${(j.photos || []).length ? ` · 📷 ${j.photos.length}` : ""}${Number(j.late_min) > 0 && j.status === "done" ? ` · trễ ${minsTxt(j.late_min)}` : ""}</div></div>`;
    }
    if (!isOpen(j)) return `<div class="cb-it lock">${head}<div class="small cb-st">🔒 Mở lúc ${whenTxt(j.start_at)}</div></div>`;
    if (td) return `<div class="cb-it">${`<label class="cb-tk"><input type="checkbox" data-tk="${i}"><span><b>${esc(j.title)}</b></span></label>`}${j.links_min > 0 ? `<input class="cb-link" data-ln="${i}" placeholder="🔗 Dán link video (https://…)">` : ""}</div>`;
    if (m === "tick") return `<div class="cb-it"><label class="cb-tk"><input type="checkbox" data-tk="${i}"><span><b>${esc(j.title)}</b>${sh}${det ? `<br><span class="tiny muted">${esc(short(det, 110))}</span>` : ""}</span></label></div>`;
    if (m === "check") return `<div class="cb-it">${head}<div class="jb-checks">${(j.checklist || []).map((x, n) => `<label><input type="checkbox" data-ck="${i}" data-n="${n}"> ${esc(x)}</label>`).join("")}</div>${j.photo_min > 0 ? photoBox(i, `tick đủ rồi chụp ${j.photo_min} ảnh báo cáo LINE`) : ""}</div>`;   // D123: checklist + ảnh
    if (m === "yn") return `<div class="cb-it">${head}<div class="cb-yn"><label><input type="radio" name="cbyn${i}" value="none" data-yn="${i}"> Không phát sinh</label><label><input type="radio" name="cbyn${i}" value="has" data-yn="${i}"> Có → chụp ảnh</label></div>
      <div data-ynph="${i}" hidden>${photoBox(i, "cần 1 ảnh")}</div></div>`;
    if (m === "att") return `<div class="cb-it">${head}${photoBox(i, "1 ảnh hoặc 1 link")}<input class="cb-link" data-ln="${i}" placeholder="🔗 hoặc dán link (https://…)"></div>`;
    return `<div class="cb-it">${head}${photoBox(i, `cần ${Math.max(1, j.photo_min)} ảnh`)}</div>`;   // photo
  };
  const anyTodo = c.items.some((j) => j.status === "todo" && !j.excused && isOpen(j));
  el.innerHTML = `<div class="cb-list">${c.items.map(row).join("")}</div>
    ${td && anyTodo ? `<div class="cb-it cb-shared"><div class="cb-h"><b>📷 1 ảnh chung</b></div><div class="tiny muted cb-d">Báo cáo trên LINE nhóm siêu thị → chụp màn hình, dùng chung cho các dòng đã tick</div>${photoBox("td", "cần 1 ảnh")}</div>` : ""}
    <p class="small muted cb-msg" style="min-height:1.2em"></p>`;
  const msg = (t) => { const m = el.querySelector(".cb-msg"); if (m) m.textContent = t; };
  const draw = (i) => {
    const box = el.querySelector(`[data-ph="${i}"]`); if (!box) return;
    box.innerHTML = (P.get(String(i)) || []).map((b, n) => `<span class="jb-th new"><img src="${b._url}" alt="Ảnh ${n + 1}"><button type="button" data-rm="${i}|${n}" title="Bỏ ảnh">✕</button></span>`).join("") || `<span class="tiny muted">Chưa có ảnh</span>`;
  };
  el.querySelectorAll("[data-ph]").forEach((b) => draw(b.dataset.ph));
  const add = async (i, files, cam) => {
    const l = P.get(String(i)) || []; P.set(String(i), l);
    for (const f of [...files]) { if (l.length >= 6) { toast("Tối đa 6 ảnh"); break; } try { l.push(await prepPhoto(f, cam)); } catch { toast("Có ảnh không đọc được, chụp / chọn lại", 4000); } }
    draw(i);
  };
  el.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.cam !== undefined || t.dataset.pick !== undefined) { add(t.dataset.cam ?? t.dataset.pick, t.files, t.dataset.cam !== undefined); t.value = ""; }
    if (t.dataset.yn !== undefined) { const w = el.querySelector(`[data-ynph="${t.dataset.yn}"]`); if (w) w.hidden = t.value !== "has"; }
  });
  el.addEventListener("click", (e) => {
    const r = e.target.closest("[data-rm]"); if (!r) return;
    const [i, n] = r.dataset.rm.split("|"), l = P.get(i) || []; const [b] = l.splice(Number(n), 1); if (b) URL.revokeObjectURL(b._url); draw(i);
  });
  const links = (i) => String(el.querySelector(`[data-ln="${i}"]`)?.value || "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^https?:\/\/\S+$/i.test(x));
  // các dòng NV đã điền → [{j, v, blobs, links, checks}]; all: dòng đang mở phải điền hết
  function collect(all = false) {
    const out = [], miss = [];
    c.items.forEach((j, i) => {
      if (j.status !== "todo" || j.excused || !isOpen(j)) return;
      const m = j.combo?.m || "tick", ph = P.get(String(i)) || [], ln = links(i);
      if (td) {
        const on = el.querySelector(`[data-tk="${i}"]`)?.checked;
        if (!on) { miss.push(j.title); return; }
        if (j.links_min > 0 && ln.length < j.links_min) throw new Error(`"${short(j.title, 40)}": dán link video.`);
        out.push({ j, v: "ok", blobs: [], links: ln, checks: [] }); return;
      }
      if (m === "tick") { if (el.querySelector(`[data-tk="${i}"]`)?.checked) out.push({ j, v: "ok", blobs: [], links: [], checks: [] }); else miss.push(j.title); return; }
      if (m === "check") {
        const ck = $$(`[data-ck="${i}"]`, el).filter((x) => x.checked).map((x) => Number(x.dataset.n));
        const need = Number(j.photo_min) || 0;
        if (ck.length === (j.checklist || []).length) {
          if (ph.length < need) throw new Error(`"${short(j.title, 40)}": tick đủ rồi, cần thêm ${need} ảnh báo cáo.`);
          out.push({ j, v: "ok", blobs: need ? ph : [], links: [], checks: ck });
        } else if (ck.length || ph.length) throw new Error(`Tick đủ từng mục: ${(j.checklist || []).join(", ")}.`); else miss.push(label(j));
        return;
      }
      if (m === "yn") {
        const v = el.querySelector(`[data-yn="${i}"]:checked`)?.value;
        if (!v) { miss.push(j.title); return; }
        if (v === "has" && !ph.length) throw new Error(`"${short(j.title, 40)}": có phát sinh thì chụp 1 ảnh.`);
        out.push({ j, v, blobs: v === "has" ? ph : [], links: [], checks: [] }); return;
      }
      if (m === "att") { if (ph.length || ln.length) out.push({ j, v: "ok", blobs: ph, links: ln, checks: [] }); else miss.push(j.title); return; }
      const need = Math.max(1, j.photo_min || 1);   // photo
      if (ph.length >= need) out.push({ j, v: "ok", blobs: ph, links: [], checks: [] });
      else if (ph.length) throw new Error(`"${short(j.title, 40)}": cần ${need} ảnh.`); else miss.push(j.title);
    });
    if (td && out.length && !(P.get("td") || []).length) throw new Error("Thêm 1 ảnh chung (chụp màn hình đã báo cáo LINE).");
    if (all && miss.length) throw new Error(`Còn ${miss.length} mục chưa xong: ${miss.slice(0, 3).map((x) => short(x, 40)).join(", ")}${miss.length > 3 ? "…" : ""}`);
    return out;
  }
  async function submit(all = false) {
    const list = collect(all);
    if (!list.length) throw new Error("Chưa tick mục nào.");
    let shared = null;
    const n = list.reduce((a, x) => a + x.blobs.length, 0) + (td ? (P.get("td") || []).length : 0); let k = 0;
    if (td) { shared = []; for (const b of P.get("td") || []) { msg(`Đang tải ảnh ${++k}/${n}…`); b.up ||= await uploadPhoto(list[0].j.id, shared.length + 1, b); shared.push(b.up); } }
    const items = [];
    for (const x of list) {
      const files = shared ? [...shared] : [];
      for (const [i, b] of x.blobs.entries()) { msg(`Đang tải ảnh ${++k}/${n}…`); b.up ||= await uploadPhoto(x.j.id, i + 1, b); files.push(b.up); }
      items.push({ id: x.j.id, v: x.v, photos: files, links: x.links, checks: x.checks });
    }
    msg("Đang lưu…");
    const r = await rpc("combo_submit", { p_items: items });
    msg("");
    return r;
  }
  return { collect, submit, msg, open: anyTodo };
}

// Hộp thẻ gộp. Trả về true nếu đã lưu.
export async function openCombo(c) {
  const own = S.me?.staff_id === c.staff_id, mgr = isManager();
  if (!own && !mgr) { toast("Đây không phải thẻ của bạn"); return false; }
  if (own && !mgr && !(await (await import("./day-commit.js")).commitGate())) return false;   // D131 nhận cam kết trước
  const st = stateOf(c), [ic, lb, cls] = STATE[st];
  let F = null;
  const v = await modal(`<h3>${CARDS[c.k][0]} ${CARDS[c.k][1]}</h3>
    <p class="small muted" style="margin:-4px 0 8px">hạn <b>${whenTxt(c.due_at)}</b> · ☑️ ${c.nDone}/${c.n} mục · <span class="pill ${cls}">${ic} ${lb}</span>${!own ? ` · NV: <b>${esc(staffById(c.staff_id)?.name || c.staff_id)}</b>` : ""}</p>
    ${c.k === "cuoi" ? `<p class="tiny muted" style="margin:0 0 6px">Ca tối (đóng ca): làm luôn ở bước 1 của 📝 Báo cáo cuối ngày cũng được.</p>` : ""}
    <div id="cbBox"></div>
    <div class="modal-actions"><button class="btn" data-v="cancel">Đóng</button><button class="btn" data-v="ok" hidden id="cbClose">ok</button>
      <button class="btn primary" type="button" id="cbSend">📤 Gửi</button></div>`, {
    onOpen(body) {
      F = mountCombo(body.querySelector("#cbBox"), c);
      const btn = body.querySelector("#cbSend");
      if (!F.open) btn.hidden = true;
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try { const r = await F.submit(false); toast(r.message || "Đã lưu", 4000); body.querySelector("#cbClose").click(); }
        catch (x) { F.msg(errMsg(x)); btn.disabled = false; }
      });
    },
  });
  return v === "ok";
}

// thẻ Thi đua / thẻ gộp theo id thẻ ("c:k|date|staff") trong danh sách việc
export const findCard = (cards, key) => cards.find((c) => c.key === key);
export { thumb };
