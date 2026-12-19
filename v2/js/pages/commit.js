// D41 🎯 Vòng cam kết T2 – T5 (29/11/2026, chủ quản chốt)
//   QL: chọn MÔN TRỌNG TÂM của tháng (PUSH_FOCUS) → xem % từng NV từ ảnh BI thẻ NV so với tiến độ chuẩn → tick NV → 🚀 Mở vòng
//       (mỗi NV × môn trọng tâm đang yếu = 1 cam kết) · 📋 Theo dõi: ai đã cam kết, hành động, báo cáo, Đạt / Chưa đạt
//   NV: cam kết trước 9:00 — % sẽ đạt tới kỳ sau + số cam kết + hành động TỰ ĐƯA RA (đi học / tăng ca / video có link / RS / khác)
//       có hạn → tool tạo thẻ việc · kỳ sau báo cáo kết quả từng môn.
import { $, $$, esc, toast, vnToday, addDays, dm, dow, shortName, cardProgs, modal, confirmBox } from "../ui.js";
import { sb, S, rpc, callFn, setting, loadSettings, isManager, visibleStaff, errMsg, staffById } from "../store.js";
import { trackHtml, needInfo, waiting } from "../commit-card.js";
import { goalOf, goalCfg } from "../goal.js";   // D75
import { dayTab } from "../commit-day.js";   // D77
import { teamCard, myHistory } from "../day-commit.js";   // D126
import { loadBi } from "../bi.js";
import { sameProg } from "../prog-match.js";
import { tableHtml, bindTable } from "../commit-table.js";   // 11/12: bảng gọn để chụp gửi LINE

const ACT = [["hoc", "📚 Đi học", "Học bài môn này trên app (tên bài)"], ["tangca", "⏰ Tăng ca", "VD: 18h–21h tối T3"], ["video", "🎬 Quay video", "VD: video review máy giặt, đăng TikTok"], ["rs", "🏃 Chạy RS", "VD: RS khu chợ Hoà Khánh sáng T4"], ["khac", "✍️ Khác", "Hành động khác"]];
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const daysIn = (d) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
const prog = (d) => Math.min(100, Math.round((Number(d.slice(8, 10)) / daysIn(d)) * 100));
const nextOf = (d) => { const w = new Date(d + "T00:00:00Z").getUTCDay(); return addDays(d, w === 1 ? 3 : w === 4 ? 4 : 3); };
const roundDay = () => { const t = vnToday(), w = new Date(t + "T00:00:00Z").getUTCDay(); return w === 1 || w === 4 ? t : addDays(t, w === 0 ? 1 : w < 4 ? 4 - w : 8 - w); };
const localDT = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 16);
const toISO = (v) => new Date(v + ":00+07:00").toISOString();
const hm = (iso) => localDT(iso).slice(11, 16), dmIso = (iso) => dm(localDT(iso).slice(0, 10));
// 30/11/2026 môn trọng tâm RIÊNG từng siêu thị: PUSH_FOCUS { "YYYY-MM": { TGD: [môn], AAR: [môn] } } (dạng cũ [môn] = chung cả 2 siêu thị)
const CHN = { TGD: "TGDĐ", AAR: "Topzone" };
const stores = () => { const m = setting("BI_STORES", {}) || {}, l = Object.entries(m).map(([code, ch]) => ({ code, ch: String(ch) })).filter((x) => CHN[x.ch]); return l.length ? l : [{ code: "", ch: "TGD" }, { code: "", ch: "AAR" }]; };
const chOf = (s, card) => (card?.channel && CHN[card.channel] ? card.channel : /topzone|aar/i.test(s?.dept || "") ? "AAR" : "TGD");
const focusOf = (fm, ch) => (Array.isArray(fm) ? fm : (fm && typeof fm === "object" ? fm[ch] : null)) || [];
const monthNo = (d) => Number(d.slice(5, 7));
const crossNote = (from, next) => from.slice(0, 7) === next.slice(0, 7) ? "" : `<p class="small" style="margin:4px 0">📆 Vòng vắt sang tháng mới: môn yếu xét theo số tháng ${monthNo(from)}, còn <b>% đang có (tính lại từ 0), % cam kết và kết quả là của tháng ${monthNo(next)}</b>.</p>`;
// 10/12/2026 (chủ quản): TỰ BỎ khỏi danh sách trọng tâm mỗi siêu thị — top 2 môn DỰ KIẾN cao nhất + môn LŨY KẾ hiện tại > 90%
// (số BI thi đua siêu thị tháng này). Môn QL đã chọn vẫn lưu trong PUSH_FOCUS, chỉ tạm bỏ khi còn thoả điều kiện; vòng đang chạy không bị đụng.
let SKIP = null;
async function focusSkip(fmonth) {
  const today = vnToday(), out = { TGD: [], AAR: [], through: {} };
  if (fmonth !== today.slice(0, 7)) return out;   // chọn môn cho tháng sau: chưa có số tháng đó
  if (SKIP && SKIP.key === today && Date.now() - SKIP.at < 120e3) return SKIP.val;
  let bi = null; try { bi = await loadBi(today, 35); } catch { return out; }
  for (const ch of Object.keys(CHN)) {
    const rows = (bi?.contestRows || []).filter((r) => r.branch === ch && Number(r.target) > 0);
    const top = [...rows].sort((a, b) => (Number(b.forecast) || 0) - (Number(a.forecast) || 0)).slice(0, 2);
    for (const r of rows) {
      const t = top.indexOf(r), why = [t >= 0 ? `top ${t + 1} dự kiến ${Math.round(r.forecast)}%` : "", Number(r.rate_month) > 90 ? `lũy kế ${Math.round(r.rate_month)}%` : ""].filter(Boolean).join(" · ");
      if (why) out[ch].push({ name: r.name, why });
    }
    out.through[ch] = bi?.contest?.[ch]?.data_through || null;
  }
  SKIP = { key: today, at: Date.now(), val: out };
  return out;
}
const skipOf = (EX, ch, n) => (EX?.[ch] || []).find((x) => sameProg(x.name, n)) || null;
const roundOpen = async () => { const { data } = await sb.from("commit_rounds").select("id").gte("report_at", new Date().toISOString()).limit(1); return !!data?.length; };
let tab = "day", Q = { date: null, sel: null, ch: null, dl: null, rp: null }, VIEW = null;

