// D39 Biết chắc việc đã tới tay NV (29/11/2026, chủ quản chốt):
//  • receiptAuto: việc giao tay (app / bot Telegram) — RECEIPT_AFTER_MIN phút sau gửi NGƯỜI GIAO bảng nhận việc từng NV
//    (giao qua Telegram → tin Telegram; giao trên app → thông báo đẩy cho QL đó, bấm mở trang Giao việc)
//  • rtErrAlert: dòng việc lặp lại bị lỗi (cột Tool hiểu "LỖI…") → báo Admin ngay (chỉ khi danh sách lỗi đổi)
//  • rtZeroAlert: việc lặp lại tới giờ hạn mà KHÔNG giao được cho ai (không ai có ca, sai mã NV…) → báo Admin, mỗi việc 1 lần / ngày
import { rest, vnParts, addDays } from "./common.ts";
import { pushMany, type PushData } from "./webpush.ts";

const APP = "https://dohung712.github.io/baocao/v2/";
const short = (n: string) => String(n || "").trim().split(/\s+/).slice(-2).join(" ");
const hmOf = (iso: string) => vnParts(new Date(iso)).hm;
const priv = async (k: string) => (await rest("private_settings?select=value&key=eq." + k))[0]?.value as string | undefined;
const setSetting = (key: string, value: unknown) => rest("settings?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  body: JSON.stringify({ key, value, updated_by: "tu-dong", updated_at: new Date().toISOString() }) });

export async function tgAdmins(text: string, reply_markup?: unknown) {
  const token = await priv("TELEGRAM_BOT_TOKEN");
  let ids: string[] = []; try { ids = (JSON.parse((await priv("TGBOT_ADMINS")) || "[]") as unknown[]).map(String); } catch { /* bỏ qua */ }
  if (!token || !ids.length) return 0;
  let n = 0;
  for (const chat of ids) {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true, ...(reply_markup ? { reply_markup } : {}) }) }).catch(() => null);
    if (r?.ok) n++;
  }
  return n;
}
// Báo Admin / chủ quản: Telegram bot (nếu đã nối) + thông báo đẩy cho chủ quản
async function tellOwner(text: string, title: string, body: string, tag: string) {
  const tg = await tgAdmins(text).catch(() => 0);
  const own: any[] = await rest("memberships?select=staff_id&active=eq.true&role=eq.owner&staff_id=not.is.null").catch(() => []);
  const ids = [...new Set(own.map((m) => m.staff_id))];
  if (ids.length) await pushMany(ids.map((sid) => ({ staff_id: sid, data: { title, body, url: APP + "#jobs", tag, kind: "manual" } as PushData }))).catch(() => {});
  return { tg, push: ids.length };
}

