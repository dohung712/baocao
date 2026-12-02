create table if not exists public.v3_line_command_guard (
  room text primary key,
  last_reply_at timestamptz not null
);
alter table public.v3_line_command_guard enable row level security;
revoke all on public.v3_line_command_guard from public, anon, authenticated;

create or replace function public.v3_line_claim_command(p_room text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.v3_line_command_guard(room, last_reply_at)
  values (p_room, now())
  on conflict (room) do update set last_reply_at = excluded.last_reply_at
  where v3_line_command_guard.last_reply_at <= excluded.last_reply_at - interval '20 seconds';
  return found;
end $$;

revoke all on function public.v3_line_claim_command(text) from public, anon, authenticated;
grant execute on function public.v3_line_claim_command(text) to service_role;
notify pgrst, 'reload schema';
