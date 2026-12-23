-- D144 (23/12/2026, chủ quản) Tiếng Anh: nhớ câu, nói đúng, biết nhân viên có nắm bài không
--  • en_cards: mỗi câu đã học của mỗi NV là 1 thẻ. Đầu bài hỏi lại vài câu tới hạn: nhớ thì 3 / 7 / 14 / 30 ngày sau hỏi lại, quên thì mai hỏi lại. Kèm điểm đọc lần đầu và từ đọc sai
--  • en_days.first_score: % đúng phần kiểm tra ở lần làm đầu tiên (score vẫn là lần cao nhất) · tries: số lần làm
--  • en_oral: quản lý kiểm tra miệng, mỗi bạn vài tình huống, Đạt / Chưa đạt. Câu chưa đạt đưa lại vào phần ôn ngày mai. Không cộng / trừ sao
alter table public.en_days add column if not exists first_score int, add column if not exists tries int not null default 0;
create table if not exists public.en_cards (
  staff_id text not null references public.staff(id) on delete cascade,
  n int not null check (n between 1 and 60), i int not null check (i between 0 and 11),   -- câu thứ i (từ 0) của bài n trong en-lessons.js
  say int, bad int[], say_at timestamptz,         -- % từ đọc đúng ở lần đọc đầu, vị trí từ sai
  box int not null default 0, due date not null,  -- nhớ liên tiếp mấy lần, ngày hỏi lại
  seen int not null default 0, ok int not null default 0, last_ok boolean, last_at timestamptz,
  how text,                                       -- mic: nói · xep: xếp chữ (máy không có micro) · mieng: kiểm tra miệng
  created_at timestamptz not null default now(),
  primary key (staff_id, n, i)
);
create table if not exists public.en_oral (
  staff_id text not null references public.staff(id) on delete cascade,
  d date not null, by_email text not null,
  ok int not null, total int not null, items jsonb not null default '[]'::jsonb,   -- [{ n: bài, k: tình huống thứ mấy (q), i: câu mẫu ứng với câu trả lời, ok }]
  created_at timestamptz not null default now(),
  primary key (staff_id, d)
);
alter table public.en_cards enable row level security; alter table public.en_oral enable row level security;
revoke all on public.en_cards, public.en_oral from public, anon, authenticated;
grant all on public.en_cards, public.en_oral to service_role;   -- trình duyệt chỉ đọc qua en_state / en_grasp

create or replace function public._en_rule() returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"on": true, "from": "2026-12-24", "hm": "23:00", "warn": "20:30", "dept": "Topzone", "days": 30, "pass": 80, "review": 5, "tests": [15, 30]}'::jsonb || coalesce((select value from public.settings where key = 'EN_RULE'), '{}'::jsonb);
$$;
-- NV đang học, tài khoản thật (chủ quản bấm Xem như rồi học thử thì không ghi thay)
create or replace function public._en_me() returns public.memberships
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._require_member();
  if m.staff_id is null or m.role <> 'employee' then raise exception 'Chỉ nhân viên học mới được ghi kết quả.'; end if;
  if exists (select 1 from public.memberships x where x.email = m.email and x.role <> 'employee') then raise exception 'Đang xem như nhân viên nên không ghi kết quả thay.'; end if;
  return m;
