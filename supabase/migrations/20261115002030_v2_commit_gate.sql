-- D131 (19/12/2026, chủ quản chốt)
--  1. Siêu thị có doanh thu dự kiến cuối tháng dưới đích (STORE_GOAL: 12/2026 115%, từ 01/2027 130%): NV đăng ký bận / OFF phải được quản lý duyệt mới tính.
--     NV có dự kiến cá nhân từ đích trở lên thì đăng ký như bình thường. TGDĐ và Topzone xét riêng, theo số BI mới nhất.
--  2. Cam kết hằng ngày: nhận trong 30 phút đầu ca. Nhận trễ: lần 1 trong tháng nhắc, lần 2 trừ 100 sao, từ lần 3 khoá đăng ký bận / OFF tuần tiếp theo.
--     Chưa nhận cam kết thì chưa hoàn tất được việc khác. Cuối ngày báo cáo % hoàn thành cam kết và hành động đã làm.
--  3. NV tự sửa ca (hôm qua tới 4 tuần tới) đổi ngay, không cần duyệt; riêng sửa thành OFF vẫn gửi quản lý.
insert into public.settings(key, value) values ('COMMIT_RULE', '{"on": true, "from": "2026-12-20", "grace": 30, "star": 100, "lock_from": 3}'::jsonb) on conflict (key) do nothing;

alter table public.busy add column if not exists need_ok boolean not null default false;   -- true = chỉ tính khi off_ok = true
alter table public.day_commits add column if not exists created_at timestamptz not null default now();
alter table public.day_commits add column if not exists late_at timestamptz;    -- lúc ghi trễ
alter table public.day_commits add column if not exists late_n int;             -- lần trễ thứ mấy trong tháng
alter table public.day_commits add column if not exists late_star int not null default 0;
alter table public.day_commits add column if not exists lock_week date;         -- thứ 2 của tuần bị khoá đăng ký bận / OFF
alter table public.day_commits add column if not exists warned_at timestamptz;
alter table public.day_commits add column if not exists told_at timestamptz;    -- đã đẩy thông báo trễ
alter table public.day_commits add column if not exists rep jsonb;              -- báo cáo cuối ngày {rev, rev_pct, items:[{n,q,sl,got,pct}], pct, acts, at}

