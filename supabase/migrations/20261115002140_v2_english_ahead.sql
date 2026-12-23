-- D148 (23/12/2026, chủ quản: "cho học trước thì ghi nhận trước", "1 ngày học của 3 ngày vẫn ổn") Tiếng Anh: học trước được tính
--  • Xong bài phải học thì học tiếp được bài sau, kể cả ngày OFF và trước ngày bắt đầu. Mỗi ngày tối đa EN_RULE.per bài (3), học bù không bị chặn
--  • en_days.ahead = true: bài để dành, d = ngày học. Tới ngày làm việc _en_assign lấy bài để dành nhỏ nhất tính cho ngày đó, không giao bài mới
--  • Dòng ahead chưa có done_at chỉ giữ điểm làm lần đầu, không phải bài phải học: không nhắc, không đếm quên
alter table public.en_days add column if not exists ahead boolean not null default false;
drop index if exists public.en_days_one_a_day;
create unique index en_days_one_a_day on public.en_days (staff_id, d) where not free and not ahead;

create or replace function public._en_rule() returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"on": true, "from": "2026-12-24", "hm": "23:00", "warn": "20:30", "dept": "Topzone", "free": ["Quản Lý"], "days": 30, "pass": 80, "review": 5, "per": 3, "tests": [15, 30]}'::jsonb || coalesce((select value from public.settings where key = 'EN_RULE'), '{}'::jsonb);
$$;
-- Hôm nay đã học xong mấy bài
create or replace function public._en_today(p_staff text) returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.en_days where staff_id = p_staff and (done_at at time zone 'Asia/Ho_Chi_Minh')::date = public.vn_today();
$$;
-- Bài được học trước ngay bây giờ. Trống = còn bài phải học, đủ số bài trong ngày, hết 30 bài, hoặc người học tự do
create or replace function public._en_next(p_staff text) returns int language sql stable security definer set search_path = '' as $$
  select x.n from (select coalesce(max(e.n) filter (where e.done_at is not null or not e.ahead), 0) + 1 as n, count(*) filter (where e.done_at is null and not e.ahead) as owe from public.en_days e where e.staff_id = p_staff) x
   where x.owe = 0 and x.n <= (public._en_rule() ->> 'days')::int and public._en_today(p_staff) < (public._en_rule() ->> 'per')::int and public._en_learner(p_staff) and not public._en_free(p_staff);
$$;
create or replace function public._en_assign(p_staff text, p_d date) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb := public._en_rule(); v_n int;
begin
  if public._en_free(p_staff) then   -- D146: luôn có sẵn 1 bài kế tiếp, không cần ca làm, không có hạn
    if not coalesce((r ->> 'on')::boolean, true) then return; end if;
    update public.en_days set lock_from = null, lock_to = null, updated_at = now() where staff_id = p_staff and lock_to >= p_d;
    update public.en_days set d = p_d, free = true, ahead = false, missed_at = null, miss_n = null, updated_at = now() where staff_id = p_staff and done_at is null and (d <> p_d or not free);
    if exists (select 1 from public.en_days where staff_id = p_staff and done_at is null) then return; end if;
    select coalesce(max(n), 0) + 1 into v_n from public.en_days where staff_id = p_staff;
    if v_n <= (r ->> 'days')::int then insert into public.en_days(staff_id, d, n, free) values (p_staff, p_d, v_n, true) on conflict do nothing; end if;
    return;
  end if;
  if not coalesce((r ->> 'on')::boolean, true) or p_d < (r ->> 'from')::date or now() > public._en_due(p_d) then return; end if;
  if exists (select 1 from public.en_days where staff_id = p_staff and d = p_d and not ahead) or not public._en_learner(p_staff) or not public._en_work(p_staff, p_d) then return; end if;
  update public.en_days set ahead = false, d = p_d, updated_at = now() where staff_id = p_staff and n = (select min(n) from public.en_days where staff_id = p_staff and ahead);   -- có bài học trước thì tính cho ngày này
  if found then return; end if;
  select coalesce(max(n), 0) + 1 into v_n from public.en_days where staff_id = p_staff;
  if v_n > (r ->> 'days')::int then return; end if;
  insert into public.en_days(staff_id, d, n) values (p_staff, p_d, v_n) on conflict do nothing;
