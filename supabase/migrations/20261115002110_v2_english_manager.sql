-- D146 (23/12/2026, chủ quản) Quản lý học và thử Tiếng Anh, có lưu tiến độ nhưng không áp dụng quy định quên bài
--  • Người học tự do (_en_free): tài khoản chủ quản / quản lý có gắn mã nhân viên, và nhân viên nhóm EN_RULE.free (["Quản Lý"])
--  • Luôn có sẵn 1 bài kế tiếp, học mấy bài một ngày cũng được. Không cần ca làm, không hạn 23:00, không đếm quên, không khoá đăng ký bận, không vào Duyệt, không nhắc
--  • Dòng của người học tự do có en_days.free = true; mỗi ngày 1 bài chỉ còn áp dụng cho nhân viên Topzone
alter table public.en_days add column if not exists free boolean not null default false;
alter table public.en_days drop constraint if exists en_days_pkey, drop constraint if exists en_days_staff_id_n_key;
alter table public.en_days add primary key (staff_id, n);
create unique index if not exists en_days_one_a_day on public.en_days (staff_id, d) where not free;

create or replace function public._en_rule() returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"on": true, "from": "2026-12-24", "hm": "23:00", "warn": "20:30", "dept": "Topzone", "free": ["Quản Lý"], "days": 30, "pass": 80, "review": 5, "tests": [15, 30]}'::jsonb || coalesce((select value from public.settings where key = 'EN_RULE'), '{}'::jsonb);
$$;
create or replace function public._en_free(p_staff text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s join public.memberships m on m.staff_id = s.id and m.active
                  where s.id = p_staff and (m.role in ('owner', 'manager') or (not s.hidden and public._en_rule() -> 'free' ? s.dept)));
$$;
create or replace function public._en_assign(p_staff text, p_d date) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb := public._en_rule(); v_n int;
begin
  if public._en_free(p_staff) then   -- D146: luôn có sẵn 1 bài kế tiếp, không cần ca làm, không có hạn
    if not coalesce((r ->> 'on')::boolean, true) then return; end if;
    update public.en_days set lock_from = null, lock_to = null, updated_at = now() where staff_id = p_staff and lock_to >= p_d;
    update public.en_days set d = p_d, free = true, missed_at = null, miss_n = null, updated_at = now() where staff_id = p_staff and done_at is null and (d <> p_d or not free);
    if exists (select 1 from public.en_days where staff_id = p_staff and done_at is null) then return; end if;
    select coalesce(max(n), 0) + 1 into v_n from public.en_days where staff_id = p_staff;
    if v_n <= (r ->> 'days')::int then insert into public.en_days(staff_id, d, n, free) values (p_staff, p_d, v_n, true) on conflict do nothing; end if;
    return;
  end if;
  if not coalesce((r ->> 'on')::boolean, true) or p_d < (r ->> 'from')::date or now() > public._en_due(p_d) then return; end if;
  if exists (select 1 from public.en_days where staff_id = p_staff and d = p_d) or not public._en_learner(p_staff) or not public._en_work(p_staff, p_d) then return; end if;
  select coalesce(max(n), 0) + 1 into v_n from public.en_days where staff_id = p_staff;
  if v_n > (r ->> 'days')::int then return; end if;
  insert into public.en_days(staff_id, d, n) values (p_staff, p_d, v_n) on conflict do nothing;
end $$;
create or replace function public._en_close(p_staff text) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if public._en_free(p_staff) then return; end if;   -- D146: không có hạn nên không có quên
  delete from public.en_days where staff_id = p_staff and free and done_at is null;   -- thôi làm quản lý thì học theo lịch ca như các bạn khác
  delete from public.en_days e where e.staff_id = p_staff and e.done_at is null and e.missed_at is null and not public._en_work(e.staff_id, e.d)
     and not exists (select 1 from public.en_days x where x.staff_id = e.staff_id and x.n > e.n);
  for c in select d from public.en_days where staff_id = p_staff and done_at is null and missed_at is null and public._en_due(d) < now() order by d loop
    update public.en_days set missed_at = public._en_due(c.d), updated_at = now() where staff_id = p_staff and d = c.d;
    perform public._en_recount(p_staff, date_trunc('week', c.d)::date);
  end loop;
