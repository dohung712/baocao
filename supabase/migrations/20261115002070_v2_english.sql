-- D139 (23/12/2026, chủ quản) Tab Tiếng Anh cho Topzone: 30 bài, mỗi ngày làm việc 1 bài, xong trước 23:00. Không thưởng, không trừ sao.
--  • Quên bài (đếm theo tuần, thứ 2 tới chủ nhật): lần 1 học bù và cảnh báo · lần 2 khoá đăng ký bận / OFF 1 tuần · lần 3 khoá 2 tuần · từ lần 4 gửi quản lý duyệt cho OFF ca
--  • Bài đã quên phải học bù trước rồi mới tới bài mới. Ngày OFF / chưa có lịch ca thì không giao bài
--  • Nội dung bài nằm ở v2/js/en-lessons.js, ở đây chỉ giữ tiến độ. Đổi luật: settings EN_RULE
create table if not exists public.en_days (
  staff_id text not null references public.staff(id) on delete cascade,
  d date not null,
  n int not null check (n between 1 and 60),      -- bài số mấy
  done_at timestamptz,
  score int,                                      -- % đúng phần kiểm tra (lần cao nhất)
  secs int not null default 0,                    -- thời gian học
  missed_at timestamptz,                          -- quá 23:00 chưa học
  miss_n int,                                     -- quên lần thứ mấy trong tuần
  lock_from date, lock_to date,                   -- khoá đăng ký bận / OFF
  excused_by text, note text not null default '',
  warned_at timestamptz, told_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (staff_id, d), unique (staff_id, n)
);
create index if not exists en_days_d on public.en_days (d desc);
alter table public.en_days enable row level security;
revoke all on public.en_days from public, anon, authenticated;
grant select on public.en_days to authenticated;
grant all on public.en_days to service_role;
drop policy if exists en_days_read on public.en_days;
create policy en_days_read on public.en_days for select to authenticated
  using (public.can_see_staff(staff_id));

create or replace function public._en_rule() returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"on": true, "from": "2026-12-24", "hm": "23:00", "warn": "20:30", "dept": "Topzone", "days": 30, "pass": 80}'::jsonb || coalesce((select value from public.settings where key = 'EN_RULE'), '{}'::jsonb);
$$;
create or replace function public._en_due(p_d date) returns timestamptz language sql stable security definer set search_path = '' as $$
  select (p_d::text || ' ' || (public._en_rule() ->> 'hm'))::timestamp at time zone 'Asia/Ho_Chi_Minh';
$$;
-- NV thuộc siêu thị học, đang làm, có tài khoản
create or replace function public._en_learner(p_staff text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s join public.memberships m on m.staff_id = s.id and m.active and m.role = 'employee'
                  where s.id = p_staff and not s.hidden and s.dept = public._en_rule() ->> 'dept');
$$;
create or replace function public._en_work(p_staff text, p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shifts s where s.staff_id = p_staff and s.d = p_d
                  and (cardinality(s.slots) > 0 or coalesce(jsonb_array_length(case when jsonb_typeof(to_jsonb(s.ranges)) = 'array' then to_jsonb(s.ranges) end), 0) > 0));
$$;
-- Giao bài kế tiếp cho 1 ngày làm việc (1 ngày 1 bài)
create or replace function public._en_assign(p_staff text, p_d date) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb := public._en_rule(); v_n int;
begin
  if not coalesce((r ->> 'on')::boolean, true) or p_d < (r ->> 'from')::date or now() > public._en_due(p_d) then return; end if;
  if exists (select 1 from public.en_days where staff_id = p_staff and d = p_d) or not public._en_learner(p_staff) or not public._en_work(p_staff, p_d) then return; end if;
  select coalesce(max(n), 0) + 1 into v_n from public.en_days where staff_id = p_staff;
  if v_n > (r ->> 'days')::int then return; end if;
  insert into public.en_days(staff_id, d, n) values (p_staff, p_d, v_n) on conflict do nothing;
