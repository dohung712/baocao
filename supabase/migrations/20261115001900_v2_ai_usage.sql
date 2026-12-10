-- Sức khoẻ AI: mỗi lần gọi Gemini ghi 1 dòng (mô hình nào, việc gì, thành công hay lỗi gì) để trang 🤖 Trợ lý AI
-- hiện số lượt đã dùng hôm nay, mô hình nào hết lượt, lỗi gần nhất. Chỉ quản lý đọc; Edge Function ghi bằng service_role.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  use text not null,                 -- bi | bi2 | bulk | text
  model text not null,
  ok boolean not null,
  status int,                        -- mã HTTP của Google (null = lỗi mạng / quá chậm)
  ms int,
  err text
);
create index if not exists ai_usage_at on public.ai_usage (at desc);
alter table public.ai_usage enable row level security;
drop policy if exists ai_usage_read on public.ai_usage;
create policy ai_usage_read on public.ai_usage for select to authenticated using (public.is_manager());
revoke all on public.ai_usage from public, anon, authenticated;
grant select on public.ai_usage to authenticated;
grant select, insert, delete on public.ai_usage to service_role;

-- giữ 30 ngày
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('ai-usage-expiry') where exists (select 1 from cron.job where jobname = 'ai-usage-expiry');
    perform cron.schedule('ai-usage-expiry', '25 18 * * *', 'delete from public.ai_usage where at < now() - interval ''30 days''');
  end if;
end $$;
