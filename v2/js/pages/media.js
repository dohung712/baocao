// D168 (30/12/2026): 5 tab nhỏ Tổng quan, MXH, Roadshow, Livestream, Tờ rơi; gộp việc truyền thông cũ (media_watch).
// D167 (29/12/2026, chủ quản) 📣 Truyền thông hằng ngày: MXH, Roadshow, Livestream báo cáo bằng ảnh.
//   NV: hôm nay + ngày cũ còn nợ, mục mình phụ trách + roadshow của mình. Quản lý: xem mọi ngày, đổi người, nộp hộ, báo cáo Vùng, cài đặt.
//   Quá giờ vẫn nộp được, còn nợ thì chưa dùng được chức năng khác (media-gate.js). Mọi luật (5 km, 30 phút, dưới 20 km/h, vị trí, ảnh trùng) do máy chủ chặn: migration 2310. Tính toán: lib-media.js
import { $, esc, fmt, toast, modal, confirmBox, vnToday, addDays, dow, dm, dmy, shortName } from "../ui.js";
import { sb, rpc, callFn, errMsg, onChange, isManager, visibleStaff, staffById, isHidden } from "../store.js";
import { toolOn } from "../tools.js";
import { compress, fillPhotos } from "../photos.js";
import { owes } from "../media-gate.js";
import { loadWeek, openWeek, weekCard } from "../rs-week.js";   // D184
import { CH, KIND, flags, folderId, hm, region, rsCheck, sheetId, span, speed, state, sum } from "../lib-media.js";

// D168: 5 tab nhỏ. Tờ rơi dùng nguyên màn cũ (cv-flyer.js), nằm ở khung riêng #mdFl để không lẫn nút bấm
const SUBS = [["all", "Tổng quan"], ["mxh", "MXH"], ["rs", "Roadshow"], ["live", "Livestream"], ["fl", "Tờ rơi"]], SUBK = "thidua-v2-media-tab";
let sub = "all", Wt = null, Rw = null, flOn = false;   // Wt: media_watch (7 ngày, việc lặp lại, tờ rơi)
const subs = () => SUBS.filter(([k]) => k !== "fl" || (!isHidden("cv") && !isHidden("cv.flyer") && toolOn("flyer")));
let days = null, pick = {};   // days: ngày giờ được chọn để chạy bù · pick: đang chọn {ngày nợ: [ngày, giờ]}
let D = null, day = null, off = 0, box = null, busy = "", draft = null, seq = 0;   // off: lệch giờ máy chủ và máy này · draft: ảnh roadshow đã chụp, chưa gửi
const now = () => Date.now() + off, km1 = (n) => fmt(n, 1);

export async function render(view, params = {}) {
  if (!isManager()) day = null;
  try { sub = params.tab || sessionStorage.getItem(SUBK) || "all"; } catch { sub = params.tab || "all"; }
  if (owes() || !subs().some(([k]) => k === sub)) sub = "all"; flOn = false; Wt = null;
  view.innerHTML = `<div class="page-h md-h"><div><h1>Truyền thông</h1><p id="mdDay"></p></div></div><div class="subtabs md-tabs" id="mdTabs"></div><div class="hn md" id="md"><div class="empty">Đang tải…</div></div><div id="mdFl" hidden></div>`;
  box = $("#md"); const my = box; draft = null;
  const own = (f) => (e) => { if (!e.target.closest("#mdFl")) f(e).catch(fail); }; view.onclick = own(click); view.onchange = own(change); view.oninput = (e) => { if (e.target.closest("#mdRun")) hint(); };
  await load();
  const un = onChange((w) => { if ((w === "media" || w === "wake") && box === my && !busy && !typing()) load().catch(() => {}); });
  const t = setInterval(() => { if (box === my && !document.hidden && !busy && !typing()) draw(); }, 30000);
  return () => { un(); clearInterval(t); view.onclick = view.onchange = view.oninput = null; if (box === my) box = null; };
}
const typing = () => box?.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
const fail = (e) => { busy = ""; draw(); toast(errMsg(e), 5500); };
async function load() {
  const me = ++seq, [r, w, rw] = await Promise.all([rpc("media_day", { p_date: day }), rpc("media_watch", { p_date: day }).catch(() => null), loadWeek()]); if (me !== seq || !box) return;
  Wt = w || Wt; Rw = rw;
  D = r; off = Date.parse(r.now) - Date.now(); if (D.debt.some((x) => x.t === "move")) days = await rpc("rs_days", { p_staff: D.me }); draw();
}

