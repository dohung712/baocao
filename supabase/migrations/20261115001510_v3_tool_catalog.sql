create table if not exists public.v3_tool_catalog (
  tool_id text primary key,
  manager_only boolean not null default false,
  state text not null default 'visible' check (state in ('visible', 'hidden', 'archived')),
  review_since timestamptz not null default now(),
  last_opened_at timestamptz
);

alter table public.v3_tool_catalog enable row level security;
revoke all on public.v3_tool_catalog from public, anon, authenticated;

insert into public.v3_tool_catalog(tool_id, manager_only) values
  ('advisor', true), ('qlwork', true), ('store', false),
  ('assistant', false), ('ai', false), ('top1', false),
  ('guide', false), ('rules', false)
on conflict (tool_id) do nothing;

create or replace function public.v3_tools_list()
returns table(tool_id text, state text, last_opened_at timestamptz, review_since timestamptz, needs_review boolean)
language sql stable security definer set search_path = '' as $$
  select t.tool_id, t.state,
    case when m.role in ('owner', 'manager') then t.last_opened_at end,
    case when m.role in ('owner', 'manager') then t.review_since end,
    m.role in ('owner', 'manager') and t.state = 'visible'
      and greatest(t.review_since, t.last_opened_at) <= now() - interval '7 days'
  from public.v3_tool_catalog t
  cross join public.app_member() m
  where m.email is not null and (not t.manager_only or m.role in ('owner', 'manager'));
$$;

create or replace function public.v3_tool_open(p_tool text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public.app_member();
begin
  if m.email is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  update public.v3_tool_catalog
  set last_opened_at = now()
  where tool_id = p_tool and state <> 'archived'
    and (not manager_only or m.role in ('owner', 'manager'))
    and (last_opened_at is null or last_opened_at < now() - interval '1 hour');
end;
$$;

create or replace function public.v3_tool_set(p_tool text, p_state text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'Chỉ chủ quản được đổi menu V3' using errcode = '42501'; end if;
  if p_state is null or p_state not in ('visible', 'hidden', 'archived') then
    raise exception 'Trạng thái không hợp lệ';
  end if;
  update public.v3_tool_catalog
  set state = p_state, review_since = now()
  where tool_id = p_tool;
  return found;
end;
$$;

revoke all on function public.v3_tools_list(), public.v3_tool_open(text), public.v3_tool_set(text, text) from public, anon, authenticated;
grant execute on function public.v3_tools_list(), public.v3_tool_open(text), public.v3_tool_set(text, text) to authenticated;
notify pgrst, 'reload schema';
