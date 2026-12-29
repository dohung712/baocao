-- D167 (29/12/2026, chủ quản) Tab Truyền thông: báo cáo hằng ngày bằng ảnh.
--  • MXH + livestream: mỗi kênh (tz = Topzone, tgdd = TGDĐ) 1 dòng / ngày ở media_days, mỗi ảnh = 1 bài / 1 phiên. Người phụ trách do quản lý chọn.
--    Quá giờ hạn vẫn nộp được (ghi trễ), nhưng còn nợ thì người phụ trách chưa dùng được chức năng khác, qua ngày vẫn còn nợ (_media_debt). Không có nút bỏ qua;
--    quản lý đổi người hoặc nộp hộ được. Hôm người phụ trách nghỉ ca thì không tính nợ, tool nhắc quản lý từ sáng để đổi người.
--  • Roadshow: dùng lại bảng roadshow (source = 'TT'), 2 ảnh kèm vị trí: trước khi chạy (rs_go) và quãng đường (rs_done).
--    Giờ bắt đầu / kết thúc là giờ máy chủ nên không khai được "đã chạy 30 phút" khi mới bấm vài phút.
--  • media_region: ngày nào đã chép số + ảnh gì lên bảng của Vùng (Edge Function "media"). Mã bảng, thư mục nằm ở media_cfg, KHÔNG ghi trong mã nguồn.
alter table public.roadshow add column if not exists channel text check (channel in ('tz', 'tgdd'));
alter table public.roadshow add column if not exists start_at timestamptz;
alter table public.roadshow add column if not exists done_at timestamptz;
alter table public.roadshow add column if not exists makeup_for date;   -- lượt chạy bù cho ngày nào (dời lịch)
alter table public.roadshow add column if not exists moved_n int not null default 0;   -- đã dời mấy lần
alter table public.roadshow add column if not exists line_at timestamptz;   -- đã báo quản lý trên LINE
create index if not exists roadshow_makeup on public.roadshow(staff_id, makeup_for) where makeup_for is not null;
alter table public.roadshow add column if not exists shots jsonb not null default '[]'::jsonb;   -- [{p, h, k: before|route, at, lat, lng, acc, old}]

create table if not exists public.media_cfg (
  id int primary key default 1 check (id = 1), cfg jsonb not null default '{}'::jsonb, updated_by text, updated_at timestamptz not null default now());
insert into public.media_cfg(id, cfg) values (1, '{"mxh_min":3,"mxh_hm":"16:00","live_min":2,"live_hm":"18:00","rs_people":4,"rs_run_hm":"17:00","rs_hm":"18:00","rs_max":20,"rs_in_h":7.6,"who":{"mxh":{},"live":{}},"region":{"on":false}}') on conflict (id) do nothing;
create table if not exists public.media_days (
  d date not null, kind text not null check (kind in ('mxh', 'live')), channel text not null check (channel in ('tz', 'tgdd')),
  staff_id text references public.staff(id) on update cascade on delete set null,   -- đổi người riêng ngày này; null = theo media_cfg
  shots jsonb not null default '[]'::jsonb,                                          -- [{p, h, at, by}]
  done_at timestamptz, late boolean not null default false,
  updated_by text, updated_at timestamptz not null default now(), primary key (d, kind, channel));
create table if not exists public.media_region (
  d date primary key, sent jsonb not null default '{}'::jsonb, files jsonb not null default '{}'::jsonb,
  state text not null default '', msg text not null default '', busy_until timestamptz, at timestamptz);