// ---------- 📬 Báo nhận ----------
export async function receiptAuto() {
  const due: any[] = await rest(`job_receipts?select=*&reported_at=is.null&report_at=lte.${encodeURIComponent(new Date().toISOString())}&order=report_at&limit=8`);
  if (!due.length) return null;
  const staff: any[] = await rest("staff?select=id,name");
  const nm = (id: string) => short(staff.find((x) => x.id === id)?.name || id);
  let sent = 0;
  for (const rc of due) {
    const jobs: any[] = await rest(`jobs?select=id,staff_id,status,seen_at,ack_req,ack_at,info,due_at,done_staff,done_at&batch=eq.${rc.batch}&order=due_at&limit=500`);
    if (!jobs.length) { await rest(`job_receipts?batch=eq.${rc.batch}`, { method: "PATCH", body: JSON.stringify({ reported_at: new Date().toISOString(), result: { empty: true } }) }); continue; }
    const first = new Map<string, any>(); for (const j of jobs) if (!first.has(j.staff_id)) first.set(j.staff_id, j);
    const ids = [...first.values()].map((j) => j.id);
    const log: any[] = await rest(`push_log?select=staff_id,devices,delivered_at,clicked_at,job_ids,held&job_ids=ov.{${ids.join(",")}}&limit=1000`).catch(() => []);
    const ack = jobs[0].ack_req, info = jobs[0].info;
    const groups: Record<string, string[]> = { done: [], ack: [], seen: [], got: [], wait: [], nopush: [], none: [] };
    for (const [sid, j] of first) {
      const pl = log.filter((x) => x.staff_id === sid && (x.job_ids || []).includes(j.id));
      const k = j.status === "done" ? "done" : ack && j.ack_at ? "ack" : j.seen_at ? "seen"
        : pl.some((x) => x.delivered_at || x.clicked_at) ? "got" : pl.length && pl.every((x) => !x.devices) ? "nopush" : pl.length && pl.every((x) => x.held) ? "wait" : "none";
      groups[k].push(nm(sid));
    }
    const total = first.size, okN = groups.done.length + groups.ack.length + (ack ? 0 : groups.seen.length);
    const L = (ic: string, lb: string, l: string[]) => (l.length ? `${ic} ${lb} (${l.length}): ${l.join(", ")}` : "");
    const lines = [
      L("✅", info ? "Đã nhận thông báo" : "Đã làm xong", groups.done),
      L("👍", "Đã bấm Đã nhận việc", groups.ack),
      L("👀", ack ? "Đã xem nhưng CHƯA bấm Đã nhận" : "Đã mở xem việc", groups.seen),
      L("📲", "Thông báo đã tới máy, chưa mở xem", groups.got),
      L("⏳", "Sẽ nhận trong tin ca kế tiếp, chưa mở xem", groups.wait),
      L("🔕", "CHƯA BẬT THÔNG BÁO trên máy — chưa chắc biết việc", groups.nopush),
      L("⚪", "Chưa thấy dấu hiệu nhận", groups.none),
    ].filter(Boolean);
    const callList = [...groups.nopush, ...groups.none, ...(ack ? groups.seen : []), ...groups.got];
    const text = `📬 BÁO NHẬN VIỆC: ${rc.title}\nGiao ${hmOf(rc.created_at)} · hạn ${hmOf(jobs[0].due_at)} ${jobs[0].due_at.slice(8, 10)}/${jobs[0].due_at.slice(5, 7)} · ${okN}/${total} NV đã ${ack ? "xác nhận" : "nhận"}\n\n${lines.join("\n")}`
      + (callList.length ? `\n\n☎️ Nên nhắc trực tiếp: ${callList.join(", ")}` : "\n\n✅ Tất cả đã nhận việc.");
    const result = { total, ok: okN, groups, at: new Date().toISOString() };
    let delivered = false;
    if (rc.via === "tg") delivered = (await tgAdmins(text).catch(() => 0)) > 0;
    if (!delivered) {
      const m: any[] = await rest(`memberships?select=staff_id&email=eq.${encodeURIComponent(rc.created_by)}&staff_id=not.is.null&limit=1`).catch(() => []);
      if (m[0]?.staff_id) {
        await pushMany([{ staff_id: m[0].staff_id, data: { title: `📬 ${okN}/${total} NV đã nhận: ${rc.title}`.slice(0, 120),
          body: callList.length ? `Chưa nhận / chưa xem: ${callList.slice(0, 8).join(", ")}${callList.length > 8 ? "…" : ""}` : "Tất cả đã nhận việc",
          url: APP + "#jobs", tag: "receipt-" + String(rc.batch).slice(0, 8), kind: "manual" } as PushData }]).catch(() => {});
        delivered = true;
      } else if (rc.via !== "tg") delivered = (await tgAdmins(text).catch(() => 0)) > 0;
    }
    await rest(`job_receipts?batch=eq.${rc.batch}`, { method: "PATCH", body: JSON.stringify({ reported_at: new Date().toISOString(), result: { ...result, delivered } }) });
    sent++;
  }
  return { sent };
}

// ---------- ⚠️ Dòng việc lặp lại bị lỗi ----------
export async function rtErrAlert(errList: { row: number; title: string; text: string }[], fixList: { row: number; title: string; text: string }[] = []) {
  const sig = errList.map((e) => `${e.row}:${e.text}`).join("|") + "#" + fixList.map((e) => `${e.row}:${e.text}`).join("|");
  const old = (await rest("settings?select=value&key=eq.RT_ERR_SIG"))[0]?.value;
  if (old === sig) return null;
  await setSetting("RT_ERR_SIG", sig);
  if (!errList.length && !fixList.length) return { cleared: true };
  // 01/12/2026: ô thiếu / chưa chuẩn có cách hiểu an toàn → tool TỰ SỬA và vẫn giao (chỉ báo để biết); còn LỖI thật mới chưa giao
  const fixTxt = fixList.length ? `✅ ${fixList.length} dòng tool ĐÃ TỰ SỬA và VẪN GIAO:\n` + fixList.slice(0, 15).map((e) => `• Dòng ${e.row} "${e.title}": ${e.text}`).join("\n")
    + `\nMuốn khác: sửa ô đó trong trang tính, hoặc nhắn bot "dòng ${fixList[0].row} …".` : "";
  const errTxt = errList.length ? `⚠️ ${errList.length} DÒNG CHƯA GIAO ĐƯỢC (tool không đoán được):\n` + errList.slice(0, 15).map((e) => `• Dòng ${e.row} "${e.title}": ${e.text.replace(/^LỖI, chưa giao:\s*/, "")}`).join("\n")
    + `\nSửa nhanh: nhắn bot "dòng ${errList[0].row} <nội dung cần sửa>" (vd "dòng ${errList[0].row} ai cũng làm") — bot sửa trang tính rồi giao luôn.` : "";
  const text = [errTxt, fixTxt].filter(Boolean).join("\n\n");
  return tellOwner(text, errList.length ? `⚠️ ${errList.length} việc lặp lại chưa giao được` : `✅ Tool tự sửa ${fixList.length} việc lặp lại`, (errList.length ? errList : fixList).slice(0, 3).map((e) => `Dòng ${e.row}: ${e.title}`).join(" · "), "rt-err");
}

