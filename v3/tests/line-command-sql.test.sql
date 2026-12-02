\set ON_ERROR_STOP on
begin;
\ir ../../supabase/migrations/20261115001550_v3_line_command_guard.sql
do $$
begin
  if not public.v3_line_claim_command('group-a') then raise exception 'first reply rejected'; end if;
  if public.v3_line_claim_command('group-a') then raise exception 'rapid duplicate reply accepted'; end if;
  if not public.v3_line_claim_command('group-b') then raise exception 'wrong group throttled'; end if;
  update public.v3_line_command_guard set last_reply_at=now() - interval '20 seconds' where room='group-a';
  if not public.v3_line_claim_command('group-a') then raise exception 'reply rejected after cooldown'; end if;
  if has_function_privilege('authenticated','public.v3_line_claim_command(text)','execute') then
    raise exception 'unexpected access to LINE reply guard';
  end if;
end $$;
rollback;
