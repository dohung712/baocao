// D126 (19/12/2026) Cam kết hằng ngày của NV — tool đề xuất sẵn, NV bấm nhận hoặc tăng, số BI sáng hôm sau tự chấm.
//   Số đề xuất + chấm do máy chủ ghi vào bảng day_commits (supabase/functions/_shared/dayplan.ts); ở đây chỉ hiện và gửi "nhận".
import { esc, vnToday, addDays, dm, shortName, toast, modal } from "./ui.js";
import { sb, S, rpc, callFn, errMsg, staffById, visibleStaff, isManager } from "./store.js";
import { openCommitImage } from "./commit-image.js";   // D131
import { tr } from "./bi-brief.js";
import { minOf } from "./goal.js";
import { num, pct, big, hm, ST } from "./hn.js";

const n1 = (v) => Math.round(Number(v) * 10) / 10;
// 35,4 tr · 280k · môn tính theo cái: chỉ số
const val = (v, sl) => (sl ? String(Math.round(v)) : v > 0 && v < 1 ? Math.round(v * 1000) + "k" : tr(v));
export const loadMyDays = async (me) => {
  const [{ data, error }, state] = await Promise.all([sb.from("day_commits").select("*").eq("staff_id", me).gte("d", addDays(vnToday(), -7)).order("d", { ascending: false }), rpc("commit_state").catch(() => null)]);
  if (error) throw error; const l = data || []; l.state = state; return l;   // state = { wait, due, late, star } (D131)
};
// D131 hạn nhận và số lần trễ trong tháng
const RULE = (s) => `Trễ lần 1 nhắc, lần 2 trừ ${s?.star ?? 100} sao, lần 3 khoá đăng ký bận / OFF tuần tiếp theo.`;
export const lateTxt = (r) => (!r?.late_at ? "" : `Nhận trễ lần ${r.late_n} trong tháng${r.lock_week ? `, khoá đăng ký bận / OFF tuần ${dm(r.lock_week)}–${dm(addDays(r.lock_week, 6))}` : Number(r.late_star) > 0 ? `, trừ ${r.late_star} sao` : ", nhắc nhở"}`);
function dueHtml(r, s) {
  if (r.late_at) return `<p class="dc-due bad">${r.accepted_at ? "" : "Đã quá giờ nhận. "}${lateTxt(r)}.</p>`;
  if (r.accepted_at || !s?.wait) return "";
  const late = s.due && Date.parse(s.due) < Date.now();
  return `<p class="dc-due ${late ? "bad" : ""}">${late ? `Đã quá giờ nhận (${hm(s.due)}).` : s.due ? `<b>Nhận trước ${hm(s.due)}.</b>` : "<b>Nhận cam kết trước khi làm việc khác.</b>"} Nhận xong mới hoàn tất được việc khác. ${RULE(s)}</p>`;
}

