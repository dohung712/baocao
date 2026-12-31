// Google Apps Script (chạy dưới tài khoản Google của chủ quản) — nhận yêu cầu từ Edge Function "tasks" / "notify" và làm việc với Google Drive.
// BẢN 2 (D12 Bảng việc): lưu ảnh theo đường dẫn nhiều cấp, lấy file lịch ca mới nhất, ghi trang tính.
// BẢN 3 (B16 Số liệu BI): liệt kê file trong thư mục (list), lấy nội dung 1 file nằm trong thư mục đó (get).
// BẢN 4 (D13 Việc lặp lại): đọc trang tính công việc (sheet_read).
// BẢN 5 (D24): ghi cột 'Tool hiểu' của tab việc lặp lại mẫu mới (sheet_col).
// BẢN 6 (D27): bot Telegram ghi / sửa 1 dòng việc lặp lại (sheet_row).
// BẢN 7 (30/11/2026): ảnh BI đọc xong → chuyển sang thư mục con "Đã úp lên tool/<ngày>" + đổi tên (move); get đọc được cả ảnh đã chuyển (path2).
// BẢN 9 (D167, 29/12/2026): chép ảnh truyền thông vào thư mục của Vùng (upload_to); sheet_read đọc tiếp được từ dòng skip.
// BẢN 10 (D171, 31/12/2026): ảnh truyền thông vào thư mục con theo ngày trong thư mục của Vùng (upload_to thêm sub).
// BẢN 8 (D127, 19/12/2026): gửi bản tin sáng tới Gmail của CHÍNH người cài (mail), không nhận địa chỉ người khác.
//
// Cài đặt / cập nhật:
//   1. Mở dự án Apps Script đang dùng (địa chỉ = DRIVE_UPLOAD_URL), dán đè file này nhưng GIỮ NGUYÊN 2 dòng const SECRET và const FOLDER_ID đang có (mã thật có thể nằm ở đó), bấm Lưu.
//   2. Script properties (Project Settings → Script properties): SECRET (trùng DRIVE_UPLOAD_SECRET trong tool), FOLDER_ID (thư mục gốc).
//   3. Deploy → Manage deployments → bút chì (Edit) → Version: New version → Deploy (GIỮ NGUYÊN địa chỉ web app).
//      Lần đầu chạy bản 2, Google hỏi cấp quyền mới (Drive + Google Sheets): chọn tài khoản → Advanced → Go to … → Allow.
//   Web app: Execute as: Me · Who has access: Anyone.
const SECRET = 'ĐẶT_MÃ_BÍ_MẬT';
const FOLDER_ID = '176C0AxvgopmScYWcD1s_byyCzEgu2ArV';
const VERSION = 10;