end $$;
create or replace function public._en_recount(p_staff text, p_week date) returns void
language plpgsql security definer set search_path = '' as $$
declare c record; k int := 0; v_base date; v_from date; v_to date; v_txt text;
begin
  for c in select * from public.en_days where staff_id = p_staff and d between p_week and p_week + 6 and missed_at is not null order by d for update loop
    if c.excused_by is not null then
      update public.en_days set miss_n = null, lock_from = null, lock_to = null, updated_at = now() where staff_id = p_staff and n = c.n;
      update public.agent_items set status = 'done', note = 'Đã miễn', decided_at = now(), decided_by = c.excused_by, updated_at = now() where key in ('enmiss:' || p_staff || ':' || c.d, 'enoff:' || p_staff || ':' || c.d) and status = 'open';
      continue;
    end if;
    k := k + 1; v_from := null; v_to := null;
    if k = 2 then   -- hạn đăng ký tuần sau đã qua thì khoá tuần kế tiếp để còn tác dụng (giống cam kết trễ)
      v_base := case when c.missed_at > public.busy_deadline(p_week + 7) then p_week + 14 else p_week + 7 end;
      v_from := v_base; v_to := v_base + 6;
    elsif k >= 3 then v_from := v_base; v_to := v_base + 13; end if;
    update public.en_days set miss_n = k, lock_from = v_from, lock_to = v_to, updated_at = now() where staff_id = p_staff and n = c.n;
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
create or replace function public._en_close(p_staff text) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if public._en_free(p_staff) then return; end if;   -- D146: không có hạn nên không có quên
  delete from public.en_days where staff_id = p_staff and free and done_at is null;   -- thôi làm quản lý thì học theo lịch ca như các bạn khác
  delete from public.en_days e where e.staff_id = p_staff and e.done_at is null and not e.ahead and e.missed_at is null and not public._en_work(e.staff_id, e.d)
     and not exists (select 1 from public.en_days x where x.staff_id = e.staff_id and x.n > e.n);
  -- hôm nay đổi thành OFF: trả bài học trước về để dành cho ngày làm việc sau
  update public.en_days set ahead = true, d = (done_at at time zone 'Asia/Ho_Chi_Minh')::date, updated_at = now()
   where staff_id = p_staff and not ahead and not free and d = public.vn_today() and (done_at at time zone 'Asia/Ho_Chi_Minh')::date < d and now() <= public._en_due(d) and not public._en_work(p_staff, d);
  for c in select d, n from public.en_days where staff_id = p_staff and not ahead and done_at is null and missed_at is null and public._en_due(d) < now() order by d loop
    update public.en_days set missed_at = public._en_due(c.d), updated_at = now() where staff_id = p_staff and n = c.n;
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
    with u as (update public.en_days e set warned_at = now() where e.d = t and not e.free and not e.ahead and e.done_at is null and e.missed_at is null and e.warned_at is null returning e.staff_id, e.n)
    select jsonb_agg(jsonb_build_object('staff_id', u.staff_id, 'n', u.n, 'hm', r ->> 'hm', 'owe', (select count(*) from public.en_days o where o.staff_id = u.staff_id and o.done_at is null and o.missed_at is not null),
      'week_miss', (select count(*) from public.en_days o where o.staff_id = u.staff_id and o.miss_n is not null and o.d >= date_trunc('week', t)::date))) into v_warn from u;
  end if;
  if v_hm >= '08:00' then
    with u as (update public.en_days e set told_at = now() where e.miss_n is not null and e.told_at is null and e.d >= t - 3 returning e.*)
    select jsonb_agg(jsonb_build_object('staff_id', staff_id, 'n', n, 'k', miss_n, 'd', d, 'done', done_at is not null, 'lock_from', lock_from, 'lock_to', lock_to)) into v_miss from u;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('warn', v_warn, 'miss', v_miss));