// ---------- Số của tôi: hôm nay cần bán bao nhiêu để đạt mức min ----------
// card = thẻ BI mới nhất của mình · rows = day_commits 7 ngày. Chưa có số đề xuất (vd. OFF) thì tính từ thẻ, cùng công thức với máy chủ
export function myDay(card, rows) {
  const r = (rows || []).find((x) => x.d === vnToday()) || null, s = card?.data?.staff, t = num(s?.revenue_target) ?? num(r?.target), a = num(s?.revenue_qd) ?? num(r?.sold) ?? 0;
  if (!t) return null;
  const el = num(card?.data?.days_elapsed) ?? (Number(String(card?.data_through || r?.through || "").slice(8)) || 0), tot = num(card?.data?.days_total) ?? new Date(Date.UTC(+vnToday().slice(0, 4), +vnToday().slice(5, 7), 0)).getUTCDate();
  const min = num(r?.min_pct) ?? minOf(S.me.staff_id), fc = el ? (((a * 100) / t) * tot) / el : null, good = fc !== null && fc >= min, goal = num(r?.goal_pct) ?? (good ? min + 5 : min);
  const left = Math.max(1, tot - el), to = (t * goal) / 100, gap = Math.max(0, to - a), pace = el ? a / el : null;
  const need = num(r?.rev_need) ?? (good ? Math.max(gap / left, pace * 1.05) : gap / left);
  return { wk: weekUp(r) ? r.wk : null, a, t, el, tot, left, min, goal, fc, good, to, gap, pace, need, through: card?.data_through || r?.through || null, st: a >= (t * min) / 100 ? "done" : fc === null ? "" : good ? "ok" : fc >= Math.min(100, min) ? "warn" : "bad" };
}
export function myNumber(x, off = false) {
  if (!x) return `<article class="hn-goal"><div class="hn-gh"><b>Doanh thu của bạn</b></div><p class="hn-none">Chưa có số BI của bạn tháng này. Quản lý úp thẻ nhân viên là số hiện ở đây.</p></article>`;
  const [cls, l] = ST[x.st], label = x.st === "done" ? `Đã đạt min ${pct(x.min)}` : l, more = x.pace === null ? null : x.need - x.pace;
  const sub = x.wk ? `Gồm phần siêu thị cần để kịp MỤC TIÊU sáng thứ 2. Theo mức min ${pct(x.min)} thì cần ${tr(x.wk.base)}` : x.good || x.st === "done" ? `Bạn đang vượt nhịp min ${pct(x.min)}, đẩy thêm 5% để về đích sớm hơn`
    : more === null ? `Chia đều target tháng để đạt min ${pct(x.min)}` : `Đang bán ${tr(x.pace)}/ngày, cần thêm ${tr(Math.max(0, more))} mỗi ngày để đạt min ${pct(x.min)}`;
  return `<article class="hn-goal ${cls}"><div class="hn-gh"><b>Doanh thu của bạn</b>${label ? `<span class="hn-st ${cls}">${label}</span>` : ""}</div>
    <p class="hn-cap">${off ? "Hôm nay bạn nghỉ. Ngày đi làm cần bán" : "Hôm nay bạn cần bán"}</p><p class="hn-big">${big(x.need)}</p><p class="hn-sub">${sub}</p>
    <div class="hn-month"><div class="hn-bar" title="Vạch đậm: mức cần có tới hết ngày ${x.el}"><i style="width:${x.to ? Math.min(100, (x.a * 100) / x.to) : 0}%"></i><u style="left:${Math.min(100, (x.el * 100) / x.tot)}%"></u></div>
      <dl><div><dt>Đã bán</dt><dd>${tr(x.a)}</dd></div><div><dt>Còn thiếu</dt><dd>${x.gap ? tr(x.gap) : "0"}</dd></div><div><dt>Đích ${pct(x.goal)}</dt><dd>${tr(x.to)}</dd></div><div><dt>Dự kiến</dt><dd>${pct(x.fc)}</dd></div></dl></div>
    ${x.through ? `<p class="hn-note">Số BI tới hết ${dm(x.through)}, còn ${x.left} ngày bán.</p>` : ""}</article>`;
}

