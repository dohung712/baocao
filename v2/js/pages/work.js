// D100 (08/12/2026) 📋 Việc & Kế hoạch — bước 2 sắp xếp lại menu QL: 1 tab gom mọi việc
//   🗂️ Việc của QL  = CV Quản lý / Kế hoạch triển khai (plan.js, D99)
//   👥 Việc nhân viên = Giao việc / Theo dõi / CV / Thiết lập (jobs.js)
//   📈 Hiệu quả      = Hiệu quả công việc (v3/performance.js)
// Địa chỉ cũ #plan, #qlcv, #jobs, #performance vẫn mở đúng phần tương ứng trong trang này.
import { render as hub } from "./hub.js";

const SEGS = [
  ["plan", "🗂️ Việc của QL", "Việc, hạn, ghi chú, tài liệu, báo cáo sếp của quản lý"],
  ["jobs", "👥 Việc nhân viên", "Giao việc, theo dõi hoàn thành, CV (vệ sinh, roadshow, tờ rơi…), lịch ca"],
  ["performance", "📈 Hiệu quả", "Đúng hạn / trễ / bỏ lỡ theo nhân viên, hạng mục"],
];
// mods: { plan, jobs, performance } — module có render(view, params, ctx)
export const render = (view, params, ctx, seg, mods) => hub(view, params, ctx, { title: "📋 Việc & Kế hoạch", key: "thidua-v2-work", segs: SEGS, mods, seg });