end $$;
create or replace function public.en_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record; t date := public.vn_today(); r jsonb := public._en_rule(); v_hm text := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'); v_warn jsonb; v_miss jsonb;
begin
  if not coalesce((r ->> 'on')::boolean, true) or t < (r ->> 'from')::date then return '{}'::jsonb; end if;
  for s in select id from public.staff where dept = r ->> 'dept' and not hidden and not public._en_free(id) loop
    perform public._en_close(s.id); perform public._en_assign(s.id, t);
  end loop;
  if v_hm >= r ->> 'warn' then
    with u as (update public.en_days e set warned_at = now() where e.d = t and not e.free and e.done_at is null and e.missed_at is null and e.warned_at is null returning e.staff_id, e.n)
    select jsonb_agg(jsonb_build_object('staff_id', u.staff_id, 'n', u.n, 'hm', r ->> 'hm', 'owe', (select count(*) from public.en_days o where o.staff_id = u.staff_id and o.done_at is null and o.missed_at is not null),
      'week_miss', (select count(*) from public.en_days o where o.staff_id = u.staff_id and o.miss_n is not null and o.d >= date_trunc('week', t)::date))) into v_warn from u;
  end if;
  if v_hm >= '08:00' then
    with u as (update public.en_days e set told_at = now() where e.miss_n is not null and e.told_at is null and e.d >= t - 3 returning e.*)
    select jsonb_agg(jsonb_build_object('staff_id', staff_id, 'n', n, 'k', miss_n, 'd', d, 'done', done_at is not null, 'lock_from', lock_from, 'lock_to', lock_to)) into v_miss from u;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('warn', v_warn, 'miss', v_miss));
end $$;
create or replace function public._en_me() returns public.memberships
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._require_member();
  if m.staff_id is null or not (public._en_learner(m.staff_id) or public._en_free(m.staff_id)) then raise exception 'Chỉ nhân viên học mới được ghi kết quả.'; end if;
  if exists (select 1 from public.memberships x where x.email = m.email and x.role <> m.role) then raise exception 'Đang xem như người khác nên không ghi kết quả thay.'; end if;
  return m;
end $$;
create or replace function public.en_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); r jsonb := public._en_rule(); w date := date_trunc('week', public.vn_today())::date;
begin
  m := public._require_member();
  if m.staff_id is null or not coalesce((r ->> 'on')::boolean, true) or not (public._en_learner(m.staff_id) or public._en_free(m.staff_id)) then return jsonb_build_object('on', false, 'rule', r); end if;
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, t);
  return jsonb_build_object('on', true, 'free', public._en_free(m.staff_id), 'rule', r, 'today', t, 'due', public._en_due(t), 'work', public._en_work(m.staff_id, t),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', e.d, 'n', e.n, 'done', e.done_at, 'score', e.score, 'first', e.first_score, 'tries', e.tries, 'secs', e.secs, 'missed', e.missed_at is not null, 'miss_n', e.miss_n, 'excused', e.excused_by is not null) order by e.n) from public.en_days e where e.staff_id = m.staff_id), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object('n', c.n, 'i', c.i, 'say', c.say, 'bad', c.bad, 'box', c.box, 'due', c.due, 'miss', c.seen - c.ok, 'last', c.last_ok, 'at', (c.last_at at time zone 'Asia/Ho_Chi_Minh')::date) order by c.n, c.i) from public.en_cards c where c.staff_id = m.staff_id), '[]'::jsonb),
    'oral', coalesce((select jsonb_agg(jsonb_build_object('d', o.d, 'ok', o.ok, 'total', o.total, 'items', o.items) order by o.d desc) from (select * from public.en_oral where staff_id = m.staff_id order by d desc limit 3) o), '[]'::jsonb),
    'week_miss', (select count(*) from public.en_days e where e.staff_id = m.staff_id and e.miss_n is not null and e.d >= w),
    'locks', coalesce((select jsonb_agg(jsonb_build_object('from', x.lock_from, 'to', x.lock_to)) from (select lock_from, max(lock_to) lock_to from public.en_days where staff_id = m.staff_id and lock_to >= t group by 1 order by 1) x), '[]'::jsonb));
end $$;
create or replace function public._busy_lock_why(p_staff text, p_d date) returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.day_commits where staff_id = p_staff and lock_week = date_trunc('week', p_d)::date) then 'Bạn nhận cam kết trễ từ 3 lần trong tháng'
    when exists (select 1 from public.en_days where staff_id = p_staff and miss_n is not null and date_trunc('week', p_d)::date between lock_from and lock_to) and not public._en_free(p_staff) then 'Bạn quên bài Tiếng Anh từ 2 lần trong tuần' end;
$$;
revoke execute on function public._busy_lock_why(text, date), public._en_rule(), public._en_free(text), public._en_me(), public._en_assign(text, date), public._en_close(text), public.en_tick() from public, anon, authenticated;
grant execute on function public.en_tick() to service_role;