-- ---------- 1. Siêu thị dưới đích ----------
create or replace function public._busy_need(p_staff text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_ch text; f record; c record; g jsonb; mo jsonb; v_goal numeric; v_fc numeric; v_me numeric;
begin
  select case dept when 'TGDĐ' then 'TGD' when 'Topzone' then 'AAR' end into v_ch from public.staff where id = p_staff;
  if v_ch is null or public.setting_text('BUSY_GATE_ON', 'true') = 'false' then return jsonb_build_object('need', false); end if;
  select data, data_through, left(month, 7) ym into f from public.bi_files
   where kind = 'store_revenue' and status = 'ok' and channel = v_ch and data_through is not null and coalesce(data ->> 'view', '') <> 'day'
     and coalesce(data #>> '{_check,hold}', 'false') <> 'true' and coalesce(nullif(data #>> '{revenue,target}', '')::numeric, 0) > 0
   order by data_through desc, captured_at desc nulls last limit 1;
  if f.ym is null then return jsonb_build_object('need', false); end if;
  g := coalesce((select value from public.settings where key = 'STORE_GOAL'), '{}'::jsonb); mo := coalesce(g -> 'months' -> f.ym, '{}'::jsonb);
  v_goal := greatest(100, least(300, coalesce((mo ->> 'rev')::numeric, (mo ->> 'pct')::numeric, (g ->> 'rev')::numeric, (g ->> 'pct')::numeric, 120)));
  v_fc := coalesce(nullif(f.data #>> '{revenue,forecast}', '')::numeric,
            (f.data #>> '{revenue,dt_qd}')::numeric * (f.data ->> 'days_total')::numeric / nullif((f.data ->> 'days_elapsed')::numeric, 0)) * 100 / (f.data #>> '{revenue,target}')::numeric;
  if v_fc is null then return jsonb_build_object('need', false); end if;
  select data into c from public.bi_files
   where kind = 'staff_card' and status = 'ok' and staff_id = p_staff and left(month, 7) = f.ym and data_through is not null and coalesce(data #>> '{_check,hold}', 'false') <> 'true'
   order by data_through desc, captured_at desc nulls last limit 1;
  if found then
    v_me := (c.data #>> '{staff,revenue_qd}')::numeric * 100 / nullif((c.data #>> '{staff,revenue_target}')::numeric, 0) * (c.data ->> 'days_total')::numeric / nullif((c.data ->> 'days_elapsed')::numeric, 0);
  end if;
  return jsonb_build_object('need', v_fc < v_goal and coalesce(v_me, 0) < v_goal, 'low', v_fc < v_goal, 'ch', v_ch, 'fc', round(v_fc, 1), 'goal', v_goal, 'mine', round(v_me, 1), 'through', f.data_through);
end $$;

-- Tuần chứa ngày này có đang bị khoá đăng ký vì nhận cam kết trễ không
create or replace function public._busy_locked(p_staff text, p_d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.day_commits where staff_id = p_staff and lock_week = date_trunc('week', p_d)::date);
$$;

-- Cho trang Lịch bận: {need, low, fc, goal, mine, locks: [thứ 2 các tuần bị khoá]}
create or replace function public.busy_gate(p_staff text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._member_for_staff(p_staff);
  return public._busy_need(p_staff) || jsonb_build_object('locks', coalesce((select jsonb_agg(distinct lock_week) from public.day_commits where staff_id = p_staff and lock_week >= public.vn_today() - 6), '[]'::jsonb));
end $$;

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
      raise exception 'Bạn nhận cam kết trễ từ 3 lần trong tháng nên tuần % – % không đăng ký bận / OFF được. Cần nghỉ thì gặp quản lý.',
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

-- Đổi BCNB không làm mất quyết định của quản lý khi đăng ký thuộc loại phải duyệt
create or replace function public.busy_bcnb(p_staff text, p_date date, p_bcnb boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; b public.busy;
begin
  m := public._member_for_staff(p_staff);
  if m.role = 'employee' and p_date < public.vn_today() then raise exception 'Không sửa được ngày đã qua.'; end if;
  select * into b from public.busy where staff_id = p_staff and busy_date = p_date;
  if b.id is null or b.type <> 'OFF' then raise exception 'Ngày này chưa đăng ký OFF.'; end if;
  update public.busy set bcnb = coalesce(p_bcnb, false), off_ok = case when m.role = 'employee' and not b.need_ok then null else off_ok end where id = b.id;
  return jsonb_build_object('status', 'success', 'message',
    case when p_bcnb then 'Đã ghi nhận đã gửi BCNB xin OFF ngày ' else 'Đã bỏ đánh dấu BCNB ngày ' end || to_char(p_date, 'DD/MM'));
end $$;

create or replace function public.busy_off_decide(p_staff text, p_date date, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; b public.busy; v_t text;
begin
  m := public._job_mgr();
  if not public.can_see_staff(p_staff) then raise exception 'Không có quyền với nhân viên này.'; end if;
  select * into b from public.busy where staff_id = p_staff and busy_date = p_date;
  if b.id is null or (b.type <> 'OFF' and not b.need_ok) then raise exception 'Ngày này không có đăng ký cần duyệt.'; end if;
  v_t := case when b.type = 'OFF' then 'OFF ' else 'bận ca ' || array_to_string(b.shifts, ', ') || ' ' end || to_char(p_date, 'DD/MM');
  update public.busy set off_ok = p_ok, off_by = m.email, off_at = now() where id = b.id;
  if b.need_ok then
    update public.agent_items set status = case when p_ok is null then 'open' when p_ok then 'approved' else 'rejected' end,
           decided_at = case when p_ok is null then null else now() end, decided_by = case when p_ok is null then null else m.email end, updated_at = now()
     where key = 'busyok:' || p_staff || ':' || p_date;
  end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'OFF_DECIDE', p_staff, jsonb_build_object('date', p_date, 'ok', p_ok));
  return jsonb_build_object('status', 'success', 'text', case when p_ok then 'Quản lý đã duyệt ' || v_t when p_ok = false then 'Quản lý không duyệt ' || v_t end,
    'message', case when p_ok then '✅ Đã duyệt ' when p_ok = false then '⛔ Không duyệt ' else 'Đã chuyển về chờ xét ' end || v_t);
end $$;

-- Đăng ký chưa được duyệt thì chưa tính là bận khi so với lịch ca
create or replace function public._shift_conflicts(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', s.staff_id, 'name', st.name, 'd', s.d, 'slots', to_jsonb(s.slots), 'busy', to_jsonb(b.shifts),
           'kind', case when b.type = 'OFF' then 'off' when cardinality(b.shifts) = 0 then 'ban_unknown' else 'ban' end,
           'overlap', to_jsonb(array(select x from unnest(s.slots) x where b.type = 'OFF' or x = any(b.shifts) order by x)))
         order by s.d, st.name), '[]'::jsonb)
  from public.shifts s
  join public.busy b on b.staff_id = s.staff_id and b.busy_date = s.d and (not b.need_ok or b.off_ok is true)
  join public.staff st on st.id = s.staff_id and not st.hidden
  where s.d between p_from and p_to and cardinality(s.slots) > 0
    and (b.type = 'OFF' or cardinality(b.shifts) = 0 or s.slots && b.shifts);
$$;

-- ---------- 2. Cam kết đầu ca ----------
create or replace function public._commit_rule() returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"on": true, "from": "2026-12-20", "grace": 30, "star": 100, "lock_from": 3}'::jsonb || coalesce((select value from public.settings where key = 'COMMIT_RULE'), '{}'::jsonb);
$$;
create or replace function public._commit_on(p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((r ->> 'on')::boolean, true) and p_d >= (r ->> 'from')::date from public._commit_rule() r;
$$;
-- Hạn nhận = muộn hơn giữa giờ vào ca đầu tiên và lúc tool có đề xuất, cộng 30 phút. Hôm nghỉ / chưa có lịch ca → null (không tính trễ)
create or replace function public._commit_due(p_staff text, p_d date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.shifts where staff_id = p_staff and d = p_d),
  sl as (select value v from public.settings where key = 'SHIFT_SLOTS'),
  st as (select coalesce(
      (select min(public._hm_min(x ->> 0)) from s, jsonb_array_elements(case when jsonb_typeof(to_jsonb(s.ranges)) = 'array' then to_jsonb(s.ranges) else '[]'::jsonb end) x),
      (select min(public._hm_min(split_part(sl.v ->> (i - 1), '-', 1))) from s, sl, unnest(s.slots) i)) m)
  select greatest((p_d::timestamp + make_interval(mins => st.m)) at time zone 'Asia/Ho_Chi_Minh', c.created_at) + make_interval(mins => coalesce((public._commit_rule() ->> 'grace')::int, 30))
  from st, public.day_commits c where st.m is not null and c.staff_id = p_staff and c.d = p_d;
$$;

-- Ghi trễ (1 lần / ngày). Trả null nếu chưa trễ hoặc đã ghi
create or replace function public._commit_late(p_staff text, p_d date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.day_commits; r jsonb := public._commit_rule(); v_due timestamptz; v_n int; v_star int := 0; v_lock date; v_wk date;
begin
  if not public._commit_on(p_d) then return null; end if;
  select * into c from public.day_commits where staff_id = p_staff and d = p_d for update;
  if c.staff_id is null or c.late_at is not null then return null; end if;
  v_due := public._commit_due(p_staff, p_d);
  if v_due is null or coalesce(c.accepted_at, now()) <= v_due then return null; end if;
  select count(*) + 1 into v_n from public.day_commits where staff_id = p_staff and late_at is not null and d <> p_d and date_trunc('month', d) = date_trunc('month', p_d);
  if v_n >= (r ->> 'lock_from')::int then   -- tuần sau; hạn đăng ký tuần sau đã qua thì khoá tuần kế tiếp để còn tác dụng
    v_wk := date_trunc('week', p_d)::date + 7;
    v_lock := case when now() > public.busy_deadline(v_wk) then v_wk + 7 else v_wk end;
  elsif v_n = 2 then v_star := (r ->> 'star')::int; end if;
  update public.day_commits set late_at = now(), late_n = v_n, late_star = v_star, lock_week = v_lock, updated_at = now() where staff_id = p_staff and d = p_d;
  if v_star > 0 then perform public._job_star(p_staff, -v_star, format('Nhận cam kết trễ lần %s trong tháng (%s)', v_n, to_char(p_d, 'DD/MM')), null, 'tu-dong'); end if;
  insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
  values ('commitlate:' || p_staff || ':' || p_d, 'commit_late', p_staff, format('Nhận cam kết trễ lần %s trong tháng', v_n),
          to_char(p_d, 'DD/MM') || ', hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || case when v_lock is not null then format('. Khoá đăng ký bận / OFF tuần %s – %s', to_char(v_lock, 'DD/MM'), to_char(v_lock + 6, 'DD/MM')) when v_star > 0 then format('. Trừ %s sao', v_star) else '. Đã nhắc' end,
          jsonb_build_object('d', p_d, 'n', v_n), false, false) on conflict (key) do nothing;
  return jsonb_build_object('n', v_n, 'star', v_star, 'lock_week', v_lock, 'due', v_due);
end $$;

-- Ca vừa sửa lại cho đúng: nếu theo ca đúng thì không trễ → gỡ ghi trễ, hoàn sao
create or replace function public._commit_late_recheck(p_staff text, p_d date) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.day_commits; v_due timestamptz;
begin
  select * into c from public.day_commits where staff_id = p_staff and d = p_d and late_at is not null for update;
  if c.staff_id is null then return; end if;
  v_due := public._commit_due(p_staff, p_d);
  if v_due is not null and coalesce(c.accepted_at, now()) > v_due then return; end if;
  if c.late_star > 0 then perform public._job_star(p_staff, c.late_star, format('Hoàn sao nhận cam kết trễ %s (ca đã sửa đúng)', to_char(p_d, 'DD/MM')), null, 'tu-dong'); end if;
  update public.day_commits set late_at = null, late_n = null, late_star = 0, lock_week = null, told_at = null, updated_at = now() where staff_id = p_staff and d = p_d;
  delete from public.agent_items where key = 'commitlate:' || p_staff || ':' || p_d;
end $$;

-- Còn phải nhận cam kết hôm nay không (hôm nghỉ thì không)
create or replace function public._commit_wait(p_staff text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public._commit_on(public.vn_today())
    and exists (select 1 from public.day_commits where staff_id = p_staff and d = public.vn_today() and accepted_at is null)
    and not exists (select 1 from public.shifts s where s.staff_id = p_staff and s.d = public.vn_today() and cardinality(s.slots) = 0
                      and coalesce(jsonb_array_length(case when jsonb_typeof(to_jsonb(s.ranges)) = 'array' then to_jsonb(s.ranges) end), 0) = 0);
$$;
create or replace function public.commit_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); r jsonb := public._commit_rule();
begin
  m := public._require_member();
  return jsonb_build_object('on', public._commit_on(t), 'wait', m.staff_id is not null and public._commit_wait(m.staff_id), 'due', public._commit_due(m.staff_id, t),
    'late', (select count(*) from public.day_commits where staff_id = m.staff_id and late_at is not null and date_trunc('month', d) = date_trunc('month', t)),
    'star', r -> 'star', 'grace', r -> 'grace');
end $$;

-- Máy chủ gọi mỗi 5 phút: ghi trễ, trả danh sách cần nhắc (sắp hết hạn) và cần báo trễ
create or replace function public.commit_late_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c record; t date := public.vn_today(); v_warn jsonb; v_late jsonb;
begin
  update public.agent_items set status = 'done', note = 'Đã qua ngày', decided_at = now(), decided_by = 'tro-ly', updated_at = now()
   where kind = 'busy_ok' and status = 'open' and (data ->> 'd')::date < t;
  if not public._commit_on(t) then return '{}'::jsonb; end if;
  for c in select x.staff_id from public.day_commits x where x.d = t and x.accepted_at is null and x.late_at is null and public._commit_due(x.staff_id, t) < now()
             and exists (select 1 from public.memberships m where m.staff_id = x.staff_id and m.active and m.role = 'employee') loop
    perform public._commit_late(c.staff_id, t);
  end loop;
  with u as (update public.day_commits x set warned_at = now() where x.d = t and x.accepted_at is null and x.late_at is null and x.warned_at is null
               and now() between public._commit_due(x.staff_id, t) - interval '15 minutes' and public._commit_due(x.staff_id, t) returning x.staff_id)
  select jsonb_agg(jsonb_build_object('staff_id', staff_id, 'due', to_char(public._commit_due(staff_id, t) at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'))) into v_warn from u;
  with u as (update public.day_commits x set told_at = now() where x.d = t and x.late_at is not null and x.told_at is null returning x.*)
  select jsonb_agg(jsonb_build_object('staff_id', staff_id, 'n', late_n, 'star', late_star, 'lock_week', lock_week, 'done', accepted_at is not null)) into v_late from u;
  return jsonb_strip_nulls(jsonb_build_object('warn', v_warn, 'late', v_late));
end $$;

-- Chưa nhận cam kết thì chưa hoàn tất việc khác (chỉ chặn NV tự làm; máy chủ và quản lý không bị chặn)
create or replace function public._commit_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public.app_member();
  if m.role = 'employee' and m.staff_id is not null and public._commit_wait(m.staff_id) then
    raise exception 'Nhận cam kết hôm nay trước rồi mới hoàn tất việc khác. Mở trang Hôm nay, bấm Nhận cam kết.';
  end if;
  return new;
end $$;
drop trigger if exists jobs_commit_gate on public.jobs;
create trigger jobs_commit_gate before update on public.jobs for each row
  when (old.status = 'todo' and new.status = 'done' and not coalesce(new.excused, false) and coalesce(new.src, '') not like 'commit%') execute function public._commit_gate();
create or replace function public._commit_gate_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  if new.report_date <> public.vn_today() or coalesce(new.compensation, '') in ('PHAT_TRE', 'TIKTOK_PHAT') then return new; end if;
  m := public.app_member();
  if m.role = 'employee' and m.staff_id = new.staff_id and public._commit_wait(m.staff_id) then
    raise exception 'Nhận cam kết hôm nay trước rồi mới gửi báo cáo. Mở trang Hôm nay, bấm Nhận cam kết.';
  end if;
  return new;
end $$;
drop trigger if exists daily_results_commit_gate on public.daily_results;
create trigger daily_results_commit_gate before insert on public.daily_results for each row execute function public._commit_gate_report();

-- Cuối ngày: % hoàn thành cam kết + hành động đã làm
create or replace function public.day_commit_report(p_staff text, p_date date, p_rev numeric, p_items jsonb, p_acts text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.day_commits; v_it jsonb; v_rp numeric; v_pct numeric; v_acts text := btrim(coalesce(p_acts, '')); v_rep jsonb;
begin
  perform public._member_for_staff(p_staff);
  if p_date > public.vn_today() or p_date < public.vn_today() - 7 then raise exception 'Chỉ báo cáo cam kết trong 7 ngày gần đây.'; end if;
  select * into c from public.day_commits where staff_id = p_staff and d = p_date for update;
  if c.staff_id is null or c.accepted_at is null then raise exception 'Ngày này chưa nhận cam kết.'; end if;
  if length(v_acts) < 30 then raise exception 'Ghi rõ hành động đã làm để đạt cam kết (ít nhất 30 ký tự).'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('n', e ->> 'n', 'q', e -> 'q', 'sl', coalesce((e ->> 'sl')::boolean, false), 'got', y.got,
           'pct', case when (e ->> 'q')::numeric > 0 then round(y.got * 100 / (e ->> 'q')::numeric) else 100 end) order by o), '[]'::jsonb) into v_it
    from jsonb_array_elements(coalesce(c.pick, '[]'::jsonb)) with ordinality t(e, o)
    cross join lateral (select greatest(0, coalesce((select (z ->> 'got')::numeric from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) z
                                where z ->> 'n' = e ->> 'n' and jsonb_typeof(z -> 'got') = 'number' limit 1), 0)) got) y;
  v_rp := case when c.rev > 0 then round(greatest(0, coalesce(p_rev, 0)) * 100 / c.rev) else 100 end;
  select round((least(100, v_rp) + coalesce(sum(least(100, (x ->> 'pct')::numeric)), 0)) / (1 + count(x))) into v_pct from jsonb_array_elements(v_it) x;
  v_rep := jsonb_build_object('rev', greatest(0, coalesce(p_rev, 0)), 'rev_q', c.rev, 'rev_pct', v_rp, 'items', v_it, 'pct', v_pct, 'acts', left(v_acts, 800), 'at', now());
  update public.day_commits set rep = v_rep, updated_at = now() where staff_id = p_staff and d = p_date;
  return jsonb_build_object('status', 'success', 'rep', v_rep, 'message', format('Hoàn thành cam kết %s%%', v_pct));
end $$;

create or replace function public.day_commit_save(p_rev numeric, p_items jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; c public.day_commits; v_rev numeric; v_items jsonb; v_late jsonb;
begin
  m := public._require_member();
  if m.staff_id is null then raise exception 'Tài khoản chưa gắn mã nhân viên.'; end if;
  select * into c from public.day_commits x where x.d = public.vn_today() and x.staff_id = m.staff_id for update;
  if c.staff_id is null then raise exception 'Hôm nay chưa có số đề xuất. Chờ tool đọc xong ảnh BI rồi mở lại.'; end if;
  v_rev := greatest(coalesce(p_rev, 0), c.rev_need, coalesce(c.rev, 0));
  if v_rev > greatest(c.rev_need, 10) * 20 then raise exception 'Số cam kết quá lớn, kiểm tra lại đơn vị (triệu đồng).'; end if;
  select coalesce(jsonb_agg(jsonb_set(t.e, '{q}', to_jsonb(least(greatest(coalesce(y.q, 0), (t.e ->> 'q')::numeric), (t.e ->> 'q')::numeric * 50))) order by t.o), '[]'::jsonb)
    into v_items
    from jsonb_array_elements(coalesce(c.pick, c.items)) with ordinality t(e, o)
    left join lateral (
      select (z ->> 'q')::numeric q from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) z
       where z ->> 'n' = t.e ->> 'n' and jsonb_typeof(z -> 'q') = 'number' limit 1) y on true;
  update public.day_commits x set rev = v_rev, pick = v_items, accepted_at = coalesce(x.accepted_at, now()), updated_at = now()
   where x.d = c.d and x.staff_id = c.staff_id;
  if c.accepted_at is null and m.role = 'employee' then v_late := public._commit_late(m.staff_id, c.d); end if;   -- D131 nhận trễ
  return jsonb_build_object('status', 'success', 'rev', v_rev, 'items', v_items, 'late', v_late,
    'message', case when c.accepted_at is null then 'Đã nhận cam kết hôm nay' else 'Đã tăng cam kết' end);
end $$;

-- ---------- 3. NV tự sửa ca ----------
create or replace function public._shift_change(p_m public.memberships, p_staff text, p_d date, p_slots int[], p_ranges jsonb, p_note text, p_mark boolean)
returns text language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare v_pg boolean := public._is_pg(p_staff); v_mgr boolean := p_m.role in ('owner', 'manager'); v_same boolean; v_old text; v_new text;
  s public.shifts; g public.pg_schedule; v_name text; v_dow text; v_key text := 'shiftfix:' || p_staff || ':' || p_d;
begin
  if v_pg then
    select * into g from public.pg_schedule where staff_id = p_staff and d = p_d;
    v_same := g.staff_id is not null and (case when g.off then '[]'::jsonb else g.ranges end) = p_ranges;
    v_old := case when g.staff_id is null then 'chưa điền' else public._shift_txt(null, case when g.off then '[]'::jsonb else g.ranges end) end;
    v_new := public._shift_txt(null, p_ranges);
  else
    select * into s from public.shifts where staff_id = p_staff and d = p_d;
    v_same := s.staff_id is not null and s.slots = p_slots;
    v_old := case when s.staff_id is null then 'chưa có lịch' else public._shift_txt(s.slots, null) end;
    v_new := public._shift_txt(p_slots, null);
  end if;
  -- D131: NV tự sửa ca thì đổi ngay, không cần duyệt; riêng đổi thành OFF vẫn gửi quản lý
  if v_mgr or (v_pg and now() <= public._pg_deadline(p_d)) or (not v_pg and cardinality(coalesce(p_slots, '{}')) > 0) then
    if v_pg or not v_same then perform public._shift_apply(p_staff, p_d, p_slots, p_ranges, p_mark and not v_same, p_m.email); end if;
    update public.agent_items set status = 'done', note = 'Đã cập nhật trực tiếp', decided_at = now(), decided_by = p_m.email, updated_at = now() where key = v_key and status = 'open';
    if not v_mgr and not v_pg and not v_same then
      select name into v_name from public.staff where id = p_staff;
      v_dow := case extract(isodow from p_d)::int when 7 then 'CN' else 'T' || (extract(isodow from p_d)::int + 1) end;
      insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
      values ('shiftself:' || p_staff || ':' || p_d, 'shift_self', p_staff, 'Tự sửa ca ' || v_dow || ' ' || to_char(p_d, 'DD/MM'),
              left(format('%s %s: %s → %s', v_dow, to_char(p_d, 'DD/MM'), v_old, v_new) || case when coalesce(trim(p_note), '') <> '' then ' · ' || trim(p_note) else '' end, 500),
              jsonb_build_object('d', p_d, 'name', v_name, 'old', v_old, 'new', v_new), false, false)
      on conflict (key) do update set detail = excluded.detail, data = excluded.data, status = 'open', decided_at = null, decided_by = null, note = '', digest_at = null, created_at = now(), updated_at = now();
    end if;
    return case when v_same then 'same' else 'applied' end;
  end if;
  if v_same then   -- gửi lại đúng ca đang có = rút yêu cầu đang chờ
    update public.agent_items set status = 'done', note = 'NV giữ ca cũ', decided_at = now(), decided_by = p_m.email, updated_at = now() where key = v_key and status = 'open';
    return 'same';
  end if;
  select name into v_name from public.staff where id = p_staff;
  v_dow := case extract(isodow from p_d)::int when 7 then 'CN' else 'T' || (extract(isodow from p_d)::int + 1) end;
  insert into public.agent_items(key, kind, staff_id, title, detail, data, needs_decision, urgent)
  values (v_key, 'shift_fix', p_staff, 'Xin sửa ca ' || v_dow || ' ' || to_char(p_d, 'DD/MM'),
          left(format('%s %s: %s → %s', v_dow, to_char(p_d, 'DD/MM'), v_old, v_new) || case when coalesce(trim(p_note), '') <> '' then ' · ' || trim(p_note) else '' end, 500),
          jsonb_build_object('d', p_d, 'slots', to_jsonb(p_slots), 'ranges', p_ranges, 'name', v_name, 'old', v_old, 'new', v_new, 'note', left(coalesce(p_note, ''), 200)),
          true, p_d <= public.vn_today())
  on conflict (key) do update set title = excluded.title, detail = excluded.detail, data = excluded.data, urgent = excluded.urgent, status = 'open', decided_at = null, decided_by = null,
         note = '', digest_at = null, alerted_at = null, created_at = now(), updated_at = now();
  return 'pending';
end $$;

create or replace function public.shift_fix(p_staff text, p_days jsonb, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; dy jsonb; v_d date; v_off boolean; v_slots int[]; v_r jsonb; res text; n_a int := 0; n_p int := 0; v_pg boolean;
begin
  m := public._member_for_staff(p_staff);
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 21 then raise exception 'Chọn từ 1 đến 21 ngày.'; end if;
  v_pg := public._is_pg(p_staff);
  for dy in select * from jsonb_array_elements(p_days) loop
    v_d := (dy ->> 'd')::date;
    if v_d is null or v_d < public.vn_today() - (case when m.role = 'employee' then 1 else 7 end) or v_d > public.vn_today() + 27 then raise exception 'Chỉ sửa được ca từ hôm qua đến 4 tuần tới.'; end if;
    v_off := coalesce((dy ->> 'off')::boolean, false);
    v_slots := null; v_r := null;
    if v_pg then
      v_r := public._pg_day_ranges(v_d, v_off, dy -> 'ranges');
      if not v_off and jsonb_array_length(v_r) = 0 then raise exception 'Ngày %: thêm khung giờ hoặc chọn OFF.', to_char(v_d, 'DD/MM'); end if;
    else
      v_slots := case when v_off then '{}'::int[] else array(select distinct e::int from jsonb_array_elements_text(coalesce(dy -> 'slots', '[]'::jsonb)) e where e ~ '^[1-6]$' order by 1) end;
      if not v_off and cardinality(v_slots) = 0 then raise exception 'Ngày %: chọn ca hoặc OFF.', to_char(v_d, 'DD/MM'); end if;
    end if;
    res := public._shift_change(m, p_staff, v_d, v_slots, v_r, p_note, true);
    if res = 'applied' then perform public._commit_late_recheck(p_staff, v_d); end if;
    if res = 'applied' then n_a := n_a + 1; elsif res = 'pending' then n_p := n_p + 1; end if;
  end loop;
  if n_a + n_p > 0 then insert into public.audit_log(actor, action, target, details) values (m.email, 'SHIFT_FIX', p_staff, jsonb_build_object('applied', n_a, 'pending', n_p)); end if;
  return jsonb_build_object('status', 'success', 'applied', n_a, 'pending', n_p, 'message',
    case when n_p > 0 then format('Đã gửi quản lý duyệt %s ngày, ca cũ giữ nguyên tới khi được duyệt', n_p) || case when n_a > 0 then format(' · %s ngày đã cập nhật', n_a) else '' end
         when n_a > 0 then format('Đã cập nhật ca %s ngày', n_a) else 'Ca bạn chọn giống ca đang có — không có gì thay đổi' end);
end $$;

create or replace function public.agent_decide(p_ids bigint[], p_action text, p_due timestamptz default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it public.agent_items; j public.jobs; n int := 0; v_due timestamptz; v_notify jsonb := '[]'::jsonb; v_msg text; r public.roadshow;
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

revoke execute on function public._busy_need(text), public._busy_locked(text, date), public._commit_rule(), public._commit_on(date), public._commit_due(text, date), public._commit_late(text, date),
  public._commit_late_recheck(text, date), public._commit_wait(text), public._commit_gate(), public._commit_gate_report(), public.commit_late_tick(),
  public._shift_conflicts(date, date), public._shift_change(public.memberships, text, date, int[], jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.commit_late_tick(), public._shift_conflicts(date, date) to service_role;
revoke execute on function public.busy_gate(text), public.commit_state(), public.day_commit_report(text, date, numeric, jsonb, text), public.busy_set(text, date, text, integer[]),
  public.busy_bcnb(text, date, boolean), public.busy_off_decide(text, date, boolean), public.day_commit_save(numeric, jsonb), public.shift_fix(text, jsonb, text), public.agent_decide(bigint[], text, timestamptz, text) from public, anon;
grant execute on function public.busy_gate(text), public.commit_state(), public.day_commit_report(text, date, numeric, jsonb, text), public.busy_set(text, date, text, integer[]),
  public.busy_bcnb(text, date, boolean), public.busy_off_decide(text, date, boolean), public.day_commit_save(numeric, jsonb), public.shift_fix(text, jsonb, text), public.agent_decide(bigint[], text, timestamptz, text) to authenticated;