do $$ declare t text; begin foreach t in array array['media_cfg', 'media_days', 'media_region'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('grant all on public.%I to service_role', t); end loop; end $$;
-- realtime chỉ báo "có thay đổi" cho người đọc được dòng: cho thành viên đọc media_days (không có vị trí, không có gì riêng tư)
grant select on public.media_days to authenticated;
drop policy if exists media_days_read on public.media_days;
create policy media_days_read on public.media_days for select to authenticated using (public.is_member());

create or replace function public._media_cfg() returns jsonb language sql stable security definer set search_path = '' as $$ select cfg from public.media_cfg where id = 1 $$;
create or replace function public._media_who(p_d date, p_kind text, p_ch text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select staff_id from public.media_days where d = p_d and kind = p_kind and channel = p_ch), nullif(public._media_cfg() #>> array['who', p_kind, p_ch], ''))
$$;
create or replace function public._media_due(p_d date, p_key text) returns timestamptz language sql stable security definer set search_path = '' as $$
  select (p_d + (public._media_cfg() ->> p_key)::time) at time zone 'Asia/Ho_Chi_Minh'
$$;
-- Ảnh đã nộp trong 45 ngày (kể cả hôm nay) → báo trùng, tránh nộp lại ảnh cũ
create or replace function public._media_dup(p_hash text) returns text language sql stable security definer set search_path = '' as $$
  select x.t from (
    select d, to_char(d, 'DD/MM') as t from public.media_days, jsonb_array_elements(shots) s where d >= public.vn_today() - 45 and s ->> 'h' = p_hash
    union all select rs_date, to_char(rs_date, 'DD/MM') from public.roadshow, jsonb_array_elements(shots) s where rs_date >= public.vn_today() - 45 and s ->> 'h' = p_hash) x
  order by x.d desc limit 1
$$;
create or replace function public._media_shot(p jsonb, p_kind text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_dup text;
begin
  if coalesce(p ->> 'p', '') !~ '^v2:tt/[A-Za-z0-9/_.-]+$' then raise exception 'Ảnh chưa tải lên được, thử lại.'; end if;
  if coalesce(p ->> 'h', '') !~ '^[0-9a-f]{64}$' then raise exception 'Ảnh chưa đọc được, chọn lại ảnh.'; end if;
  v_dup := public._media_dup(p ->> 'h');
  if v_dup is not null then raise exception 'Ảnh này đã nộp ngày %, chọn ảnh khác.', v_dup; end if;
  return jsonb_build_object('p', p ->> 'p', 'h', p ->> 'h', 'at', now(), 'k', p_kind);
end $$;
create or replace function public._media_geo(p jsonb, p_must boolean) returns jsonb language plpgsql immutable set search_path = '' as $$
declare la numeric; ln numeric;
begin
  begin la := (p ->> 'lat')::numeric; ln := (p ->> 'lng')::numeric; exception when others then la := null; end;
  if la is null or ln is null or la not between 7 and 24 or ln not between 101 and 118 then
    if p_must then raise exception 'Chưa lấy được vị trí. Bật định vị cho trình duyệt rồi thử lại.'; end if;
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('lat', round(la, 6), 'lng', round(ln, 6), 'acc', round(least(coalesce((p ->> 'acc')::numeric, 0), 99999)), 'old', coalesce((p ->> 'old')::boolean, false));
end $$;

-- Hôm đó người này nghỉ (lịch ca ghi không có ca; chưa có lịch ca thì xem đăng ký OFF)
create or replace function public._media_off(p_staff text, p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select cardinality(slots) = 0 from public.shifts where staff_id = p_staff and d = p_d), exists (select 1 from public.busy where staff_id = p_staff and busy_date = p_d and type = 'OFF'))
$$;
-- Khoảng giờ làm của 1 ngày (phút): giờ riêng nếu có, không thì theo các ca
create or replace function public._rs_work(p_staff text, p_d date) returns table(a int, b int) language sql stable security definer set search_path = '' as $$
  with s as (select slots, case when jsonb_typeof(to_jsonb(ranges)) = 'array' then to_jsonb(ranges) else '[]'::jsonb end r from public.shifts where staff_id = p_staff and d = p_d)
  select public._hm_min(x ->> 0), public._hm_min(x ->> 1) from s, jsonb_array_elements(s.r) x
  union all
  select public._hm_min(split_part(t.v, '-', 1)), public._hm_min(split_part(t.v, '-', 2)) from s, unnest(s.slots) i
    cross join lateral (select value ->> (i - 1) v from public.settings where key = 'SHIFT_SLOTS') t where s.r = '[]'::jsonb and t.v is not null
$$;
-- Giờ chạy bù được chọn của 1 ngày. Làm dưới rs_in_h tiếng (7,6): chỉ giờ ngoài ca, tính cả lúc chạy (RS_MIN_MIN + 15 phút). Từ rs_in_h trở lên: trong ca cũng được.
--   known = false: ngày chưa có lịch ca
create or replace function public._rs_day(p_staff text, p_d date) returns jsonb language sql stable security definer set search_path = '' as $$
  with w as (select * from public._rs_work(p_staff, p_d)), h as (select coalesce(sum(b - a), 0) / 60.0 v from w), l as (select public.setting_num('RS_MIN_MIN', 30)::int + 15 n, (public._media_cfg() ->> 'rs_in_h')::numeric lim)
  select jsonb_build_object('d', p_d, 'hours', round(h.v, 1), 'known', exists (select 1 from public.shifts where staff_id = p_staff and d = p_d), 'inside', l.lim is not null and h.v >= l.lim,
    'times', coalesce((select jsonb_agg(t.hm order by t.hm) from (select to_char(time '00:00' + g * interval '30 minutes', 'HH24:MI') hm, g * 30 mi from generate_series(0, 47) g) t
      where public.rs_valid_time(t.hm) and public._vn_ts(p_d, t.hm) > now()
        and ((l.lim is not null and h.v >= l.lim) or not exists (select 1 from w where t.mi < w.b and t.mi + l.n > w.a))
        and not exists (select 1 from public.roadshow r where r.staff_id = p_staff and r.rs_date = p_d and r.rs_time = t.hm)), '[]'::jsonb)) from h, l
$$;
-- 7 ngày tới để chọn. Ngày chưa có lịch ca thì chưa chọn được, trừ khi không còn ngày nào khác (để không ai bị kẹt)
create or replace function public._rs_days(p_staff text) returns jsonb language sql stable security definer set search_path = '' as $$
  with x as (select public._rs_day(p_staff, public.vn_today() + g) j from generate_series(0, 6) g), k as (select j from x where jsonb_array_length(j -> 'times') > 0)
  select coalesce(jsonb_agg(j order by j ->> 'd'), '[]'::jsonb) from k where (j ->> 'known')::boolean or not exists (select 1 from k where (j ->> 'known')::boolean)
$$;
-- Hạn báo cáo 1 lượt: giờ hạn chung, lượt chạy bù chọn giờ muộn thì tính thêm RS_REPORT_AFTER_MIN từ giờ đã chọn
create or replace function public._rs_due(p_d date, p_time text, p_makeup date) returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when p_makeup is null then public._media_due(p_d, 'rs_hm') else greatest(public._media_due(p_d, 'rs_hm'), public._vn_ts(p_d, p_time) + make_interval(mins => public.setting_num('RS_REPORT_AFTER_MIN', 60)::int)) end
$$;
-- Ai phải chọn lịch chạy bù của ngày p_d: đã qua giờ hạn, chưa đủ rs_people bạn báo cáo, đi ca hôm đó, chưa chạy và chưa dời
create or replace function public._rs_owe(p_d date, p_staff text default null) returns table(staff_id text) language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s join public.shifts h on h.staff_id = s.id and h.d = p_d and cardinality(h.slots) > 0
   where s.dept in ('TGDĐ', 'Topzone') and (p_staff is null or s.id = p_staff) and now() >= public._media_due(p_d, 'rs_hm')
     and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
     and not exists (select 1 from public.busy b where b.staff_id = s.id and b.busy_date = p_d and b.type = 'OFF')
     and (select count(distinct r.staff_id) from public.roadshow r where r.rs_date = p_d and r.report_date is not null) < (public._media_cfg() ->> 'rs_people')::int
     and not exists (select 1 from public.roadshow r where r.staff_id = s.id and ((r.rs_date = p_d and (r.start_at is not null or r.report_date is not null)) or r.makeup_for = p_d))
$$;
-- Báo cáo quá giờ còn nợ của 1 nhân viên, từ ngày bắt đầu (cfg.from) tới giờ. Chưa đặt ngày bắt đầu thì không ai nợ.
--   Bị quản lý khoá phần Công việc (D154) thì không tính, vì lúc đó cũng không nộp được.
create or replace function public._media_debt(p_staff text) returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (select public._media_cfg() cfg)
  select case when p_staff is null or nullif(c.cfg ->> 'from', '') is null or public._locked(p_staff, 'jobs') then '[]'::jsonb else coalesce((
    select jsonb_agg(z.o order by z.d, z.k) from (
      select g.d::date d, k.kind || k.ch k, jsonb_build_object('t', 'day', 'd', g.d::date, 'kind', k.kind, 'channel', k.ch, 'staff', p_staff, 'n', coalesce(jsonb_array_length(x.shots), 0), 'min', (c.cfg ->> (k.kind || '_min'))::int,
          'shots', coalesce(x.shots, '[]'::jsonb), 'due', public._media_due(g.d::date, k.kind || '_hm'), 'late', false) o
        from generate_series((c.cfg ->> 'from')::date::timestamp, public.vn_today()::timestamp, interval '1 day') g(d)
        cross join (values ('mxh', 'tz'), ('mxh', 'tgdd'), ('live', 'tz'), ('live', 'tgdd')) k(kind, ch)
        left join public.media_days x on x.d = g.d::date and x.kind = k.kind and x.channel = k.ch
        where coalesce(x.staff_id, nullif(c.cfg #>> array['who', k.kind, k.ch], '')) = p_staff and x.done_at is null and coalesce(jsonb_array_length(x.shots), 0) < (c.cfg ->> (k.kind || '_min'))::int
          and now() >= public._media_due(g.d::date, k.kind || '_hm') and not public._media_off(p_staff, g.d::date)
      union all
      select r.rs_date, 'rs', jsonb_build_object('t', 'rs', 'd', r.rs_date, 'id', r.id, 'staff', r.staff_id, 'channel', r.channel, 'start_at', r.start_at, 'time', r.rs_time, 'shots', r.shots, 'photos', to_jsonb(r.photos), 'done', false, 'due', public._rs_due(r.rs_date, r.rs_time, r.makeup_for))
        from public.roadshow r where r.staff_id = p_staff and r.start_at is not null and r.report_date is null and r.rs_date >= (c.cfg ->> 'from')::date and now() >= public._rs_due(r.rs_date, r.rs_time, r.makeup_for)
      union all   -- đi ca mà chưa chạy, hôm đó thiếu người: phải chọn lịch chạy bù
      select g.d::date, 'rt', jsonb_build_object('t', 'move', 'd', g.d::date, 'id', null, 'n', 0)
        from generate_series((c.cfg ->> 'from')::date::timestamp, public.vn_today()::timestamp, interval '1 day') g(d) where exists (select 1 from public._rs_owe(g.d::date, p_staff))
      union all   -- đã dời mà tới giờ vẫn không chạy: phải chọn lại
      select r.makeup_for, 'ru', jsonb_build_object('t', 'move', 'd', r.makeup_for, 'id', r.id, 'n', r.moved_n, 'was', r.rs_date, 'time', r.rs_time)
        from public.roadshow r where r.staff_id = p_staff and r.makeup_for is not null and r.start_at is null and r.report_date is null and now() >= public._rs_due(r.rs_date, r.rs_time, r.makeup_for)) z), '[]'::jsonb) end from c
$$;
-- Màn chặn hỏi: còn nợ gì, và giờ hạn kế tiếp hôm nay để tự kiểm lại đúng lúc
create or replace function public.media_debt() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; c jsonb := public._media_cfg();
begin
  m := public._require_member();
  if m.role <> 'employee' then return '{"n":0}'::jsonb; end if;
  return jsonb_build_object('n', jsonb_array_length(public._media_debt(m.staff_id)), 'now', now(),
    'next', (select min(t) from unnest(array[public._media_due(public.vn_today(), 'mxh_hm'), public._media_due(public.vn_today(), 'live_hm'), public._media_due(public.vn_today(), 'rs_hm'),
      (select min(public._rs_due(rs_date, rs_time, makeup_for)) from public.roadshow where staff_id = m.staff_id and makeup_for is not null and report_date is null and rs_date >= public.vn_today())]) t where t > now()));
end $$;

-- Cả ngày cho trang Truyền thông. NV: trạng thái chung + ảnh của mình; quản lý: đủ ảnh, vị trí, phần Vùng
create or replace function public.media_day(p_date date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; d0 date := coalesce(p_date, public.vn_today()); c jsonb := public._media_cfg(); mgr boolean; v_days jsonb; v_rs jsonb; v_rg jsonb;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  select jsonb_agg(jsonb_build_object('kind', k.kind, 'channel', k.ch, 'staff', w.s, 'name', (select name from public.staff where id = w.s), 'swap', x.staff_id is not null and d0 = public.vn_today(),
      'd', d0, 'off', public._media_off(w.s, d0), 'n', coalesce(jsonb_array_length(x.shots), 0), 'shots', case when mgr or w.s = m.staff_id then coalesce(x.shots, '[]'::jsonb) else '[]'::jsonb end,
      'done_at', x.done_at, 'late', coalesce(x.late, false),
      'due', public._media_due(d0, k.kind || '_hm'), 'min', (c ->> (k.kind || '_min'))::int) order by k.o)
    into v_days
    from (values ('mxh', 'tz', 1), ('mxh', 'tgdd', 2), ('live', 'tz', 3), ('live', 'tgdd', 4)) k(kind, ch, o)
    left join public.media_days x on x.d = d0 and x.kind = k.kind and x.channel = k.ch
    cross join lateral (select public._media_who(d0, k.kind, k.ch) s) w;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'staff', r.staff_id, 'name', s.name, 'channel', r.channel, 'start_at', r.start_at, 'done_at', r.done_at, 'time', r.rs_time,
      'km', r.km, 'minutes', r.minutes, 'done', r.report_date is not null, 'src', r.source, 'makeup', r.makeup_for, 'moved', r.moved_n,
      'shots', case when mgr or r.staff_id = m.staff_id then r.shots else '[]'::jsonb end, 'photos', case when mgr or r.staff_id = m.staff_id then to_jsonb(r.photos) else '[]'::jsonb end)
      order by coalesce(r.start_at, r.rs_date + time '23:59'), r.id), '[]'::jsonb)
    into v_rs from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = d0;
  if mgr then select to_jsonb(g) - 'busy_until' - 'files' || jsonb_build_object('files', (select count(*) from jsonb_object_keys(g.files))) into v_rg from public.media_region g where g.d = d0; end if;
  return jsonb_build_object('d', d0, 'today', public.vn_today(), 'now', now(), 'mgr', mgr, 'me', m.staff_id,
    'rule', (c - 'who' - 'region') || jsonb_build_object('rs_km', public.setting_num('RS_MIN_KM', 5), 'rs_min', public.setting_num('RS_MIN_MIN', 30)),
    'cfg', case when mgr then c end, 'days', v_days, 'rs', v_rs, 'region', v_rg, 'debt', case when mgr then '[]'::jsonb else public._media_debt(m.staff_id) end,
    'plan', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'staff', r.staff_id, 'name', s.name, 'd', r.rs_date, 'time', r.rs_time, 'for', r.makeup_for, 'n', r.moved_n) order by r.rs_date, r.rs_time)
      from public.roadshow r join public.staff s on s.id = r.staff_id where r.makeup_for is not null and r.start_at is null and r.report_date is null and (mgr or r.staff_id = m.staff_id)), '[]'::jsonb),
    'owe', case when mgr then coalesce((select jsonb_agg(s.name order by s.name) from public._rs_owe(d0) o join public.staff s on s.id = o.staff_id), '[]'::jsonb) end);