// ---------- vẽ ----------
const pill = (k, t) => `<span class="pill ${k}">${esc(t)}</span>`;
const who = (x) => esc(shortName(x.name) || "Chưa chọn người");
function statePill(x, s) {
  if (s.ok) return pill("ok", x.late ? "Đủ, nộp trễ" : "Đã đủ");
  if (x.off && D.mgr) return pill("warn", "Nghỉ hôm nay, nên đổi người");
  if (s.k === "late") return pill("bad", "Quá hạn");
  return pill(s.left < 36e5 ? "warn" : "info", `Còn ${span(s.left)}`);
}
const thumbs = (id, l) => (l.length ? `<div class="photos md-ph" data-ph="${id}"></div>` : "");
function dayCard(x) {
  const s = state(x, now()), [t, u] = KIND[x.kind], mgr = D.mgr, mine = x.staff && x.staff === D.me, can = mgr || mine, key = `${x.kind}|${x.channel}|${x.d}`, ing = busy === key;
  const more = s.ok ? `Thêm ảnh ${u}` : x.n ? `Thêm ${x.min - x.n} ảnh ${u} nữa` : `Chọn ảnh ${u}`;
  return `<section class="hn-card md-c" data-k="${key}"><div class="md-t"><div><h3>${t} ${CH[x.channel]}</h3><p class="muted">${x.d === D.today || mgr ? "" : `${dow(x.d)} ${dm(x.d)} · `}${mgr ? `${who(x)}${x.swap ? " (đổi riêng hôm nay)" : ""}, h` : "H"}ạn ${hm(x.due)}</p></div><div class="md-n ${s.ok ? "ok" : ""}"><b>${x.n}</b>/${x.min}</div></div>
    <div class="md-s">${statePill(x, s)}${x.done_at ? `<span class="muted small">Đủ lúc ${hm(x.done_at)}</span>` : ""}</div>
    ${thumbs(key, x.shots)}
    ${can ? `<label class="btn block md-pick ${s.ok || (mgr && !mine) ? "" : "primary"} ${ing ? "off" : ""}">${ing ? "Đang tải ảnh lên…" : mgr && !mine ? "Nộp hộ" : more}<input type="file" accept="image/*" multiple data-add="${key}" ${ing ? "disabled" : ""}></label>` : ""}
    ${mgr ? `<div class="md-act"><button type="button" class="btn small ${x.off && !s.ok ? "" : "ghost"}" data-swap="${key}">Đổi người</button></div>` : ""}</section>`;
}
const running = () => D.debt.find((x) => x.t === "rs") || D.rs.find((r) => r.staff === D.me && r.start_at && !r.done);
function runCard() {   // roadshow của mình
  const mine = D.rs.filter((r) => r.staff === D.me && (r.start_at || r.done)), cur = running(), ru = D.rule, s = sum(D), ing = busy === "rs";
  const dept = staffById(D.me)?.dept === "Topzone" ? "tz" : "tgdd";
  const head = `<div class="md-t"><div><h3>Roadshow</h3><p class="muted">Chạy trước ${ru.rs_run_hm}, báo cáo trước ${ru.rs_hm}</p></div><div class="md-n ${s.done >= s.need ? "ok" : ""}"><b>${s.done}</b>/${s.need}<small>bạn</small></div></div>`;
  const done = mine.filter((r) => r.done).map((r) => `<div class="md-run"><div><b>${pill("ok", "Đã báo cáo")} ${km1(r.km)} km, ${fmt(r.minutes)} phút</b><p class="muted small">Bắt đầu ${hm(r.start_at) || esc(r.time)}, tốc độ ${km1(speed(r.km, r.minutes))} km/h, ${CH[r.channel] || ""}</p></div></div>${thumbs("rs" + r.id, r.photos)}`).join("");
  if (cur) {
    return `<section class="hn-card md-c" id="mdRun">${head}<div class="md-go"><span>${cur.d && cur.d !== D.today ? `Lượt ${dm(cur.d)}, bắt đầu` : "Đang chạy từ"} <b>${hm(cur.start_at)}</b></span><b class="md-clock">${span(now() - Date.parse(cur.start_at))}</b></div>
      <p class="md-step"><i>2</i><span><b>Chạy xong, nộp ảnh quãng đường</b>Ảnh chụp màn hình Strava hoặc app đo quãng đường, thấy rõ đường chạy, số km và thời gian.</span></p>
      ${pic("route", "Chọn ảnh quãng đường")}
      <div class="md-in"><label>Quãng đường (km)<input id="mdKm" inputmode="decimal" autocomplete="off" placeholder="${ru.rs_km}" value="${esc(draft?.km || "")}"></label><label>Thời gian (phút)<input id="mdMin" inputmode="numeric" autocomplete="off" placeholder="${ru.rs_min}" value="${esc(draft?.min || "")}"></label></div>
      <p class="md-hint" id="mdHint" role="status"></p>
      <button type="button" class="btn primary block" data-done="${cur.id}" ${ing ? "disabled" : ""}>${ing ? "Đang gửi…" : "Gửi báo cáo"}</button>${cur.t ? "" : `<button type="button" class="btn ghost block" data-drop="${cur.id}">Bỏ lượt này</button>`}</section>`;
  }
  return `<section class="hn-card md-c" id="mdRun">${head}${done}${D.rs.filter((r) => r.staff === D.me && r.src === "DK" && !r.start_at && !r.done).map((r) => `<p class="md-plan">Hôm nay bạn đăng ký chạy lúc ${esc(r.time)}</p>`).join("")}${D.plan.map((p) => `<p class="md-plan">Đã hẹn chạy bù ${planTxt(p)}</p>`).join("")}
    <p class="md-step"><i>1</i><span><b>${done ? "Chạy thêm lượt nữa" : "Chụp trước khi chạy"}</b>Ảnh thấy đủ xe, loa, fomex và người chạy. Tool ghi giờ, vị trí lúc gửi. Ảnh cũ thì quản lý sẽ thấy cảnh báo.</span></p>
    <div class="seg md-seg" role="group" aria-label="Chạy cho">${["tgdd", "tz"].map((c) => `<button type="button" data-ch="${c}" class="${(draft?.ch || dept) === c ? "on" : ""}">Chạy cho ${CH[c]}</button>`).join("")}</div>
    ${pic("before", "Chụp hoặc chọn ảnh trước khi chạy")}
    ${draft?.k === "before" ? `<button type="button" class="btn primary block" data-start="${draft.ch || dept}" ${ing ? "disabled" : ""}>${ing ? "Đang gửi…" : "Bắt đầu chạy"}</button>` : ""}
    <p class="muted small">Tối thiểu ${ru.rs_km} km, ${ru.rs_min} phút, tốc độ dưới ${ru.rs_max} km/h. Điện thoại hỏi quyền vị trí thì chọn Cho phép.</p></section>`;
}
function moveCard(x) {   // chưa chạy roadshow: chọn lịch chạy bù
  const [pd, pt] = pick[x.d] || [], day = (days || []).find((y) => y.d === pd), h = (n) => fmt(n, 1), ing = busy === "move" + x.d;
  return `<section class="hn-card md-c" data-mv="${x.d}"><h3>Dời lịch roadshow ngày ${dm(x.d)}</h3><p class="muted">${x.id ? `Bạn hẹn ${x.time} ngày ${dm(x.was)} nhưng chưa chạy. Chọn lại giờ khác.` : "Hôm đó bạn chưa chạy. Chọn ngày giờ chạy bù."}</p>
    <div class="md-days" role="group" aria-label="Ngày chạy bù">${(days || []).map((y) => `<button type="button" class="${y.d === pd ? "on" : ""}" data-md="${x.d}|${y.d}"><b>${dow(y.d)} ${dm(y.d)}</b><small>${y.known ? (Number(y.hours) ? `làm ${h(y.hours)} tiếng` : "nghỉ") : "chưa có lịch"}</small></button>`).join("") || `<span class="muted">Chưa có giờ nào chọn được, nhờ quản lý xem lại lịch ca.</span>`}</div>
    ${day ? `<p class="small muted">${!day.known ? "Ngày này chưa có lịch ca. Tránh giờ bạn sẽ làm." : !Number(day.hours) ? "Hôm này bạn nghỉ, chọn giờ nào cũng được." : day.inside ? "Chọn được cả trong ca và ngoài ca." : `Làm dưới ${h(D.rule.rs_in_h)} tiếng nên chỉ chọn được giờ ngoài ca.`}</p><div class="md-times" role="group" aria-label="Giờ chạy bù">${day.times.map((t) => `<button type="button" class="${t === pt ? "on" : ""}" data-mt="${x.d}|${t}">${t}</button>`).join("")}</div>` : ""}
    <button type="button" class="btn primary block" data-mgo="${x.d}" ${!pt || ing ? "disabled" : ""}>${ing ? "Đang gửi…" : pt ? `Hẹn chạy ${pt} ngày ${dm(pd)}` : "Chọn ngày và giờ"}</button><p class="muted small">Tool báo quản lý trên LINE.</p></section>`;
}
const planTxt = (p) => `${p.time} ${dow(p.d)} ${dm(p.d)}, bù cho ngày ${dm(p.for)}${p.n > 1 ? `, dời lần ${p.n}` : ""}`;
function pic(k, label) {   // D169: chụp mới hay lấy từ album, tệp đều được; ảnh cũ thì quản lý thấy cờ (flags)
  const has = draft?.k === k && draft.url, wait = busy === "pic";
  return `${has ? `<div class="md-prev"><img src="${draft.url}" alt="Ảnh vừa chọn"><p class="small ${draft.geo ? "muted" : "neg"}">${draft.geo ? `Đã lấy vị trí, chính xác khoảng ${fmt(draft.geo.acc)} m` : esc(draft.geoErr || "Chưa có vị trí")}</p>${draft.geo ? "" : `<button type="button" class="btn small" data-geo="1">Lấy lại vị trí</button>`}</div>` : ""}
    <label class="btn block md-pick ${has ? "ghost" : "primary"} ${wait ? "off" : ""}">${wait ? "Đang xử lý ảnh, lấy vị trí…" : has ? "Đổi ảnh khác" : label}<input type="file" accept="image/*" data-pic="${k}" ${wait ? "disabled" : ""}></label>`;
}
const map = (s) => (s?.lat === undefined ? "" : `<a href="https://www.google.com/maps?q=${Number(s.lat)},${Number(s.lng)}" target="_blank" rel="noopener">vị trí</a>`);
function rsList() {   // quản lý
  const s = sum(D), l = D.rs, ran = new Set(l.filter((r) => r.start_at || r.done).map((r) => r.staff)), no = visibleStaff().filter((x) => x.dept !== "Quản Lý" && !ran.has(x.id));
  return `<section class="hn-card md-c"><div class="md-t"><div><h3>Roadshow</h3><p class="muted">Chạy trước ${D.rule.rs_run_hm}, báo cáo trước ${D.rule.rs_hm}</p></div><div class="md-n ${s.done >= s.need ? "ok" : ""}"><b>${s.done}</b>/${s.need}<small>bạn</small></div></div>
    ${l.map((r) => { const f = flags(r, D.rule), a = (r.shots || [])[0], b = (r.shots || [])[1];
      return `<div class="md-run"><div><b>${esc(shortName(r.name))}</b> ${r.done ? pill("ok", "Đã báo cáo") : r.start_at ? pill("warn", `Đang chạy ${span(now() - Date.parse(r.start_at))}`) : pill("info", "Đã xếp lịch " + r.time)}${r.makeup ? ` ${pill("info", "Chạy bù " + dm(r.makeup))}` : ""}
        <p class="small muted">${[CH[r.channel], r.start_at && `bắt đầu ${hm(r.start_at)}`, r.done && r.km && `${km1(r.km)} km, ${fmt(r.minutes)} phút, ${km1(speed(r.km, r.minutes))} km/h`].filter(Boolean).join(" · ")}${map(a) ? ` · ${map(a)} lúc đi` : ""}${map(b) ? ` · ${map(b)} lúc nộp` : ""}</p>
        ${f.length ? `<p class="small md-flag">${f.map(esc).join(". ")}.</p>` : ""}</div><button type="button" class="btn small ghost" data-drop="${r.id}" aria-label="Bỏ lượt của ${esc(shortName(r.name))}">Bỏ lượt</button></div>${thumbs("rs" + r.id, r.photos)}`; }).join("") || `<p class="muted">Chưa ai chạy.</p>`}
    ${D.owe?.length ? `<p class="small md-flag">Phải chọn lịch chạy bù: ${D.owe.map((x) => esc(shortName(x))).join(", ")}.</p>` : ""}${D.plan.length ? `<p class="small"><b>Đã hẹn chạy bù</b></p>${D.plan.map((p) => `<p class="small">${esc(shortName(p.name))}: ${planTxt(p)}</p>`).join("")}` : ""}
    ${no.length ? `<p class="small muted">Chưa chạy: ${no.map((x) => esc(shortName(x.name))).join(", ")}</p>` : ""}</section>`;
}
function regionCard() {
  const rg = D.cfg.region || {}, n = region(D), g = D.region, inside = (!rg.from || D.d >= rg.from) && (!rg.to || D.d <= rg.to);
  if (!rg.on) return `<section class="hn-card md-c"><h3>Bảng của Vùng</h3><p class="muted">Chưa bật tự báo cáo. Mở Cài đặt để dán link bảng và thư mục ảnh.</p></section>`;
  return `<section class="hn-card md-c"><div class="md-t"><div><h3>Bảng của Vùng, siêu thị ${esc(rg.store)}</h3><p class="muted">Gộp TGDĐ và Topzone. Tool chép lúc 18:00, còn thiếu thì chép lại lúc 22:00</p></div></div>
    <div class="md-k"><span><b>${n.rs}</b>roadshow</span><span><b>${n.mxh}</b>bài MXH</span><span><b>${n.live}</b>livestream</span></div>
    ${!inside ? `<p class="muted">Ngày này nằm ngoài kỳ báo cáo của Vùng.</p>` : g?.msg ? `<div class="md-msg ${g.state === "ok" ? "ok" : "warn"}">${esc(g.msg.replace(/^[✅⚠️\s]+/u, "")).replace(/\n/g, "<br>")}${g.at ? `<br><span class="muted">Lúc ${hm(g.at)}</span>` : ""}</div>` : `<p class="muted">Chưa ghi lên bảng.</p>`}
    <div class="md-act">${inside ? `<button type="button" class="btn small" data-sync="1" ${busy === "sync" ? "disabled" : ""}>${busy === "sync" ? "Đang chép…" : "Báo cáo Vùng ngay"}</button>` : ""}<button type="button" class="btn small ghost" data-check="1">Thử kết nối</button></div></section>`;
}
// 7 ngày gần nhất của 1 mục
function week(k) {
  const l = Wt?.days || []; if (!l.length) return "";
  const cell = (x) => { const done = x.n >= x.min || x.ok; return `<span class="${done ? "pos" : now() >= Date.parse(x.due) && !x.off ? "neg" : "muted"}">${x.n}/${x.min}${done ? (x.late ? " trễ" : " ✓") : ""}</span><small>${esc(shortName(x.name) || "Chưa chọn")}${x.off && !x.n ? ", nghỉ" : ""}</small>`; };
  const rows = l.map((d) => {
    if (k !== "rs") return `<div class="md-7"><b>${dow(d.d)} ${dm(d.d)}</b>${["tz", "tgdd"].map((c) => `<span>${cell(d.items.find((x) => x.kind === k && x.channel === c))}</span>`).join("")}</div>`;
    const r = d.rs, n = r.done.length, ok = n >= r.need, nm = (a) => a.map((x) => esc(shortName(x))).join(", ");
    return `<div class="md-7 r"><b>${dow(d.d)} ${dm(d.d)}</b><span><span class="${ok ? "pos" : now() >= Date.parse(r.due) ? "neg" : "muted"}">${n}/${r.need} bạn${ok ? " ✓" : ""}</span><small>${n ? nm(r.done) : "Chưa ai báo cáo"}${r.moved.length ? `. Dời lịch: ${nm(r.moved)}` : ""}</small></span></div>`;
  }).join("");
  return `<section class="hn-card md-c md-wk"><h3>7 ngày gần nhất</h3>${k === "rs" ? "" : `<div class="md-7 h"><b></b><span>Topzone</span><span>TGDĐ</span></div>`}${rows}</section>`;
}
// Việc lặp lại nhóm Truyền thông gộp về đây (TikTok…), và lịch sử các việc cũ đã ngừng khi xem lại ngày trước
function jobsCard(k) {
  const l = (Wt?.jobs || []).filter((x) => x.live === (k === "live")); if (!l.length) return "";
  return `<section class="hn-card md-c"><h3>${l.every((x) => x.off) ? "Việc cũ, đã gộp vào tab này" : "Việc theo lịch"}</h3>${l.map((x) => { const ok = x.done >= x.total, late = now() >= Date.parse(x.due), at = new Date(Date.parse(x.due) + 7 * 36e5).toISOString();
    return `<div class="md-l"><span><b>${esc(x.title)}</b><small>Hạn ${at.slice(11, 16)} ${dm(at.slice(0, 10))}${x.miss.length ? `. Chưa nộp: ${x.miss.map((n) => esc(shortName(n))).join(", ")}` : ""}</small></span><span class="${ok ? "pos" : late ? "neg" : ""}">${D.mgr ? `${x.done}/${x.total}${ok ? " ✓" : ""}` : ok ? "Đã nộp ✓" : late ? "Trễ" : "Chưa nộp"}</span></div>`; }).join("")}
    ${!D.mgr && l.some((x) => x.done < x.total && !x.off) ? `<button type="button" class="btn block" data-page="today">Mở Việc hôm nay để nộp</button>` : ""}</section>`;
}
function draw() {
  if (!box || !D) return;
  const mgr = D.mgr, s = sum(D), t = now();
  if (!$("#mdTabs")) return;
  $("#mdDay").textContent = `${dow(D.d)} ${dmy(D.d)}`;
  const mv = D.debt.filter((x) => x.t === "move").map(moveCard).join("");
  const mine = [...D.debt.filter((x) => x.t === "day" && x.d !== D.today), ...D.days.filter((x) => x.staff === D.me)];
  const debt = !mgr && D.debt.length ? `<section class="md-lock" role="alert"><b>Quá giờ, còn thiếu báo cáo</b>${D.debt.map((x) => `<span>${x.t === "rs" ? "Roadshow đã chạy chưa nộp ảnh quãng đường" : x.t === "move" ? "Chưa chạy roadshow, cần chọn lịch chạy bù" : `${KIND[x.kind][0]} ${CH[x.channel]}: còn ${x.min - x.n} ảnh`}${x.d === D.today ? "" : `, ngày ${dm(x.d)}`}</span>`).join("")}<span>Làm đủ là dùng lại được các chức năng khác.</span></section>` : "";
  const lock = !mgr && D.debt.length > 0, rs2 = s.done >= s.need;
  if (lock) sub = "all";
  // Tổng quan: mỗi mục 1 dòng, bấm là sang tab của mục đó
  const lines = [...D.days.map((x) => [x.kind, `${KIND[x.kind][0]} ${CH[x.channel]}`, who(x), `${x.n}/${x.min}`, x.n >= x.min, state(x, t).k]), ["rs", "Roadshow", `${s.ran} bạn đã chạy`, `${s.done}/${s.need}`, rs2, !rs2 && D.d < D.today ? "late" : ""]];
  const left = lines.filter((l) => !l[4]).length, F = Wt?.flyer, fl = subs().some(([k]) => k === "fl");
  if (fl) lines.push(F ? ["fl", "Tờ rơi", `${esc(F.name)}, đến ${dm(F.to)}`, `${F.done}/${F.total}`, F.done >= F.total, D.today > F.to ? "late" : ""] : ["fl", "Tờ rơi", "Chưa có đợt phát", "", null, ""]);
  const over = `<section class="hn-card md-c md-all"><h3>${left ? `Còn ${left} mục chưa đủ` : "Đã đủ MXH, roadshow, livestream"}</h3>${lines.map(([go, a, b, c, ok, k]) => `<button type="button" class="md-l" data-sub="${go}" ${lock ? "disabled" : ""}><span><b>${a}</b><small>${b}</small></span><span class="${ok ? "pos" : k === "late" ? "neg" : ""}">${c}${ok ? " ✓" : ""}</span></button>`).join("")}</section>`;
  const bad = (k) => lines.some((l) => l[0] === k && l[4] === false && l[5] === "late"), full = (k) => lines.filter((l) => l[0] === k).every((l) => l[4]);
  const bar = $("#mdTabs"); bar.hidden = lock;
  bar.innerHTML = subs().map(([k, l]) => `<button type="button" data-sub="${k}" class="${k === sub ? "on" : ""}">${l}${k === "all" ? "" : bad(k) ? '<i class="bad" title="Quá hạn, còn thiếu"></i>' : full(k) ? '<i class="ok" title="Đã đủ"></i>' : ""}</button>`).join("");
  const flBox = $("#mdFl"); flBox.hidden = sub !== "fl"; box.hidden = sub === "fl";
  if (sub === "fl") { if (!flOn) { flOn = true; import("./cv-flyer.js").then((x) => x.flyer(flBox)).catch((e) => { flOn = false; flBox.innerHTML = `<div class="banner bad"><div>${esc(errMsg(e))}</div></div>`; }); } return; }
  const nav = mgr ? `<div class="md-nav"><button type="button" class="btn small" data-day="-1" aria-label="Ngày trước">‹</button><button type="button" class="btn small ghost" data-day="0">${D.d === D.today ? "Hôm nay" : dm(D.d)}</button><button type="button" class="btn small" data-day="1" aria-label="Ngày sau" ${D.d >= D.today ? "disabled" : ""}>›</button><button type="button" class="btn small" data-cfg="1">Cài đặt</button></div>` : "";
  const mineK = (k) => mine.filter((x) => x.kind === k).map(dayCard).join(""), run = D.me ? runCard() : "";
  const main = sub === "all" ? (mgr ? over + regionCard() : `${debt}${mv}${D.debt.some((x) => x.t === "rs") ? run + mine.map(dayCard).join("") : mine.map(dayCard).join("") + run}${weekCard(Rw)}${over}`)
    : sub === "rs" ? (mgr ? weekCard(Rw) + rsList() : run + weekCard(Rw)) + week("rs")
    : (mgr ? D.days.filter((x) => x.kind === sub).map(dayCard).join("") : mineK(sub) || `<section class="hn-card md-c"><h3>${KIND[sub][0]}</h3><p class="muted">Hôm nay ${D.days.filter((x) => x.kind === sub).map((x) => `${who(x)} phụ trách ${CH[x.channel]}`).join(", ")}.</p></section>`) + week(sub) + jobsCard(sub);
  const html = `${nav}<div class="md-g">${main}</div>`;
  if (box._h === html) { hint(); return; }   // không vẽ lại ảnh khi không có gì đổi
  box._h = html; box.innerHTML = html;
  const ph = {}; const all = mgr ? D.days : [...mine, ...D.days]; all.forEach((x) => { ph[`${x.kind}|${x.channel}|${x.d}`] = x.shots.map((y) => y.p); }); D.rs.forEach((r) => { ph["rs" + r.id] = r.photos; });
  box.querySelectorAll("[data-ph]").forEach((el) => {
    const id = el.dataset.ph, l = ph[id] || []; fillPhotos(el, l);
    const x = all.find((y) => `${y.kind}|${y.channel}|${y.d}` === id), st = x && state(x, now());
    if (x && (mgr || st.left || !st.ok)) l.forEach((p, i) => { const b = document.createElement("button"); b.type = "button"; b.className = "md-x"; b.dataset.rm = `${id}|${p}`; b.setAttribute("aria-label", `Bỏ ảnh ${i + 1}`); b.textContent = "×"; const a = el.children[i], w = document.createElement("span"); w.className = "md-w"; a.replaceWith(w); w.append(a, b); });
  });
  hint();
}
function hint() {
  const el = $("#mdHint"); if (!el) return;
  const km = Number(String($("#mdKm").value).replace(",", ".")), min = Number(String($("#mdMin").value).replace(",", ".")), cur = running(); if (!cur) return;
  draft = { ...(draft || {}), km: $("#mdKm").value, min: $("#mdMin").value };
  const bad = rsCheck({ km, min, real: (now() - Date.parse(cur.start_at)) / 6e4 }, D.rule);
  el.className = "md-hint " + (bad ? "neg" : "pos"); el.textContent = bad || (km > 0 && min > 0 ? `Tốc độ ${km1(speed(km, min))} km/h, đạt` : "");
}