end $$;
-- Đếm lại các lần quên trong tuần: nguồn duy nhất của miss_n, khoá đăng ký và thẻ ở trang Duyệt (quản lý miễn 1 lần thì các lần sau tụt theo)
create or replace function public._en_recount(p_staff text, p_week date) returns void
language plpgsql security definer set search_path = '' as $$
declare c record; k int := 0; v_base date; v_from date; v_to date; v_txt text;
begin
  for c in select * from public.en_days where staff_id = p_staff and d between p_week and p_week + 6 and missed_at is not null order by d for update loop
    if c.excused_by is not null then
      update public.en_days set miss_n = null, lock_from = null, lock_to = null, updated_at = now() where staff_id = p_staff and d = c.d;
      update public.agent_items set status = 'done', note = 'Đã miễn', decided_at = now(), decided_by = c.excused_by, updated_at = now() where key in ('enmiss:' || p_staff || ':' || c.d, 'enoff:' || p_staff || ':' || c.d) and status = 'open';
      continue;
    end if;
    k := k + 1; v_from := null; v_to := null;
    if k = 2 then   -- hạn đăng ký tuần sau đã qua thì khoá tuần kế tiếp để còn tác dụng (giống cam kết trễ)
      v_base := case when c.missed_at > public.busy_deadline(p_week + 7) then p_week + 14 else p_week + 7 end;
      v_from := v_base; v_to := v_base + 6;
    elsif k >= 3 then v_from := v_base; v_to := v_base + 13; end if;
    update public.en_days set miss_n = k, lock_from = v_from, lock_to = v_to, updated_at = now() where staff_id = p_staff and d = c.d;
    v_txt := format('%s, bài %s', to_char(c.d, 'DD/MM'), c.n) || case when v_from is null then '. Học bù ngày làm việc kế tiếp' else format('. Khoá đăng ký bận / OFF từ %s tới %s', to_char(v_from, 'DD/MM'), to_char(v_to, 'DD/MM')) end;
    insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
    values ('enmiss:' || p_staff || ':' || c.d, 'en_miss', p_staff, format('Quên bài Tiếng Anh lần %s trong tuần', k), v_txt, jsonb_build_object('d', c.d, 'n', k), false, false)
    on conflict (key) do update set title = excluded.title, detail = excluded.detail, data = excluded.data, updated_at = now(),
      status = case when public.agent_items.note = 'Đã miễn' then 'open' else public.agent_items.status end, note = case when public.agent_items.note = 'Đã miễn' then '' else public.agent_items.note end;   -- bỏ miễn → hiện lại
    if k >= 4 then
      insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
      values ('enoff:' || p_staff || ':' || c.d, 'en_off', p_staff, format('Quên bài Tiếng Anh lần %s trong tuần: cho OFF ca', k), 'Chọn ngày cho OFF. Bỏ qua thì ca giữ nguyên.', jsonb_build_object('d', c.d, 'n', k), true, false)
      on conflict (key) do update set title = excluded.title, data = excluded.data, status = 'open', note = '', decided_at = null, decided_by = null, updated_at = now()
        where public.agent_items.status = 'done' and public.agent_items.note in ('Đã miễn', 'Đếm lại, chưa tới lần 4');   -- chỉ mở lại mục tool tự đóng, quản lý đã quyết thì thôi
    else
      update public.agent_items set status = 'done', note = 'Đếm lại, chưa tới lần 4', decided_at = now(), decided_by = 'tro-ly', updated_at = now() where key = 'enoff:' || p_staff || ':' || c.d and status = 'open';
    end if;
  end loop;
end $$;
-- Quá 23:00 mà chưa học → ghi quên (mốc giờ = đúng hạn). Hôm đó đổi thành OFF thì bỏ bài, không tính
create or replace function public._en_close(p_staff text) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  delete from public.en_days e where e.staff_id = p_staff and e.done_at is null and e.missed_at is null and not public._en_work(e.staff_id, e.d)
     and not exists (select 1 from public.en_days x where x.staff_id = e.staff_id and x.n > e.n);
  for c in select d from public.en_days where staff_id = p_staff and done_at is null and missed_at is null and public._en_due(d) < now() order by d loop
    update public.en_days set missed_at = public._en_due(c.d), updated_at = now() where staff_id = p_staff and d = c.d;
    perform public._en_recount(p_staff, date_trunc('week', c.d)::date);
  end loop;
end $$;

