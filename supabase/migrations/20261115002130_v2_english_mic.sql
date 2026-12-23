-- D147 (23/12/2026, chủ quản: "Nhân viên báo đọc vẫn ko nhận đúng giọng nói") Tiếng Anh: nhật ký kỹ thuật của micro
--  • Mỗi lần bấm micro ghi 1 dòng: máy có nghe được không, vì sao không, mất bao lâu. Không có tiếng nói, không có câu nhân viên nói. Giữ 30 ngày
--  • en_grasp thêm mic (2 ngày gần đây) để quản lý biết máy bạn nào chưa nghe được mà không phải hỏi từng người
create table if not exists public.en_mic (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  staff_id text references public.staff(id) on delete cascade,   -- trống = chủ quản / quản lý không gắn hồ sơ, hoặc đang xem như người khác
  how text not null,        -- may: bộ nghe trên máy · web: bộ nhận giọng của trình duyệt
  res text not null,        -- ok: chấm được · xa: nghe ra câu khác · im: không rõ tiếng · còn lại là mã lỗi (NotAllowedError, mang, may, tat…)
  pct int, wait int, secs numeric(5, 1), ms int, load int,   -- điểm · mở micro mất mấy ms · dài mấy giây · chấm mất mấy ms · nạp bộ nghe mất mấy ms
  app boolean, ua text, msg text
);
create index if not exists en_mic_staff on public.en_mic (staff_id, at desc);
alter table public.en_mic enable row level security;
revoke all on public.en_mic from public, anon, authenticated;
grant all on public.en_mic to service_role;

create or replace function public.en_mic_log(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_staff text; n int := 0;
begin
  m := public._require_member();
  if not exists (select 1 from public.memberships x where x.email = m.email and x.role <> m.role) then v_staff := m.staff_id; end if;
  if coalesce(p ->> 'how', '') not in ('may', 'web') or coalesce(p ->> 'res', '') = '' then return; end if;
  select count(*) into n from public.en_mic q where q.staff_id is not distinct from v_staff and q.at > now() - interval '1 day';
  if n >= 400 then return; end if;   -- máy lỗi lặp thì không ghi mãi
  insert into public.en_mic(staff_id, how, res, pct, wait, secs, ms, load, app, ua, msg)
    select v_staff, left(y.how, 10), left(y.res, 40), least(greatest(y.pct, 0), 100), least(y.wait, 600000), least(y.secs, 999), least(y.ms, 600000), least(y.load, 600000), y.app, left(y.ua, 160), left(y.msg, 100)
    from jsonb_to_record(p) as y(how text, res text, pct int, wait int, secs numeric, ms int, load int, app boolean, ua text, msg text);
  delete from public.en_mic q where q.at < now() - interval '30 days';
end $$;
revoke execute on function public.en_mic_log(jsonb) from public, anon;
grant execute on function public.en_mic_log(jsonb) to authenticated;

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
      'mic', (select jsonb_build_object('n', count(*), 'ok', count(*) filter (where q.res in ('ok', 'xa')), 'why', (array_agg(q.res order by q.at desc) filter (where q.res not in ('ok', 'xa')))[1]) from public.en_mic q where q.staff_id = s.id and q.at > now() - interval '2 days'),
      'oral', coalesce((select jsonb_agg(jsonb_build_object('d', o.d, 'ok', o.ok, 'total', o.total, 'items', o.items) order by o.d desc) from (select * from public.en_oral where staff_id = s.id order by d desc limit 3) o), '[]'::jsonb)) order by s.name)
    from public.staff s where public._en_learner(s.id) and public.can_see_staff(s.id)), '[]'::jsonb);
end $$;
