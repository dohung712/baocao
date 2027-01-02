-- D175 Tin tự động qua LINE + bớt tin Telegram.
--   line_outbox: tin chờ gửi vào nhóm LINE. Có người nhắn trong nhóm thì bot gửi kèm (không tốn hạn mức); quá push_at mới gửi bằng hạn mức; quá expire_at thì bỏ.
--   Chỉ máy chủ (service_role) đọc, ghi. NOTIFY_ITEMS: tắt trên Telegram các tin trùng với thông báo đẩy hoặc đã chuyển sang LINE.
create table if not exists public.line_outbox (
  id bigint generated always as identity primary key,
  kind text not null, period text not null,
  messages jsonb not null check (jsonb_typeof(messages) = 'array' and jsonb_array_length(messages) between 1 and 5),
  push_at timestamptz not null, expire_at timestamptz not null,
  status text not null default 'wait' check (status in ('wait', 'sending', 'sent', 'drop')),
  via text, tries int not null default 0, claimed_at timestamptz, sent_at timestamptz, err text,
  created_at timestamptz not null default now(),
  unique (kind, period));
create index if not exists line_outbox_open on public.line_outbox (push_at) where status in ('wait', 'sending');
alter table public.line_outbox enable row level security;
revoke all on public.line_outbox from public, anon, authenticated;
grant all on public.line_outbox to service_role;

-- Lấy 1 tin ra gửi, mỗi lúc chỉ 1 nơi lấy được. p_push = true: chỉ tin đã hết giờ chờ. Lượt trước chết giữa chừng thì 3 phút sau lấy lại được
create or replace function public.line_out_claim(p_push boolean default false) returns jsonb language sql security definer set search_path = '' as $$
  update public.line_outbox o set status = 'sending', tries = o.tries + 1, claimed_at = now()
   where o.id = (select q.id from public.line_outbox q
                  where (q.status = 'wait' or (q.status = 'sending' and q.claimed_at < now() - interval '3 minutes'))
                    and q.tries < 6 and now() < q.expire_at and (not coalesce(p_push, false) or now() >= q.push_at)
                  order by q.push_at, q.id limit 1 for update skip locked)
  returning jsonb_build_object('id', o.id, 'kind', o.kind, 'period', o.period, 'messages', o.messages);
$$;

create or replace function public.line_out_done(p_id bigint, p_ok boolean, p_via text default null, p_err text default null) returns void language sql security definer set search_path = '' as $$
  update public.line_outbox set status = case when p_ok then 'sent' else 'wait' end, sent_at = case when p_ok then now() end,
         via = case when p_ok then p_via end, err = case when p_ok then null else left(p_err, 200) end
   where id = p_id and status = 'sending';
$$;

-- Tin hết hạn hoặc thử 6 lần không được: đánh dấu bỏ, trả về để nhắn Telegram thay. Dọn tin cũ sau 30 ngày
create or replace function public.line_out_expired() returns jsonb language sql security definer set search_path = '' as $$
  with old as (delete from public.line_outbox where status in ('sent', 'drop') and created_at < now() - interval '30 days'),
  x as (update public.line_outbox o set status = 'drop'
         where (o.status = 'wait' or (o.status = 'sending' and o.claimed_at < now() - interval '3 minutes')) and (now() >= o.expire_at or o.tries >= 6)
        returning o.id, o.kind, o.period, o.messages, o.err)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) from x;
$$;
revoke all on function public.line_out_claim(boolean), public.line_out_done(bigint, boolean, text, text), public.line_out_expired() from public, anon, authenticated;
grant execute on function public.line_out_claim(boolean), public.line_out_done(bigint, boolean, text, text), public.line_out_expired() to service_role;

insert into public.settings(key, value) values ('LINE_ITEMS', '{"day": true, "week": true, "busydl": true, "pics": true}'::jsonb) on conflict (key) do nothing;

-- Tắt trên Telegram (chủ quản chốt 31/12/2026), mục khác giữ nguyên; bật lại ở Quản lý → Telegram & LINE.
--   Ảnh tổng kết ngày dời 22:00 → 22:30 (sau hạn báo cáo 22:20). Nhắc đăng ký bận: 20:00 thứ 4, trước hạn 12:00 thứ 5 (trước đây gửi thứ 6, sau hạn).
do $$
declare v jsonb; k text; o jsonb;
begin
  select value into v from public.settings where key = 'NOTIFY_ITEMS';
  if jsonb_typeof(v) is distinct from 'array' then v := '[]'::jsonb; end if;
  foreach k in array array['jobdue', 'cleanam', 'jobday', 'daily', 'weekly', 'score', 'jobweek', 'race', 'busydl', 'dayshot'] loop
    o := jsonb_build_object('id', k, 'on', false) || case k when 'busydl' then '{"dow": 3, "freq": "weekly", "time": "20:00"}'::jsonb when 'dayshot' then '{"time": "22:30"}'::jsonb else '{}'::jsonb end;
    if exists (select 1 from jsonb_array_elements(v) e where e ->> 'id' = k)
      then select jsonb_agg(case when e ->> 'id' = k then e || o else e end order by n) into v from jsonb_array_elements(v) with ordinality t(e, n);
      else v := v || o; end if;
  end loop;
  insert into public.settings(key, value) values ('NOTIFY_ITEMS', v) on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
