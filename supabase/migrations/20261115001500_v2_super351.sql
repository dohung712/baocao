-- V3: AI evidence annotations only, no changes to jobs/stars or existing RLS.
create table if not exists public.super_fanpage_ai (
  job_id bigint not null references public.jobs(id) on delete cascade,
  sig text not null check (sig ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('processing','done','error')),
  attempts integer not null default 1 check (attempts between 1 and 3),
  claim_id uuid not null default gen_random_uuid(),
  result jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key(job_id,sig)
);
alter table public.super_fanpage_ai enable row level security;
revoke all on public.super_fanpage_ai from public, anon, authenticated;
grant select,insert,update,delete on public.super_fanpage_ai to service_role;
create index if not exists super_fanpage_ai_at_idx on public.super_fanpage_ai(updated_at);
create or replace function public.super_fanpage_claim(p_job bigint,p_sig text,p_retry boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
  insert into public.super_fanpage_ai(job_id,sig,status) values(p_job,p_sig,'processing')
  on conflict(job_id,sig) do update set status='processing', attempts=public.super_fanpage_ai.attempts+1,
    claim_id=gen_random_uuid(),result='{}'::jsonb,updated_at=now()
  where public.super_fanpage_ai.attempts<3 and
    ((public.super_fanpage_ai.status='error' and (p_retry or public.super_fanpage_ai.updated_at<now()-interval '30 minutes'))
     or (public.super_fanpage_ai.status='processing' and public.super_fanpage_ai.updated_at<now()-interval '12 minutes'))
  returning claim_id into v;
  return v;
end $$;
revoke all on function public.super_fanpage_claim(bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.super_fanpage_claim(bigint,text,boolean) to service_role;
-- Run independently of existing Telegram / BI tasks. Only opt-in jobs make network requests.
do $outer$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') and exists(select 1 from pg_extension where extname='pg_net') then
    if exists(select 1 from cron.job where jobname='super351-tick') then perform cron.unschedule('super351-tick'); end if;
    perform cron.schedule('super351-tick','3-59/5 * * * *',$cron$
      select net.http_post(
        url:='https://iauxgnnybhzqeirnqaen.supabase.co/functions/v1/super351',
        headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select value from public.private_settings where key='CRON_SECRET')),
        body:='{"mode":"cron"}'::jsonb,timeout_milliseconds:=120000)
      where exists(select 1 from public.private_settings where key='SUPER351_AI_AUTO' and value='true')
         or exists(select 1 from public.private_settings where key='SUPER351_LINE');
    $cron$);
  end if;
end $outer$;