export async function render(view) {
  VIEW = view;
  // D126: cam kết hằng ngày (tool đề xuất, BI tự chấm) đứng trước; vòng T2 / T5 kiểu cũ gập lại, tự mở khi còn vòng đang chạy
  view.innerHTML = `<div class="page-h"><div><h1>Cam kết</h1><p>${isManager() ? "Mỗi sáng tool đề xuất số và môn cho từng bạn, BI hôm sau tự chấm" : "Số bạn nhận mỗi ngày và kết quả BI chấm"}</p></div></div><div id="cmToday"></div>
    <details class="hn-det" id="cmOld"><summary>Vòng cam kết thứ 2, thứ 5 (kiểu cũ)</summary><div id="cmBody"><div class="empty">Đang tải…</div></div></details>`;
  roundOpen().then((on) => { const d = $("#cmOld"); if (d && on) d.open = true; }).catch(() => {});
  if (!isManager()) { myHistory($("#cmToday")); return mine($("#cmBody")); }
  teamCard($("#cmToday"));
  const draw = async () => {
    const b = $("#cmBody"); if (!b) return;
    b.innerHTML = `<div id="cmReq"></div><div class="seg" style="margin-bottom:10px"><button type="button" data-tab="day" class="${tab === "day" ? "on" : ""}">📅 Theo ngày</button><button type="button" data-tab="open" class="${tab === "open" ? "on" : ""}">🚀 Mở vòng</button><button type="button" data-tab="track" class="${tab === "track" ? "on" : ""}">📋 Theo dõi</button>${S.me?.staff_id ? `<button type="button" data-tab="mine" class="${tab === "mine" ? "on" : ""}">🙋 Của tôi</button>` : ""}</div><div id="cmTab"></div>`;
    b.querySelector(".seg").onclick = (e) => { const t = e.target.closest("[data-tab]"); if (t) { tab = t.dataset.tab; draw(); } };
    reqPanel($("#cmReq"), draw);
    if (tab === "day") await dayTab($("#cmTab")); else if (tab === "open") await openTab($("#cmTab")); else if (tab === "track") await trackTab($("#cmTab")); else await mine($("#cmTab"));
  };
  await draw();
}

// D68: dòng cam kết có môn KHÔNG còn trong môn trọng tâm của siêu thị NV (QL đổi môn sau khi đã mở vòng). Siêu thị chưa chọn môn nào thì không xét.
async function staleRows(rd, rows) {
  if (!rows?.length) return [];
  const { data: cards } = await sb.from("bi_files").select("staff_id,channel,data_through").eq("kind", "staff_card").eq("status", "ok").eq("month", rd.round_date.slice(0, 7)).in("staff_id", [...new Set(rows.map((r) => r.staff_id))]).order("data_through", { ascending: false }).limit(300);
  const card = new Map(); for (const c of cards || []) if (!card.has(c.staff_id)) card.set(c.staff_id, c);
  const fm = (setting("PUSH_FOCUS", {}) || {})[rd.next_date.slice(0, 7)];   // D78: môn trọng tâm theo tháng chấm kết quả
  return rows.filter((r) => { const f = focusOf(fm, chOf(staffById(r.staff_id), card.get(r.staff_id))); return f.length && !f.some((x) => norm(x) === norm(r.item)); });
}
async function dropRows(roundId, list) { for (const r of list) await rpc("commit_delete", { p_round: roundId, p_staff: null, p_id: r.id }); }
// Vòng còn chạy (chưa tới ngày báo cáo) có môn ngoài trọng tâm → hỏi gỡ ngay khi QL đổi môn
async function askDropStale() {
  const { data: rounds } = await sb.from("commit_rounds").select("*").gte("report_at", new Date().toISOString());
  for (const rd of rounds || []) {
    const { data: rows } = await sb.from("commitments").select("id,staff_id,item,status").eq("round_id", rd.id);
    const st = await staleRows(rd, rows); if (!st.length) continue;
    const done = st.filter((r) => r.status === "committed" || r.status === "reported").length;
    if (await confirmBox(`Gỡ môn ngoài trọng tâm khỏi vòng ${dow(rd.round_date)} ${dm(rd.round_date)}?`, `<b>${st.length} dòng</b> (${esc([...new Set(st.map((r) => r.item))].join(", "))}) không còn là môn trọng tâm${done ? ` — trong đó <b class="neg">${done} dòng NV đã cam kết</b>` : ""}. Thẻ việc chưa xong được gỡ theo.`, "Gỡ khỏi vòng", true)) { try { await dropRows(rd.id, st); toast(`✅ Đã gỡ ${st.length} dòng`, 4000); } catch (x) { toast(errMsg(x), 5000); } }
  }
}

// ---------- D71: QL duyệt yêu cầu sửa cam kết đã khoá ----------
const actText = (a) => `${ACT.find(([k]) => k === a.type)?.[1] || "✍️"}${a.text ? " " + a.text : ""} · ${hm(a.due)} ${dmIso(a.due)}`;
async function reqPanel(el, redraw) {
  if (!el) return;
  const { data } = await sb.from("commitments").select("*").not("req", "is", null).is("achieved_at", null).eq("status", "committed").order("req_at");
  const rows = (data || []).filter((r) => staffById(r.staff_id));
  if (!rows.length) { el.innerHTML = ""; return; }
  const list = (l) => (l || []).map((a) => `<li>${esc(actText(a))}</li>`).join("");
  el.innerHTML = `<div class="card" style="margin-bottom:12px;border-left:5px solid var(--warn)"><div class="card-h"><h3>✋ ${rows.length} yêu cầu sửa cam kết chờ duyệt</h3></div>
    ${rows.map((r) => `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(staffById(r.staff_id)?.name || r.staff_id)}</b> · ${esc(r.item)}
      <div class="small">Lý do: <b>${esc(r.req.reason)}</b></div>
      <div class="small">Mục tiêu: ${r.target_pct ?? "?"}% → <b>${esc(r.req.target)}%</b>${r.req.qty || r.qty ? ` · ghi chú: ${esc(r.qty || "—")} → ${esc(r.req.qty || "—")}` : ""} · đang ${r.cur_pct ?? r.pct_now ?? "?"}%</div>
      <div class="small muted">Hành động cũ:</div><ul class="small muted" style="margin:0 0 0 18px">${list(r.actions)}</ul>
      <div class="small">Hành động mới:</div><ul class="small" style="margin:0 0 0 18px">${list(r.req.actions)}</ul>
      <div class="row" style="margin-top:6px"><button type="button" class="btn small primary" data-ok="${r.id}">✅ Duyệt</button><button type="button" class="btn small danger" data-no="${r.id}">✖ Từ chối</button></div></div>`).join("")}</div>`;
  el.onclick = async (e) => {
    const t = e.target.closest("[data-ok],[data-no]"); if (!t) return;
    const ok = !!t.dataset.ok; let note = "";
    if (!ok) { const v = await modal(`<h3>✖ Từ chối yêu cầu sửa</h3><form><div class="fields"><label>Lý do (NV sẽ thấy)<input name="note" placeholder="VD: giữ mục tiêu cũ, cố lên"></label></div></form><div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn danger" data-v="submit">Từ chối</button></div>`); if (!v) return; note = v.note.trim(); }
    t.disabled = true;
    try { const r = await rpc("commit_request_decide", { p_id: Number(t.dataset.ok || t.dataset.no), p_ok: ok, p_note: note }); toast("✅ " + r.message, 4000); redraw(); }
    catch (x) { toast(errMsg(x), 6000); t.disabled = false; }
  };
}