// ---------- ⚠️ Việc lặp lại tới giờ mà không ai nhận ----------
const REASON: Record<string, string> = { at: "không có NV nào trong ca lúc hạn (xem lịch ca)", slots: "không ai làm ca đó (xem lịch ca)", rotate: "không ai trong ca để chia lượt",
  cleaning: "chưa ai đăng ký lịch vệ sinh hôm nay", staff: "mã NV không khớp / NV đã nghỉ / bị ẩn", all: "không có NV có ca thuộc siêu thị này" };
export async function rtZeroAlert() {
  const vn = vnParts(), nowM = Number(vn.hm.slice(0, 2)) * 60 + Number(vn.hm.slice(3));
  if (vn.hm < "07:00" || vn.hm > "22:15") return null;
  const tpl: any[] = await rest("job_templates?select=id,title,rule&active=eq.true&limit=500");
  const md = vn.date.slice(5), dom = Number(vn.date.slice(8)), last = addDays(vn.date, 1).slice(8) === "01";
  const toM = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
  const dueNow = tpl.filter((t) => {
    const r = t.rule || {};
    if (r.v !== 2) return false;
    if (r.once) { if (r.once !== vn.date) return false; }
    else if (r.dom) { if (!(r.dom as number[]).some((d) => d === dom || (d === -1 && last))) return false; }
    else if (Array.isArray(r.days) && !r.days.includes(vn.dow)) return false;
    if ((r.skip || []).some((x: string) => x === vn.date || x === md)) return false;
    const hms = (r.times || []).map((x: any) => x.hm).filter((x: string) => /^\d{2}:\d{2}$/.test(x)).sort();
    const first = hms[0] || (r.shift_end ? String(r.shift_end.fallback || "17:00") : "");
    return first && nowM >= toM(first) + 15;
  });
  if (!dueNow.length) return null;
  const sent = (await rest("settings?select=value&key=eq.RT_ZERO_SENT"))[0]?.value || {};
  const done: number[] = sent.d === vn.date ? (sent.ids || []) : [];
  const check = dueNow.filter((t) => !done.includes(t.id));
  if (!check.length) return null;
  const from = encodeURIComponent(`${vn.date}T00:00:00+07:00`), to = encodeURIComponent(`${addDays(vn.date, 1)}T00:00:00+07:00`);
  const have: any[] = await rest(`jobs?select=template_id&template_id=in.(${check.map((t) => t.id).join(",")})&due_at=gte.${from}&due_at=lt.${to}&limit=5000`);
  const zero = check.filter((t) => !have.some((j) => j.template_id === t.id));
  await setSetting("RT_ZERO_SENT", { d: vn.date, ids: [...done, ...check.map((t) => t.id)] });
  if (!zero.length) return null;
  // D153: ngày không ai trực vệ sinh → nói rõ đã giao đăng ký cho ai mà chưa làm
  let ask = "";
  if (zero.some((t) => t.rule?.who === "cleaning")) try {
    const js: any[] = await rest(`jobs?select=staff_id&src=like.clreg:${vn.date}:*`), ids = [...new Set(js.map((j) => String(j.staff_id)))];
    const st: any[] = ids.length ? await rest(`staff?select=name&id=in.(${ids.map(encodeURIComponent).join(",")})`) : [];
    if (st.length) ask = `. Tool đã giao đăng ký ngày này cho ${st.map((s) => s.name).join(", ")} nhưng chưa ai chọn ngày này`;
  } catch { /* thiếu tên vẫn gửi */ }
  const text = `⚠️ ${zero.length} VIỆC LẶP LẠI TỚI GIỜ MÀ KHÔNG GIAO ĐƯỢC CHO AI (hôm nay ${vn.date.slice(8)}/${vn.date.slice(5, 7)}):\n`
    + zero.map((t) => `• ${t.title} — ${REASON[t.rule?.who] || "không có NV phù hợp"}${t.rule?.who === "cleaning" ? ask : ""}`).join("\n") + `\n\nCần làm thì giao tay cho người cụ thể (app hoặc nhắn bot).`;
  return tellOwner(text, `⚠️ ${zero.length} việc lặp lại không ai nhận`, zero.slice(0, 3).map((t) => t.title).join(" · "), "rt-zero");
}