-- NV mở trang: bài hôm nay, bài phải học bù, tiến độ, tuần này quên mấy lần, tuần nào bị khoá
create or replace function public.en_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); r jsonb := public._en_rule(); w date := date_trunc('week', public.vn_today())::date;
begin
  m := public._require_member();
  if m.staff_id is null or not coalesce((r ->> 'on')::boolean, true) or not public._en_learner(m.staff_id) then return jsonb_build_object('on', false, 'rule', r); end if;
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, t);
  return jsonb_build_object('on', true, 'rule', r, 'today', t, 'due', public._en_due(t), 'work', public._en_work(m.staff_id, t),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', e.d, 'n', e.n, 'done', e.done_at, 'score', e.score, 'missed', e.missed_at is not null, 'miss_n', e.miss_n, 'excused', e.excused_by is not null) order by e.n) from public.en_days e where e.staff_id = m.staff_id), '[]'::jsonb),
    'week_miss', (select count(*) from public.en_days e where e.staff_id = m.staff_id and e.miss_n is not null and e.d >= w),
    'locks', coalesce((select jsonb_agg(jsonb_build_object('from', x.lock_from, 'to', x.lock_to)) from (select lock_from, max(lock_to) lock_to from public.en_days where staff_id = m.staff_id and lock_to >= t group by 1 order by 1) x), '[]'::jsonb));
end $$;
-- NV học xong 1 bài: phải đạt điểm, phải xong bài cũ trước. Học lại bài đã xong chỉ ghi điểm cao hơn
create or replace function public.en_finish(p_n int, p_score int, p_secs int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; e public.en_days; r jsonb := public._en_rule(); v_first int; v_left int;
begin
  m := public._require_member();
  if m.staff_id is null or m.role <> 'employee' then raise exception 'Chỉ nhân viên học mới được ghi kết quả.'; end if;
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, public.vn_today());
  select * into e from public.en_days where staff_id = m.staff_id and n = p_n for update;
  if e.staff_id is null then raise exception 'Bài % chưa tới ngày học. Bạn học trước để luyện thêm được, chưa tính vào tiến độ.', p_n; end if;
  if coalesce(p_score, 0) < (r ->> 'pass')::int then raise exception 'Cần đúng từ % phần trăm mới qua bài.', r ->> 'pass'; end if;
  if e.done_at is null then
    select min(n) into v_first from public.en_days where staff_id = m.staff_id and done_at is null;
    if v_first < p_n then raise exception 'Học bù bài % trước rồi mới tới bài %.', v_first, p_n; end if;
  end if;
  update public.en_days set done_at = coalesce(done_at, now()), score = greatest(coalesce(score, 0), least(p_score, 100)), secs = secs + least(greatest(coalesce(p_secs, 0), 0), 7200), updated_at = now()
   where staff_id = m.staff_id and n = p_n;
  select count(*) into v_left from public.en_days where staff_id = m.staff_id and done_at is null;
  return jsonb_build_object('status', 'success', 'left', v_left, 'makeup', e.missed_at is not null, 'message', case when e.missed_at is not null then format('Đã học bù bài %s', p_n) else format('Xong bài %s', p_n) end);
end $$;
-- Quản lý miễn / bỏ miễn 1 lần quên (bài vẫn phải học bù)
create or replace function public.en_excuse(p_staff text, p_d date, p_on boolean default true, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v int;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') or not public.can_see_staff(p_staff) then raise exception 'Chỉ quản lý được miễn.'; end if;
  update public.en_days set excused_by = case when p_on then m.email end, note = left(coalesce(p_note, ''), 200), updated_at = now() where staff_id = p_staff and d = p_d and missed_at is not null;
  get diagnostics v = row_count; if v = 0 then raise exception 'Ngày này bạn đó không quên bài.'; end if;
  perform public._en_recount(p_staff, date_trunc('week', p_d)::date);
  insert into public.audit_log(actor, action, target, details) values (m.email, 'EN_EXCUSE', p_staff, jsonb_build_object('d', p_d, 'on', p_on));
  return jsonb_build_object('status', 'success', 'message', case when p_on then 'Đã miễn, tool đếm lại các lần quên trong tuần' else 'Đã bỏ miễn' end);
end $$;
-- Máy chủ gọi mỗi 5 phút (06:00 – 22:15): giao bài, ghi quên, trả danh sách cần nhắc (1 lần, 20:30) và cần báo quên (sáng hôm sau, từ 08:00)
create or replace function public.en_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record; t date := public.vn_today(); r jsonb := public._en_rule(); v_hm text := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'); v_warn jsonb; v_miss jsonb;
begin
  if not coalesce((r ->> 'on')::boolean, true) or t < (r ->> 'from')::date then return '{}'::jsonb; end if;
  for s in select id from public.staff where dept = r ->> 'dept' and not hidden loop
    perform public._en_close(s.id); perform public._en_assign(s.id, t);
  end loop;
  if v_hm >= r ->> 'warn' then
    with u as (update public.en_days e set warned_at = now() where e.d = t and e.done_at is null and e.missed_at is null and e.warned_at is null returning e.staff_id, e.n)
    select jsonb_agg(jsonb_build_object('staff_id', u.staff_id, 'n', u.n, 'hm', r ->> 'hm', 'owe', (select count(*) from public.en_days o where o.staff_id = u.staff_id and o.done_at is null and o.missed_at is not null),
      'week_miss', (select count(*) from public.en_days o where o.staff_id = u.staff_id and o.miss_n is not null and o.d >= date_trunc('week', t)::date))) into v_warn from u;
  end if;
  if v_hm >= '08:00' then
    with u as (update public.en_days e set told_at = now() where e.miss_n is not null and e.told_at is null and e.d >= t - 3 returning e.*)
    select jsonb_agg(jsonb_build_object('staff_id', staff_id, 'n', n, 'k', miss_n, 'd', d, 'done', done_at is not null, 'lock_from', lock_from, 'lock_to', lock_to)) into v_miss from u;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('warn', v_warn, 'miss', v_miss));
