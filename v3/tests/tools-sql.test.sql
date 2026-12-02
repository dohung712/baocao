\set ON_ERROR_STOP on
begin;
create table public.memberships(email text, role text);
insert into public.memberships values ('owner@mock.invalid','owner'), ('manager@mock.invalid','manager'), ('employee@mock.invalid','employee');
create function public.app_member() returns public.memberships
language sql stable as $$
  select m.* from public.memberships m where role = current_setting('v3_test.role', true)
$$;
create function public.is_owner() returns boolean
language sql stable as $$ select coalesce((public.app_member()).role = 'owner', false) $$;
\ir ../../supabase/migrations/20261115001510_v3_tool_catalog.sql
update public.v3_tool_catalog set review_since = now() - interval '7 days' where tool_id = 'rules';
update public.v3_tool_catalog set review_since = now() - interval '6 days' where tool_id = 'guide';
do $$
begin
  perform set_config('v3_test.role','manager',true);
  if not exists(select from public.v3_tools_list() where tool_id='rules' and needs_review)
    or exists(select from public.v3_tools_list() where tool_id='guide' and needs_review)
  then raise exception 'seven day threshold mismatch'; end if;
  begin
    perform public.v3_tool_set('rules','archived');
    raise exception 'manager changed catalog';
  exception when insufficient_privilege then null;
  end;
  perform set_config('v3_test.role','employee',true);
  if exists(select from public.v3_tools_list() where tool_id='advisor' or review_since is not null or needs_review)
  then raise exception 'employee can see admin details'; end if;
  perform public.v3_tool_open('advisor');
  perform public.v3_tool_open('rules');
  perform set_config('v3_test.role','owner',true);
  if exists(select from public.v3_tools_list() where tool_id='advisor' and last_opened_at is not null)
    or not exists(select from public.v3_tools_list() where tool_id='rules' and not needs_review and last_opened_at is not null)
  then raise exception 'unexpected open tracking'; end if;
  if not public.v3_tool_set('rules','hidden') then raise exception 'hide failed'; end if;
  if not public.v3_tool_set('rules','archived') then raise exception 'archive failed'; end if;
  if not exists(select from public.v3_tools_list() where tool_id='rules' and state='archived')
  then raise exception 'archive was not listed'; end if;
  if not public.v3_tool_set('rules','visible') then raise exception 'restore failed'; end if;
  if has_table_privilege('authenticated','public.v3_tool_catalog','select')
    or has_function_privilege('anon','public.v3_tools_list()','execute')
  then raise exception 'unexpected public access'; end if;
end $$;
rollback;
