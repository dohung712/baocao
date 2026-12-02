-- D56 💤 Tài khoản không hoạt động ≥ INACTIVE_DAYS ngày (5) → báo Admin (Telegram + thông báo) để Ẩn / Xoá / Giữ lại.
--   Ẩn  = khoá đăng nhập + ẩn khỏi danh sách nhân sự (mở lại được ở Quản lý).
--   Xoá = xoá tài khoản đăng nhập + ẩn nhân sự. KHÔNG xoá dòng staff: báo cáo, sao, công việc cũ giữ nguyên (xoá staff sẽ kéo theo mất hết).
--   Giữ lại = 30 ngày không báo lại. Không bao giờ đụng tài khoản Admin. Chỉ Admin (hoặc bot Telegram của Admin) thao tác.
insert into public.settings(key, value) values ('INACTIVE_DAYS', '5'::jsonb), ('INACTIVE_HM', '"09:00"'::jsonb) on conflict (key) do nothing;

create table if not exists public.account_seen (
  id bigint generated always as identity primary key,
  email text not null unique,
  last_seen timestamptz,
  notified_at timestamptz,
  keep_until timestamptz
);
alter table public.account_seen enable row level security;
revoke all on public.account_seen from anon, authenticated;
grant all on public.account_seen to service_role;

-- mỗi lần mở tool ghi 1 lần (tối đa 10 phút / lần)
create or replace function public.seen_ping() returns void language plpgsql security definer set search_path = '' as $$
declare e text := (public.app_member()).email;
begin
  if e is null then return; end if;
  insert into public.account_seen(email, last_seen) values (lower(e), now())
  on conflict (email) do update set last_seen = now() where public.account_seen.last_seen is null or public.account_seen.last_seen < now() - interval '10 minutes';
end $$;

create or replace function public._inactive_list(p_days int)
returns table (id bigint, email text, staff_id text, name text, dept text, role text, last_at timestamptz, days int, never boolean, keep_until timestamptz, notified_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, lower(m.email), m.staff_id, coalesce(s.name, split_part(m.email, '@', 1)), s.dept, m.role::text, x.at, floor(extract(epoch from now() - coalesce(x.at, m.created_at)) / 86400)::int, x.at is null, a.keep_until, a.notified_at
  from public.memberships m
  left join public.staff s on s.id = m.staff_id
  left join public.account_seen a on a.email = lower(m.email)
  left join auth.users u on lower(u.email) = lower(m.email)
  cross join lateral (select greatest(a.last_seen, u.last_sign_in_at,
      (select max(greatest(ss.created_at, ss.updated_at, ss.refreshed_at at time zone 'UTC')) from auth.sessions ss where ss.user_id = u.id),
      (select max(d.submitted_at) from public.daily_results d where d.staff_id = m.staff_id and lower(d.submitted_by) = lower(m.email)),
      (select max(j.seen_at) from public.jobs j where j.staff_id = m.staff_id),
      (select max(p.clicked_at) from public.push_log p where p.staff_id = m.staff_id)) at) x
  where m.active and not m.is_admin and coalesce(x.at, m.created_at) < now() - make_interval(days => greatest(1, p_days))
$$;

-- danh sách cho trang Quản lý (Admin)
create or replace function public.inactive_accounts() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Chỉ Admin xem được.'; end if;
  insert into public.account_seen(email) select lower(m.email) from public.memberships m where m.active on conflict (email) do nothing;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'staff_id', l.staff_id, 'name', l.name, 'dept', l.dept, 'role', l.role, 'last_at', l.last_at, 'days', l.days, 'never', l.never, 'keep_until', l.keep_until) order by l.days desc)
    from public._inactive_list(coalesce(public.setting_num('INACTIVE_DAYS', 5), 5)::int) l), '[]'::jsonb);
end $$;

-- bot: các tài khoản cần báo lúc này (mới quá hạn, hoặc đã báo > 7 ngày mà vẫn chưa hoạt động)
create or replace function public._inactive_due() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into public.account_seen(email) select lower(m.email) from public.memberships m where m.active on conflict (email) do nothing;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'staff_id', l.staff_id, 'dept', l.dept, 'role', l.role, 'last_at', l.last_at, 'days', l.days, 'never', l.never) order by l.days desc)
    from public._inactive_list(coalesce(public.setting_num('INACTIVE_DAYS', 5), 5)::int) l
    where (l.keep_until is null or l.keep_until < now())
      and (l.notified_at is null or l.notified_at < now() - interval '7 days' or l.notified_at < l.last_at)), '[]'::jsonb);
end $$;

-- chốt chặn _memberships_guard vẫn chạy: chỉ Admin hoặc máy chủ (bot) sửa được tài khoản
create or replace function public._account_act(p_id bigint, p_act text, p_actor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l record; d int := coalesce(public.setting_num('INACTIVE_DAYS', 5), 5)::int;
begin
  if p_act not in ('hide', 'delete', 'keep') then raise exception 'Thao tác không hợp lệ.'; end if;
  select * into l from public._inactive_list(d) x where x.id = p_id;
  if l.id is null then raise exception 'Tài khoản này vừa hoạt động lại hoặc đã xử lý rồi. Không thay đổi gì.'; end if;
  if p_act = 'keep' then
    update public.account_seen set keep_until = now() + interval '30 days' where id = p_id;
  else
    if p_act = 'hide' then update public.memberships set active = false where lower(email) = l.email and not is_admin;
    else
      delete from public.memberships where lower(email) = l.email and not is_admin;
      delete from auth.users where lower(email) = l.email;
      delete from public.account_seen where id = p_id;
    end if;
    if l.staff_id is not null and not exists (select 1 from public.memberships m where m.staff_id = l.staff_id and m.active) then
      update public.staff set hidden = true, updated_at = now() where id = l.staff_id;
      delete from public.push_subs where staff_id = l.staff_id;
    end if;
  end if;
  insert into public.audit_log(actor, action, target, details) values (p_actor, 'ACCOUNT_' || upper(p_act), coalesce(l.staff_id, l.name), jsonb_build_object('days', l.days, 'role', l.role));
  return jsonb_build_object('status', 'success', 'name', l.name, 'message', case p_act when 'hide' then 'Đã ẩn và khoá ' when 'delete' then 'Đã xoá tài khoản ' else 'Giữ lại 30 ngày: ' end || l.name);
end $$;
create or replace function public.account_act(p_id bigint, p_act text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Chỉ Admin được ẩn / xoá tài khoản.'; end if;
  return public._account_act(p_id, p_act, (public.app_member()).email);
end $$;

revoke execute on function public.seen_ping(), public._inactive_list(int), public.inactive_accounts(), public._inactive_due(), public._account_act(bigint, text, text), public.account_act(bigint, text) from public, anon, authenticated;
grant execute on function public.seen_ping(), public.inactive_accounts(), public.account_act(bigint, text) to authenticated;
grant execute on function public._inactive_due(), public._account_act(bigint, text, text) to service_role;