// ---------- ảnh, vị trí ----------
const hash = async (f) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
function where() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error("Trình duyệt này không có định vị. Mở tool bằng Chrome hoặc Safari."));
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
      (e) => no(new Error(e.code === 1 ? "Bạn chưa cho phép vị trí. Vào cài đặt của trình duyệt, bật Vị trí cho trang này rồi bấm Lấy lại vị trí." : "Chưa bắt được GPS. Ra chỗ thoáng rồi bấm Lấy lại vị trí.")), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  });
}
async function stamp(blob, lines) {   // ghi tên, giờ, vị trí lên góc dưới ảnh
  const img = await createImageBitmap(blob), c = document.createElement("canvas"), x = c.getContext("2d"); c.width = img.width; c.height = img.height; x.drawImage(img, 0, 0); img.close?.();
  const z = Math.max(16, Math.round(Math.min(c.width, c.height) / 26)), h = z * 1.4 * lines.length + z; x.fillStyle = "rgba(0,0,0,.58)"; x.fillRect(0, c.height - h, c.width, h);
  x.fillStyle = "#fff"; x.font = `600 ${z}px system-ui, sans-serif`; x.textBaseline = "top"; lines.forEach((t, i) => x.fillText(t, z * 0.7, c.height - h + z * 0.6 + i * z * 1.4, c.width - z * 1.4));
  const o = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82)); if (!o) throw new Error("Không xử lý được ảnh"); o.ready = true; return o;
}
async function up(dir, blob) {
  const path = `tt/${D.d}/${dir}/${Date.now()}_${Math.random().toString(36).slice(2, 10).padEnd(8, "0")}.jpg`, { error } = await sb.storage.from("thidua-v2").upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error("Không tải được ảnh lên, kiểm tra mạng rồi thử lại."); return "v2:" + path;
}
async function locate() {
  try { draft.geo = await where(); draft.geoErr = ""; } catch (e) { draft.geo = null; draft.geoErr = e.message; }
  const at = new Date(now() + 7 * 36e5).toISOString(), me = staffById(D.me);
  draft.blob = await stamp(draft.raw, [`${me?.name || ""} · Roadshow ${draft.k === "before" ? "trước khi chạy" : "quãng đường"}`, `${at.slice(11, 16)} ${dmy(at.slice(0, 10))}${draft.geo ? ` · ${draft.geo.lat.toFixed(5)}, ${draft.geo.lng.toFixed(5)}` : ""}`]);
  if (draft.url) URL.revokeObjectURL(draft.url); draft.url = URL.createObjectURL(draft.blob);
}
async function change(e) {
  const a = e.target.closest("[data-add]"), p = e.target.closest("[data-pic]");
  if (a) {
    const [kind, channel, dd] = a.dataset.add.split("|"), fs = [...a.files].slice(0, 10); if (!fs.length) return;
    // đọc ảnh ngay, trước khi vẽ lại trang: Android hay làm mất file tạm nếu để lâu
    const l = []; for (const f of fs) l.push({ h: await hash(f), b: await compress(f) });
    busy = a.dataset.add; draw();
    const shots = []; for (const x of l) shots.push({ p: await up(`${kind}-${channel}`, x.b), h: x.h });
    const r = await rpc("media_add", { p_date: dd, p_kind: kind, p_channel: channel, p_shots: shots }); busy = ""; toast(r.message, 4000); await load(); return sent();
  }
  if (p) {
    const f = p.files[0]; if (!f) return; const h = await hash(f), raw = await compress(f), old = f.lastModified && Date.now() - f.lastModified > 10 * 6e4;
    draft = { ch: draft?.ch, km: draft?.km, min: draft?.min, k: p.dataset.pic, h, raw, old: p.dataset.pic === "before" && !!old };
    busy = "pic"; draw(); try { await locate(); } finally { busy = ""; draw(); }
  }
}
const send = async (dir) => ({ p: await up(dir, draft.blob), h: draft.h, old: draft.old, ...(draft.geo || {}) });