end $$;
create or replace function public.en_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); r jsonb := public._en_rule(); w date := date_trunc('week', public.vn_today())::date;
begin
  m := public._require_member();
  if m.staff_id is null or not coalesce((r ->> 'on')::boolean, true) or not public._en_learner(m.staff_id) then return jsonb_build_object('on', false, 'rule', r); end if;
  perform public._en_close(m.staff_id); perform public._en_assign(m.staff_id, t);
  return jsonb_build_object('on', true, 'rule', r, 'today', t, 'due', public._en_due(t), 'work', public._en_work(m.staff_id, t),
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', e.d, 'n', e.n, 'done', e.done_at, 'score', e.score, 'first', e.first_score, 'tries', e.tries, 'secs', e.secs, 'missed', e.missed_at is not null, 'miss_n', e.miss_n, 'excused', e.excused_by is not null) order by e.n) from public.en_days e where e.staff_id = m.staff_id), '[]'::jsonb),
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
  if e.staff_id is null then raise exception 'Bài % chưa tới ngày học. Bạn học trước để luyện thêm được, chưa tính vào tiến độ.', p_n; end if;
  if coalesce(p_score, 0) < (r ->> 'pass')::int then raise exception 'Cần đúng từ % phần trăm mới qua bài.', r ->> 'pass'; end if;
  if e.done_at is null then
    select min(n) into v_first from public.en_days where staff_id = m.staff_id and done_at is null;
    if v_first < p_n then raise exception 'Học bù bài % trước rồi mới tới bài %.', v_first, p_n; end if;
  end if;
  update public.en_days set done_at = coalesce(done_at, now()), score = greatest(coalesce(score, 0), least(p_score, 100)), secs = secs + least(greatest(coalesce(p_secs, 0), 0), 7200), updated_at = now()
   where staff_id = m.staff_id and n = p_n;
  -- 6 câu của bài vào phần ôn từ ngày mai (bài kiểm tra không có câu mới)
  if not (r -> 'tests') @> to_jsonb(p_n) then insert into public.en_cards(staff_id, n, i, due) select m.staff_id, p_n, g, public.vn_today() + 1 from generate_series(0, 5) g on conflict do nothing; end if;
  select count(*) into v_left from public.en_days where staff_id = m.staff_id and done_at is null;
  return jsonb_build_object('status', 'success', 'left', v_left, 'makeup', e.missed_at is not null, 'message', case when e.done_at is not null and p_score > e.score then format('Điểm bài %s tăng từ %s%% lên %s%%', p_n, e.score, least(p_score, 100)) when e.done_at is not null then format('Bài %s giữ điểm cao nhất %s%%', p_n, e.score) when e.missed_at is not null then format('Đã học bù bài %s', p_n) else format('Xong bài %s', p_n) end);
end $$;
-- Ghi trong lúc học. p_items: { k: 'doc', n, i, pct, bad } = đọc theo mẫu · { k: 'nho', n, i, ok, how } = tự nhớ. p_score: % phần kiểm tra của bài p_n, giữ lần đầu
create or replace function public.en_log(p_n int default null, p_items jsonb default '[]'::jsonb, p_score int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); x record; c public.en_cards; v_box int; v_done int := 0;
begin
  m := public._en_me();
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then raise exception 'Dữ liệu không đúng.'; end if;
  for x in select * from jsonb_to_recordset(p_items) as y(k text, n int, i int, pct int, bad jsonb, ok boolean, how text) loop
    if x.i is null or x.i not between 0 and 11 or not exists (select 1 from public.en_days where staff_id = m.staff_id and n = x.n) then continue; end if;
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
    update public.en_days set first_score = coalesce(first_score, least(greatest(p_score, 0), 100)), tries = tries + 1, updated_at = now() where staff_id = m.staff_id and n = p_n and done_at is null;
  end if;
  return jsonb_build_object('status', 'success', 'n', v_done);
end $$;
-- QL: từng bạn nói đúng bao nhiêu, nhớ mấy câu, hay sai câu nào, 3 lần kiểm tra miệng gần nhất
create or replace function public.en_grasp() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được xem.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('staff_id', s.id,
      'done', coalesce((select jsonb_agg(e.n order by e.n) from public.en_days e where e.staff_id = s.id and e.done_at is not null), '[]'::jsonb),
      'say', (select round(avg(c.say)) from public.en_cards c where c.staff_id = s.id), 'said', (select count(c.say) from public.en_cards c where c.staff_id = s.id), 'know', (select count(*) from public.en_cards c where c.staff_id = s.id and c.last_ok), 'asked', (select count(*) from public.en_cards c where c.staff_id = s.id and c.last_ok is not null),
      'weak', coalesce((select jsonb_agg(jsonb_build_object('n', w.n, 'i', w.i, 'say', w.say, 'bad', w.bad, 'miss', w.seen - w.ok, 'last', w.last_ok)) from (select * from public.en_cards c where c.staff_id = s.id and (c.last_ok is false or (c.last_ok is null and c.say < 60)) order by c.last_ok nulls last, c.seen - c.ok desc, c.say nulls last, c.n, c.i limit 5) w), '[]'::jsonb),
      'oral', coalesce((select jsonb_agg(jsonb_build_object('d', o.d, 'ok', o.ok, 'total', o.total, 'items', o.items) order by o.d desc) from (select * from public.en_oral where staff_id = s.id order by d desc limit 3) o), '[]'::jsonb)) order by s.name)
    from public.staff s where public._en_learner(s.id) and public.can_see_staff(s.id)), '[]'::jsonb);
end $$;
create or replace function public.en_oral_save(p_staff text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t date := public.vn_today(); v_ok int; v_n int; v_back int;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') or not public.can_see_staff(p_staff) then raise exception 'Chỉ quản lý được kiểm tra miệng.'; end if;
  if not public._en_learner(p_staff) then raise exception 'Bạn này không học Tiếng Anh.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 3 and 10 or exists (select 1 from jsonb_to_recordset(p_items) as y(n int, ok boolean) where y.n is null or y.ok is null) then raise exception 'Chưa chấm đủ các tình huống.'; end if;
  select count(*), count(*) filter (where y.ok) into v_n, v_ok from jsonb_to_recordset(p_items) as y(n int, ok boolean);
  p_items := (select jsonb_agg(jsonb_build_object('n', y.n, 'k', y.k, 'i', y.i, 'ok', y.ok)) from jsonb_to_recordset(p_items) as y(n int, k int, i int, ok boolean));
  insert into public.en_oral(staff_id, d, by_email, ok, total, items) values (p_staff, t, m.email, v_ok, v_n, p_items)
    on conflict (staff_id, d) do update set by_email = excluded.by_email, ok = excluded.ok, total = excluded.total, items = excluded.items, created_at = now();
  update public.en_cards c set box = 0, due = t + 1, last_ok = false, last_at = coalesce(c.last_at, now() - interval '1 day'), how = 'mieng'
    from jsonb_to_recordset(p_items) as y(n int, i int, ok boolean) where c.staff_id = p_staff and c.n = y.n and c.i = y.i and not y.ok;
  get diagnostics v_back = row_count;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'EN_ORAL', p_staff, jsonb_build_object('d', t, 'ok', v_ok, 'total', v_n));
  return jsonb_build_object('status', 'success', 'message', format('Đã lưu, đạt %s/%s', v_ok, v_n) || case when v_back > 0 then format('. Từ ngày mai tool hỏi lại %s câu chưa đạt', v_back) else '' end);
end $$;
revoke execute on function public._en_rule(), public._en_me() from public, anon, authenticated;
revoke execute on function public.en_log(int, jsonb, int), public.en_grasp(), public.en_oral_save(text, jsonb) from public, anon;
grant execute on function public.en_log(int, jsonb, int), public.en_grasp(), public.en_oral_save(text, jsonb) to authenticated;
