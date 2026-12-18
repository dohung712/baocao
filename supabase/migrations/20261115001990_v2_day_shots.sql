-- D122 Ảnh tổng kết ngày mỗi siêu thị (22:00, edge notify → _shared/dayshot.ts): 1 dòng / ngày / siêu thị (TGDD · TOPZONE)
--  url = link ký sẵn ảnh PNG trong kho thidua-v2/dayshot/. NV / PG xem ảnh siêu thị mình ở 🏠 Ca của tôi; QL / chủ quản xem cả 2.
--  PG thuộc siêu thị theo cài đặt DAYSHOT_PG_STORE (mặc định TGDD).
create table if not exists public.day_shots (
  d date not null,
  store text not null,
  url text not null,
  info jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (d, store)
);
alter table public.day_shots enable row level security;
revoke all on public.day_shots from anon, authenticated;

create or replace function public.day_shot_list(p_days int default 3)
returns table (d date, store text, url text, info jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_store text; v_all boolean;
begin
  m := public._require_member();
  v_all := m.role in ('owner', 'manager');
  if not v_all then
    select public._rt_store(s.dept) into v_store from public.staff s where s.id = m.staff_id;
    if v_store = 'PG' then v_store := upper(public.setting_text('DAYSHOT_PG_STORE', 'TGDD')); end if;
    v_all := coalesce(v_store like 'QU%', false);   -- bộ phận Quản Lý (tài khoản NV) xem cả 2
  end if;
  return query
    select x.d, x.store, x.url, x.info, x.created_at from public.day_shots x
     where x.d >= (now() at time zone 'Asia/Ho_Chi_Minh')::date - greatest(0, least(coalesce(p_days, 3), 31))
       and (v_all or x.store = v_store)
     order by x.d desc, x.store;
end $$;
revoke execute on function public.day_shot_list(int) from public, anon;
grant execute on function public.day_shot_list(int) to authenticated;
