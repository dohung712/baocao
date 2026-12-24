// 10/12/2026 📸 Agent Số liệu trực tiếp (QL) — 1 chỗ để úp ảnh Doanh thu / Thi đua / Thẻ NV bất cứ lúc nào trong ngày:
//   úp ảnh → AI (Gemini) đọc ngay → số cập nhật → bản tin nhanh (trong ngày · lũy kế tháng · môn thi đua cần đẩy), bấm chép gửi nhóm.
//   Dùng lại toàn bộ đường đọc ảnh B16 (hộp 📊 Cập nhật số hôm nay, edge function `bi`); phần mới: bản tin tính sẵn (không tốn lượt AI),
//   tự cập nhật khi có ảnh mới (ảnh QL úp ở máy khác / tool tự đọc ảnh trong Drive), cảnh báo số cũ, đồng hồ lượt AI miễn phí.
import { toast, copyText, vnToday } from "./ui.js";
import { sb, callFn, errMsg, isManager, setting, onChange } from "./store.js";
import { loadBi } from "./bi.js";
import { openBiQuick, biToday, pills, loadCheck, checkHtml } from "./bi-quick.js";
import { briefParts, ageText } from "./bi-brief.js";
import { revGoal } from "./goal.js";

const POLL_MS = 90000, TICK_MS = 30000;

// Lượt gọi AI từ 15:00 (giờ Google làm mới hạn mức miễn phí) + mô hình đã hết lượt
async function aiQuota() {
  const n = new Date(), since = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 8, 0, 0)); if (since > n) since.setUTCDate(since.getUTCDate() - 1);
  const { data, error } = await sb.from("ai_usage").select("ok").gte("at", since.toISOString()).limit(2000);
  if (error) return null;
  const ok = (data || []).filter((r) => r.ok).length, empty = setting("AI_EMPTY", {}) || {};
  return { ok, bad: (data || []).length - ok, out: Object.keys(empty).filter((m) => Number(empty[m]) > Date.now()).length };
}
const quotaHtml = (q) => {
  if (!q) return "";
  const use = q.ok + q.bad ? `🩺 AI từ 15:00: ${q.ok} lượt chạy${q.bad ? `, ${q.bad} lỗi` : ""}` : "🩺 AI: chưa dùng lượt nào từ 15:00";
  return q.out ? `${use} · <b class="neg">⛔ ${q.out} mô hình hết lượt miễn phí</b> — ảnh úp lúc này có thể phải chờ, tool tự đọc lại sau ~20 phút (làm mới lúc 15:00)` : use + " · bản miễn phí có ~20 lượt / mô hình / ngày";
};