end $$;

-- Thêm ảnh bài đăng / phiên live
create or replace function public.media_add(p_date date, p_kind text, p_channel text, p_shots jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; x public.media_days; who text; v_due timestamptz; s jsonb; v_min int; v_late boolean; mgr boolean; v_new jsonb := '[]'::jsonb;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  if p_kind not in ('mxh', 'live') or p_channel not in ('tz', 'tgdd') then raise exception 'Mục báo cáo không hợp lệ.'; end if;
  if jsonb_typeof(p_shots) is distinct from 'array' or jsonb_array_length(p_shots) not between 1 and 10 then raise exception 'Chọn từ 1 đến 10 ảnh.'; end if;
  if p_date > public.vn_today() then raise exception 'Chưa tới ngày này.'; end if;
  if not mgr and p_date < public.vn_today() and not public._media_debt(m.staff_id) @> jsonb_build_array(jsonb_build_object('t', 'day', 'd', p_date, 'kind', p_kind, 'channel', p_channel)) then raise exception 'Chỉ báo cáo được cho hôm nay hoặc ngày còn nợ.'; end if;
  insert into public.media_days(d, kind, channel) values (p_date, p_kind, p_channel) on conflict do nothing;
  select * into x from public.media_days where d = p_date and kind = p_kind and channel = p_channel for update;
  who := public._media_who(p_date, p_kind, p_channel);
  if not mgr and who is distinct from m.staff_id then raise exception 'Mục này do % phụ trách. Cần làm thay thì nhờ quản lý đổi người.', coalesce((select name from public.staff where id = who), 'người khác'); end if;
  v_due := public._media_due(p_date, p_kind || '_hm'); v_min := (public._media_cfg() ->> (p_kind || '_min'))::int; v_late := now() >= v_due;
  if jsonb_array_length(x.shots) + jsonb_array_length(p_shots) > 20 then raise exception 'Mỗi mục tối đa 20 ảnh một ngày.'; end if;
  for s in select value from jsonb_array_elements(p_shots) loop
    if v_new @> jsonb_build_array(jsonb_build_object('h', s ->> 'h')) then raise exception 'Có 2 ảnh giống nhau, bỏ bớt 1 ảnh.'; end if;
    v_new := v_new || (public._media_shot(s, p_kind) || jsonb_build_object('by', coalesce(m.staff_id, m.email)));
  end loop;
  x.shots := x.shots || v_new;
  update public.media_days set shots = x.shots, updated_by = m.email, updated_at = now(),
    late = case when done_at is null and jsonb_array_length(x.shots) >= v_min then v_late else late end,
    done_at = case when done_at is null and jsonb_array_length(x.shots) >= v_min then now() else done_at end
    where d = p_date and kind = p_kind and channel = p_channel;
  return jsonb_build_object('status', 'success', 'n', jsonb_array_length(x.shots), 'message',
    case when jsonb_array_length(x.shots) >= v_min then format('Đủ %s/%s, đã báo cáo xong', jsonb_array_length(x.shots), v_min) else format('Đã nhận %s/%s, còn thiếu %s', jsonb_array_length(x.shots), v_min, v_min - jsonb_array_length(x.shots)) end);
end $$;

-- Bỏ 1 ảnh gửi nhầm (NV: trước giờ hạn, hoặc khi mục đó chưa đủ; quản lý: lúc nào cũng được)
create or replace function public.media_drop(p_date date, p_kind text, p_channel text, p_path text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; x public.media_days; mgr boolean; v jsonb;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  select * into x from public.media_days where d = p_date and kind = p_kind and channel = p_channel for update;
  if x.d is null then raise exception 'Không tìm thấy ảnh.'; end if;
  if not mgr and (public._media_who(p_date, p_kind, p_channel) is distinct from m.staff_id or p_date > public.vn_today()) then raise exception 'Bạn không bỏ được ảnh này.'; end if;
  if not mgr and x.done_at is not null and now() >= public._media_due(p_date, p_kind || '_hm') then raise exception 'Đã qua giờ hạn, nhờ quản lý bỏ ảnh.'; end if;
  select coalesce(jsonb_agg(s order by o), '[]'::jsonb) into v from jsonb_array_elements(x.shots) with ordinality t(s, o) where s ->> 'p' <> p_path;
  update public.media_days set shots = v, updated_by = m.email, updated_at = now(),
    done_at = case when jsonb_array_length(v) >= (public._media_cfg() ->> (p_kind || '_min'))::int then done_at end,
    late = late and jsonb_array_length(v) >= (public._media_cfg() ->> (p_kind || '_min'))::int
    where d = p_date and kind = p_kind and channel = p_channel;
  return jsonb_build_object('status', 'success', 'n', jsonb_array_length(v));
end $$;

-- Quản lý: đổi người riêng 1 ngày, cả ngày cũ còn nợ (p_staff = '' → trả về người mặc định). Ngày đã khoá sổ vẫn đổi được, không thì nợ cũ không gỡ được
create or replace function public.media_swap(p_date date, p_kind text, p_channel text, p_staff text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v text := nullif(p_staff, '');
begin
  m := public._manager_scope(v, null);
  insert into public.media_days(d, kind, channel, staff_id, updated_by) values (p_date, p_kind, p_channel, v, m.email)
    on conflict (d, kind, channel) do update set staff_id = excluded.staff_id, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MEDIA_SWAP', p_kind || ':' || p_channel, jsonb_build_object('date', p_date, 'staff', v));
  return jsonb_build_object('status', 'success', 'message', 'Đã đổi người');
end $$;
create or replace function public.media_cfg_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; k text; c text; o jsonb := public._media_cfg(); r jsonb := coalesce(p -> 'region', '{}'::jsonb);
begin
  m := public._manager_scope(null, null);
  foreach k in array array['mxh_hm', 'live_hm', 'rs_run_hm', 'rs_hm'] loop
    if coalesce(p ->> k, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Giờ hạn chưa đúng.'; end if; end loop;
  foreach k in array array['mxh_min', 'live_min', 'rs_people', 'rs_max'] loop
    if coalesce(p ->> k, '') !~ '^[0-9]{1,2}$' or (p ->> k)::int < 1 then raise exception 'Số tối thiểu chưa đúng.'; end if; end loop;
  foreach k in array array['mxh', 'live'] loop foreach c in array array['tz', 'tgdd'] loop
    if nullif(p #>> array['who', k, c], '') is not null and not exists (select 1 from public.staff where id = p #>> array['who', k, c] and not hidden) then raise exception 'Người phụ trách không còn trong danh sách.'; end if;
  end loop; end loop;
  if (r ->> 'on')::boolean is true then
    if coalesce(r ->> 'sheet', '') !~ '^[A-Za-z0-9_-]{20,}$' or coalesce(r ->> 'tab', '') = '' or coalesce(r ->> 'store', '') = '' then raise exception 'Thiếu link bảng, tên tab hoặc mã siêu thị của Vùng.'; end if;
    if nullif(r ->> 'from', '')::date > nullif(r ->> 'to', '')::date then raise exception 'Ngày kết thúc trước ngày bắt đầu.'; end if;
  end if;
  -- đổi người phụ trách chỉ tính từ hôm nay: chốt tên người cũ vào các ngày đã qua, để nợ cũ không chuyển sang người mới
  if nullif(o ->> 'from', '') is not null then
    insert into public.media_days(d, kind, channel, staff_id, updated_by)
      select g.d::date, k.kind, k.ch, w.s, 'chot-nguoi' from generate_series((o ->> 'from')::date::timestamp, (public.vn_today() - 1)::timestamp, interval '1 day') g(d)
        cross join (values ('mxh', 'tz'), ('mxh', 'tgdd'), ('live', 'tz'), ('live', 'tgdd')) k(kind, ch) cross join lateral (select nullif(o #>> array['who', k.kind, k.ch], '') s) w
        where w.s is not null and w.s is distinct from nullif(p #>> array['who', k.kind, k.ch], '')
      on conflict (d, kind, channel) do update set staff_id = coalesce(public.media_days.staff_id, excluded.staff_id);
  end if;
  update public.media_cfg set cfg = o || (p - 'rs_km' - 'rs_min'), updated_by = m.email, updated_at = now() where id = 1;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'MEDIA_CFG', '1', p - 'region');
  return jsonb_build_object('status', 'success', 'message', 'Đã lưu cài đặt');
end $$;

-- Roadshow: ảnh 1, bấm là bắt đầu tính giờ. Có lượt đăng ký sẵn hôm nay chưa báo cáo thì dùng luôn lượt đó
create or replace function public.rs_go(p_staff text, p_channel text, p_shot jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; s jsonb; d0 date := public.vn_today(); hm text := public.vn_hm(); mgr boolean;
begin
  m := public._member_for_staff(p_staff); mgr := m.role in ('owner', 'manager');
  if p_channel not in ('tz', 'tgdd') then raise exception 'Chọn chạy cho TGDĐ hay Topzone.'; end if;
  perform 1 from public.staff where id = p_staff for update;
  if exists (select 1 from public.roadshow where rs_date >= d0 - 30 and staff_id = p_staff and start_at is not null and report_date is null) then raise exception 'Bạn đang có 1 lượt chưa báo cáo xong.'; end if;
  s := public._media_shot(p_shot, 'before') || public._media_geo(p_shot, not mgr);
  select * into r from public.roadshow where rs_date = d0 and staff_id = p_staff and report_date is null and start_at is null order by rs_time limit 1 for update;
  if r.id is null then
    insert into public.roadshow(rs_date, staff_id, rs_time, reg_time, source, created_by, channel, start_at, shots, photos)
      values (d0, p_staff, hm, hm, 'TT', m.email, p_channel, now(), jsonb_build_array(s), array[s ->> 'p']) returning * into r;
  else
    update public.roadshow set channel = p_channel, start_at = now(), shots = jsonb_build_array(s), photos = array[s ->> 'p'] where id = r.id;
  end if;
  return jsonb_build_object('status', 'success', 'id', r.id, 'message', 'Bắt đầu tính giờ từ ' || hm);
exception when unique_violation then raise exception 'Vừa có lượt cùng phút này, chờ 1 phút rồi bấm lại.';
end $$;

-- Roadshow: ảnh 2 + km + phút. Phút khai không được dài hơn thời gian thật từ lúc bấm bắt đầu (cho lệch 2 phút)
create or replace function public.rs_done(p_id bigint, p_km numeric, p_minutes numeric, p_shot jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; s jsonb; mgr boolean; v_real numeric; v_min numeric := public.setting_num('RS_MIN_MIN', 30); v_km numeric := public.setting_num('RS_MIN_KM', 5); v_max numeric := (public._media_cfg() ->> 'rs_max')::numeric; v_v numeric;
begin
  select * into r from public.roadshow where id = p_id for update;
  if r.id is null or r.start_at is null then raise exception 'Không tìm thấy lượt chạy.'; end if;
  m := public._member_for_staff(r.staff_id); mgr := m.role in ('owner', 'manager');
  if r.report_date is not null then raise exception 'Lượt này đã báo cáo xong.'; end if;
  if coalesce(p_km, 0) < v_km or p_km > 60 then raise exception 'Quãng đường tối thiểu % km.', v_km; end if;
  if coalesce(p_minutes, 0) < v_min or p_minutes > 600 then raise exception 'Thời gian chạy tối thiểu % phút.', v_min; end if;
  v_v := round(p_km / p_minutes * 60, 1);
  if v_v >= v_max then raise exception 'Tốc độ % km/h, phải dưới % km/h. Kiểm tra lại số km và số phút.', v_v, v_max; end if;
  v_real := extract(epoch from now() - r.start_at) / 60;
  if not mgr and p_minutes > v_real + 2 then raise exception 'Bạn mới bắt đầu % phút trước, chưa thể chạy đủ % phút.', floor(v_real), p_minutes; end if;
  s := public._media_shot(p_shot, 'route') || public._media_geo(p_shot, not mgr);
  update public.roadshow set km = p_km, minutes = p_minutes, shots = shots || jsonb_build_array(s), photos = photos || (s ->> 'p'), done_at = now(), report_date = public.vn_today(), report_time = public.vn_hm() where id = r.id;
  return jsonb_build_object('status', 'success', 'message', format('Đã báo cáo Roadshow: %s km, %s phút, %s km/h', p_km, p_minutes, v_v));
end $$;
-- Bỏ lượt: NV bỏ lượt đang chạy của mình, quản lý bỏ lượt nào cũng được. Lượt đã đăng ký trước thì giữ lịch, chỉ xoá phần đã chạy
create or replace function public.rs_drop(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; mgr boolean;
begin
  select * into r from public.roadshow where id = p_id for update;
  if r.id is null then raise exception 'Không tìm thấy lượt chạy.'; end if;
  m := public._member_for_staff(r.staff_id); mgr := m.role in ('owner', 'manager');
  if not mgr and r.report_date is not null then raise exception 'Đã báo cáo xong, nhờ quản lý bỏ lượt.'; end if;
  if not mgr and now() >= public._rs_due(r.rs_date, r.rs_time, r.makeup_for) then raise exception 'Đã qua giờ báo cáo, nhờ quản lý bỏ lượt.'; end if;
  if not mgr and r.start_at is null then raise exception 'Lượt này chưa chạy.'; end if;
  if r.source = 'TT' and (r.makeup_for is null or r.start_at is null) then delete from public.roadshow where id = r.id;
  else update public.roadshow set start_at = null, done_at = null, shots = '[]', photos = '{}', km = null, minutes = null, report_date = null, report_time = null where id = r.id; end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'RS_DROP', r.staff_id, jsonb_build_object('date', r.rs_date, 'time', r.rs_time));
  return jsonb_build_object('status', 'success', 'photos', to_jsonb(r.photos));
end $$;

-- Các ngày, giờ được chọn để chạy bù
create or replace function public.rs_days(p_staff text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform public._member_for_staff(p_staff); return public._rs_days(p_staff); end $$;
-- Dời lịch: chọn giờ chạy bù cho ngày p_for. Có hiệu lực ngay, tool báo quản lý trên LINE (Edge Function "media"). Dời lại lượt đã hẹn mà chưa chạy thì sửa chính lượt đó
create or replace function public.rs_shift(p_staff text, p_for date, p_date date, p_time text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; d jsonb;
begin
  m := public._member_for_staff(p_staff);
  perform 1 from public.staff where id = p_staff for update;
  select * into r from public.roadshow where staff_id = p_staff and makeup_for = p_for order by id limit 1 for update;
  if r.id is not null and (r.start_at is not null or r.report_date is not null) then raise exception 'Lượt chạy bù này đã chạy rồi.'; end if;
  if r.id is not null and now() < public._rs_due(r.rs_date, r.rs_time, r.makeup_for) then raise exception 'Bạn đã hẹn chạy bù lúc % ngày %.', r.rs_time, to_char(r.rs_date, 'DD/MM'); end if;
  if r.id is null and not exists (select 1 from public._rs_owe(p_for, p_staff)) then raise exception 'Ngày này bạn không phải chạy bù.'; end if;
  select x into d from jsonb_array_elements(public._rs_days(p_staff)) x where (x ->> 'd')::date = p_date;
  if d is null or not (d -> 'times') ? p_time then raise exception 'Giờ này không chọn được. Hôm nào làm dưới % tiếng thì chỉ chạy ngoài ca.', replace(coalesce(public._media_cfg() ->> 'rs_in_h', '24'), '.', ','); end if;
  if r.id is null then
    insert into public.roadshow(rs_date, staff_id, rs_time, reg_time, source, created_by, makeup_for, moved_from, moved_at, moved_by, moved_n)
      values (p_date, p_staff, p_time, public.vn_hm(), 'TT', m.email, p_for, to_char(p_for, 'DD/MM'), now(), m.email, 1);
  else
    update public.roadshow set rs_date = p_date, rs_time = p_time, moved_at = now(), moved_by = m.email, moved_n = r.moved_n + 1, line_at = null where id = r.id;
  end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'RS_SHIFT', p_staff, jsonb_build_object('for', p_for, 'to', p_date || ' ' || p_time, 'n', r.moved_n + 1));
  return jsonb_build_object('status', 'success', 'message', format('Đã hẹn chạy bù lúc %s ngày %s', p_time, to_char(p_date, 'DD/MM')));
exception when unique_violation then raise exception 'Bạn đã có lượt ở giờ này, chọn giờ khác.';
end $$;
-- Edge Function lấy các lượt vừa dời để báo LINE, mỗi lượt chỉ lấy 1 lần
create or replace function public.media_moves() returns jsonb language sql security definer set search_path = '' as $$
  with u as (update public.roadshow set line_at = now() where makeup_for is not null and moved_at is not null and line_at is null returning *)
  select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'dept', s.dept, 'for', u.makeup_for, 'd', u.rs_date, 'time', u.rs_time, 'n', u.moved_n, 'left', u.start_at is null) order by u.rs_date, u.rs_time, s.name), '[]'::jsonb) from u join public.staff s on s.id = u.staff_id
$$;

-- Lượt chạy ở tab Truyền thông không chặn khung giờ đăng ký, không sinh thẻ việc riêng
create or replace function public._rs_conflict(p_date date, p_time text, p_except bigint default null, p_same boolean default false) returns text
language sql stable security definer set search_path = '' as $$
  select st.name || ' ' || r.rs_time from public.roadshow r join public.staff st on st.id = r.staff_id
   where r.rs_date = p_date and r.source <> 'TT' and r.id is distinct from p_except and (not p_same or r.rs_time <> p_time)
     and abs(extract(epoch from (p_time::time - r.rs_time::time)) / 60) < public.setting_num('RS_GAP_MIN', 45)
   order by abs(extract(epoch from (p_time::time - r.rs_time::time))) limit 1
$$;

create or replace function public._rs_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.roadshow; v_due timestamptz; v_type bigint; v_done boolean;
begin
  if tg_op = 'DELETE' then delete from public.jobs where src = 'rs:' || old.id and status = 'todo'; return old; end if;
  r := new;
  if r.source = 'TT' then return new; end if;   -- D167
  select id into v_type from public.job_types where name = 'Roadshow';
  v_due := public._vn_ts(r.rs_date, r.rs_time) + (public.setting_num('RS_REPORT_AFTER_MIN', 60)::int * interval '1 minute');
  v_done := r.report_date is not null or cardinality(r.photos) >= 3;
  insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by, pushed_at, status, done_at, done_by, done_staff, late_min)
  values (v_type, 'Roadshow ' || r.rs_time, '📷 Báo cáo: chạy Roadshow ≥ ' || public.setting_num('RS_MIN_KM', 5) || ' km, ≥ ' || public.setting_num('RS_MIN_MIN', 30)
          || ' phút, 3–6 ảnh — nộp ở ☰ Thêm → 🗂️ CV → 🏃 Roadshow' || case when r.moved_from is not null then E'\n📝 ↔ Đã dời từ ' || r.moved_from else '' end,
          r.staff_id, v_due, 'none', 0, 6, 'rs:' || r.id, 'roadshow', case when r.source = 'NV' then now() end,
          case when v_done then 'done' else 'todo' end, case when v_done then now() end, case when v_done then 'roadshow' end, case when v_done then r.staff_id end,
          case when v_done then greatest(0, floor(extract(epoch from (now() - v_due)) / 60))::int else 0 end)
  on conflict (src) where src is not null do update set
    title = excluded.title, detail = excluded.detail, staff_id = excluded.staff_id,
    due_at = case when public.jobs.status = 'todo' then excluded.due_at else public.jobs.due_at end,
    status = case when v_done then 'done' when public.jobs.status = 'done' and public.jobs.done_by = 'roadshow' then 'todo' else public.jobs.status end,
    done_at = case when v_done then coalesce(public.jobs.done_at, now()) when public.jobs.done_by = 'roadshow' then null else public.jobs.done_at end,
    done_by = case when v_done then coalesce(public.jobs.done_by, 'roadshow') when public.jobs.done_by = 'roadshow' then null else public.jobs.done_by end,
    done_staff = case when v_done then r.staff_id else public.jobs.done_staff end,
    late_min = case when v_done and public.jobs.status <> 'done' then greatest(0, floor(extract(epoch from (now() - public.jobs.due_at)) / 60))::int else public.jobs.late_min end,
    updated_at = now();
  return new;
end $$;

-- Khoá "Công việc" (D154) chặn cả nộp ảnh truyền thông
create or replace function public._lock_area(p_fn text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_fn in ('job_submit', 'job_receive', 'combo_submit', 'agent_request', 'task_ack', 'todo_list', 'flyer_todo', 'clean_gate', 'clean_register', 'clean_report', 'zone_check',
                  'tiktok_submit', 'flyer_report', 'flyer_detail_save', 'rs_register', 'rs_report', 'mtk_survey_save', 'mtk_log_save', 'mtk_field_save', 'mtk_extra_save',
                  'day_commit_save', 'commit_save', 'commit_target', 'commit_request', 'greview_claim', 'flyer_cust_list', 'flyer_cust_save', 'flyer_cust_delete',
                  'media_add', 'media_drop', 'rs_go', 'rs_done', 'rs_drop', 'rs_shift') then 'jobs'
    when p_fn in ('submit_daily_report', 'preview_daily_report', 'save_revenue', 'save_media', 'cum_submit', 'day_commit_report', 'commit_report', 'pg_report_save',
                  'save_rating', 'delete_rating', 'delete_report_day', 'day_note_get', 'day_note_save', 'day_sum') then 'input'
    when p_fn in ('score_board', 'leaderboard', 'staff_board', 'staff_sheet', 'streak_board', 'commit_board', 'search_all', 'search_q') then 'view'
    when p_fn in ('busy_register', 'busy_set', 'busy_delete', 'busy_bcnb', 'shift_fix', 'pg_week_save') then 'shift'
  end;
$$;

-- Còn nợ báo cáo truyền thông thì máy chủ cũng không nhận các phần nộp khác (màn chặn nằm ở media-gate.js; đây là lớp sau, cho máy còn chạy code cũ).
--   Chỉ chặn hàm GHI trong danh sách; phần xem, đăng ký vệ sinh, nộp truyền thông không bao giờ bị chặn. Lỗi khi kiểm thì cho qua.
create or replace function public._lock_req() returns void
language plpgsql stable security definer set search_path = '' as $$
declare f text; a text; hit boolean := false; owe boolean := false; m public.memberships;
begin
  begin   -- lỗi khi kiểm tra không được làm sập cả tool
    f := substring(coalesce(current_setting('request.path', true), '') from '/rpc/([A-Za-z0-9_]+)$');
    a := public._lock_area(f);
    if a is null then return; end if;
    hit := public._lock_has(a);
    if not hit and f in ('job_submit', 'combo_submit', 'submit_daily_report', 'day_commit_save', 'day_commit_report', 'commit_save', 'commit_report', 'pg_report_save', 'save_media', 'flyer_report', 'busy_set', 'busy_register', 'pg_week_save') then
      select * into m from public.app_member();
      owe := m.role = 'employee' and jsonb_array_length(public._media_debt(m.staff_id)) > 0;
    end if;
  exception when others then return; end;
  if hit then raise exception 'Quản lý đang tạm khoá phần "%" của bạn. Cần dùng thì liên hệ quản lý.', public._lock_name(a); end if;
  if owe then raise exception 'Bạn còn báo cáo truyền thông quá giờ. Mở tab Truyền thông nộp đủ rồi làm tiếp.'; end if;
end $$;

-- Edge Function "media": số + ảnh của kênh TGDĐ để chép sang bảng Vùng, và khoá chống 2 lượt chép cùng lúc
create or replace function public.media_facts(p_date date) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('d', p_date, 'cfg', public._media_cfg(),
    'days', (select jsonb_agg(jsonb_build_object('kind', k.kind, 'channel', k.ch, 'staff', w.s, 'name', (select name from public.staff where id = w.s), 'off', public._media_off(w.s, p_date),
        'n', coalesce(jsonb_array_length(x.shots), 0), 'shots', coalesce(x.shots, '[]'::jsonb), 'min', (public._media_cfg() ->> (k.kind || '_min'))::int) order by k.o)
      from (values ('mxh', 'tz', 1), ('mxh', 'tgdd', 2), ('live', 'tz', 3), ('live', 'tgdd', 4)) k(kind, ch, o)
      left join public.media_days x on x.d = p_date and x.kind = k.kind and x.channel = k.ch cross join lateral (select public._media_who(p_date, k.kind, k.ch) s) w),
    'rs', coalesce((select jsonb_agg(jsonb_build_object('staff', r.staff_id, 'name', s.name, 'channel', r.channel, 'done', r.report_date is not null, 'photos', to_jsonb(r.photos), 'start_at', r.start_at) order by r.start_at, r.id)
      from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = p_date and (r.start_at is not null or r.report_date is not null)), '[]'::jsonb),
    'owe', coalesce((select jsonb_agg(jsonb_build_object('staff', s.id, 'name', s.name) order by s.name) from public._rs_owe(p_date) o join public.staff s on s.id = o.staff_id), '[]'::jsonb),
    'region', (select to_jsonb(g) from public.media_region g where g.d = p_date))
$$;
create or replace function public.media_region_lock(p_date date) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.media_region(d) values (p_date) on conflict do nothing;
  update public.media_region set busy_until = now() + interval '4 minutes' where d = p_date and coalesce(busy_until, '-infinity') < now();
  return found;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_media_cfg', '_media_who', '_media_due', '_media_dup', '_media_shot', '_media_geo', 'media_facts', 'media_region_lock', '_media_off', '_media_debt', '_rs_work', '_rs_day', '_rs_days', '_rs_due', '_rs_owe', 'media_moves') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('media_day', 'media_add', 'media_drop', 'media_debt', 'media_swap', 'media_cfg_save', 'rs_go', 'rs_done', 'rs_drop', 'rs_days', 'rs_shift') loop
    execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'media_days') then
    alter publication supabase_realtime add table public.media_days;
  end if;
end $$;

-- Nhịp 5 phút: cảnh báo thiếu báo cáo, chép số + ảnh sang bảng Vùng
do $outer$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    if exists (select 1 from cron.job where jobname = 'thidua-media') then perform cron.unschedule('thidua-media'); end if;
    perform cron.schedule('thidua-media', '*/5 2-15 * * *', $cron$
      select net.http_post(
        url := 'https://iauxgnnybhzqeirnqaen.supabase.co/functions/v1/media',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select value from public.private_settings where key = 'CRON_SECRET')),
        body := '{"mode":"tick"}'::jsonb, timeout_milliseconds := 20000)
    $cron$);   -- 9:00 đến 22:55 giờ Việt Nam
  end if;
end $outer$;