end $$;
create or replace function public.en_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); r jsonb := public._en_rule(); w date := date_trunc('week', public.vn_today())::date;
begin
  m := public._require_member();
  if m.staff_id is null or not coalesce((r ->> 'on')::boolean, true) or not (public._en_learner(m.staff_id) or public._en_free(m.staff_id)) then return jsonb_build_object('on', false, 'rule', r); end if;
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, t);
  return jsonb_build_object('on', true, 'free', public._en_free(m.staff_id), 'rule', r, 'today', t, 'due', public._en_due(t), 'work', public._en_work(m.staff_id, t), 'next', public._en_next(m.staff_id), 'today_n', public._en_today(m.staff_id),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', e.d, 'n', e.n, 'done', e.done_at, 'ahead', e.ahead, 'score', e.score, 'first', e.first_score, 'tries', e.tries, 'secs', e.secs, 'missed', e.missed_at is not null, 'miss_n', e.miss_n, 'excused', e.excused_by is not null) order by e.n) from public.en_days e where e.staff_id = m.staff_id and (e.done_at is not null or not e.ahead)), '[]'::jsonb),
    'cards', coalesce((select jsonb_agg(jsonb_build_object('n', c.n, 'i', c.i, 'say', c.say, 'bad', c.bad, 'box', c.box, 'due', c.due, 'miss', c.seen - c.ok, 'last', c.last_ok, 'at', (c.last_at at time zone 'Asia/Ho_Chi_Minh')::date) order by c.n, c.i) from public.en_cards c where c.staff_id = m.staff_id), '[]'::jsonb),
    'oral', coalesce((select jsonb_agg(jsonb_build_object('d', o.d, 'ok', o.ok, 'total', o.total, 'items', o.items) order by o.d desc) from (select * from public.en_oral where staff_id = m.staff_id order by d desc limit 3) o), '[]'::jsonb),
    'week_miss', (select count(*) from public.en_days e where e.staff_id = m.staff_id and e.miss_n is not null and e.d >= w),
    'locks', coalesce((select jsonb_agg(jsonb_build_object('from', x.lock_from, 'to', x.lock_to)) from (select lock_from, max(lock_to) lock_to from public.en_days where staff_id = m.staff_id and lock_to >= t group by 1 order by 1) x), '[]'::jsonb));
end $$;
create or replace function public.en_finish(p_n int, p_score int, p_secs int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; e public.en_days; r jsonb := public._en_rule(); v_first int; v_left int;
begin
  m := public._en_me();
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, public.vn_today());
  select * into e from public.en_days where staff_id = m.staff_id and n = p_n for update;
  if e.staff_id is null or (e.ahead and e.done_at is null) then   -- học trước
    if public._en_next(m.staff_id) is distinct from p_n then
      if public._en_today(m.staff_id) >= (r ->> 'per')::int and not exists (select 1 from public.en_days where staff_id = m.staff_id and done_at is null and not ahead) then raise exception 'Hôm nay bạn đã học đủ % bài. Mai học tiếp nhé.', r ->> 'per'; end if;
      raise exception 'Bài % chưa tới lượt. Bạn học lần lượt từng bài.', p_n;
    end if;
  end if;
  if coalesce(p_score, 0) < (r ->> 'pass')::int then raise exception 'Cần đúng từ % phần trăm mới qua bài.', r ->> 'pass'; end if;
  if e.staff_id is null then
    insert into public.en_days(staff_id, d, n, ahead) values (m.staff_id, public.vn_today(), p_n, true) on conflict do nothing;
    select * into e from public.en_days where staff_id = m.staff_id and n = p_n for update;
  end if;
  if e.done_at is null then
    select min(n) into v_first from public.en_days where staff_id = m.staff_id and done_at is null and not ahead;
    if v_first < p_n then raise exception 'Học bù bài % trước rồi mới tới bài %.', v_first, p_n; end if;
  end if;
  update public.en_days set done_at = coalesce(done_at, now()), d = case when ahead and done_at is null then public.vn_today() else d end, score = greatest(coalesce(score, 0), least(p_score, 100)), secs = secs + least(greatest(coalesce(p_secs, 0), 0), 7200), updated_at = now()
   where staff_id = m.staff_id and n = p_n;
  -- 6 câu của bài vào phần ôn từ ngày mai (bài kiểm tra không có câu mới)
  if not (r -> 'tests') @> to_jsonb(p_n) then insert into public.en_cards(staff_id, n, i, due) select m.staff_id, p_n, g, public.vn_today() + 1 from generate_series(0, 5) g on conflict do nothing; end if;
  select count(*) into v_left from public.en_days where staff_id = m.staff_id and done_at is null and not ahead;
  return jsonb_build_object('status', 'success', 'left', v_left, 'makeup', e.missed_at is not null, 'message', case when e.done_at is not null and p_score > e.score then format('Điểm bài %s tăng từ %s%% lên %s%%', p_n, e.score, least(p_score, 100)) when e.done_at is not null then format('Bài %s giữ điểm cao nhất %s%%', p_n, e.score) when e.missed_at is not null then format('Đã học bù bài %s', p_n) when e.ahead then format('Đã ghi nhận bài %s học trước. Tới ngày làm việc tool tự tính, bạn khỏi học lại', p_n) else format('Xong bài %s', p_n) end);
