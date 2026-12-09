// D105 Kho ảnh riêng — Apps Script "Thi Dua 351 - Kho anh" trên Gmail thứ 2 (vtbdnaxuanhung18450), thư mục "Tool Báo Cáo - Ảnh".
// Chỉ nhận ảnh NV nộp việc (upload) và xoá ảnh (delete) nằm trong thư mục gốc. Không có quyền Sheet / file khác.
// Script properties: SECRET (trùng GitHub secret DRIVE_PHOTO_SECRET). Web app: Execute as Me · Who has access: Anyone.
// URL web app = GitHub secret DRIVE_PHOTO_URL (KHÔNG dán vào DRIVE_UPLOAD_URL — đó là Apps Script chính của Drive dohung712). Sửa code: dán đè → Lưu → Triển khai → Quản lý triển khai → bút chì → Phiên bản mới (giữ URL).
const FOLDER_ID = '1DkqUQHM7FumuIh0CkcYm5SrsmshBBhn1';   // Tool Báo Cáo - Ảnh
const VERSION = 7;

// ▶ Bấm Chạy (Run) hàm này 1 lần để cấp quyền Drive cho kho ảnh
function capQuyen() { Logger.log(DriveApp.getFolderById(FOLDER_ID).getName()); }

function doPost(e) {
  try {
    const sec = PropertiesService.getScriptProperties().getProperty('SECRET');
    const d = JSON.parse(e.postData.contents);
    if (!sec || !d.secret || d.secret !== sec) return out({ ok: false, error: 'sai mã bí mật' });
    const root = DriveApp.getFolderById(FOLDER_ID);

    if (d.action === 'delete') {   // chỉ xoá file nằm trong thư mục gốc (mọi cấp)
      (d.ids || []).forEach(function (id) { try { const f = DriveApp.getFileById(id); if (inRoot(f, root)) f.setTrashed(true); } catch (x) {} });
      return out({ ok: true, version: VERSION });
    }
    if (d.action !== 'upload') return out({ ok: false, error: 'kho ảnh chỉ nhận upload / delete' });

    const w = walk(root, Array.isArray(d.path) ? d.path : []);
    const blob = Utilities.newBlob(Utilities.base64Decode(d.data), d.mime || 'image/jpeg', d.name || 'anh.jpg');
    const f = w.folder.createFile(blob);
    try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (x) {}
    return out({ ok: true, version: VERSION, id: f.getId(), url: f.getUrl(), name: f.getName(), size: f.getSize(), folders: w.folders });
  } catch (err) { return out({ ok: false, error: String(err) }); }
}

function inRoot(file, root) {
  const id = root.getId(); let level = [], depth = 0;
  const p = file.getParents(); while (p.hasNext()) level.push(p.next());
  while (level.length && depth < 8) {
    const next = [];
    for (let i = 0; i < level.length; i++) { if (level[i].getId() === id) return true; const q = level[i].getParents(); while (q.hasNext()) next.push(q.next()); }
    level = next; depth++;
  }
  return false;
}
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
function doGet() { return out({ ok: true, service: 'thidua-photo-store', version: VERSION }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