// Trả về { update(bi), refresh(), stop() }. opt.onChange(bi): gọi khi chính thẻ này vừa lấy số mới (sau khi úp ảnh / có ảnh mới) để trang vẽ lại phần dùng số BI.
export function liveAgentCard(el, opt = {}) {
  const none = { update() {}, refresh: async () => {}, stop() {} };
  if (!el || !isManager()) return none;
  let dead = false, cur = null, quota = null, lastStamp = null, busy = false, pollT = null, tickT = null, offLive = null;
  const alive = () => !dead && el.isConnected;
  el.innerHTML = `<div class="card lv-card" id="lvCard">
    <div class="lv-h"><div class="lv-t"><b>📸 Agent Số liệu trực tiếp</b><div class="lv-st small muted" data-lv-st>Đang xem ảnh đã có…</div></div>
      <button class="btn primary" type="button" data-lv="up">📤 Úp ảnh</button></div>
    <p class="tiny muted lv-how">Chụp màn hình BI (Doanh thu · Thi đua · Thẻ NV) bất cứ lúc nào trong ngày → bấm Úp ảnh → AI đọc ngay, bản tin bên dưới tự cập nhật.</p>
    <div class="lv-warn" data-lv-warn hidden></div>
    <pre class="lv-brief" data-lv-text>Đang đọc số BI…</pre>
    <div class="lv-bar"><button class="btn small" type="button" data-lv="copy">📋 Chép bản tin</button><button class="btn small" type="button" data-lv="phone">📱 Gõ lưng iPhone</button><button class="btn small" type="button" data-lv="sync">📥 Đọc ảnh trong Drive</button><button class="btn small ghost" type="button" data-lv="refresh">🔄 Làm mới</button><span class="small muted" data-lv-msg></span></div>
    <div class="tiny muted lv-ai" data-lv-ai></div>
    <details class="lv-ck"><summary class="small">✅ Bảng kiểm: số tới hết hôm qua đã vào đủ chưa</summary><div data-lv-ck><span class="small muted">Đang kiểm…</span></div></details></div>`;
  const q = (s) => el.querySelector(s), msg = (t) => { const m = q("[data-lv-msg]"); if (m) m.textContent = t || ""; };
  const parts = () => briefParts(cur, Date.now(), { goal: Number(revGoal()) || 100 });

  function draw() {
    if (!alive()) return;
    const pre = q("[data-lv-text]"), warn = q("[data-lv-warn]");
    if (!cur) { if (pre) pre.textContent = "Chưa đọc được số BI — bấm 🔄 Làm mới."; return; }
    const b = parts();
    if (pre) pre.textContent = b.text;
    if (warn) {
      const old = !b.empty && b.stale;
      warn.hidden = !old;
      if (old) warn.innerHTML = `⚠️ <b>Số đã cũ</b>: ảnh mới nhất đọc ${b.ageMin === null ? "chưa có" : ageText(b.ageMin)} — úp ảnh BI mới để cập nhật.`;
    }
    const a = q("[data-lv-ai]"); if (a) a.innerHTML = quotaHtml(quota);
  }
  async function status() {
    try { const t = await biToday(); const st = q("[data-lv-st]"); if (alive() && st) st.innerHTML = pills(t); } catch (x) { const st = q("[data-lv-st]"); if (st) st.textContent = errMsg(x); }
    try { quota = await aiQuota(); } catch { quota = null; }
    draw();
  }
  async function check() { try { const c = await loadCheck(), box = q("[data-lv-ck]"); if (alive() && box) box.innerHTML = checkHtml(c); } catch { /* không có bảng kiểm thì thôi */ } }
  const ckOpen = () => !!q(".lv-ck")?.open;
  async function peek() {   // true nếu có ảnh mới đọc xong kể từ lần xem trước
    const { data } = await sb.from("bi_files").select("processed_at").order("processed_at", { ascending: false }).limit(1);
    const s = data?.[0]?.processed_at || null, changed = lastStamp !== null && s !== lastStamp; lastStamp = s; return changed;
  }
  async function refresh(notify = true) {
    if (!alive() || busy) return; busy = true;
    try { cur = await loadBi(vnToday()); await peek().catch(() => {}); } catch (x) { msg(errMsg(x)); }
    busy = false; draw(); status(); if (ckOpen()) check();
    if (notify && cur) try { opt.onChange?.(cur); } catch { /* trang tự lo */ }
  }
  async function poll() {
    if (!alive()) return stop();
    if (document.hidden || busy) return;
    try { if (await peek()) await refresh(true); } catch { /* lần sau thử lại */ }
  }
  function stop() { dead = true; clearInterval(pollT); clearInterval(tickT); document.removeEventListener("visibilitychange", onVis); try { offLive?.(); } catch { /* bỏ qua */ } }
  const onVis = () => { if (!document.hidden) poll(); };

  el.onclick = async (e) => {
    const b = e.target.closest("[data-lv]"); if (!b) return;
    const k = b.dataset.lv;
    if (k === "phone") { try { await (await import("./bi-phone.js")).openBiPhone(); } catch (x) { toast(errMsg(x)); } return; }
    if (k === "copy") { const t = cur ? parts().text : ""; if (!t) return toast("Chưa có bản tin"); toast((await copyText(t)) ? "Đã chép bản tin" : "Không chép được"); return; }
    if (k === "refresh") { b.disabled = true; msg("Đang làm mới…"); await refresh(true); msg(""); b.disabled = false; return; }
    if (k === "up") {
      b.disabled = true; let fresh = false;
      try {
        // ảnh vừa đọc xong → thẻ phía sau hộp cập nhật ngay, đóng hộp là thấy số mới
        const sent = await openBiQuick({ onSent: () => { fresh = true; return refresh(true); } });
        if (sent && !fresh) await refresh(true);
        msg("");
      } catch (x) { toast(errMsg(x), 5000); }
      b.disabled = false; return;
    }
    if (k === "sync") {
      b.disabled = true; let read = 0, err = 0, stopped = "";
      try {
        for (let i = 0; i < 25; i++) {
          msg(`Đang đọc ảnh trong Drive… (${read} ảnh xong)`);
          const r = await callFn("bi", { mode: "sync" });
          read += r.read; err += r.errors; stopped = r.stopped || "";
          if (!r.remaining || (!r.read && !r.errors)) break;
        }
        msg(read ? `Đã đọc ${read} ảnh mới${err ? ` · ${err} lỗi` : ""}${stopped ? ` · ${stopped}` : ""}` : stopped || "Không có ảnh mới hôm nay trong Drive");
        toast(read ? `Đã đọc ${read} ảnh BI` : "Không có ảnh mới hôm nay");
      } catch (x) { msg(""); toast(errMsg(x), 5000); }
      b.disabled = false; await refresh(true);
    }
  };

  pollT = setInterval(poll, POLL_MS); tickT = setInterval(() => { if (!alive()) return stop(); draw(); }, TICK_MS);
  document.addEventListener("visibilitychange", onVis);
  // thời gian thực: bảng bi_files đổi (ảnh mới đọc xong, kể cả từ máy khác) → xem ngay, không chờ vòng 90 giây
  offLive = onChange((w) => { if (w === "contest") poll(); });
  q(".lv-ck").addEventListener("toggle", (e) => { if (e.target.open) check(); });
  status(); peek().catch(() => {});
  return {
    update(bi) { if (!alive() || !bi) return; cur = bi; draw(); },   // trang đã tải số BI rồi thì đưa vào, khỏi tải lại
    refresh: () => refresh(false),
    stop,
  };
}
