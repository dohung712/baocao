create table if not exists public.v3_line_group_candidates (
  channel_key text not null,
  group_id text not null,
  event_at timestamptz not null,
  present boolean not null,
  primary key (channel_key, group_id)
);
alter table public.v3_line_group_candidates enable row level security;
revoke all on public.v3_line_group_candidates from public, anon, authenticated;
grant select, insert, update, delete on public.v3_line_group_candidates to service_role;

create or replace function public.v3_line_group_event(
  p_channel text, p_group text, p_at timestamptz, p_present boolean
) returns void language sql security definer set search_path = '' as $$
  insert into public.v3_line_group_candidates(channel_key, group_id, event_at, present)
  values (p_channel, p_group, p_at, p_present)
  on conflict (channel_key, group_id) do update
  set event_at = excluded.event_at, present = excluded.present
  where excluded.event_at > v3_line_group_candidates.event_at
     or (excluded.event_at = v3_line_group_candidates.event_at and not excluded.present);
$$;
revoke all on function public.v3_line_group_event(text,text,timestamptz,boolean) from public, anon, authenticated;
grant execute on function public.v3_line_group_event(text,text,timestamptz,boolean) to service_role;

do $$
begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('v3-line-group-candidate-expiry', '20 * * * *',
      'delete from public.v3_line_group_candidates where event_at < now() - interval ''1 hour''');
  end if;
end $$;
notify pgrst, 'reload schema';
