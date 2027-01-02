// D175 Các tin Telegram gửi theo sự kiện, trước đây không có chỗ tắt. Bật / tắt cùng bảng với các mục khác (NOTIFY_ITEMS, Quản lý → Telegram & LINE).
//   Tắt ở đây chỉ tắt tin Telegram; thông báo đẩy và hộp Duyệt trong tool vẫn như cũ
export const TG_EVENTS: Record<string, { label: string; when: string; on: boolean }> = {
  race: { label: "🏁 Bản tin thi đua cuối ngày", when: "21:00 mỗi ngày", on: false },
  biz: { label: "📊 Cố vấn thi đua", when: "07:30 mỗi ngày", on: true },
  commit: { label: "🎯 Tổng hợp cam kết của nhân viên", when: "11:30 ngày nhận cam kết", on: true },
  mplan: { label: "🎯 Kế hoạch quản lý: việc hôm nay, sắp tới hạn, quá hạn", when: "07:45, 14:00, 20:00 và lúc tới hạn", on: true },
  qlpost: { label: "📌 Việc quan trọng của quản lý (có nút Xong)", when: "08:00 và 15:00", on: true },
  fraud: { label: "🚩 Dấu hiệu bất thường trong báo cáo", when: "22:30 khi có", on: true },
  cleanlate: { label: "🧹 Báo cáo vệ sinh trễ, tổng kết vệ sinh", when: "09:00 khi có", on: true },
  review: { label: "📊 Tổng kết tuần, tháng (AI viết)", when: "21:00 Chủ nhật, cuối tháng", on: true },
};
export const tgOn = (cfg: Record<string, any> | null | undefined, id: string): boolean =>
  (Array.isArray(cfg?.NOTIFY_ITEMS) ? cfg!.NOTIFY_ITEMS : []).find((x: any) => x?.id === id)?.on ?? TG_EVENTS[id]?.on ?? true;