// ---------- QL: mở vòng ----------
async function openTab(el) {
  Q.date ||= roundDay();
  const hm0 = setting("COMMIT_DEADLINE_HM", "09:00"), dlHm = Q.dl || hm0, rpHm = Q.rp || hm0;   // D89: QL chọn giờ khi mở vòng
  const month = Q.date.slice(0, 7), next = nextOf(Q.date), fmonth = next.slice(0, 7);   // D78: vòng vắt tháng chọn môn, đặt mục tiêu và chấm theo THÁNG MỚI (tháng của ngày báo cáo)
  let { data: cards, error } = await sb.from("bi_files").select("staff_id,channel,data_through,data").eq("kind", "staff_card").eq("status", "ok").eq("month", month).not("staff_id", "is", null).order("data_through", { ascending: false }).limit(300);
  if (error) { el.innerHTML = `<div class="banner bad"><div>${esc(errMsg(error))}</div></div>`; return; }
  const latest = new Map(); for (const c of cards || []) if (!latest.has(c.staff_id)) latest.set(c.staff_id, c);
  const ST = stores(); Q.ch ||= ST[0].ch;
  const allStaff = visibleStaff().filter((s) => latest.has(s.id)), chS = (s) => chOf(s, latest.get(s.id));
  const staff = allStaff.filter((s) => chS(s) === Q.ch);   // NV siêu thị đang chọn
  const names = [...new Map(staff.map((s) => latest.get(s.id)).flatMap((c) => cardProgs(c.data).map((p) => p.name)).filter(Boolean).map((n) => [norm(n), n])).values()];
  const EX = await focusSkip(fmonth); if (!el.isConnected) return;
  const fx = setting("PUSH_FOCUS", {}) || {}, fm = fx[fmonth], shared = Array.isArray(fm) && fm.length;
  const effFocus = (ch) => focusOf(fm, ch).filter((n) => !skipOf(EX, ch, n)), focus = effFocus(Q.ch);   // môn trọng tâm sau khi tự bỏ
  const noCard = visibleStaff().filter((s) => !latest.has(s.id) && (s.dept === "TGDĐ" || s.dept === "Topzone") && chOf(s) === Q.ch);
  const through = [...latest.values()].map((c) => c.data_through).filter(Boolean).sort().pop();
  const expAt = (d, g) => Math.round((prog(d) * g) / 100), nextAt = (g) => expAt(next, g), G = goalCfg().pct, nextExp = nextAt(G), cross = next.slice(0, 7) !== month;   // D75: tiến độ cần để về mục tiêu siêu thị · D78: tính theo tháng của ngày báo cáo
  const pctOf = (c, item) => { const p = cardProgs(c.data).find((x) => norm(x.name) === norm(item)); return p && p.pct !== null && p.pct !== undefined ? Number(p.pct) : null; };
  const rowsFor = (s) => { const c = latest.get(s.id);
    return effFocus(chS(s)).map((it) => ({ it, pct: pctOf(c, it), exp: c.data_through ? expAt(c.data_through, goalOf(it)) : null, next: nextAt(goalOf(it)) })).map((x) => ({ ...x, weak: x.pct !== null && x.exp !== null && x.pct < x.exp })); };
  if (!Q.sel) Q.sel = new Set(allStaff.filter((s) => rowsFor(s).some((x) => x.weak)).map((s) => s.id));
  const selBy = ST.map((x) => `${CHN[x.ch]} ${allStaff.filter((s) => chS(s) === x.ch && Q.sel.has(s.id)).length}`).join(" · ");
  const old = through && vnToday() > addDays(through, 3);
  el.innerHTML = `<div class="seg" style="margin-bottom:10px">${ST.map((x) => `<button type="button" data-ch="${x.ch}" class="${x.ch === Q.ch ? "on" : ""}">🏬 ${CHN[x.ch]}${x.code ? " " + esc(x.code) : ""} <small>(${effFocus(x.ch).length} môn)</small></button>`).join("")}</div>
    <div class="card" style="margin-bottom:12px"><div class="card-h"><h3>⭐ Môn trọng tâm tháng ${esc(fmonth.slice(5))}/${esc(fmonth.slice(0, 4))} · ${CHN[Q.ch]}</h3><span class="small muted">Mỗi siêu thị chọn riêng · chỉ môn trọng tâm đang yếu mới vào cam kết</span></div>
      ${shared ? `<p class="small" style="margin:0 0 8px">ℹ️ ${fm.length} môn đang chọn chung cho cả 2 siêu thị — bấm bỏ / thêm môn ở đây là tách thành danh sách riêng cho từng siêu thị.</p>` : ""}
      ${names.length ? `<div class="chips">${names.map((n) => { const sk = skipOf(EX, Q.ch, n); return sk ? `<span class="chip" style="opacity:.55;text-decoration:line-through" title="Tự bỏ: ${esc(sk.why)}">${esc(n)}</span>` : `<button type="button" class="chip ${focus.some((x) => norm(x) === norm(n)) ? "on" : ""}" data-fc="${esc(n)}">${esc(n)}</button>`; }).join("")}</div>
        ${EX[Q.ch].length ? `<p class="small muted" style="margin:8px 0 0">🚫 Tự bỏ khỏi trọng tâm (top 2 dự kiến cao nhất + lũy kế &gt; 90%, số BI thi đua siêu thị${EX.through[Q.ch] ? ` tới ${dm(EX.through[Q.ch])}` : ""}): ${EX[Q.ch].map((x) => `<b>${esc(x.name)}</b> (${esc(x.why)})`).join(", ")}</p>` : ""}`
        : `<div class="banner warn"><div>Chưa có ảnh BI thẻ NV tháng này — úp ảnh BI (Siêu thị → Số liệu BI) để tool đọc % từng môn.</div></div>`}</div>
    <div class="card"><div class="card-h"><h3>🚀 Vòng cam kết</h3>
      <div class="row" style="gap:10px;flex-wrap:wrap"><label class="small">Ngày cam kết <input type="date" id="cmDate" value="${Q.date}"></label>
        <label class="small">⏰ Hạn cam kết <input type="time" id="cmDl" value="${esc(dlHm)}"></label>
        <label class="small">📨 Giờ báo cáo kết quả <input type="time" id="cmRp" value="${esc(rpHm)}"></label></div></div>
      <p class="small" style="margin:0 0 6px">NV cam kết trước <b>${esc(dlHm)} ${dow(Q.date)} ${dm(Q.date)}</b> · tool tự chấm kết quả theo BI <b>${dow(next)} ${dm(next)}</b> (NV không phải báo cáo) · tiến độ cần tới ${dm(next)}: <b>${nextExp}%</b>${G > 100 ? ` (theo mục tiêu siêu thị ${G}%)` : ""} · tổng hợp gửi QL ${esc(setting("COMMIT_SUMMARY_HM", "11:30"))}.</p>
      ${crossNote(Q.date, next)}
      ${through ? `<p class="small ${old ? "neg" : "muted"}" style="margin:0 0 8px">Ảnh BI mới nhất: số liệu tới ${dm(through)}${old ? " — cũ rồi, úp ảnh BI mới trước khi mở vòng" : ""}.</p>` : ""}
      ${!focus.length ? `<p class="small muted">Chọn môn trọng tâm ở trên trước.</p>` : `<div class="tbl-wrap"><table class="nosort"><thead><tr><th></th><th>NV</th>${focus.map((f) => `<th class="num">${esc(f)}</th>`).join("")}</tr></thead><tbody>
        ${staff.map((s) => { const rs = rowsFor(s), c = latest.get(s.id); return `<tr><td><input type="checkbox" data-cs="${esc(s.id)}" ${Q.sel.has(s.id) ? "checked" : ""}></td><td style="white-space:nowrap">${esc(shortName(s.name))}<div class="tiny muted">BI tới ${c.data_through ? dm(c.data_through) : "?"} · tiến độ cần ${c.data_through ? expAt(c.data_through, G) : "?"}%</div></td>
          ${rs.map((x) => `<td class="num" style="${x.weak ? "background:var(--bad-bg,#fde2e2);color:var(--bad,#b42318);font-weight:700" : ""}">${x.pct === null ? "—" : x.pct + "%"}${x.pct === 0 ? '<div class="tiny">chưa bán</div>' : ""}</td>`).join("")}</tr>`; }).join("")}
      </tbody></table></div>
      <p class="tiny muted">Ô đỏ = môn trọng tâm có % đạt thấp hơn tiến độ cần để về mục tiêu siêu thị → NV phải cam kết; môn chưa bán tính 0%. Tick NV cần push (tool tick sẵn NV có môn yếu).</p>
      ${noCard.length ? `<p class="small neg">⚠️ Chưa có thẻ BI tháng này nên chưa vào bảng: ${esc(noCard.map((s) => shortName(s.name)).join(", "))} — úp ảnh thẻ NV.</p>` : ""}
      <div class="row" style="margin-top:8px"><button class="btn primary" type="button" id="cmOpen">🚀 Mở vòng cam kết & báo NV</button><span class="small muted" id="cmMsg">Đang tick: ${esc(selBy)} — mở 1 lần cho cả 2 siêu thị, mỗi NV theo môn trọng tâm của siêu thị mình</span></div>`}</div>`;
  el.onclick = async (e) => {
    const cb = e.target.closest("[data-ch]"); if (cb) { Q.ch = cb.dataset.ch; return openTab(el); }
    const fc = e.target.closest("[data-fc]");
    if (fc) {
      const all = setting("PUSH_FOCUS", {}) || {}, old = all[fmonth];
      const obj = Array.isArray(old) ? Object.fromEntries(ST.map((x) => [x.ch, [...old]])) : { ...(old && typeof old === "object" ? old : {}) };   // dạng chung cũ → tách riêng từng siêu thị
      const cur = new Set(obj[Q.ch] || []), n = fc.dataset.fc;
      [...cur].some((x) => norm(x) === norm(n)) ? [...cur].filter((x) => norm(x) === norm(n)).forEach((x) => cur.delete(x)) : cur.add(n);
      obj[Q.ch] = [...cur];
      const value = { ...all, [fmonth]: obj };
      const { error: er } = await sb.from("settings").upsert({ key: "PUSH_FOCUS", value, updated_by: S.me.email, updated_at: new Date().toISOString() });
      if (er) return toast(errMsg(er), 4000);
      await loadSettings(); Q.sel = null; await openTab(el); return askDropStale();
    }
    if (e.target.closest("#cmOpen")) {
      const rows = [];
      for (const s of allStaff) if (Q.sel.has(s.id)) for (const x of rowsFor(s)) if (x.weak) rows.push({ staff_id: s.id, item: x.it, pct_now: cross ? 0 : x.pct, pct_expected: cross ? 0 : x.exp, pct_next_expected: x.next, data_through: latest.get(s.id).data_through });
      if (!rows.length) return toast("NV đã chọn không có môn trọng tâm nào yếu");
      const b = e.target.closest("#cmOpen"), dl0 = toISO(`${Q.date}T${dlHm}`), past = Date.now() > Date.parse(dl0), dlISO = past ? new Date(Date.now() + 2 * 3600e3).toISOString() : dl0, rpISO = toISO(`${next}T${rpHm}`);   // D66 · D89: hạn đã qua → bấm lúc nào + 2 tiếng
      if (Date.parse(rpISO) <= Date.parse(dlISO)) return toast("Giờ báo cáo phải sau hạn cam kết", 4000);
      if (!(await confirmBox(`Mở vòng cam kết ${dow(Q.date)} ${dm(Q.date)}?`, `<b>${new Set(rows.map((r) => r.staff_id)).size} NV · ${rows.length} môn</b> · NV cam kết trước <b>${past ? `${hm(dlISO)} ${dmIso(dlISO)}` : `${esc(dlHm)} ${dm(Q.date)}`}</b> · báo cáo kết quả ${esc(rpHm)} ${dm(next)}. Tool sẽ báo NV ngay.${past ? `<br><b class="neg">⚠️ Hạn ${esc(dlHm)} ${dm(Q.date)} đã qua — tool tự dời hạn thành lúc bạn bấm + 2 tiếng để NV kịp nhập cam kết.</b>` : ""}`, "Mở vòng & báo NV", past))) return;
      b.disabled = true;
      try { const r = await rpc("commit_round_open", { p_date: Q.date, p_rows: rows, p_items: [...new Set(ST.flatMap((x) => effFocus(x.ch)))], p_deadline: dlISO, p_report: rpISO });
        const { data: all } = await sb.from("commitments").select("id,staff_id,item,status").eq("round_id", r.id);   // D68
        await dropRows(r.id, (await staleRows({ round_date: Q.date, next_date: next }, all)).filter((x) => x.status === "pending" || x.status === "none"));
        const p = await callFn("advisor", { mode: "commit_push", round: r.id }).catch(() => null);
        toast(`${r.message}${p ? ` · 🔔 đã báo ${p.pushed ?? 0}/${p.staff} NV` : ""}`, 5000); tab = "track"; render(VIEW); }
      catch (x) { toast(errMsg(x), 5000); b.disabled = false; }
    }
  };
  el.onchange = (e) => {
    if (e.target.id === "cmDate") { Q.date = e.target.value || roundDay(); Q.sel = null; return openTab(el); }
    if (e.target.id === "cmDl" || e.target.id === "cmRp") { Q[e.target.id === "cmDl" ? "dl" : "rp"] = e.target.value || null; return openTab(el); }
    const cs = e.target.closest("[data-cs]"); if (cs) cs.checked ? Q.sel.add(cs.dataset.cs) : Q.sel.delete(cs.dataset.cs);
  };
}

// ---------- QL: theo dõi ----------
async function trackTab(el) {
  const { data: rounds } = await sb.from("commit_rounds").select("*").order("round_date", { ascending: false }).limit(10);
  if (!rounds?.length) { el.onclick = el.onchange = null; el.innerHTML = `<p class="small muted">Chưa có vòng cam kết nào. Mở vòng ở tab 🚀.</p>`; return; }
  Q.round ||= rounds[0].id;
  const rd = rounds.find((r) => r.id === Q.round) || rounds[0];
  const { data: rows } = await sb.from("commitments").select("*").eq("round_id", rd.id).order("staff_id").order("item");
  const jobIds = [...new Set((rows || []).flatMap((r) => r.job_ids || []))];
  const { data: jobs } = jobIds.length ? await sb.from("jobs").select("id,title,status,due_at,late_min,links").in("id", jobIds) : { data: [] };
  const by = new Map(); for (const r of rows || []) by.set(r.staff_id, [...(by.get(r.staff_id) || []), r]);
  const ST = { pending: "⏳ chưa cam kết", none: "❌ không cam kết", committed: "✅ đã cam kết", reported: "📨 đã báo cáo" };
  const done = (rows || []).filter((r) => r.status === "committed" || r.status === "reported").length, won = (rows || []).filter((r) => r.achieved_at).length;   // D70
  const stale = await staleRows(rd, rows), isStale = new Set(stale.map((r) => r.id));   // D68
  // D92: thống kê đơn giản theo NV — môn cam kết / về số / chưa về · hành động đã làm (gì) / còn thiếu
  const sumOf = (l) => {
    const cm = l.filter((r) => r.status === "committed" || r.status === "reported"), won = cm.filter((r) => r.achieved_at).length;
    const ids = new Set(l.flatMap((r) => r.job_ids || [])), acts = (jobs || []).filter((j) => ids.has(j.id) && !/^🎯 Báo cáo/.test(j.title));
    const nm = (j) => esc(j.title.replace(/ · .*?: /, ": ").replace(/ · [^:]*$/, "")), dn = acts.filter((j) => j.status === "done"), lack = acts.filter((j) => j.status !== "done");
    return `<div class="small" style="margin:6px 0;padding:6px 8px;background:var(--soft,#f4f6fa);border-radius:8px">🎯 Cam kết <b>${cm.length}</b>/${l.length} môn · ✅ về số <b class="pos">${won}</b> · ⏳ chưa về <b class="${cm.length - won ? "neg" : ""}">${cm.length - won}</b>
      <br>⚡ Hành động đã làm <b>${dn.length}</b>/${acts.length}${dn.length ? `: ${dn.slice(0, 4).map(nm).join(" · ")}${dn.length > 4 ? "…" : ""}` : ""}
      ${lack.length ? `<br><span class="neg">Thiếu ${lack.length}: ${lack.slice(0, 4).map((j) => `${nm(j)} (${j.status === "missed" ? "bỏ lỡ" : Date.parse(j.due_at) < Date.now() ? "quá hạn" : "chưa làm"})`).join(" · ")}${lack.length > 4 ? "…" : ""}</span>` : acts.length ? ` <span class="pos">· đủ</span>` : ""}</div>`;
  };
  const rowOf = (r, nm) => { const js = (jobs || []).filter((j) => (r.job_ids || []).includes(j.id) && !/^🎯 Báo cáo/.test(j.title));
        return `<div style="border-top:1px solid var(--line);padding:6px 0;margin-top:6px"><div class="row" style="justify-content:space-between"><span>${nm ? `<b>${esc(staffById(r.staff_id)?.name || r.staff_id)}</b> · ` : ""}<b>${esc(r.item)}</b>${isStale.has(r.id) ? ' <span class="small neg">(ngoài trọng tâm)</span>' : ""} · đang ${r.pct_now ?? "?"}% / tiến độ ${r.pct_expected ?? "?"}%</span><span class="small">${r.req && !r.achieved_at ? "↔ chờ duyệt sửa · " : ""}${r.achieved_at ? "🏆 hoàn tất" : ST[r.status]}${r.late ? " (trễ)" : ""}${r.verdict ? ` · ${r.verdict === "dat" ? "🏆 Đạt" : "⚠️ Chưa đạt"}${r.pct_new !== null ? ` (${r.pct_new}%)` : ""}` : ""} <button type="button" class="btn small ghost" data-edr="${r.id}" title="Sửa mục tiêu">✏️</button><button type="button" class="btn small ghost" data-delr="${r.id}" title="Xoá môn này">✕</button></span></div>
          ${r.status === "committed" || r.status === "reported" ? `<div class="small">Cam kết <b>${r.target_pct ?? "?"}%</b> tới ${dm(rd.next_date)}${r.qty ? ` · ${esc(r.qty)}` : ""}</div>
            <div class="small">${r.achieved_at ? `<b class="pos">🏆 BI đạt ${r.cur_pct ?? r.pct_new}%${r.cur_through ? ` (số tới hết ${dm(r.cur_through)})` : ""} — tool tự hoàn tất</b>` : (() => { const x = needInfo(r, rd); return `📈 Đang <b>${r.cur_pct ?? r.pct_now ?? "?"}%</b>${r.cur_through ? ` (tới hết ${dm(r.cur_through)})` : ""} · còn thiếu <b class="neg">${x.gapTxt}</b>`; })()}</div>
            <ul class="small" style="margin:2px 0 0 18px">${js.map((j) => `<li>${esc(j.title.replace(/ · .*?: /, ": "))} — hạn ${hm(j.due_at)} ${dmIso(j.due_at)} · ${j.status === "done" ? (j.late_min ? "⏰ xong trễ" : "✅ xong") : j.status === "missed" ? "❌ bỏ lỡ" : Date.parse(j.due_at) < Date.now() ? "⚠️ quá hạn" : "⏳ chưa làm"}${j.links?.length ? ` · <a href="${esc(j.links[0])}" target="_blank" rel="noopener">link</a>` : ""}</li>`).join("")}</ul>` : ""}
          ${r.status === "reported" ? `<div class="small" style="margin-top:4px"><button type="button" class="btn small" data-vrep="${r.id}">📨 Xem báo cáo</button> <span class="muted">${esc((r.report_text || "").slice(0, 60))}${(r.report_text || "").length > 60 ? "…" : ""}</span></div>` : ""}</div>`; };
  const grp = (r) => r.achieved_at ? 0 : r.status === "reported" ? 2 : 1, GT = ["🏆 Tự động hoàn tất", "⏳ Chưa làm", "📨 Đã làm — bấm xem báo cáo"];
  const mode = Q.sort || "tbl";
  const tbl = `<div class="row" style="margin-bottom:8px;gap:8px"><button class="btn primary" type="button" data-tblshare>📸 Ảnh gửi LINE</button><button class="btn" type="button" data-tblcopy>📋 Chép ảnh</button><span class="small muted">Gửi ảnh vào nhóm LINE → NV trả lời cam kết ngay trên LINE. 🟢 Hoàn thành · 🟡 Gần hoàn thành · 🔴 Còn xa.</span></div><div style="overflow-x:auto">${tableHtml(rows, rd, jobs, (sid) => staffById(sid)?.name || sid)}</div>`;
  const body = mode === "tbl" ? tbl : mode === "grp" ? GT.map((g, k) => { const l = (rows || []).filter((r) => grp(r) === k); return `<div class="card" style="margin-bottom:10px"><b>${g} · ${l.length}</b>${l.length ? l.map((r) => rowOf(r, true)).join("") : `<p class="small muted">Không có.</p>`}</div>`; }).join("") : [...by.entries()].map(([sid, l]) => `<div class="card" style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><b>${esc(staffById(sid)?.name || sid)}</b><button type="button" class="btn small ghost" data-dels="${esc(sid)}">🗑️ Xoá NV này</button></div>${sumOf(l)}${l.map((r) => rowOf(r, false)).join("")}</div>`).join("");
  el.innerHTML = `${stale.length ? `<div class="banner bad" style="margin-bottom:8px"><div>⚠️ <b>${stale.length} dòng</b> có môn không còn trong môn trọng tâm của siêu thị NV: ${esc([...new Set(stale.map((r) => r.item))].join(", "))}. <button class="btn small danger" type="button" id="cmStale">🧹 Gỡ ${stale.length} dòng này</button></div></div>` : ""}<div class="row" style="margin-bottom:8px"><select id="cmRound">${rounds.map((r) => `<option value="${r.id}" ${r.id === rd.id ? "selected" : ""}>${dow(r.round_date)} ${dm(r.round_date)} → ${dm(r.next_date)}</option>`).join("")}</select>
      <span class="small"><b>${done}/${rows?.length || 0}</b> môn đã cam kết · ${by.size} NV · 🏆 <b>${won}</b> hoàn tất</span><label class="small">Sắp theo <select id="cmSort" style="width:auto"><option value="tbl" ${mode === "tbl" ? "selected" : ""}>📊 Bảng gửi LINE</option><option value="nv" ${mode === "nv" ? "selected" : ""}>👤 Từng NV</option><option value="grp" ${mode === "grp" ? "selected" : ""}>📋 Tự động hoàn tất → Chưa làm → Đã làm</option></select></label><button class="btn small" type="button" id="cmPrev">📨 Xem bản gửi QL</button><button class="btn small" type="button" id="cmEdit">✏️ Sửa vòng</button><button class="btn small danger" type="button" id="cmDel">🗑️ Xoá vòng</button></div><div id="cmPrevBox"></div>
    ${body}`;
  if (mode === "tbl") bindTable(el, rd);
  el.onchange = (e) => { if (e.target.id === "cmRound") { Q.round = Number(e.target.value); trackTab(el); } else if (e.target.id === "cmSort") { Q.sort = e.target.value; trackTab(el); } };
  // D66: QL xoá / sửa vòng tạo nhầm
  const run = async (fn, args) => { try { const r = await rpc(fn, args); toast("✅ " + r.message, 4000); if (r.round_deleted) Q.round = null; Q.sel = null; await trackTab(el); } catch (x) { toast(errMsg(x), 5000); } };
  const del = async (title, text, args) => { if (await confirmBox(title, text + " Thẻ việc chưa xong của phần này được gỡ theo; việc đã làm xong giữ nguyên.", "Xoá", true)) await run("commit_delete", { p_round: rd.id, ...args }); };
  el.onclick = async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.id === "cmStale") {
      const n = stale.filter((r) => r.status === "committed" || r.status === "reported").length;
      if (await confirmBox("Gỡ môn ngoài trọng tâm?", `<b>${stale.length} dòng</b> sẽ bị xoá${n ? `, trong đó <b class="neg">${n} dòng NV đã cam kết</b>` : ""}. Thẻ việc chưa xong được gỡ theo.`, "Gỡ", true)) { try { await dropRows(rd.id, stale); toast(`✅ Đã gỡ ${stale.length} dòng`, 4000); const { data: left } = await sb.from("commit_rounds").select("id").eq("id", rd.id); if (!left?.length) Q.round = null; } catch (x) { toast(errMsg(x), 5000); } Q.sel = null; await trackTab(el); }
      return;
    }
    if (t.dataset.vrep) {
      const r = (rows || []).find((x) => String(x.id) === t.dataset.vrep); if (!r) return;
      await modal(`<h3>📨 Báo cáo · ${esc(staffById(r.staff_id)?.name || r.staff_id)} · ${esc(r.item)}</h3><p class="small">Cam kết <b>${r.target_pct ?? "?"}%</b>${r.qty ? ` · ${esc(r.qty)}` : ""} · gửi ${r.reported_at ? `${hm(r.reported_at)} ${dmIso(r.reported_at)}` : ""}</p><p style="white-space:pre-wrap">${esc(r.report_text || "(không ghi nội dung)")}</p><p class="small">${r.pct_new !== null && r.pct_new !== undefined ? `% NV báo: <b>${r.pct_new}%</b> · ` : ""}${r.verdict ? (r.verdict === "dat" ? "🏆 Đạt" : "⚠️ Chưa đạt") : ""}</p><div class="modal-actions"><button class="btn primary" data-v="cancel">Đóng</button></div>`);
      return;
    }
    if (t.id === "cmDel") return del(`Xoá cả vòng ${dow(rd.round_date)} ${dm(rd.round_date)}?`, `<b>${by.size} NV · ${rows?.length || 0} môn</b> sẽ bị xoá.`, {});
    if (t.dataset.dels) { const l = by.get(t.dataset.dels) || []; return del("Xoá cam kết của NV này?", `<b>${esc(staffById(t.dataset.dels)?.name || t.dataset.dels)}</b> · ${l.length} môn.`, { p_staff: t.dataset.dels }); }
    if (t.dataset.delr) { const r = (rows || []).find((x) => String(x.id) === t.dataset.delr); if (!r) return; return del("Xoá môn cam kết?", `<b>${esc(staffById(r.staff_id)?.name || r.staff_id)}</b> · ${esc(r.item)}.`, { p_id: r.id }); }
    if (t.dataset.edr) {
      const r = (rows || []).find((x) => String(x.id) === t.dataset.edr); if (!r) return;
      const v = await modal(`<h3>✏️ Sửa mục tiêu · ${esc(r.item)}</h3><form><div class="fields"><label>Cam kết đạt (%)<input name="tg" type="number" min="0" max="1000" step="0.1" value="${esc(r.target_pct ?? "")}"></label><label>Cam kết số<input name="qty" value="${esc(r.qty || "")}"></label></div></form><div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
      if (v) await run("commit_target", { p_id: r.id, p_target: v.tg === "" ? null : Number(v.tg), p_qty: v.qty.trim() });
      return;
    }
    if (t.id === "cmEdit") {
      const v = await modal(`<h3>✏️ Sửa vòng cam kết</h3><form><div class="fields"><label>Ngày cam kết<input name="d" type="date" required value="${rd.round_date}"></label><label>Hạn cam kết<input name="dl" type="datetime-local" required value="${localDT(rd.deadline)}"></label><label>Giờ báo cáo kết quả<input name="rp" type="datetime-local" required value="${localDT(rd.report_at)}"></label></div></form><p class="small muted">Dời hạn sang sau → NV bị ghi “không cam kết” được mở lại.</p><div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
      if (v) await run("commit_round_edit", { p_round: rd.id, p_date: v.d, p_deadline: toISO(v.dl), p_report: toISO(v.rp) });
      return;
    }
    if (t.id !== "cmPrev") return;
    try { const r = await callFn("advisor", { mode: "commit_preview", round: rd.id }); $("#cmPrevBox").innerHTML = `<pre class="small" style="white-space:pre-wrap;background:var(--soft,#f4f6fa);padding:8px;border-radius:8px">${esc(r.text)}</pre>`; } catch (x) { toast(errMsg(x), 4000); }
  };
}

// ---------- NV: cam kết + báo cáo ----------
async function mine(el) {
  if (!S.me?.staff_id) { el.innerHTML = `<div class="empty">Tài khoản chưa gắn mã nhân viên.</div>`; return; }
  const { data: rounds0 } = await sb.from("commit_rounds").select("*").gte("round_date", addDays(vnToday(), -12)).order("round_date", { ascending: false });
  // D89: môn đã cam kết mà chưa báo cáo / chưa đạt thì còn hiện (kể cả vòng cũ) cho tới khi NV báo cáo hoặc QL miễn
  const { data: openOld } = await sb.from("commitments").select("round_id").eq("staff_id", S.me.staff_id).eq("status", "committed").is("achieved_at", null);
  const have = new Set((rounds0 || []).map((r) => r.id)), more = [...new Set((openOld || []).map((x) => x.round_id))].filter((id) => !have.has(id));
  const { data: rounds1 } = more.length ? await sb.from("commit_rounds").select("*").in("id", more) : { data: [] };
  const rounds = [...(rounds0 || []), ...(rounds1 || [])].sort((a, b) => b.round_date.localeCompare(a.round_date));
  const ids = rounds.map((r) => r.id);
  const { data: rows } = ids.length ? await sb.from("commitments").select("*").eq("staff_id", S.me.staff_id).in("round_id", ids).order("item") : { data: [] };
  if (!rows?.length) { el.innerHTML = `<div class="card"><p class="small">✅ Hiện chưa có môn nào cần cam kết. Quản lý mở vòng cam kết vào thứ 2 và thứ 5 (môn trọng tâm đang thấp hơn tiến độ).</p></div>`; return; }
  const now = Date.now();
  el.innerHTML = (rounds || []).filter((rd) => rows.some((r) => r.round_id === rd.id)).map((rd) => {
    const my = rows.filter((r) => r.round_id === rd.id), canCommit = now < Date.parse(rd.report_at), canReport = now >= Date.parse(rd.report_at) - 3 * 3600e3;
    return `<div class="card" style="margin-bottom:12px"><div class="card-h"><h3>🎯 Vòng ${dow(rd.round_date)} ${dm(rd.round_date)} → ${dm(rd.next_date)}</h3>
        <span class="small ${now > Date.parse(rd.deadline) ? "neg" : "muted"}">Cam kết trước ${hm(rd.deadline)} ${dmIso(rd.deadline)} · báo cáo ${hm(rd.report_at)} ${dmIso(rd.report_at)}</span></div>
      ${crossNote(rd.round_date, rd.next_date)}
      ${my.map((r) => `<div class="cm-item" data-cm="${r.id}" style="border-top:1px solid var(--line);padding:8px 0">
        ${waiting(r) ? `<div class="row" style="justify-content:space-between"><b>${esc(r.item)}</b><span class="small">đang <b class="neg">${r.cur_pct ?? r.pct_now ?? "?"}%</b> · tiến độ ${r.pct_expected ?? "?"}%</span></div>` : trackHtml({ ...r, req: null }, rd)}
        ${r.verdict && !r.achieved_at ? `<p class="small" style="margin:4px 0 0">${r.verdict === "dat" ? "🏆 Đạt" : "⚠️ Chưa đạt"}</p>` : ""}
        ${r.achieved_at ? `<p class="small pos" style="margin:4px 0 0">Số BI đã đạt mức cam kết: các thẻ việc của môn này đã tự đóng, không cần báo cáo.</p>`
          : r.status === "reported" ? `<p class="small" style="margin:4px 0 0">📨 Đã báo cáo: ${esc(r.report_text)}</p>`
          : canReport && (r.status === "committed" || r.status === "none") ? reportForm(r, rd)
          : !canCommit ? `<p class="small neg">Hết hạn cam kết.</p>`
          : r.status === "committed" ? editBox(r, rd) : commitForm(r, rd)}</div>`).join("")}</div>`;
  }).join("");
  el.oninput = (e) => {   // gõ mức cam kết → hiện ngay còn phải bán bao nhiêu
    const t = e.target.closest("[data-tg]"); if (!t) return;
    const box = t.closest("[data-cm]"), r = rows.find((x) => String(x.id) === box.dataset.cm), rd = rounds.find((x) => x.id === r.round_id);
    box.querySelector("[data-hint]").innerHTML = hintOf({ ...r, target_pct: t.value }, rd);
  };
  el.onclick = async (e) => {
    const box = e.target.closest("[data-cm]"); if (!box) return;
    const id = Number(box.dataset.cm);
    const add = e.target.closest("[data-addact]");
    if (add) { const l = box.querySelector(".cm-acts"); l.insertAdjacentHTML("beforeend", actRow({ type: add.dataset.addact }, l.dataset.max)); l.lastElementChild.querySelector("[data-t]").focus(); return; }
    if (e.target.closest("[data-delact]")) { e.target.closest(".cm-act").remove(); return; }
    if (e.target.closest("[data-save],[data-req]")) {
      const acts = [...box.querySelectorAll(".cm-act")].map((a) => ({ type: a.querySelector("select").value, text: a.querySelector("[data-t]").value.trim(), due: a.querySelector("[data-d]").value }));
      const tg = box.querySelector("[data-tg]"), end = box.querySelector(".cm-acts").dataset.max;
      if (!(Number(tg.value) > Number(tg.dataset.cur))) return toast(`Mức cam kết phải cao hơn số đang có (${tg.dataset.cur}%)`, 4000);
      if (Number(tg.value) < Number(tg.dataset.min)) return toast(`Mức cam kết tối thiểu ${tg.dataset.min}% (tiến độ để môn về 100% tới ngày báo cáo)`, 5000);
      if (!acts.length) return toast("Chọn ít nhất 1 hành động bạn sẽ làm", 4000);
      if (acts.some((a) => !a.due)) return toast("Mỗi hành động cần có thời gian làm");
      if (acts.some((a) => Date.parse(toISO(a.due)) > Date.parse(end) || Date.parse(toISO(a.due)) < Date.now())) return toast(`Thời gian làm phải trong khoảng từ bây giờ tới ${hm(end)} ${dmIso(end)}`, 5000);
      const b = e.target.closest("[data-save],[data-req]"), ask = b.hasAttribute("data-req"), why = box.querySelector("[data-why]")?.value.trim() || "";
      if (ask && why.length < 3) return toast("Ghi lý do muốn sửa", 4000);
      b.disabled = true;
      const args = { p_id: id, p_target: Number(tg.value), p_qty: box.querySelector("[data-qty]").value.trim(), p_actions: acts.map((a) => ({ ...a, due: toISO(a.due) })) };
      try { const r = await rpc(ask ? "commit_request" : "commit_save", ask ? { ...args, p_reason: why } : args); toast(r.message, 5000); mine(el); }
      catch (x) { toast(errMsg(x), 6000); if (/đã khoá/.test(errMsg(x))) mine(el); else b.disabled = false; }
    }
    if (e.target.closest("[data-rep]")) {
      const b = e.target.closest("[data-rep]"); b.disabled = true;
      try { const p = box.querySelector("[data-rp]").value; const r = await rpc("commit_report", { p_id: id, p_text: box.querySelector("[data-rt]").value.trim(), p_pct: p === "" ? null : Number(p) }); toast(r.message, 3500); mine(el); }
      catch (x) { toast(errMsg(x), 5000); b.disabled = false; }
    }
  };
}
// D70: hành động NV TỰ CHỌN, thời gian làm nằm trong kỳ cam kết (bây giờ → giờ báo cáo kết quả)
// D109 (10/12): % cam kết tối thiểu = tiến độ để môn về 100% tới hết ngày trước ngày báo cáo (VD báo cáo 14/12 → 13/31 → 42%); vòng vắt tháng → 0. Máy chủ chặn lại ở _commit_min
const minPct = (rd) => { const d = addDays(rd.next_date, -1); return d.slice(0, 7) !== rd.next_date.slice(0, 7) ? 0 : Math.ceil((Number(d.slice(8, 10)) * 100) / daysIn(d)); };
const nowDT = () => localDT(new Date().toISOString());
const defDue = (end) => { const max = localDT(end), t = `${vnToday()}T21:00`; return t > nowDT() && t <= max ? t : [localDT(new Date(Date.now() + 2 * 3600e3).toISOString()), max].sort()[0]; };
const actRow = (a, end) => { const v = a.due ? (a.due.length > 16 ? localDT(a.due) : a.due) : defDue(end), max = localDT(end), info = ACT.find(([k]) => k === a.type) || ACT[ACT.length - 1];
  return `<div class="cm-act"><div class="row" style="flex-wrap:nowrap;gap:4px"><select style="width:auto">${ACT.map(([k, l]) => `<option value="${k}" ${a.type === k ? "selected" : ""}>${l}</option>`).join("")}</select>
    <input data-t class="grow" style="width:auto;min-width:0" value="${esc(a.text || "")}" placeholder="${esc(info[2])}"><button type="button" class="btn small ghost" data-delact aria-label="Bỏ hành động">✕</button></div>
    <label class="cm-when">Làm xong lúc<input data-d type="datetime-local" min="${nowDT()}" max="${max}" value="${esc(v > max ? max : v)}"></label></div>`; };
const hintOf = (r, rd) => { const x = needInfo(r, rd), mn = minPct(rd); return !(x.tg > x.cur) ? `<span class="neg">Chọn mức cao hơn số đang có (${x.cur}%)</span>` : x.tg < mn ? `<span class="neg">Tối thiểu ${mn}% — tiến độ để môn về 100% tới hết ${dm(addDays(rd.next_date, -1))}</span>` : `Cần thêm <b>${x.gapTxt}</b> trong ${x.days} ngày · mỗi ngày <b>${x.perTxt}</b>`; };
// D71: NV tự sửa trong 30 phút đầu; sau đó khoá, chỉ gửi yêu cầu cho quản lý duyệt (quản lý không bị khoá)
const editMin = () => Number(setting("COMMIT_EDIT_MIN", 30)) || 30;
const minsLeft = (r) => Math.ceil((Date.parse(r.committed_at) + editMin() * 60000 - Date.now()) / 60000);
function editBox(r, rd) {
  const left = r.committed_at ? minsLeft(r) : 0;
  if (isManager() || left > 0) return `<details class="cm-edit"><summary>✏️ Sửa mục tiêu / hành động${isManager() ? "" : ` · còn ${left} phút`}</summary>${commitForm(r, rd)}</details>`;
  const last = r.req_done_at && !r.req ? `<p class="small ${r.req_ok ? "pos" : "neg"}" style="margin:6px 0 0">${r.req_ok ? "✅ Quản lý đã duyệt yêu cầu sửa" : "✖ Quản lý không duyệt yêu cầu sửa"}${r.req_note ? `: ${esc(r.req_note)}` : ""}</p>` : "";
  const wait = r.req ? `<p class="small" style="margin:6px 0 0">↔ Đã gửi yêu cầu sửa lúc ${hm(r.req_at)} ${dmIso(r.req_at)}: mục tiêu ${esc(r.req.target)}% — chờ quản lý duyệt. Cam kết cũ vẫn giữ.</p>` : "";
  const draft = r.req ? { ...r, target_pct: r.req.target, qty: r.req.qty, actions: r.req.actions } : r;
  return `${last}${wait}<details class="cm-edit"><summary>🔒 Đã khoá · ${r.req ? "Sửa lại yêu cầu" : "Yêu cầu sửa"} (quản lý duyệt)</summary>${commitForm(draft, rd, true)}</details>`;
}
function commitForm(r, rd, ask = false) {
  const acts = (Array.isArray(r.actions) ? r.actions : []).filter((a) => Date.parse(a.due) > Date.now()), cur = Number(r.cur_pct ?? r.pct_now ?? 0);
  const mn = minPct(rd), def = Math.max(Number(r.pct_next_expected) || 0, mn), tg = r.target_pct ?? (def > cur ? def : "");
  return `${r.status === "committed" ? `<p class="small" style="margin:4px 0">${ask ? `Cam kết đã quá ${editMin()} phút: thay đổi dưới đây chỉ có hiệu lực khi quản lý duyệt.` : `✅ Đã cam kết${r.late ? " (trễ)" : ""}`}</p>` : r.status === "none" ? `<p class="small neg" style="margin:4px 0">⚠️ Quá ${hm(rd.deadline)} chưa cam kết — cam kết bù ngay (ghi trễ).</p>` : ""}
    <div class="fields" style="margin-top:4px"><label>Cam kết đạt (%) tới ${dm(rd.next_date)}${mn ? ` · tối thiểu ${mn}%` : ""}<input data-tg data-cur="${cur}" data-min="${mn}" type="number" inputmode="decimal" min="${mn}" max="1000" step="any" value="${esc(tg)}"></label>
      <label>Ghi chú số bán (không bắt buộc)<input data-qty value="${esc(r.qty || "")}" placeholder="VD: 3 máy giặt · 2 hợp đồng trả chậm"></label></div>
    <p class="small" data-hint style="margin:4px 0">${hintOf({ ...r, target_pct: tg }, rd)}</p>
    <div class="small" style="margin-top:6px"><b>Bạn sẽ làm gì?</b> <b class="neg">Bắt buộc chọn ít nhất 1 hành động</b> cho môn này. Thời gian làm từ bây giờ tới <b>${hm(rd.report_at)} ${dmIso(rd.report_at)}</b>. Hành động chưa làm vẫn hiện cho tới khi tool chấm kết quả theo BI (ngày ${dm(rd.next_date)}) hoặc quản lý miễn.</div>
    <div class="cm-chips">${ACT.map(([k, l]) => `<button type="button" class="btn small" data-addact="${k}">＋ ${l}</button>`).join("")}</div>
    <div class="cm-acts" data-max="${esc(rd.report_at)}">${acts.map((a) => actRow(a, rd.report_at)).join("")}</div>
    ${ask ? `<div class="fields" style="margin-top:8px"><label>Lý do muốn sửa<input data-why value="${esc(r.req?.reason || "")}" placeholder="VD: đổi lịch tăng ca, không quay được video"></label></div>` : ""}
    ${r.status !== "committed" && !isManager() ? `<p class="small muted" style="margin:8px 0 0">⏱ Sau khi cam kết bạn có ${editMin()} phút để sửa. Quá giờ, muốn đổi phải gửi quản lý duyệt.</p>` : ""}
    <div class="row" style="margin-top:8px"><button type="button" class="btn small primary" ${ask ? "data-req" : "data-save"}>${ask ? "📨 Gửi quản lý duyệt" : r.status === "committed" ? "💾 Cập nhật cam kết" : "🤝 Cam kết"}</button></div>`;
}
function reportForm(r, rd) {
  return `<p class="small" style="margin:4px 0">Đã cam kết <b>${r.target_pct ?? "?"}%</b>${r.qty ? ` · ${esc(r.qty)}` : ""}. Báo cáo kết quả:</p>
    <div class="fields"><label>Kết quả (đã bán được, hành động đã làm)<textarea data-rt rows="2" placeholder="VD: bán được 2 máy giặt, đã học xong bài, video đã đăng"></textarea></label>
      <label>% môn hiện tại của tháng ${monthNo(rd.next_date)} (nếu biết)<input data-rp type="number" min="0" max="300"></label></div>
    <p class="small muted" style="margin:4px 0">🤖 Không bắt buộc: tool <b>tự chấm</b> kết quả theo số BI tới hết ${dm(addDays(rd.next_date, -1))}. Ghi ở đây nếu muốn giải thích thêm.</p>
    <button type="button" class="btn small primary" data-rep>📨 Báo cáo</button>`;
}
