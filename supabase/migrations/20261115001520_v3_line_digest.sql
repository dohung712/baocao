create table if not exists public.v3_line_messages (
  room text not null,
  message_id text not null,
  author text,
  sent_at timestamptz not null,
  body text,
  primary key(room, message_id)
);
alter table public.v3_line_messages enable row level security;
revoke all on public.v3_line_messages from public, anon, authenticated;
grant select, insert, update, delete on public.v3_line_messages to service_role;
create index if not exists v3_line_message_period on public.v3_line_messages(room, sent_at);
create index if not exists v3_line_message_retention on public.v3_line_messages(sent_at);

create or replace function public.v3_line_record(
  p_room text, p_message text, p_author text, p_at timestamptz, p_body text
) returns void language plpgsql security definer set search_path = '' as $$
declare cfg jsonb;
begin
  if p_body is null then
    update public.v3_line_messages set body = null, author = null
    where room = p_room and message_id = p_message;
    if found then return; end if;
  end if;
  select value::jsonb into cfg from public.private_settings where key = 'SUPER351_LINE_DIGEST';
  if cfg->>'room' is distinct from p_room then return; end if;
  if p_body is null then
    -- Giữ dấu thu hồi để webhook gửi lại không khôi phục nội dung đã thu hồi.
    insert into public.v3_line_messages(room, message_id, author, sent_at, body)
    values (p_room, p_message, null, p_at, null)
    on conflict(room, message_id) do update set body = null, author = null;
  elsif cfg->>'enabled' = 'true' and p_at >= (cfg->>'resumed')::timestamptz then
    insert into public.v3_line_messages(room, message_id, author, sent_at, body)
    values (p_room, p_message, p_author, p_at, left(p_body, 2000))
    on conflict(room, message_id) do nothing;
  end if;
end $$;

create or replace function public.v3_line_digest_sample(p_room text, p_from timestamptz, p_author text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with eligible as materialized (
    select message_id, author, sent_at, body, (sent_at at time zone 'Asia/Ho_Chi_Minh')::date as day
    from public.v3_line_messages
    where room = p_room and sent_at >= greatest(p_from, now() - interval '35 days')
      and body is not null and (p_author is null or author = p_author)
  ), ranked as (
    select *, row_number() over (partition by day order by sent_at desc, message_id) as n from eligible
  )
  select jsonb_build_object(
    'total', (select count(*) from eligible),
    'active_days', (select count(distinct day) from eligible),
    'authors', (select count(distinct author) from eligible),
    'sample', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'text', body) order by sent_at desc)
      from ranked where n <= 12), '[]'::jsonb)
  );
$$;

create or replace function public.v3_line_digest_people(p_room text, p_from timestamptz)
returns table(author text, messages bigint) language sql stable security definer set search_path = '' as $$
  select m.author, count(*) from public.v3_line_messages m
  where m.room = p_room and m.sent_at >= greatest(p_from, now() - interval '35 days')
    and m.body is not null and m.author is not null
  group by m.author order by count(*) desc, m.author limit 101;
$$;

revoke all on function public.v3_line_record(text,text,text,timestamptz,text),
  public.v3_line_digest_sample(text,timestamptz,text), public.v3_line_digest_people(text,timestamptz) from public, anon, authenticated;
grant execute on function public.v3_line_record(text,text,text,timestamptz,text),
  public.v3_line_digest_sample(text,timestamptz,text), public.v3_line_digest_people(text,timestamptz) to service_role;

do $$
begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('v3-line-digest-expiry', '15 18 * * *',
      'delete from public.v3_line_messages where sent_at < now() - interval ''35 days''');
  end if;
end $$;
notify pgrst, 'reload schema';
