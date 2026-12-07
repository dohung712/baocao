-- D93 (07/12, chủ quản): lịch học KTSP Điện thoại - Phụ kiện mới T12/2026 của nhân sự siêu thị 351 (sheet đăng ký lớp Trung Bộ, mã siêu thị 933) → chữ chạy đầu trang tới hết lớp cuối
--  Lớp 1: 08h30-12h00 thứ 3 08/12 · Lớp 3: 08h30-12h00 thứ 4 09/12
insert into public.tickers(text, link, from_at, to_at, audience, created_by)
select '📚 LỊCH HỌC KTSP Điện thoại – Phụ kiện mới T12: Thứ 3 08/12, 08h30–12h00 (Lớp 1): Nhân, Trang, Hùng · Thứ 4 09/12, 08h30–12h00 (Lớp 3): Trâm, Thy, Dinh', null, now(), timestamptz '2026-12-09 12:00:00+07', '["*"]'::jsonb, 'chu-quan'
where not exists (select 1 from public.tickers where text like '📚 LỊCH HỌC KTSP Điện thoại – Phụ kiện mới T12%');