// ---------- Cam kết hôm nay (NV) ----------
let E = null;   // số NV đang chỉnh, chưa gửi: { key, rev, q: { môn: số }, open }
const weekUp = (r) => num(r?.wk?.rev) !== null && r.wk.rev > r.wk.base + 0.05;   // D132 phần chia mục tiêu tuần cao hơn số theo mức min
const base = (r) => ({ rev: Number(r.accepted_at ? r.rev : r.rev_need) || 0, items: (r.accepted_at ? r.pick : r.items) || [] });
const edit = (r) => { const key = r.d + (r.accepted_at || "") + r.rev_need + r.rev; if (E?.key !== key) E = { key, rev: null, q: {}, open: false, b: base(r) }; return E; };
const stepOf = (v, sl) => (sl ? 1 : v >= 20 ? 5 : v >= 5 ? 1 : v >= 1 ? 0.5 : 0.1);
const bump = (v, floor, sl, up) => { const s = stepOf(floor, sl), k = up ? Math.floor(v / s + 1e-6) * s + s : Math.ceil(v / s - 1e-6) * s - s; return Math.max(floor, Math.round(k * 100) / 100); };
const why = (it) => (it.sl || num(it.p) === null ? "" : `Bạn đang ${pct(it.p)}. `) + (it.dry ? `Chưa ra số ${it.dry} ngày${it.g === "trong" ? ", hôm nay cần có số" : ""}. ` : "") + (it.g === "trong" ? "" : it.g === "moc" ? "Môn siêu thị cần đạt trước thứ 2" : it.g === "giu" ? "Bán hôm nay để giữ nhịp 100%" : it.g === "keo" ? "Sắp đủ nhịp 100%" : "Cần đẩy mạnh");
const VD = { dat: ["ok", "Đạt cam kết"], gan: ["warn", "Đạt một phần"], chua: ["bad", "Chưa đạt"] };
// 1 dòng kết quả đã chấm: "10,4 / 43,6 tr, OPPO 0/1,4 tr"
const resultTxt = (r) => [`Doanh thu ${val(Math.max(0, r.got_rev), false)} / ${val(r.rev ?? r.rev_need)}`, ...(r.got_items || []).map((x) => `${x.n} ${x.got === null ? "chưa có số" : `${val(x.got, x.sl)} / ${val(x.q, x.sl)}`}`)].join(", ");
const lastGraded = (rows) => (rows || []).find((r) => r.d < vnToday() && r.verdict) || null;
function prevHtml(rows) {
  const p = lastGraded(rows); if (!p) return "";
  const l = rows.filter((r) => r.verdict), ok = l.filter((r) => r.verdict === "dat").length;
  return `<div class="dc-prev"><span class="hn-st ${VD[p.verdict][0]}">${dm(p.d)}: ${VD[p.verdict][1]}</span><small>${esc(resultTxt(p))}${l.length > 1 ? `. 7 ngày qua đạt ${ok}/${l.length} ngày` : ""}</small></div>`;
}
export function commitHtml(rows) {
  const r = (rows || []).find((x) => x.d === vnToday()), prev = prevHtml(rows);
  if (!r) return prev ? `<section class="hn-card"><div class="hn-h"><h2>Cam kết gần nhất</h2></div>${prev}</section>` : "";
  const e = edit(r), done = !!r.accepted_at, open = !done || e.open, b = e.b, rev = e.rev ?? b.rev;
  const up = rev > b.rev || b.items.some((it) => (e.q[it.n] ?? it.q) > it.q);
  const row = (key, name, sub, v, floor, sl) => `<div class="hn-row"><div class="hn-t"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>${open
    ? `<div class="dc-step"><button type="button" data-dc="-" data-k="${esc(key)}" aria-label="Giảm ${esc(name)}" ${v <= floor ? "disabled" : ""}>−</button><b>${val(v, sl)}</b><button type="button" data-dc="+" data-k="${esc(key)}" aria-label="Tăng ${esc(name)}">+</button></div>`
    : `<div class="hn-n"><b>${val(v, sl)}</b></div>`}</div>`;
  return `<section class="hn-card dc"><div class="hn-h"><h2>Cam kết hôm nay</h2>${done ? `<span class="hn-st ok">Đã nhận ${hm(r.accepted_at)}</span>` : ""}</div>
    ${dueHtml(r, rows.state)}${prev}
    ${row("", "Doanh thu", weekUp(r) ? `Phần chia để siêu thị kịp MỤC TIÊU sáng thứ 2, tính tới hết ${dm(r.wk.end)}` : `Đủ để về ${pct(r.goal_pct)} target`, rev, b.rev, false)}
    ${b.items.map((it) => row(it.n, it.n, why(it), e.q[it.n] ?? Number(it.q), Number(it.q), it.sl)).join("")}
    ${open ? `<button type="button" class="btn primary block dc-go" data-dc="save" ${done && !up ? "disabled" : ""}>${done ? "Lưu mức mới" : up ? "Nhận mức cao hơn" : "Nhận cam kết"}</button>` : ""}
    <div class="hn-foot"><p class="hn-note">${open ? "Làm được hơn thì bấm +. " : ""}Số BI sáng mai tự chấm.</p>${done && !e.open ? `<button type="button" class="hn-link" data-dc="more">Tăng thêm</button>` : ""}</div>${done && !e.open ? `<button type="button" class="btn block dc-go" data-dc="img">Ảnh cam kết gửi LINE</button>` : ""}</section>`;
}
// Bấm trong khối cam kết. rows = day_commits đang hiện · paint = vẽ lại · refresh = tải lại
export async function commitClick(btn, rows, paint, refresh) {
  const r = (rows || []).find((x) => x.d === vnToday()); if (!r) return;
  const e = edit(r), act = btn.dataset.dc, k = btn.dataset.k;
  if (act === "img") return openCommitImage(r);
  if (act === "more") { e.open = true; return paint(); }
  if (act === "+" || act === "-") {
    if (!k) e.rev = bump(e.rev ?? e.b.rev, e.b.rev, false, act === "+");
    else { const it = e.b.items.find((x) => x.n === k); if (it) e.q[k] = bump(e.q[k] ?? Number(it.q), Number(it.q), it.sl, act === "+"); }
    return paint();
  }
  if (S.me.viewAs) return toast("Đang xem thử, không gửi cam kết thay nhân viên", 3500);
  btn.disabled = true;
  try {
    const x = await rpc("day_commit_save", { p_rev: e.rev ?? e.b.rev, p_items: e.b.items.map((it) => ({ n: it.n, q: e.q[it.n] ?? Number(it.q) })) });
    const first = !r.accepted_at, l = x.late;
    toast((x.message || "Đã nhận cam kết") + (l ? `. Nhận trễ lần ${l.n} trong tháng${l.lock_week ? ", khoá đăng ký bận / OFF tuần tiếp theo" : l.star ? `, trừ ${l.star} sao` : ", lần sau sẽ bị trừ sao"}` : ""), l ? 7000 : 3000); E = null;
    await refresh(); if (first) await afterTake(r);
  } catch (err) { toast(errMsg(err), 5000); btn.disabled = false; }
}

