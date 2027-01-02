// D72: biểu tượng nét mảnh cho thanh dưới (thay emoji, đồng bộ theo màu giao diện)
const I = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
  dt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/></svg>',
  td: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/></svg>',
  score: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/></svg>',
};
// D124: 5 tab của quản lý
I.health = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5C6 16 3 12.6 3 8.9A4.9 4.9 0 0 1 12 6.2a4.9 4.9 0 0 1 9 2.7c0 3.7-3 7.1-9 11.6z"/><path d="M6.5 12h3l1.5-3 2 5 1.3-2h3"/></svg>';
I["ql-today"] = I.today; I["ql-health"] = I.health;
I["ql-score"] = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4"/><path d="M18 14.8c2 .8 3.2 2.6 3.5 5.2"/></svg>';
I["ql-work"] = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="17" rx="2.5"/><path d="M9 2.8h6v3H9z"/><path d="M8 13l2.5 2.5L16 10"/></svg>';
I["ql-ca"] = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17"/><path d="M8 3v4"/><path d="M16 3v4"/></svg>';
I.english = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H11l-4.5 4v-4H4z"/><path d="M8.5 9h7M8.5 12h4.5"/></svg>';   // D139
I.media = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h3l8 4.5v-13L7 10z"/><path d="M18.5 9.5a4 4 0 0 1 0 5"/><path d="M8 14.5l1.2 5h2.3l-1-4"/></svg>';   // D167
// D179: 4 nút đầu trang Việc hôm nay của NV
I["e-job"] = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>';
I["e-inpopup"] = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V3.5h10V9"/><path d="M7 17H4V9h16v8h-3"/><path d="M7 14h10v6.5H7z"/></svg>';
I["e-cv:busy"] = I["ql-ca"];
I["e-report"] = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h4"/></svg>';
// D183: bảng công cụ ở trang đầu (NV và QL). Công cụ chưa có hình ở đây thì hiện biểu tượng cũ
const T = {
  clean: '<path d="M20 4l-7.5 7.5"/><path d="M10 9l5 5-5.5 6.5L3.5 14.5z"/><path d="M7 12l5 5"/>',
  tiktok: '<rect x="6" y="2.8" width="12" height="18.4" rx="2.6"/><path d="M10.3 9v6l4.5-3z"/>',
  rs: '<circle cx="5.8" cy="16.5" r="3"/><circle cx="18.2" cy="16.5" r="3"/><path d="M8.8 16.5h4.7l2.7-6.5h-5L8 12.5H4"/><path d="M14 6h2.3l1.9 7.5"/>',
  flyer: '<path d="M8.5 3H17l3 3v11H8.5z"/><path d="M8.5 7H4v14h11.5v-4"/><path d="M12 9h4.5M12 12.5h4.5"/>',
  mtk: '<path d="M12 21c4.3-4.3 6.5-7.5 6.5-10.7a6.5 6.5 0 0 0-13 0C5.5 13.5 7.7 16.7 12 21z"/><circle cx="12" cy="10.3" r="2.3"/>',
  vio: '<path d="M6 3h8l4 4v14H6z"/><path d="M12 10v4.5M12 17.4v.1"/>',
  fund: '<path d="M18 7V4.5H5.5a2 2 0 0 0 0 4H20V20H5.5a2 2 0 0 1-2-2V6.5"/><path d="M16 14.2h.1"/>',
  theme: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.6-2.1-.5-1.4.3-2.4 1.8-2.4H18a2.5 2.5 0 0 0 2.5-2.7C20.3 7.7 16.6 3.5 12 3.5z"/><path d="M8 10.2v.1M12.3 7.6v.1M16.2 10v.1"/>',
  store: '<path d="M4.5 11v9.5h15V11"/><path d="M5 3.5h14l2 5.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M10 20.5V15h4v5.5"/>',
  ai: '<path d="M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9z"/><path d="M18.5 15.5v5M16 18h5"/>',
  top1: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5.5H4c0 3 1.2 4.6 3.5 5M17 5.5h3c0 3-1.2 4.6-3.5 5"/><path d="M12 14v4M8.5 20.5h7"/>',
  guide: '<path d="M12 6.5C10 5 7.5 4.5 4 4.5V18c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2z"/><path d="M12 6.5V20"/>',
  history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.3l3.3 2"/>',
  assign: '<rect x="4" y="4" width="16" height="17" rx="2.5"/><path d="M9 2.8h6v3H9z"/><path d="M12 10v6M9 13h6"/>',
  duyet: '<path d="M4 13.5L6.5 5h11L20 13.5V20H4z"/><path d="M4 13.5h4.7l1.3 2.5h4l1.3-2.5H20"/>',
  commit: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.3"/><path d="M12 12v.1"/>',
  busy: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M9.8 13.3l4.4 4.4M14.2 13.3l-4.4 4.4"/>',
  all: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
  ks: '<path d="M3.5 6.5L9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  super: '<path d="M13 3L5 13.5h6L10 21l8.5-11H12.5z"/>',
  less: '<path d="M6 15l6-6 6 6"/>',
};
for (const [k, d] of Object.entries(T)) I["t-" + k] = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
I["t-inpopup"] = I["e-inpopup"]; I["t-report"] = I["t-dayrep"] = I["t-rules"] = I["e-report"]; I["t-shift"] = I["ql-ca"]; I["t-staff"] = I["ql-score"]; I["t-english"] = I["t-assistant"] = I.english; I["t-media"] = I.media; I["t-health"] = I.health;
I["t-fanpage"] = I.media; I["t-advisor"] = I["t-ai"]; I["t-month"] = I["t-xep"] = I["ql-ca"]; I["t-race"] = I["t-mon"] = I["t-goal"] = I.td; I["t-score"] = I["t-bonus"] = I.score; I["t-board0"] = I.today;
for (const k of ["cum", "revenue", "months", "stats", "performance", "selfrev"]) I["t-" + k] = I.dt; for (const k of ["plan", "overview", "board", "rt", "paste"]) I["t-" + k] = I["ql-work"];
export const tabIcon = (id) => I[id] || "";