const sent = () => { if (owes()) document.dispatchEvent(new Event("media:sent")); };

// ---------- bấm ----------
async function click(e) {
  const q = (k) => e.target.closest(`[data-${k}]`)?.dataset[k]; let v;
  if ((v = q("sub"))) { sub = v; try { sessionStorage.setItem(SUBK, v); } catch { /* bỏ qua */ } if (v !== "fl") flOn = false; draw(); window.scrollTo(0, 0); return; }
  if ((v = q("rw"))) { if (await openWeek(v)) await load(); return; }
  if ((v = q("day"))) { day = v === "0" ? null : addDays(D.d, Number(v)); if (day && day >= vnToday()) day = null; return load(); }
  if ((v = q("ch"))) { draft = { ...(draft || {}), ch: v }; return draw(); }
  if ((v = q("md"))) { const [k, d] = v.split("|"); pick[k] = [d]; return draw(); }
  if ((v = q("mt"))) { const [k, t] = v.split("|"); pick[k] = [pick[k]?.[0], t]; return draw(); }
  if ((v = q("mgo"))) { const [d, t] = pick[v] || []; if (!d || !t) return toast("Chọn ngày và giờ"); busy = "move" + v; draw(); const r = await rpc("rs_shift", { p_staff: D.me, p_for: v, p_date: d, p_time: t }); busy = ""; delete pick[v]; toast(r.message, 5000); await load(); return sent(); }
  if (q("geo")) { busy = "pic"; draw(); try { await locate(); } finally { busy = ""; draw(); } return; }
  if ((v = q("start"))) {
    if (!draft?.geo) return toast(draft?.geoErr || "Chưa có vị trí", 5000);
    busy = "rs"; draw(); const r = await rpc("rs_go", { p_staff: D.me, p_channel: v, p_shot: await send("rs") }); draft = null; busy = ""; toast(r.message, 4000); return load();
  }
  if ((v = q("done"))) {
    if (draft?.k !== "route") return toast("Chọn ảnh quãng đường trước"); if (!draft.geo) return toast(draft.geoErr || "Chưa có vị trí", 5000);
    const km = Number(String(draft.km || "").replace(",", ".")), min = Number(String(draft.min || "").replace(",", ".")); if (!(km > 0) || !(min > 0)) return toast("Điền số km và số phút");
    const bad = rsCheck({ km, min, real: null }, D.rule); if (bad) return toast(bad, 4000);
    busy = "rs"; draw(); const r = await rpc("rs_done", { p_id: Number(v), p_km: km, p_minutes: min, p_shot: await send("rs") }); draft = null; busy = ""; toast(r.message, 5000); await load(); return sent();
  }
  if ((v = q("drop"))) { const r = D.rs.find((x) => String(x.id) === v); if (!(await confirmBox("Bỏ lượt chạy này?", `${esc(shortName(r?.name))}, ảnh và số km của lượt sẽ mất.`, "Bỏ lượt", true))) return; await rpc("rs_drop", { p_id: Number(v) }); draft = null; toast("Đã bỏ lượt"); return load(); }
  if ((v = q("rm"))) { e.preventDefault(); const [kind, channel, dd, p] = v.split("|"); if (!(await confirmBox("Bỏ ảnh này?", "Ảnh sẽ không tính vào số bài nữa.", "Bỏ ảnh", true))) return; await rpc("media_drop", { p_date: dd, p_kind: kind, p_channel: channel, p_path: p }); return load(); }
  if ((v = q("swap"))) {
    const [kind, channel] = v.split("|"), x = D.days.find((y) => y.kind === kind && y.channel === channel), def = D.cfg.who?.[kind]?.[channel] || "";
    const f = await modal(`<h3>Đổi người ${KIND[kind][0]} ${CH[channel]}</h3><form class="stack"><label>Chỉ đổi cho ngày ${dm(D.d)}<select name="s">${staffOpts(x.staff, def ? `Người thường ngày: ${shortName(staffById(def)?.name)}` : "Chưa chọn")}</select></label></form><div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
    if (!f) return; const r = await rpc("media_swap", { p_date: D.d, p_kind: kind, p_channel: channel, p_staff: f.s }); toast(r.message); return load();
  }
  if (q("sync") || q("check")) { const s = !!q("sync"); if (s) { busy = "sync"; draw(); } else toast("Đang thử…"); const r = await callFn("media", { mode: s ? "sync" : "check", date: D.d }); busy = ""; toast(r.message, 7000); return load(); }
  if (q("cfg")) return cfg();
}
const staffOpts = (sel, none) => `<option value="">${esc(none)}</option>` + visibleStaff().map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? "selected" : ""}>${esc(s.name)}${s.dept ? " · " + esc(s.dept) : ""}</option>`).join("");
async function cfg() {
  const c = D.cfg, w = c.who || {}, r = c.region || {}, fo = r.folders || {};
  const f = await modal(`<h3>Cài đặt truyền thông</h3><form class="stack md-f">
    <h4>Người phụ trách</h4>${["mxh", "live"].map((k) => ["tz", "tgdd"].map((ch) => `<label>${KIND[k][0]} ${CH[ch]}<select name="${k}_${ch}">${staffOpts(w[k]?.[ch], "Chưa chọn")}</select></label>`).join("")).join("")}
    <h4>Số lượng và giờ hạn</h4><div class="fields">
    <label>Bài MXH mỗi kênh<input name="mxh_min" type="number" min="1" max="10" value="${c.mxh_min}" required></label><label>Hạn nộp MXH<input name="mxh_hm" type="time" value="${c.mxh_hm}" required></label>
    <label>Livestream mỗi kênh<input name="live_min" type="number" min="1" max="10" value="${c.live_min}" required></label><label>Hạn livestream<input name="live_hm" type="time" value="${c.live_hm}" required></label>
    <label>Số bạn chạy roadshow<input name="rs_people" type="number" min="1" max="30" value="${c.rs_people}" required></label><label>Tốc độ dưới (km/h)<input name="rs_max" type="number" min="1" max="60" value="${c.rs_max}" required></label>
    <label>Chạy trước<input name="rs_run_hm" type="time" value="${c.rs_run_hm}" required></label><label>Báo cáo trước<input name="rs_hm" type="time" value="${c.rs_hm}" required></label></div>
    <p class="small muted">Tối thiểu ${D.rule.rs_km} km và ${D.rule.rs_min} phút: đổi ở Cài đặt chung.</p>
    <h4>Bảng của Vùng</h4><label class="chip inline"><input type="checkbox" name="on" ${r.on ? "checked" : ""}> Tự ghi số và chép ảnh</label>
    <label>Link bảng Google<input name="sheet" value="${esc(r.sheet || "")}"></label><div class="fields"><label>Tên tab<input name="tab" value="${esc(r.tab || "")}"></label><label>Mã siêu thị<input name="store" value="${esc(r.store || "")}"></label><label>Từ ngày<input name="rfrom" type="date" value="${esc(r.from || "")}"></label><label>Đến ngày<input name="rto" type="date" value="${esc(r.to || "")}"></label></div>
    ${[["rs", "Roadshow"], ["mxh", "MXH"], ["live", "Livestream"]].map(([k, l]) => `<label>Thư mục ảnh ${l}<input name="f_${k}" value="${esc(fo[k] || "")}"></label>`).join("")}</form>
    <div class="modal-actions"><button class="btn" data-v="cancel">Huỷ</button><button class="btn primary" data-v="submit">Lưu</button></div>`);
  if (!f) return;
  const p = { who: { mxh: { tz: f.mxh_tz, tgdd: f.mxh_tgdd }, live: { tz: f.live_tz, tgdd: f.live_tgdd } }, ...Object.fromEntries(["mxh_min", "live_min", "rs_people", "rs_max"].map((k) => [k, Number(f[k])])), ...Object.fromEntries(["mxh_hm", "live_hm", "rs_run_hm", "rs_hm"].map((k) => [k, f[k].slice(0, 5)])),
    region: { on: !!f.on, sheet: sheetId(f.sheet), tab: f.tab.trim(), store: f.store.trim(), from: f.rfrom, to: f.rto, folders: { rs: folderId(f.f_rs), mxh: folderId(f.f_mxh), live: folderId(f.f_live) } } };
  const x = await rpc("media_cfg_save", { p }); toast(x.message); return load();
}