async function afterTake(r) {   // nhận xong → ảnh gửi LINE
  const { data } = await sb.from("day_commits").select("*").eq("staff_id", r.staff_id).eq("d", r.d).maybeSingle();
  if (data?.accepted_at) await openCommitImage(data);
}
// D131: chưa nhận cam kết hôm nay thì mở hộp nhận trước, rồi mới nộp việc / gửi báo cáo. Trả true = được làm tiếp
let passed = "";
export async function commitGate() {
  const me = S.me?.staff_id, key = me + vnToday(); if (!me || isManager() || S.me.viewAs || passed === key) return true;
  let rows; try { rows = await loadMyDays(me); } catch { return true; }   // máy chủ vẫn chặn
  if (!rows.state?.wait) { if (rows.some((r) => r.d === vnToday() && r.accepted_at)) passed = key; return true; }
  let wait = null;
  const v = await modal(`<div class="hn dc-gate"><h3>Nhận cam kết hôm nay trước</h3><div id="dcGate"></div></div><div class="modal-actions"><button type="button" class="btn" data-v="cancel">Để sau</button><button type="button" data-v="ok" id="dcGateOk" hidden></button></div>`, { onOpen: (b) => {
    const box = b.querySelector("#dcGate"), paint = () => { box.innerHTML = commitHtml(rows); }; paint();
    box.onclick = (e) => { const x = e.target.closest("[data-dc]"); if (x) wait = commitClick(x, rows, paint, async () => { b.querySelector("#dcGateOk").click(); }); };
  } });
  if (v === "ok") { passed = key; await wait; }   // chờ xem / gửi xong ảnh cam kết rồi mới làm tiếp
  return v === "ok";
}

