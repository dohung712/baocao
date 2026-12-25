-- D154: một nút Khoá / Mở lại nhân viên. Khoá riêng từng phần (part), tạm khoá đăng nhập (temp), nghỉ việc (quit).
create table if not exists public.staff_locks (
  staff_id text primary key references public.staff(id) on update cascade on delete cascade,
  kind text not null check (kind in ('part', 'temp', 'quit')),
  areas text[] not null default '{}',
  until timestamptz,                          -- null = tới khi quản lý mở lại
  reason text not null default '',
  was text[] not null default '{}',           -- email đang hoạt động lúc khoá, để tự mở lại đúng tài khoản
  by_email text not null,
  at timestamptz not null default now()
);
alter table public.staff_locks enable row level security;
revoke all on public.staff_locks from anon, authenticated;
grant select on public.staff_locks to authenticated;
drop policy if exists staff_locks_read on public.staff_locks;
create policy staff_locks_read on public.staff_locks for select to authenticated using ((select public.is_manager()));

create or replace function public._locked(p_staff text, p_area text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff_locks l where l.staff_id = p_staff and (l.until is null or l.until > now()) and (l.kind in ('temp', 'quit') or p_area = any(l.areas)));
$$;
-- Người đang gọi có bị khoá phần này không (chỉ áp cho nhân viên)
create or replace function public._lock_has(p_area text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.role = 'employee' and public._locked(m.staff_id, p_area) from public.app_member() m), false);
$$;