function doPost(e) {
  try {
    const p = PropertiesService.getScriptProperties();
    const d = JSON.parse(e.postData.contents);
    if (!d.secret || d.secret !== (p.getProperty('SECRET') || SECRET)) return out({ ok: false, error: 'sai mã bí mật' });
    const root = DriveApp.getFolderById(p.getProperty('FOLDER_ID') || FOLDER_ID);

    if (d.action === 'delete') {
      (d.ids || []).forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (x) {} });
      return out({ ok: true, version: VERSION });
    }

    // Lịch ca: file Excel / CSV mới nhất trong thư mục (đường dẫn path). since = thời điểm file đã đọc lần trước → không gửi lại nội dung.
    if (d.action === 'latest') {
      const folder = walk(root, d.path || []).folder;
      const it = folder.getFiles(); let best = null;
      while (it.hasNext()) {
        const f = it.next(), n = f.getName().toLowerCase();
        if (!/\.(xlsx|xls|csv)$/.test(n)) continue;
        if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f;
      }
      if (!best) return out({ ok: true, version: VERSION, file: null, folder: { id: folder.getId(), url: folder.getUrl() } });
      const meta = { id: best.getId(), name: best.getName(), mime: best.getMimeType(), updated: best.getLastUpdated().toISOString() };
      const fresh = !d.since || meta.updated > d.since || meta.id !== d.since_id;
      return out({ ok: true, version: VERSION, file: meta, folder: { id: folder.getId(), url: folder.getUrl() },
        data: fresh ? Utilities.base64Encode(best.getBlob().getBytes()) : '' });
    }

    // Liệt kê file trong thư mục (mới sửa trước): [{id, name, mime, updated, size, url}]
    if (d.action === 'list') {
      const lf = walk(root, d.path || []).folder;
      const li = lf.getFiles(), files = [];
      while (li.hasNext()) {
        const x = li.next();
        files.push({ id: x.getId(), name: x.getName(), mime: x.getMimeType(), updated: x.getLastUpdated().toISOString(), size: x.getSize(), url: x.getUrl() });
      }
      files.sort(function (a, b) { return a.updated < b.updated ? 1 : -1; });
      return out({ ok: true, version: VERSION, folder: { id: lf.getId(), url: lf.getUrl() }, files: files.slice(0, d.limit || 300) });
    }

    // Lấy nội dung 1 file — chỉ khi file nằm trong thư mục path (không đọc được file ở chỗ khác)
    if (d.action === 'get') {
      const file = DriveApp.getFileById(d.id), inside = inFolder(file, root, d.path) || (d.path2 && inFolder(file, root, d.path2, true));
      if (!inside) return out({ ok: false, error: 'file không nằm trong thư mục được phép' });
      return out({ ok: true, version: VERSION, file: { id: file.getId(), name: file.getName(), mime: file.getMimeType(), updated: file.getLastUpdated().toISOString(), size: file.getSize(), url: file.getUrl() },
        data: Utilities.base64Encode(file.getBlob().getBytes()) });
    }

    // Bản 7: chuyển 1 file (phải đang nằm trong thư mục path) sang thư mục to (tạo nếu chưa có) + đổi tên (name, giữ đuôi file)
    if (d.action === 'move') {
      const mf = DriveApp.getFileById(d.id);
      if (!inFolder(mf, root, d.path) && !(d.path2 && inFolder(mf, root, d.path2, true))) return out({ ok: false, error: 'file không nằm trong thư mục được phép' });
      const to = walk(root, d.to || []).folder;
      mf.moveTo(to);
      if (d.name) { const old = mf.getName(), ext = (old.match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0]; mf.setName(String(d.name).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 150) + (/\.[A-Za-z0-9]{2,5}$/.test(d.name) ? '' : ext)); }
      return out({ ok: true, version: VERSION, id: mf.getId(), name: mf.getName(), url: mf.getUrl(), folder: { id: to.getId(), url: to.getUrl() } });
    }

    // Đọc trang tính (bản 4 — D13 việc lặp lại): sheet = mã trang tính, tab = tên tab (trống = tab đầu) → giá trị hiển thị
    if (d.action === 'sheet_read') {
      const rs = SpreadsheetApp.openById(d.sheet), rt = d.tab ? rs.getSheetByName(d.tab) : rs.getSheets()[0];
      if (!rt) return out({ ok: false, error: 'không thấy tab ' + d.tab });
      return out({ ok: true, version: VERSION, title: rs.getName(), tab: rt.getName(), skip: Number(d.skip) || 0, values: rt.getDataRange().getDisplayValues().slice(Number(d.skip) || 0, (Number(d.skip) || 0) + 500) });
    }

    // Bản 5 (D24): ghi 1 cột (vd "Tool hiểu") từ dòng row xuống — chỉ ghi chữ, không đụng cột khác
    if (d.action === 'sheet_col') {
      const cs = SpreadsheetApp.openById(d.sheet).getSheetByName(d.tab);
      if (!cs) return out({ ok: false, error: 'không thấy tab ' + d.tab });
      const vals = (d.values || []).slice(0, 500).map(function (v) { return [String(v == null ? '' : v).slice(0, 500)]; });
      if (vals.length) cs.getRange(Number(d.row) || 2, Number(d.col), vals.length, 1).setValues(vals);
      return out({ ok: true, version: VERSION, n: vals.length });
    }

    // Bản 6 (D27 bot Telegram): ghi vài ô của 1 dòng — row = 0 → dòng mới sau dòng cuối có chữ ở cột key (mặc định cột B)
    // cells = [[cột (1 = A), giá trị], ...]; trả về số dòng đã ghi
    if (d.action === 'sheet_row') {
      const rs2 = SpreadsheetApp.openById(d.sheet).getSheetByName(d.tab);
      if (!rs2) return out({ ok: false, error: 'không thấy tab ' + d.tab });
      let row = Number(d.row) || 0;
      if (!row) {
        const key = rs2.getRange(1, Number(d.key) || 2, Math.max(1, rs2.getMaxRows()), 1).getDisplayValues();
        let last = 1; for (let i = 0; i < key.length; i++) if (String(key[i][0]).trim()) last = i + 1;
        row = last + 1;
      }
      (d.cells || []).slice(0, 40).forEach(function (c) { rs2.getRange(row, Number(c[0])).setValue(c[1]); });
      return out({ ok: true, version: VERSION, row: row });
    }

    // Ghi trang tính: tabs = [{name, rows: [[...], ...]}] — xoá nội dung cũ của tab rồi ghi lại
    if (d.action === 'sheet') {
      const ss = SpreadsheetApp.openById(d.sheet);
      (d.tabs || []).forEach(function (t) {
        const sh = ss.getSheetByName(t.name) || ss.insertSheet(t.name);
        sh.clearContents();
        const rows = t.rows || [];
        if (rows.length) {
          const w = rows.reduce(function (a, r) { return Math.max(a, r.length); }, 1);
          sh.getRange(1, 1, rows.length, w).setValues(rows.map(function (r) { const x = r.slice(); while (x.length < w) x.push(''); return x; }));
          sh.setFrozenRows(1);
        }
      });
      return out({ ok: true, version: VERSION });
    }

    // Bản 9: lưu 1 ảnh vào thư mục theo mã (thư mục Vùng chia sẻ). Bản 10: sub = tên thư mục con (ngày), chưa có thì tạo. Trùng tên thì trả về file đã có, không tạo thêm
    if (d.action === 'upload_to') {
      const tf = walk(DriveApp.getFolderById(d.folder), d.sub ? [String(d.sub).slice(0, 60)] : []).folder, nm = String(d.name || 'anh.jpg').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 150), had = tf.getFilesByName(nm);
      if (had.hasNext()) { const h = had.next(); return out({ ok: true, version: VERSION, id: h.getId(), url: h.getUrl(), had: true }); }
      const nf = tf.createFile(Utilities.newBlob(Utilities.base64Decode(d.data), d.mime || 'image/jpeg', nm));
      return out({ ok: true, version: VERSION, id: nf.getId(), url: nf.getUrl() });
    }

    // Bản 8: gửi mail cho chính chủ tài khoản này
    if (d.action === 'mail') {
      MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: String(d.subject || 'Bản tin siêu thị').slice(0, 200), htmlBody: String(d.html || '').slice(0, 200000), name: 'Thi Đua & BXH' });
      return out({ ok: true, version: VERSION });
    }

    // Tải file lên: path = ["Tool Báo Cáo", "01 - Ảnh minh chứng công việc", "<Mã - Tên NV>", "<Hạng mục>"] (bản 1: sub = 1 thư mục con)
    const w = walk(root, Array.isArray(d.path) ? d.path : (d.sub ? [d.sub] : []));
    const blob = Utilities.newBlob(Utilities.base64Decode(d.data), d.mime || 'application/octet-stream', d.name || 'file');
    const f = w.folder.createFile(blob);
    try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (x) {}
    return out({ ok: true, version: VERSION, id: f.getId(), url: f.getUrl(), name: f.getName(), size: f.getSize(), folders: w.folders });
  } catch (err) { return out({ ok: false, error: String(err) }); }
}