// ---------- Quản lý theo dõi ----------
export async function loadTeamDay() {
  const t = vnToday(), { data, error } = await sb.from("day_commits").select("*").gte("d", addDays(t, -7)).order("d", { ascending: false });
  if (error) throw error;
  const on = new Set(visibleStaff().map((s) => String(s.id))), l = (data || []).filter((r) => on.has(String(r.staff_id))), today = l.filter((r) => r.d === t);
  return { all: l, today, yes: today.filter((r) => r.accepted_at), wait: today.filter((r) => !r.accepted_at) };
}
export const teamLine = (x) => (x?.today.length ? `<div class="dc-team"><span>Cam kết hôm nay: <b>${x.yes.length}/${x.today.length}</b> bạn đã nhận</span><button type="button" class="hn-link" data-page="commit">Xem cam kết</button></div>` : "");
export async function teamCard(el) {
  if (!el) return;
  let x; try { x = await loadTeamDay(); } catch (e) { el.innerHTML = `<div class="hn"><section class="hn-card"><p class="hn-none">Chưa xem được cam kết hôm nay: ${esc(errMsg(e))}</p></section></div>`; return; }
  const nm = (id) => shortName(staffById(id)?.name || id), txt = (l) => (l || []).map((i) => `${i.n} ${val(i.q, i.sl)}`).join(", ");
  const row = (r) => { const p = lastGraded(x.all.filter((y) => y.staff_id === r.staff_id)), ok = !!r.accepted_at, up = ok && Number(r.rev) > Number(r.rev_need) + 0.05;
    return `<div class="hn-row"><div class="hn-t"><b>${esc(nm(r.staff_id))}</b><small>${esc(txt(ok ? r.pick : r.items) || "không có môn")}</small>${r.late_at ? `<small class="dc-due bad">${lateTxt(r)}</small>` : ""}${r.rep ? `<small class="dc-last"><b>Cuối ngày: hoàn thành ${r.rep.pct}%.</b> ${esc(r.rep.acts)}</small>` : ""}${p ? `<small class="dc-last"><span class="hn-st ${VD[p.verdict][0]}">${dm(p.d)}</span> ${esc(resultTxt(p))}</small>` : ""}</div><div class="hn-n"><b>${val(ok ? r.rev : r.rev_need)}</b><small>${ok ? (up ? "tự tăng thêm" : "đã nhận") : "tool đề xuất"}</small></div></div>`; };
  el.innerHTML = `<div class="hn"><section class="hn-card"><div class="hn-h"><h2>Cam kết hôm nay</h2><span>${x.yes.length}/${x.today.length} bạn đã nhận</span></div>
    ${x.today.length ? `${x.wait.length ? `<h4>Chưa nhận</h4>${x.wait.map(row).join("")}` : ""}${x.yes.length ? `<h4>Đã nhận</h4>${x.yes.map(row).join("")}` : ""}
    ${x.wait.length ? `<button type="button" class="btn block dc-go" data-dcnudge>Nhắc ${x.wait.length} bạn chưa nhận</button>` : ""}
    <p class="hn-note">Tool tự đề xuất mỗi sáng theo mức min và chấm bằng số BI hôm sau. Bạn nào đã vượt nhịp min thì cộng 5%.</p>` : `<p class="hn-none">Chưa có đề xuất hôm nay. Úp thẻ nhân viên trên BI, khoảng 5 phút sau khi đọc xong là có.</p>`}</section></div>`;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-dcnudge]"); if (!b) return; b.disabled = true;
    try { const r = await callFn("push", { mode: "send", ids: x.wait.map((w) => w.staff_id), title: "Nhận cam kết hôm nay", body: "Quản lý nhắc: mở tool, xem số cần bán hôm nay và bấm Nhận cam kết.", tag: "ql-daycommit" }); toast(r.message, 4000); }
    catch (err) { toast(errMsg(err), 4500); b.disabled = false; }
  };
}
// Lịch sử 7 ngày của chính mình (tab Cam kết của NV)
export async function myHistory(el) {
  if (!el || !S.me?.staff_id) return;
  const rows = (await loadMyDays(S.me.staff_id).catch(() => [])).filter((r) => r.accepted_at || r.verdict);
  el.innerHTML = rows.length ? `<div class="hn"><section class="hn-card"><div class="hn-h"><h2>Cam kết 7 ngày qua</h2></div>${rows.map((r) => { const v = r.verdict ? VD[r.verdict] : ["", r.d === vnToday() ? "Đang chạy" : "Chờ số BI"];
    return `<div class="hn-row"><div class="hn-t"><b>${dm(r.d)}</b><small>${esc(r.verdict ? resultTxt(r) : [`Doanh thu ${val(r.rev)}`, ...(r.pick || []).map((i) => `${i.n} ${val(i.q, i.sl)}`)].join(", "))}</small>${r.late_at ? `<small class="dc-due bad">${lateTxt(r)}</small>` : ""}${r.rep ? `<small class="dc-last">Tự báo cáo ${r.rep.pct}%: ${esc(r.rep.acts)}</small>` : ""}</div><span class="hn-st ${v[0]}">${v[1]}</span></div>`; }).join("")}</section></div>` : "";
}