-- ===== Cổng chung: PostgREST gọi trước mọi yêu cầu =====
create or replace function public._lock_area(p_fn text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_fn in ('job_submit', 'job_receive', 'combo_submit', 'agent_request', 'task_ack', 'todo_list', 'flyer_todo', 'clean_gate', 'clean_register', 'clean_report', 'zone_check',
                  'tiktok_submit', 'flyer_report', 'flyer_detail_save', 'rs_register', 'rs_report', 'mtk_survey_save', 'mtk_log_save', 'mtk_field_save', 'mtk_extra_save',
                  'day_commit_save', 'commit_save', 'commit_target', 'commit_request', 'greview_claim') then 'jobs'
    when p_fn in ('submit_daily_report', 'preview_daily_report', 'save_revenue', 'save_media', 'cum_submit', 'day_commit_report', 'commit_report', 'pg_report_save',
                  'save_rating', 'delete_rating', 'delete_report_day') then 'input'
    when p_fn in ('score_board', 'leaderboard', 'staff_board', 'staff_sheet', 'streak_board', 'commit_board', 'search_all', 'search_q') then 'view'
    when p_fn in ('busy_register', 'busy_set', 'busy_delete', 'busy_bcnb', 'shift_fix', 'pg_week_save') then 'shift'
  end;
$$;
create or replace function public._lock_name(p_area text) returns text
language sql immutable set search_path = '' as $$
  select case p_area when 'jobs' then 'Công việc' when 'input' then 'Nhập số liệu' when 'view' then 'Xem số liệu' when 'shift' then 'Ca và lịch bận' when 'push' then 'Thông báo' end;
$$;
create or replace function public._lock_req() returns void
language plpgsql stable security definer set search_path = '' as $$
declare a text; hit boolean := false;
begin
  begin   -- lỗi khi kiểm tra không được làm sập cả tool
    a := public._lock_area(substring(coalesce(current_setting('request.path', true), '') from '/rpc/([A-Za-z0-9_]+)$'));
    if a is null then return; end if;
    hit := public._lock_has(a);
  exception when others then return; end;
  if hit then raise exception 'Quản lý đang tạm khoá phần "%" của bạn. Cần dùng thì liên hệ quản lý.', public._lock_name(a); end if;
end $$;
grant execute on function public._lock_req() to public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_pre_request = ''public._lock_req''';
    notify pgrst, 'reload config';
  end if;
end $$;

-- ===== Bảng: phần bị khoá trả về rỗng (kể cả realtime) =====
do $$ declare t text; begin
  foreach t in array array['daily_results', 'revenue_entries', 'store_contest', 'store_contest_snapshots', 'monthly_targets', 'staff_targets', 'item_adjustments', 'bi_files', 'bi_proposals',
                           'media_reports', 'pg_reports', 'top1_reports', 'week_picks', 'score_log', 'staff_power'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists lock_view on public.%I', t);
      execute format('create policy lock_view on public.%I as restrictive for select to authenticated using (not (select public._lock_has(''view'')))', t);
    end if;
  end loop;
end $$;
drop policy if exists lock_jobs on public.jobs;
create policy lock_jobs on public.jobs as restrictive for select to authenticated using (not (select public._lock_has('jobs')));

-- ===== Đang khoá thì không bị phạt vì việc không làm được =====
create or replace function public._commit_due(p_staff text, p_d date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.shifts where staff_id = p_staff and d = p_d),
  sl as (select value v from public.settings where key = 'SHIFT_SLOTS'),
  st as (select coalesce(
      (select min(public._hm_min(x ->> 0)) from s, jsonb_array_elements(case when jsonb_typeof(to_jsonb(s.ranges)) = 'array' then to_jsonb(s.ranges) else '[]'::jsonb end) x),
      (select min(public._hm_min(split_part(sl.v ->> (i - 1), '-', 1))) from s, sl, unnest(s.slots) i)) m)
  select greatest((p_d::timestamp + make_interval(mins => st.m)) at time zone 'Asia/Ho_Chi_Minh', c.created_at) + make_interval(mins => coalesce((public._commit_rule() ->> 'grace')::int, 30))
  from st, public.day_commits c where st.m is not null and c.staff_id = p_staff and c.d = p_d and not public._locked(p_staff, 'jobs');
$$;
-- Việc tới hạn trong lúc khoá: miễn riêng dòng của người này (không đụng bạn cùng nhóm)
create or replace function public._lock_excuse() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.jobs j set status = 'done', excused = true, done_at = now(), done_by = 'khoa', late_min = 0, penalty = 0, note = 'Được miễn: đang bị khoá', updated_at = now()
    from public.staff_locks l
   where j.staff_id = l.staff_id and public._locked(l.staff_id, 'jobs') and j.status = 'todo' and j.excused is not true and j.due_at >= l.at and j.due_at <= now() + interval '6 minutes';
  get diagnostics n = row_count;
  return n;
end $$;

-- ===== Khoá / mở =====
create or replace function public._lock_lift(p_staff text, p_actor text, p_all boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.staff_locks;
begin
  select * into l from public.staff_locks where staff_id = p_staff for update;
  delete from public.staff_locks where staff_id = p_staff;
  if p_all then update public.memberships set active = true where staff_id = p_staff and role = 'employee' and not active;
  elsif l.kind in ('temp', 'quit') then update public.memberships set active = true where staff_id = p_staff and role = 'employee' and email = any(l.was) and not active; end if;
  if p_all or l.kind = 'quit' then update public.staff set hidden = false, updated_at = now() where id = p_staff and hidden; end if;
  insert into public.audit_log(actor, action, target, details) values (p_actor, 'STAFF_UNLOCK', p_staff, jsonb_strip_nulls(jsonb_build_object('kind', l.kind, 'areas', to_jsonb(l.areas))));
end $$;

create or replace function public.staff_lock_set(p_staff text, p_kind text, p_areas text[] default '{}', p_until timestamptz default null, p_reason text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; s public.staff; v_areas text[]; v_was text[]; l public.staff_locks;
begin
  m := public._require_member();
  if m.role <> 'owner' then raise exception 'Chỉ quản lý được khoá nhân viên.'; end if;
  select * into s from public.staff where id = p_staff for update;
  if s.id is null then raise exception 'Không tìm thấy nhân viên.'; end if;
  if exists (select 1 from public.memberships x where x.staff_id = p_staff and x.role <> 'employee') then raise exception 'Đây là tài khoản quản lý. Chỉnh ở Quản lý, mục Phân quyền.'; end if;
  if p_kind is null or p_kind not in ('part', 'temp', 'quit') then raise exception 'Kiểu khoá không hợp lệ.'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_areas from unnest(p_areas) x where public._lock_name(x) is not null;
  if p_kind = 'part' and cardinality(v_areas) = 0 then raise exception 'Chọn ít nhất 1 phần cần khoá.'; end if;
  if p_kind = 'quit' then p_until := null; end if;
  if p_until is not null and p_until <= now() then raise exception 'Ngày tự mở lại phải ở tương lai.'; end if;
  select * into l from public.staff_locks where staff_id = p_staff;
  if l.staff_id is not null then   -- đổi kiểu khoá: trả về như trước khi khoá rồi khoá theo kiểu mới
    if l.kind in ('temp', 'quit') then update public.memberships set active = true where staff_id = p_staff and role = 'employee' and email = any(l.was) and not active; end if;
    if l.kind = 'quit' then update public.staff set hidden = false, updated_at = now() where id = p_staff; end if;
    delete from public.staff_locks where staff_id = p_staff;
  end if;
  select coalesce(array_agg(email), '{}') into v_was from public.memberships where staff_id = p_staff and role = 'employee' and active;
  if p_kind = 'part' and cardinality(v_was) = 0 then raise exception 'Tài khoản này đang bị khoá đăng nhập. Bấm Mở lại trước.'; end if;
  insert into public.staff_locks(staff_id, kind, areas, until, reason, was, by_email)
  values (p_staff, p_kind, case when p_kind = 'part' then v_areas else '{}' end, p_until, left(trim(coalesce(p_reason, '')), 300), v_was, m.email);
  if p_kind <> 'part' then update public.memberships set active = false where staff_id = p_staff and role = 'employee' and active; end if;
  if p_kind = 'quit' then update public.staff set hidden = true, updated_at = now() where id = p_staff; end if;
  perform public._lock_excuse();
  insert into public.audit_log(actor, action, target, details) values (m.email, 'STAFF_LOCK', p_staff,
    jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'areas', to_jsonb(v_areas), 'until', p_until, 'reason', nullif(trim(coalesce(p_reason, '')), ''))));
  return jsonb_build_object('status', 'success', 'message', case p_kind when 'part' then 'Đã khoá ' || cardinality(v_areas) || ' phần của ' when 'temp' then 'Đã tạm khoá ' else 'Đã khoá và ẩn ' end || s.name);
end $$;

create or replace function public.staff_unlock(p_staff text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_name text; v_part boolean;
begin
  m := public._require_member();
  if m.role <> 'owner' then raise exception 'Chỉ quản lý được mở khoá nhân viên.'; end if;
  select name into v_name from public.staff where id = p_staff;
  if v_name is null then raise exception 'Không tìm thấy nhân viên.'; end if;
  if exists (select 1 from public.memberships x where x.staff_id = p_staff and x.role <> 'employee') then raise exception 'Đây là tài khoản quản lý. Chỉnh ở Quản lý, mục Phân quyền.'; end if;
  select kind = 'part' into v_part from public.staff_locks where staff_id = p_staff;
  perform public._lock_lift(p_staff, m.email, not coalesce(v_part, false));
  return jsonb_build_object('status', 'success', 'message', 'Đã mở lại cho ' || v_name);
end $$;

-- Người bị khoá xem được vì sao, tới khi nào (kể cả khi tài khoản đã tắt)
create or replace function public.my_lock() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', l.kind, 'areas', to_jsonb(l.areas), 'until', l.until, 'reason', l.reason)
    from public.memberships m join public.staff_locks l on l.staff_id = m.staff_id and (l.until is null or l.until > now())
   where m.email = lower(coalesce(auth.jwt() ->> 'email', '')) and m.role = 'employee' limit 1;
$$;
-- Ai không nhận thông báo đẩy: khoá phần Thông báo, khoá đăng nhập, hoặc không còn tài khoản nào hoạt động
create or replace function public._push_off() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s.id), '[]'::jsonb) from public.staff s
   where public._locked(s.id, 'push')
      or (exists (select 1 from public.memberships m where m.staff_id = s.id) and not exists (select 1 from public.memberships m where m.staff_id = s.id and m.active));
$$;
-- Tới giờ thì tự mở, và miễn việc tới hạn trong lúc khoá
create or replace function public._lock_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select staff_id from public.staff_locks where until is not null and until <= now() loop
    perform public._lock_lift(r.staff_id, 'tu-dong', false); n := n + 1;
  end loop;
  return jsonb_build_object('opened', n, 'excused', public._lock_excuse());
end $$;
-- Bật lại tài khoản ở Phân quyền / Tài khoản NV thì bỏ luôn khoá đăng nhập đang ghi
create or replace function public._lock_clear() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.staff_locks where staff_id = new.staff_id and kind in ('temp', 'quit');
  return null;
end $$;
drop trigger if exists memberships_lock_clear on public.memberships;
create trigger memberships_lock_clear after update of active on public.memberships for each row when (new.active and not old.active) execute function public._lock_clear();

revoke all on function public._locked(text, text), public._lock_excuse(), public._lock_lift(text, text, boolean), public._push_off(), public._lock_tick(), public._lock_clear(),
  public.staff_lock_set(text, text, text[], timestamptz, text), public.staff_unlock(text), public.my_lock() from public, anon, authenticated;
grant execute on function public.staff_lock_set(text, text, text[], timestamptz, text), public.staff_unlock(text), public.my_lock() to authenticated;
grant execute on function public._push_off() to service_role;
grant select on public.staff_locks to service_role;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('thidua-lock', '*/5 * * * *', 'select public._lock_tick()'); end if;
end $$;