// File có nằm trong thư mục path không (deep = nằm ở thư mục con bất kỳ cấp nào bên dưới path)
function inFolder(file, root, path, deep) {
  const target = walk(root, path || []).folder.getId();
  let level = file.getParents(), depth = 0;
  while (level.hasNext() && depth < 6) {
    const next = [];
    while (level.hasNext()) { const f = level.next(); if (f.getId() === target) return true; next.push(f); }
    if (!deep) return false;
    const ps = []; next.forEach(function (f) { const it = f.getParents(); while (it.hasNext()) ps.push(it.next()); });
    level = { i: 0, a: ps, hasNext: function () { return this.i < this.a.length; }, next: function () { return this.a[this.i++]; } };
    depth++;
  }
  return false;
}
// Đi theo đường dẫn tên thư mục, thiếu thì tạo; trả về thư mục cuối + danh sách {name, id, url}
function walk(root, path) {
  let folder = root; const folders = [];
  path.forEach(function (name) {
    name = String(name || '').trim(); if (!name) return;
    const it = folder.getFoldersByName(name);
    folder = it.hasNext() ? it.next() : folder.createFolder(name);
    folders.push({ name: name, id: folder.getId(), url: folder.getUrl() });
  });
  return { folder: folder, folders: folders };
}
// Chạy 1 lần trong trình soạn thảo (chọn hàm này → ▶ Chạy → Cho phép) để cấp quyền Google Sheets cho bản 4 (đọc trang tính việc lặp lại)
//   (màn hình xin quyền có ô chọn từng quyền: tick "Chọn tất cả" / Google Sheets)
function capQuyenTrangTinh() {
  const ss = SpreadsheetApp.create('Kiểm tra quyền (xoá được)');   // dùng thật quyền Google Sheets → Google hỏi đúng quyền còn thiếu
  DriveApp.getFileById(ss.getId()).setTrashed(true);
  Logger.log('Đã cấp quyền Google Sheets + Drive');
}
// Bản 8: chạy 1 lần (chọn hàm này → ▶ Chạy → Cho phép) để cấp quyền gửi Gmail; có 1 thư thử gửi tới chính bạn
function capQuyenGmail() {
  MailApp.sendEmail({ to: Session.getEffectiveUser().getEmail(), subject: 'Tool siêu thị: đã bật gửi Gmail', body: 'Từ sáng mai bản tin sẽ gửi vào hộp thư này.' });
}
function doGet() { return out({ ok: true, service: 'thidua-drive-upload', version: VERSION }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
