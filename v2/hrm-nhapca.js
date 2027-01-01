// D34 "⚡ Nhập ca tool" — dấu trang chạy trên trang Phân ca ngày (newinsite.thegioididong.com/office/phan-ca-ngay), trong trình duyệt đã đăng nhập HRM.
// Lấy lịch đã duyệt từ tool bằng mã (#toolca=… do nút 🚀 Sắp ca lên HRM mở), chọn siêu thị, nhập 7 ngày cho NV trong lịch (chỉ All In One),
// kiểm tra lại rồi bấm Cập nhật từng ngày; ô khoá / đã chấm công bỏ qua và liệt kê.
// D174: không tin vào thông báo của HRM. Không thấy báo thành công → mở lại ngày đó từ HRM so với lịch: khớp = đã lưu, chưa khớp = nhập lại (tối đa 3 lần);
// ngày nào vẫn hỏng thì ghi lại, làm tiếp các ngày sau; cuối cùng mở lại mọi ngày đã sửa để kiểm tra; có nút 🔁 Chạy lại.
(async () => {
  if (window.__toolca) { window.__toolcaBox?.scrollIntoView(); return; }
  window.__toolca = true;
  const API = "https://iauxgnnybhzqeirnqaen.supabase.co/functions/v1/hrm";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;z-index:99999;right:16px;bottom:16px;width:360px;max-height:70vh;overflow:auto;background:#fff;color:#111;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.3);font:14px/1.45 system-ui,sans-serif;padding:14px 16px;border-top:6px solid #1d56a6";
  box.innerHTML = `<b style="font-size:15px">⚡ Nhập ca từ tool</b><div id="tcLog" style="margin-top:8px"></div>`;
  document.body.appendChild(box); window.__toolcaBox = box;
  const logEl = box.querySelector("#tcLog");
  const log = (t, color) => { const p = document.createElement("div"); p.textContent = t; if (color) p.style.color = color; logEl.appendChild(p); box.scrollTop = box.scrollHeight; };
  const post = async (body) => { const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json(); if (j.status !== "success") throw new Error(j.message || "Lỗi máy chủ tool"); return j; };
  const btn = (t, fn) => { const b = document.createElement("button"); b.textContent = t; b.style.cssText = "margin:10px 8px 0 0;padding:6px 14px;border-radius:8px;border:1px solid #ccc;background:#f4f6fa;cursor:pointer"; b.onclick = fn; box.appendChild(b); return b; };
  const finish = (ok, again) => {
    box.style.borderTopColor = ok ? "#0f9d63" : "#c00";
    if (!ok && again) btn("🔁 Chạy lại", () => { box.querySelectorAll("button").forEach((b) => b.remove()); logEl.textContent = ""; box.style.borderTopColor = "#1d56a6"; again(); });
    btn("Đóng", () => { box.remove(); window.__toolca = false; }); box.scrollTop = box.scrollHeight;
  };

  let token = (location.hash.match(/toolca=([a-f0-9]{40})/) || [])[1];
  try { token = token || sessionStorage.getItem("toolca") || ""; } catch { /* bỏ qua */ }
  if (!token) token = (prompt("Dán mã từ tool (nút 🚀 Sắp ca lên HRM):") || "").trim();
  if (!/^[a-f0-9]{40}$/.test(token)) { log("❌ Chưa có mã. Mở tool → Giao việc → 🤖 Xếp ca → 🚀 Sắp ca lên HRM.", "#c00"); return finish(false); }
  try { sessionStorage.setItem("toolca", token); } catch { /* bỏ qua */ }

  async function run() {
  const result = { ok: false, saved: 0, cells: 0, skipped: [], missing: [], error: "" };
  try {
    if (!window.angular) throw new Error("Trang này không phải Phân ca ngày của HRM.");
    log("Đang lấy lịch đã duyệt…");
    const plan = (await post({ mode: "plan", token })).plan;
    const ids = Object.keys(plan.staff || {});
    log(`Siêu thị ${plan.store} · tuần ${dmy(plan.week)} · ${ids.length} NV All In One`);

    // 1. Chọn siêu thị
    let c, ctrl, item;   // trang HRM vừa mở có thể chưa nạp xong danh sách siêu thị → chờ tối đa 20 giây
    for (let k = 0; k < 50 && !item; k++) { if (k) await sleep(400); c = document.querySelector(".ui-select-container:not(.ui-select-multiple)"); ctrl = c && angular.element(c).controller("uiSelect"); item = ctrl?.items?.find((x) => String(x.STOREID) === String(plan.store)); }
    if (!item) throw new Error(`Tài khoản HRM này không có siêu thị ${plan.store}.`);
    if (String(ctrl.selected?.STOREID) !== String(plan.store)) { ctrl.select(item); try { angular.element(c).scope().$applyAsync(); } catch { /* bỏ qua */ } await sleep(900); log(`Đã chọn siêu thị ${plan.store}`); }

    const dateInput = () => [...document.querySelectorAll("input")].find((i) => /^\d{2}\/\d{2}\/\d{4}$/.test(i.value));
    const toISO = (s) => s.split("/").reverse().join("-");
    const cellDate = () => [...document.querySelectorAll("td a[title]")].map((a) => a.title).find((x) => /^\d{2}\/\d{2}\/\d{4}$/.test(x));
    const read = () => { const out = {}; for (const tr of document.querySelectorAll("tr")) { const tds = [...tr.children]; const i = tds.findIndex((td) => /^\s*\d{4,7}\s*-\s*/.test(td.innerText)); if (i < 0) continue; out[tds[i].innerText.trim().match(/^(\d+)/)[1]] = tds.slice(i + 2, i + 8); } return out; };
    const snap = () => { const r = read(); return Object.fromEntries(Object.entries(r).map(([id, cs]) => [id, cs.map((td) => (td.querySelector("i.fa-check") ? 1 : 0)).join("")])); };
    const want = (id, d) => [1, 2, 3, 4, 5, 6].map((k) => ((plan.staff[id].days[d] || []).includes(k) ? 1 : 0)).join("");
    const clickXem = () => [...document.querySelectorAll("a,button")].find((a) => a.innerText.trim() === "Xem")?.click();
    async function open1(target) {
      for (let k = 0; k < 40 && !dateInput(); k++) await sleep(300);
      if (!dateInput()) throw new Error("Không thấy ô Ngày.");
      const val = () => dateInput()?.value || "";   // đọc lại ô mỗi lần: HRM có thể vẽ lại ô Ngày
      for (let k = 0, miss = 0; k < 60 && miss < 4 && val() !== target; k++) {   // bấm 1 lần rồi chờ ngày đổi thật (HRM chậm) mới bấm tiếp
        const v = val(); document.querySelector(`a[title="${toISO(v) < toISO(target) ? "Ngày sau" : "Ngày trước"}"]`)?.click();
        for (let t = 0; t < 30 && (val() === v || !val()); t++) await sleep(100);
        miss = val() === v ? miss + 1 : 0;
      }
      if (val() !== target) throw new Error(`Không chuyển được tới ngày ${target}.`);
      clickXem();
      for (let k = 0; k < 60 && cellDate() !== target; k++) { if (k === 25) clickXem(); await sleep(300); }   // mạng chậm: bấm Xem lại 1 lần
      if (cellDate() !== target) throw new Error(`Bảng ngày ${target} chưa tải.`);
      let prev = "", same = 0;   // chờ bảng vẽ xong hẳn (3 lần đọc giống nhau, đã có dòng NV)
      for (let k = 0; k < 25 && same < 2; k++) { await sleep(600); const s = JSON.stringify(snap()); same = s === prev && s !== "{}" ? same + 1 : 0; prev = s; }
      if (prev === "{}") throw new Error(`Bảng ngày ${target} không có nhân viên nào.`);
    }
    async function go(target) { for (let n = 1; ; n++) { try { return await open1(target); } catch (e) { if (n >= 3) throw e; await sleep(1500); } } }
    // Mở lại ngày từ máy chủ HRM: phải qua ngày khác rồi quay lại thì bảng mới chắc chắn là dữ liệu đã lưu
    const reopen = async (d) => { const x = new Date(Date.parse(d + "T00:00:00Z") + (d === plan.days[0] ? 1 : -1) * 864e5).toISOString().slice(0, 10); if (cellDate() === dmy(d)) await go(dmy(x)); await go(dmy(d)); };
    const locked = (td) => !td || td.classList.contains("disabled") || !td.querySelector("a");
    // Các ô khác lịch: { fix: sửa được, lock: ô khoá / đã chấm công }
    const diff = (d) => { const rows = read(), fix = [], lock = [];
      for (const id of ids) { const cs = rows[id]; if (!cs) continue; const w = want(id, d); for (let k = 0; k < 6; k++) { const td = cs[k]; if (!!td?.querySelector("i.fa-check") === (w[k] === "1")) continue; (locked(td) ? lock : fix).push({ id, k, td }); } }
      return { fix, lock }; };
    async function save() {   // "ok" = HRM báo thành công · "" = không thấy báo gì · chữ khác = HRM báo lỗi
      const OK = "Cập nhật phân ca thành công", vis = () => document.body.innerText.split(OK).length, bad = () => [...document.querySelectorAll(".toast-error,.alert-danger,.toast-message")].filter((e) => e.offsetParent !== null && !e.innerText.includes(OK) && /lỗi|không|thất bại/i.test(e.innerText));
      let seen = false, low = vis(); const old = new Set(bad());
      const mo = new MutationObserver((ms) => { for (const m of ms) { if (box.contains(m.target)) continue; for (const n of m.addedNodes) if ((n.textContent || "").includes(OK)) seen = true; if (m.type === "characterData" && (m.target.data || "").includes(OK)) seen = true; } });
      try {
        let b = null; const find = () => { const a = [...document.querySelectorAll("a,button")].filter((x) => x.offsetParent && !box.contains(x) && /Cập nhật/.test(x.innerText) && !x.disabled); return a.find((x) => x.innerText.trim() === "Cập nhật") || a[0]; };
        for (let k = 0; k < 20 && !(b = find()); k++) await sleep(300);
        if (!b) return "Không thấy nút Cập nhật.";
        mo.observe(document.body, { childList: true, subtree: true, characterData: true });
        b.click();
        for (let k = 0; k < 40; k++) { await sleep(300); const v = vis(); if (seen || v > low) return "ok"; low = Math.min(low, v); const e = bad().find((x) => !old.has(x)); if (e) return "HRM báo: " + e.innerText.trim().slice(0, 120); }
        return "";
      } finally { mo.disconnect(); }
    }
    // Nhập 1 ngày (bảng đang mở đúng ngày) → số ô đã đổi; hỏng sau 3 lần → ném lỗi
    async function doDay(d) {
      const target = dmy(d); let first = -1, why = "";
      for (let n = 1; n <= 3; n++) {
        for (const id of ids) if (!read()[id]) { const nm = plan.staff[id].name || id; if (!result.missing.includes(nm)) result.missing.push(nm); }
        let x = diff(d);
        for (const l of x.lock) { const t = `${target.slice(0, 5)} ${plan.staff[l.id].name || l.id} ca ${l.k + 1}`; if (!result.skipped.includes(t)) result.skipped.push(t); }
        if (first < 0) first = x.fix.length;
        if (!x.fix.length) return first;   // đã khớp (kể cả vừa mở lại thấy HRM đã lưu)
        for (let t = 0; t < 3 && x.fix.length; t++) { for (const c of x.fix) { const td = read()[c.id]?.[c.k]; if (!locked(td) && !!td.querySelector("i.fa-check") !== (want(c.id, d)[c.k] === "1")) td.querySelector("a").click(); await sleep(180); } await sleep(1200); x = diff(d); }
        if (x.fix.length) why = `${x.fix.length} ô bấm không ăn`;
        else { const r = await save(); if (r === "ok") return first; why = r || "HRM không báo đã lưu"; }
        log(`… ${target}: ${why}, đang mở lại để kiểm tra (lần ${n})`, "#b26a00");
        await reopen(d);
      }
      if (!diff(d).fix.length) return first;
      throw new Error(why);
    }

    // 2. Từng ngày — 1 ngày hỏng không làm dừng các ngày sau
    const fail = new Map(), touched = [];
    const step = async (d, prep) => { try { await prep(d); const n = await doDay(d); fail.delete(d); return n; } catch (e) { fail.set(d, String(e.message || e)); log(`❌ ${dmy(d)}: ${e.message || e}`, "#c00"); return -1; } };
    log("Giữ tab này đang mở cho tới khi xong nhé.");
    for (const d of plan.days) {
      const n = await step(d, (x) => go(dmy(x)));
      if (n === 0) log(`• ${dmy(d)}: đã khớp, không cần đổi`);
      if (n > 0) { touched.push(d); result.cells += n; log(`✅ ${dmy(d)}: đổi ${n} ô · đã Cập nhật`, "#0a7a4a"); await sleep(600); }
    }
    // 3. Mở lại các ngày vừa sửa / bị hỏng, so với dữ liệu thật trên HRM; lệch thì tự nhập lại
    const again = plan.days.filter((d) => touched.includes(d) || fail.has(d));
    if (again.length) log(`🔎 Kiểm tra lại ${again.length} ngày trên HRM…`);
    for (const d of again) { const n = await step(d, reopen); if (n > 0) { if (!touched.includes(d)) { touched.push(d); result.cells += n; } log(`🔁 ${dmy(d)}: còn lệch ${n} ô, đã nhập lại`, "#0a7a4a");
      try { await reopen(d); if (diff(d).fix.length) { fail.set(d, "HRM không giữ thay đổi"); log(`❌ ${dmy(d)}: HRM không giữ thay đổi`, "#c00"); } } catch (e) { fail.set(d, String(e.message || e)); } } }
    result.saved = touched.filter((d) => !fail.has(d)).length;
    if (fail.size) throw new Error(`Còn ${fail.size} ngày chưa xong: ${[...fail].map(([d, m]) => `${dmy(d).slice(0, 5)} (${m})`).join("; ")}. Các ngày khác đã đúng. Bấm 🔁 Chạy lại, tool chỉ nhập phần còn thiếu.`);
    result.ok = true;
    log(`🎉 Xong, đã kiểm tra lại trên HRM: ${result.saved} ngày, ${result.cells} ô.`, "#0a7a4a");
    if (result.skipped.length) log(`⚠️ Ô khoá / đã chấm công, không sửa (${result.skipped.length}): ${result.skipped.slice(0, 8).join("; ")}${result.skipped.length > 8 ? "…" : ""}`, "#b26a00");
    if (result.missing.length) log(`⚠️ Không thấy dòng của: ${result.missing.join(", ")} — kiểm tra bộ phận hiển thị trên HRM`, "#b26a00");
    log("Trang tuần 'Quản lý phân ca' sẽ hiện đúng lịch này. Tool đã đánh dấu 🏢 Đã nhập HRM.");
  } catch (e) {
    result.error = String(e.message || e);
    log("❌ " + result.error, "#c00");
  }
  try { await post({ mode: "done", token, result }); } catch { /* bỏ qua */ }
  finish(result.ok, run);
  }
  await run();
})();
