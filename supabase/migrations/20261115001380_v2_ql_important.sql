-- 01/12/2026 D44c 📌 #quantrong (chủ quản: "deadline công việc cho QL → copy paste vào Tele + #quantrong → đưa vào trang Công việc, nhắc hằng ngày tới khi báo cáo xong")
--   ql_posts thêm: deadline (hạn), remind (nhắc hằng ngày tới khi xong), src ('tg' = từ Telegram), done_at / done_by (ai báo xong, lúc nào)
--   QL_REMIND_TIMES: giờ nhắc (mặc định 08:00 nhắc mọi việc chưa xong, 15:00 chỉ việc hạn hôm nay / mai / quá hạn) — cron advisor 10 phút / lần
alter table public.ql_posts add column if not exists deadline timestamptz;
alter table public.ql_posts add column if not exists remind boolean not null default false;
alter table public.ql_posts add column if not exists src text;
alter table public.ql_posts add column if not exists done_at timestamptz;
alter table public.ql_posts add column if not exists done_by text;
insert into public.settings(key, value, updated_by) values ('QL_REMIND_TIMES', '["08:00", "15:00"]'::jsonb, 'chu-quan') on conflict (key) do nothing;