end $$;
create or replace function public.en_log(p_n int default null, p_items jsonb default '[]'::jsonb, p_score int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); x record; c public.en_cards; v_box int; v_done int := 0; v_next int;
begin
  m := public._en_me();
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then raise exception 'Dữ liệu không đúng.'; end if;
  v_next := public._en_next(m.staff_id);   -- bài đang học trước
  for x in select * from jsonb_to_recordset(p_items) as y(k text, n int, i int, pct int, bad jsonb, ok boolean, how text) loop
    if x.i is null or x.i not between 0 and 11 or not (x.n is not distinct from v_next or exists (select 1 from public.en_days where staff_id = m.staff_id and n = x.n)) then continue; end if;
    if x.k = 'doc' then
      insert into public.en_cards as e (staff_id, n, i, say, bad, say_at, due)
        values (m.staff_id, x.n, x.i, least(greatest(x.pct, 0), 100), case when x.pct is not null and jsonb_typeof(x.bad) = 'array' then array(select z::int from jsonb_array_elements_text(x.bad) z where z ~ '^[0-9]{1,2}$' limit 20) end, case when x.pct is not null then now() end, t + 1)
        on conflict (staff_id, n, i) do update set say = excluded.say, bad = excluded.bad, say_at = excluded.say_at where excluded.say is not null;
      v_done := v_done + 1;
    elsif x.k = 'nho' and x.ok is not null then
      select * into c from public.en_cards where staff_id = m.staff_id and n = x.n and i = x.i for update;
      if not found or (x.ok and c.due > t) then continue; end if;   -- chưa tới hạn mà nhớ thì là luyện thêm, không tính
      v_box := case when x.ok then least(c.box + 1, 4) else 0 end;
      update public.en_cards set box = v_box, due = t + case when x.ok then (array[3, 7, 14, 30])[v_box] else 1 end, seen = c.seen + 1, ok = c.ok + x.ok::int, last_ok = x.ok, last_at = now(), how = case when x.how = 'xep' then 'xep' else 'mic' end
       where staff_id = m.staff_id and n = x.n and i = x.i;
      v_done := v_done + 1;
    end if;
  end loop;
  if p_score is not null then
    if p_n = v_next then insert into public.en_days(staff_id, d, n, ahead) values (m.staff_id, t, p_n, true) on conflict do nothing; end if;
    update public.en_days set first_score = coalesce(first_score, least(greatest(p_score, 0), 100)), tries = tries + 1, updated_at = now() where staff_id = m.staff_id and n = p_n and done_at is null;
  end if;
  return jsonb_build_object('status', 'success', 'n', v_done);
end $$;
revoke execute on function public._en_rule(), public._en_today(text), public._en_next(text), public._en_assign(text, date), public._en_recount(text, date), public._en_close(text), public.en_tick() from public, anon, authenticated;
grant execute on function public.en_tick() to service_role;