end $$;

-- ---------- Khoá đăng ký bận / OFF: gộp 2 lý do (cam kết trễ D131, quên Tiếng Anh D139) ----------
create or replace function public._busy_lock_why(p_staff text, p_d date) returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.day_commits where staff_id = p_staff and lock_week = date_trunc('week', p_d)::date) then 'Bạn nhận cam kết trễ từ 3 lần trong tháng'
    when exists (select 1 from public.en_days where staff_id = p_staff and miss_n is not null and date_trunc('week', p_d)::date between lock_from and lock_to) then 'Bạn quên bài Tiếng Anh từ 2 lần trong tuần' end;
$$;
create or replace function public._busy_locked(p_staff text, p_d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select public._busy_lock_why(p_staff, p_d) is not null;
$$;
create or replace function public.busy_gate(p_staff text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_why jsonb;
begin
  perform public._member_for_staff(p_staff);
  select coalesce(jsonb_object_agg(w::text, why), '{}'::jsonb) into v_why from (
    select w::date w, public._busy_lock_why(p_staff, w::date) why from generate_series(date_trunc('week', public.vn_today())::date, date_trunc('week', public.vn_today())::date + 35, interval '7 days') w) x where why is not null;
  return public._busy_need(p_staff) || jsonb_build_object('locks', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(v_why) k), 'why', v_why);
end $$;

-- busy_set: chỉ đổi câu báo khoá theo lý do
create or replace function public.busy_set(p_staff text, p_date date, p_type text, p_shifts integer[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_n int; v_max int := public.setting_num('BUSY_MAX_STORE', 2)::int; v_dl timestamptz; v_old public.busy; v_sh int[]; v_dept text; g jsonb; v_need boolean := false; v_txt text; v_name text; v_key text := 'busyok:' || p_staff || ':' || p_date;
begin
  m := public._member_for_staff(p_staff);
  if p_type not in ('OFF', 'BAN', 'NONE') then raise exception 'Loại không hợp lệ.'; end if;
  if m.role = 'employee' then
    if p_date < public.vn_today() then raise exception 'Không sửa được ngày đã qua.'; end if;
    if public.setting_text('BUSY_LOCK_ENABLED', 'true') = 'true' then
      v_dl := public.busy_deadline(p_date);
      if now() > v_dl then
        raise exception 'Đã quá hạn đăng ký bận/OFF cho tuần % (hạn % %). Liên hệ quản lý để đăng ký hộ.',
          to_char(date_trunc('week', p_date), 'DD/MM'), public.setting_text('BUSY_DEADLINE_HM', '12:00'), public._busy_thu(v_dl) || ' ' || to_char(v_dl at time zone 'Asia/Ho_Chi_Minh', 'DD/MM');
      end if;
    end if;
  end if;
  select * into v_old from public.busy where staff_id = p_staff and busy_date = p_date;
  if p_type = 'NONE' then
    delete from public.busy where staff_id = p_staff and busy_date = p_date;
    update public.agent_items set status = 'done', note = 'NV đã bỏ đăng ký', decided_at = now(), decided_by = m.email, updated_at = now() where key = v_key and status = 'open';
    return jsonb_build_object('status', 'success', 'message', 'Đã bỏ đăng ký ngày ' || to_char(p_date, 'DD/MM'));
  end if;
  v_sh := case when p_type = 'OFF' then '{}' else array(select distinct x from unnest(coalesce(p_shifts, '{}')) x where x between 1 and 6 order by x) end;
  if p_type = 'BAN' and cardinality(v_sh) = 0 then
    raise exception 'Chọn ca bận (Ca 1–6) rồi mới đăng ký được. Nghỉ cả ngày thì chọn OFF.';
  end if;
  if m.role = 'employee' then
    if v_old.id is not null and v_old.type = p_type and v_old.shifts = v_sh then
      return jsonb_build_object('status', 'success', 'pending', v_old.need_ok and v_old.off_ok is null, 'message', 'Đăng ký ngày ' || to_char(p_date, 'DD/MM') || ' giữ nguyên');
    end if;
    if public._busy_locked(p_staff, p_date) then
      raise exception '% nên tuần % – % không đăng ký bận / OFF được. Cần nghỉ thì gặp quản lý.', public._busy_lock_why(p_staff, p_date),
        to_char(date_trunc('week', p_date), 'DD/MM'), to_char(date_trunc('week', p_date)::date + 6, 'DD/MM');
    end if;
    g := public._busy_need(p_staff); v_need := coalesce((g ->> 'need')::boolean, false);
  end if;
  if v_old.id is null and m.role = 'employee' then
    select dept into v_dept from public.staff where id = p_staff;
    select count(*) into v_n from public.busy b join public.staff s on s.id = b.staff_id
      where b.busy_date = p_date and not s.hidden and b.staff_id <> p_staff and coalesce(s.dept, '') = coalesce(v_dept, '')
        and not (b.need_ok and b.off_ok is false);   -- đăng ký quản lý không duyệt thì không chiếm chỗ
    if v_n >= v_max then
      return jsonb_build_object('status', 'full', 'message', format('Ngày %s siêu thị %s đã đủ %s người đăng ký bận / OFF — liên hệ quản lý.', to_char(p_date, 'DD/MM'), coalesce(nullif(v_dept, ''), 'của bạn'), v_max));
    end if;
  end if;
  v_txt := case when p_type = 'OFF' then 'OFF' else 'bận ca ' || array_to_string(v_sh, ', ') end;
  insert into public.busy(busy_date, staff_id, type, shifts, created_by, need_ok) values (p_date, p_staff, p_type, v_sh, m.email, v_need)
  on conflict (busy_date, staff_id) do update set type = excluded.type, shifts = excluded.shifts, created_by = excluded.created_by, need_ok = excluded.need_ok,
    off_ok = case when excluded.need_ok or public.busy.need_ok then null else public.busy.off_ok end;
  if v_need then
    select name into v_name from public.staff where id = p_staff;
    insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
    values (v_key, 'busy_ok', p_staff, 'Xin ' || v_txt || ' ngày ' || to_char(p_date, 'DD/MM'),
            format('Siêu thị dự kiến %s%%, đích %s%%. Bạn này dự kiến %s.', round((g ->> 'fc')::numeric), g ->> 'goal', coalesce(round((g ->> 'mine')::numeric)::text || '%', 'chưa có số')),
            jsonb_build_object('d', p_date, 'type', p_type, 'shifts', to_jsonb(v_sh), 'txt', v_txt, 'name', v_name), true, false)
    on conflict (key) do update set title = excluded.title, detail = excluded.detail, data = excluded.data, status = 'open', decided_at = null, decided_by = null,
      note = '', digest_at = null, alerted_at = null, created_at = now(), updated_at = now();
    return jsonb_build_object('status', 'success', 'pending', true, 'message', format('Đã gửi xin %s ngày %s. Quản lý CHƯA DUYỆT, chưa tính là đăng ký thành công.', v_txt, to_char(p_date, 'DD/MM')));
  end if;
  update public.agent_items set status = 'done', note = 'Không cần duyệt nữa', decided_at = now(), decided_by = m.email, updated_at = now() where key = v_key and status = 'open';
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu ' || v_txt || ' ngày ' || to_char(p_date, 'DD/MM'));
end $$;

-- agent_decide: thêm loại en_off
create or replace function public.agent_decide(p_ids bigint[], p_action text, p_due timestamptz default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it public.agent_items; j public.jobs; n int := 0; v_due timestamptz; v_notify jsonb := '[]'::jsonb; v_msg text; r public.roadshow; v_off date;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được duyệt.'; end if;
  if p_action not in ('approve', 'close', 'reject', 'excuse') then raise exception 'Thao tác không hợp lệ.'; end if;
  for it in select * from public.agent_items where id = any(p_ids[1:200]) and status = 'open' for update loop
    if it.staff_id is not null and not public.can_see_staff(it.staff_id) then continue; end if;
    j := null;
    if it.job_id is not null then select * into j from public.jobs where id = it.job_id for update; end if;
    v_msg := null;
    if it.kind = 'shift_fix' then
      if p_action = 'approve' then
        perform public._shift_apply(it.staff_id, (it.data ->> 'd')::date,
          case when jsonb_typeof(it.data -> 'slots') = 'array' then array(select e::int from jsonb_array_elements_text(it.data -> 'slots') e) end,
          case when jsonb_typeof(it.data -> 'ranges') = 'array' then it.data -> 'ranges' end, true, m.email);
        perform public._commit_late_recheck(it.staff_id, (it.data ->> 'd')::date);
        v_msg := format('Đã duyệt sửa ca ↔ ngày %s: %s', to_char((it.data ->> 'd')::date, 'DD/MM'), it.data ->> 'new');
      elsif p_action = 'reject' then
        v_msg := format('Yêu cầu sửa ca ngày %s chưa được duyệt — giữ ca %s', to_char((it.data ->> 'd')::date, 'DD/MM'), it.data ->> 'old')
                 || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
      end if;
    elsif it.kind = 'busy_ok' then   -- D131: đăng ký bận / OFF khi siêu thị dưới đích
      if p_action in ('approve', 'reject') then
        update public.busy set off_ok = (p_action = 'approve'), off_by = m.email, off_at = now()
         where staff_id = it.staff_id and busy_date = (it.data ->> 'd')::date and need_ok;
        if found then
          v_msg := case when p_action = 'approve' then 'Quản lý đã duyệt ' else 'Quản lý không duyệt ' end || (it.data ->> 'txt') || ' ngày ' || to_char((it.data ->> 'd')::date, 'DD/MM')
                   || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
        end if;
      end if;
    elsif it.kind = 'en_off' then   -- D139: quên bài Tiếng Anh từ lần 4 trong tuần → quản lý chọn ngày cho OFF ca
      if p_action = 'approve' then
        v_off := (p_due at time zone 'Asia/Ho_Chi_Minh')::date;
        if v_off is null or v_off <= public.vn_today() then raise exception 'Chọn ngày OFF từ ngày mai trở đi.'; end if;
        perform public._shift_apply(it.staff_id, v_off, '{}'::int[], null, true, m.email);
        v_msg := format('Quản lý cho OFF ca ngày %s vì quên bài Tiếng Anh %s lần trong tuần', to_char(v_off, 'DD/MM'), it.data ->> 'n');
      end if;
    elsif it.kind = 'rs_move' then
      if p_action = 'approve' then
        r := public._rs_do_move((it.data ->> 'rs_id')::bigint, (it.data ->> 'to_date')::date, it.data ->> 'to_time', m.email);
        v_msg := format('Đồng ý dời Roadshow sang %s ngày %s', r.rs_time, to_char(r.rs_date, 'DD/MM'));
      elsif p_action = 'reject' then
        v_msg := format('Yêu cầu dời Roadshow %s %s chưa được duyệt — giữ lịch cũ', it.data ->> 'from_time', to_char((it.data ->> 'from_date')::date, 'DD/MM'))
                 || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
      end if;
    elsif p_action = 'excuse' and j.id is not null then
      -- D61: QL miễn thẳng việc trễ / bỏ lỡ (không cần NV xin miễn), hoàn sao đã trừ
      if public._job_excuse(j, m.email, coalesce(nullif(trim(p_note), ''), 'QL miễn')) > 0 then v_msg := 'Được miễn việc "' || j.title || '"'; end if;
    elsif p_action = 'approve' and j.id is not null then
      if it.kind = 'late' then
        if j.status = 'done' and not j.excused then v_msg := null;
        else
          v_due := coalesce(p_due, now() + interval '2 hours');
          if v_due <= now() then raise exception 'Hạn nộp bù phải sau bây giờ.'; end if;
          perform public._agent_clone(j, v_due, 'Nộp bù: ', 'agent:' || m.email);
          update public.jobs set status = 'missed', note = left('Cho nộp bù đến ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Được nộp bù "' || j.title || '" đến ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
        end if;
      elsif it.kind = 'req_delay' then
        v_due := coalesce(p_due, (it.data ->> 'due_new')::timestamptz);
        if j.status = 'todo' and not j.excused and v_due > now() then
          perform public._agent_clone(j, v_due, case when j.title like '↔ %' then '' else '↔ ' end, 'agent:' || m.email);
          update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, late_min = 0,
                 note = left('↔ Dời hạn sang ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Đồng ý dời hạn "' || j.title || '" sang ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
        end if;
      elsif it.kind = 'req_excuse' then
        if j.status = 'todo' then
          update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, late_min = 0,
                 note = left('Được miễn: ' || it.detail, 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Được miễn việc "' || j.title || '"';
        end if;
      end if;
    elsif p_action = 'reject' and it.kind in ('shot_check', 'photo_flag') and j.id is not null then
      v_due := coalesce(p_due, now() + interval '2 hours');
      update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = v_due,
             pushed_at = null, reminded_at = null, remind5_at = null, overdue_at = null, nag_at = null, escalated_at = null,
             note = left('QL yêu cầu nộp lại: ' || case when it.kind = 'photo_flag' then 'ảnh báo cáo chưa đạt' else 'ảnh chưa đúng ảnh chụp màn hình báo cáo' end || case when coalesce(p_note, '') <> '' then ' (' || p_note || ')' else '' end, 1000), updated_at = now()
       where status = 'done' and not excused and (id = j.id or (j.group_key is not null and group_key = j.group_key and done_staff is not distinct from j.done_staff));
      v_msg := 'Ảnh báo cáo "' || j.title || '" ' || case when it.kind = 'photo_flag' then 'chưa đạt (ảnh không đúng việc / ảnh cũ / ảnh trùng)' else 'chưa đúng ảnh chụp màn hình' end || ' — nộp lại trước ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
    elsif p_action = 'reject' and it.kind in ('req_delay', 'req_excuse') and j.id is not null then
      v_msg := 'Yêu cầu ' || case when it.kind = 'req_delay' then 'dời hạn' else 'miễn' end || ' "' || j.title || '" chưa được duyệt' || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
    end if;
    update public.agent_items set status = case p_action when 'approve' then 'approved' when 'excuse' then 'approved' when 'reject' then 'rejected' else 'done' end,
           decided_at = now(), decided_by = m.email, note = left(coalesce(p_note, ''), 500), updated_at = now()
     where id = it.id;
    if v_msg is not null and it.staff_id is not null then
      v_notify := v_notify || jsonb_build_object('staff_id', it.staff_id, 'job_id', it.job_id, 'text', v_msg,
                    'group', coalesce((select jsonb_agg(staff_id) from public.jobs where j.group_key is not null and group_key = j.group_key), jsonb_build_array(it.staff_id)));
    end if;
    n := n + 1;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'AGENT_DECIDE', array_to_string(p_ids, ','), jsonb_build_object('action', p_action, 'n', n));
  return jsonb_build_object('status', 'success', 'n', n, 'notify', v_notify,
    'message', case when n = 0 then 'Không còn mục nào chờ duyệt' else format('Đã xử lý %s mục', n) end);
end $$;

revoke execute on function public._en_rule(), public._en_due(date), public._en_learner(text), public._en_work(text, date), public._en_assign(text, date), public._en_recount(text, date), public._en_close(text),
  public._busy_lock_why(text, date), public._busy_locked(text, date), public.en_tick() from public, anon, authenticated;
grant execute on function public.en_tick() to service_role;
revoke execute on function public.en_state(), public.en_finish(int, int, int), public.en_excuse(text, date, boolean, text), public.busy_gate(text), public.busy_set(text, date, text, integer[]),
  public.agent_decide(bigint[], text, timestamptz, text) from public, anon;
grant execute on function public.en_state(), public.en_finish(int, int, int), public.en_excuse(text, date, boolean, text), public.busy_gate(text), public.busy_set(text, date, text, integer[]),
  public.agent_decide(bigint[], text, timestamptz, text) to authenticated;
