-- D169 🔒 Việc phải báo cáo: quá hạn 60 phút chưa nộp thì khoá chức năng khác, chỉ còn Báo cáo hoặc Dời lịch (báo LINE cho quản lý)
--   Loại khoá (_wl_kind): vscn vệ sinh cuối ngày · cuoi mục chấm công / nộp tiền cuối ca · clean trực vệ sinh đã đăng ký · tiktok. Cộng thêm nhận cam kết đầu ca và báo cáo cuối ngày.
--   Dời: chỉ TikTok (1 lần, tới ca kế tiếp) và trực vệ sinh (trừ 200 sao, chọn 2 ngày trực bù; ngày bù không dời nữa).
--   WORK_LOCK: warn_from = ngày bắt đầu luật mới (chỉ cảnh báo), from = ngày khoá thật. Tắt: on = false. MXH, livestream, roadshow vẫn theo D167.
insert into public.settings(key, value) values ('WORK_LOCK', '{"on":true,"warn_from":"2027-01-01","from":"2027-01-02","grace":60,"star":200}'::jsonb) on conflict (key) do nothing;
alter table public.jobs add column if not exists moved jsonb;
alter table public.cleaning add column if not exists makeup_for date;
create table if not exists public.work_moves (
  id bigint generated always as identity primary key, at timestamptz not null default now(), staff_id text not null references public.staff(id) on delete cascade, kind text not null, job_id bigint,
  title text not null, due_old timestamptz not null, days date[] not null default '{}', due_new timestamptz, star int not null default 0, late boolean not null default false, reason text not null, line_at timestamptz);
alter table public.work_moves enable row level security;
revoke all on public.work_moves from public, anon, authenticated;
grant select, update on public.work_moves to service_role;

create or replace function public._wl_cfg() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.settings where key = 'WORK_LOCK' and jsonb_typeof(value) = 'object'), '{"on":false}'::jsonb) $$;
-- Ngày này đã áp luật mới chưa
create or replace function public._wl_day(p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((c ->> 'on')::boolean, false) and p_d >= coalesce((c ->> 'warn_from')::date, 'infinity'::date) from public._wl_cfg() c $$;
create or replace function public._wl_grace() returns interval language sql stable security definer set search_path = '' as $$
  select make_interval(mins => greatest(0, coalesce((public._wl_cfg() ->> 'grace')::int, 60))) $$;
create or replace function public._wl_kind(j public.jobs) returns text language sql stable security definer set search_path = '' as $$
  select case when j.info or j.template_id is null then null
              when j.combo ->> 'k' = 'vscn' then 'vscn'
              when public._is_clean_job(j.template_id) then 'clean'
              when j.combo ->> 'k' = 'cuoi' and j.combo ->> 'm' = 'check' then 'cuoi'
              when j.combo is null and j.links_min > 0 and j.title ~* 'tiktok' then 'tiktok' end $$;
create or replace function public._wl_on_shift(p_staff text, p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shifts s where s.staff_id = p_staff and s.d = p_d and cardinality(coalesce(s.slots, '{}')) > 0)
     and not exists (select 1 from public.busy b where b.staff_id = p_staff and b.busy_date = p_d and b.type = 'OFF') $$;

-- Việc phải báo cáo đã tới hạn mà chưa làm. lock = đã quá 60 phút và đã tới ngày khoá thật; move = còn được dời
create or replace function public._work_debt(p_staff text) returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (select public._wl_cfg() cfg, public._wl_grace() g, public.vn_today() t),
  x as (
    select k.kind, j.id, case k.kind when 'cuoi' then 'Cuối ca: ' || array_to_string(j.checklist, ', ') when 'vscn' then 'Vệ sinh cuối ngày' when 'tiktok' then 'Báo cáo TikTok' else 'Trực vệ sinh ngày ' || to_char(j.due_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM') end title,
           j.due_at due, (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date d,
           case k.kind when 'tiktok' then j.moved is null
                       when 'clean' then exists (select 1 from public.cleaning cl where cl.staff_id = j.staff_id and cl.clean_date = (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date and cl.makeup_for is null and cl.report_date is null)
                       else false end mv
      from public.jobs j cross join c cross join lateral (select public._wl_kind(j) kind) k
     where j.staff_id = p_staff and j.status = 'todo' and not coalesce(j.excused, false) and j.due_at < now() and public._wl_day((coalesce((j.moved ->> 'from')::timestamptz, j.due_at) at time zone 'Asia/Ho_Chi_Minh')::date) and k.kind is not null
    union all
    select 'commit', null, 'Nhận cam kết đầu ca', z.due, c.t, false from c, lateral (select public._commit_due(p_staff, c.t) due) z
     where public._wl_day(c.t) and public._commit_wait(p_staff) and z.due < now()
    union all
    select 'report', null, 'Báo cáo cuối ngày ' || to_char(g.d, 'DD/MM'), public._vn_ts(g.d::date, public.setting_text('CUTOFF_TIME', '22:20')), g.d::date, false
      from c, generate_series(greatest((c.cfg ->> 'warn_from')::date, c.t - 7)::timestamp, c.t::timestamp, interval '1 day') g(d)
     where public._wl_day(g.d::date) and now() > public._vn_ts(g.d::date, public.setting_text('CUTOFF_TIME', '22:20'))
       and exists (select 1 from public.staff s where s.id = p_staff and s.dept in ('TGDĐ', 'Topzone')) and public._wl_on_shift(p_staff, g.d::date)
       and not exists (select 1 from public.locked_dates l where l.d = g.d::date)
       and not exists (select 1 from public.daily_results r where r.staff_id = p_staff and r.report_date = g.d::date and coalesce(r.compensation, '') not in ('PHAT_TRE', 'TIKTOK_PHAT'))
       and not exists (select 1 from public.change_requests q where q.staff_id = p_staff and q.report_date = g.d::date and q.status = 'pending'))
  select case when p_staff is null or not public._wl_day(c.t) or public._locked(p_staff, 'jobs') then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('t', x.kind, 'id', x.id, 'title', x.title, 'due', x.due, 'd', x.d, 'lock_at', x.due + c.g, 'lock', now() >= x.due + c.g and c.t >= (c.cfg ->> 'from')::date, 'move', x.mv)
             order by (x.kind = 'commit') desc, x.due) from x), '[]'::jsonb) end from c;
$$;
create or replace function public._work_locked(p_staff text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(public._work_debt(p_staff)) x where (x ->> 'lock')::boolean) $$;

-- TikTok dời tới đâu: tối nay (nếu hạn cũ đã qua ngày) hoặc ngày có ca kế tiếp; chưa có lịch ca thì tối mai. 21:30 để không trùng hạn 22:00 của kỳ kế tiếp
create or replace function public._move_opts(p_staff text, p_due timestamptz) returns timestamptz[] language sql stable security definer set search_path = '' as $$
  select array(select public._vn_ts(z.d, '21:30') from (
    select public.vn_today() d where (p_due at time zone 'Asia/Ho_Chi_Minh')::date < public.vn_today() and now() < public._vn_ts(public.vn_today(), '21:00')
    union
    select coalesce((select min(s.d) from public.shifts s where s.staff_id = p_staff and s.d between public.vn_today() + 1 and public.vn_today() + 7 and public._wl_on_shift(p_staff, s.d)), public.vn_today() + 1)) z order by 1) $$;

-- Thứ 7 và chủ nhật mở tới hết tuần sau, ngày thường tới hết tuần này
create or replace function public._clean_open_to() returns date language sql stable security definer set search_path = '' as $$
  select date_trunc('week', public.vn_today())::date + case when extract(isodow from public.vn_today()) >= 6 then 13 else 6 end $$;
create or replace function public._clean_days(p_staff text) returns setof date language sql stable security definer set search_path = '' as $$
  select d from public._clean_free() d where not public._wl_day(public.vn_today()) or d <= public._clean_open_to()
     or exists (select 1 from public.jobs j where j.staff_id = p_staff and j.src like 'clmake:%' and j.status in ('todo', 'missed') and not coalesce(j.excused, false) and j.due_at > now() - interval '14 days') order by 1 $$;

-- Màn khoá + dòng cảnh báo + thẻ nhắc cho việc có hạn mà không nằm trong bảng việc (cam kết, báo cáo ngày, MXH, livestream, roadshow)
create or replace function public.work_gate() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v jsonb; t date := public.vn_today(); c jsonb; k jsonb := '[]'::jsonb; mc jsonb := public._media_cfg(); r record; v_due timestamptz;
begin
  m := public._require_member();
  if m.role <> 'employee' or m.staff_id is null or not public._wl_day(t) or public._locked(m.staff_id, 'jobs') then return jsonb_build_object('on', false); end if;
  c := public._wl_cfg(); v := public._work_debt(m.staff_id);
  if public._commit_wait(m.staff_id) then
    v_due := public._commit_due(m.staff_id, t);
    if v_due is not null then k := k || jsonb_build_object('k', 'commit', 'title', 'Nhận cam kết đầu ca', 'due', v_due); end if;
  end if;
  if nullif(mc ->> 'from', '') is not null and not public._media_off(m.staff_id, t) then
    for r in select y.kind, y.ch, coalesce(jsonb_array_length(d.shots), 0) n, (mc ->> (y.kind || '_min'))::int mn from (values ('mxh', 'tz'), ('mxh', 'tgdd'), ('live', 'tz'), ('live', 'tgdd')) y(kind, ch)
               left join public.media_days d on d.d = t and d.kind = y.kind and d.channel = y.ch
              where coalesce(d.staff_id, nullif(mc #>> array['who', y.kind, y.ch], '')) = m.staff_id and d.done_at is null loop
      if r.n < r.mn then k := k || jsonb_build_object('k', 'media', 'tab', r.kind, 'title', case r.kind when 'mxh' then 'Bài MXH ' else 'Livestream ' end || case r.ch when 'tz' then 'Topzone' else 'TGDĐ' end, 'sub', format('đã có %s/%s ảnh', r.n, r.mn), 'due', public._media_due(t, r.kind || '_hm')); end if;
    end loop;
    if exists (select 1 from public.staff s where s.id = m.staff_id and s.dept in ('TGDĐ', 'Topzone')) and public._wl_on_shift(m.staff_id, t) and now() < public._media_due(t, 'rs_hm')
       and not exists (select 1 from public.roadshow x where x.staff_id = m.staff_id and x.rs_date = t and x.report_date is not null)
       and (select count(distinct x.staff_id) from public.roadshow x where x.rs_date = t and x.report_date is not null) < (mc ->> 'rs_people')::int then
      k := k || jsonb_build_object('k', 'media', 'tab', 'rs', 'title', 'Roadshow hôm nay', 'sub', format('cần đủ %s bạn chạy', mc ->> 'rs_people'), 'due', public._media_due(t, 'rs_hm')); end if;
  end if;
  if exists (select 1 from public.staff s where s.id = m.staff_id and s.dept in ('TGDĐ', 'Topzone')) and public._wl_on_shift(m.staff_id, t)
     and not exists (select 1 from public.daily_results x where x.staff_id = m.staff_id and x.report_date = t and coalesce(x.compensation, '') not in ('PHAT_TRE', 'TIKTOK_PHAT')) then
    k := k || jsonb_build_object('k', 'report', 'title', 'Báo cáo cuối ngày', 'due', public._vn_ts(t, public.setting_text('CUTOFF_TIME', '22:20'))); end if;
  return jsonb_build_object('on', true, 'now', now(), 'from', c ->> 'from', 'grace', (c ->> 'grace')::int, 'items', v, 'cards', k);
end $$;

-- Lựa chọn khi dời 1 việc
create or replace function public.move_options(p_job bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; j public.jobs; k text; cl public.cleaning;
begin
  m := public._require_member(); select * into j from public.jobs where id = p_job; k := public._wl_kind(j);
  if j.id is null or m.staff_id is distinct from j.staff_id then raise exception 'Chỉ dời được việc của chính mình.'; end if;
  if j.status <> 'todo' or j.excused or not public._wl_day(public.vn_today()) then return jsonb_build_object('ok', false, 'why', 'Việc này không còn chờ làm.'); end if;
  if k = 'tiktok' then
    if j.moved is not null then return jsonb_build_object('ok', false, 'why', 'Việc này đã dời 1 lần, giờ chỉ còn cách báo cáo.'); end if;
    return jsonb_build_object('ok', true, 'k', k, 'at', to_jsonb(public._move_opts(j.staff_id, j.due_at)), 'late', now() > j.due_at);
  elsif k = 'clean' then
    select * into cl from public.cleaning where staff_id = j.staff_id and clean_date = (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date order by id limit 1;
    if cl.id is null or cl.report_date is not null then return jsonb_build_object('ok', false, 'why', 'Ngày trực này đã có báo cáo.'); end if;
    if cl.makeup_for is not null then return jsonb_build_object('ok', false, 'why', 'Ngày trực bù không dời được nữa.'); end if;
    return jsonb_build_object('ok', true, 'k', k, 'n', least(2, (select count(*) from public._clean_free())), 'star', (public._wl_cfg() ->> 'star')::int,
      'days', coalesce((select jsonb_agg(jsonb_build_object('d', f.x, 'on', (select cardinality(coalesce(s.slots, '{}')) > 0 from public.shifts s where s.staff_id = j.staff_id and s.d = f.x)) order by f.x) from public._clean_free() f(x)), '[]'::jsonb));
  end if;
  return jsonb_build_object('ok', false, 'why', 'Việc này không dời được, chỉ còn cách báo cáo.');
end $$;

create or replace function public.job_move(p_job bigint, p_due timestamptz, p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; j public.jobs; o jsonb; v_due timestamptz := p_due; v_late boolean;
begin
  perform 1 from public.jobs where id = p_job for update;
  m := public._require_member(); o := public.move_options(p_job);
  if not (o ->> 'ok')::boolean then raise exception '%', o ->> 'why'; end if;
  if o ->> 'k' <> 'tiktok' then raise exception 'Trực vệ sinh thì chọn ngày trực bù.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Ghi rõ lý do, ít nhất 5 chữ cái.'; end if;
  select * into j from public.jobs where id = p_job;
  if p_due is null or not p_due = any(public._move_opts(j.staff_id, j.due_at)) then raise exception 'Hạn mới không hợp lệ, chọn lại.'; end if;
  v_late := now() > j.due_at;
  if v_late and j.pen_late > 0 then perform public._job_star(j.staff_id, -j.pen_late, format('Dời sau hạn: %s', j.title), j.id, 'he-thong'); end if;   -- dời sau hạn vẫn tính trễ
  update public.jobs set due_at = v_due, created_by = 'doi-lich', group_key = null, group_staff = '{}', lock_at = null, reminded_at = null, remind5_at = null, overdue_at = null, nag_at = null, escalated_at = null, updated_at = now(),
         penalty = case when v_late then greatest(coalesce(penalty, 0), j.pen_late) else penalty end,
         moved = jsonb_build_object('from', j.due_at, 'at', now(), 'late', v_late, 'reason', left(btrim(p_reason), 300)) where id = j.id;
  insert into public.work_moves(staff_id, kind, job_id, title, due_old, due_new, star, late, reason) values (j.staff_id, 'tiktok', j.id, 'Báo cáo TikTok', j.due_at, v_due, case when v_late then j.pen_late else 0 end, v_late, left(btrim(p_reason), 300));
  insert into public.audit_log(actor, action, target, details) values (m.email, 'WORK_MOVE', j.staff_id, jsonb_build_object('job', j.id, 'from', j.due_at, 'to', v_due));
  return jsonb_build_object('status', 'success', 'message', 'Đã dời tới ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || ', tool báo LINE cho quản lý');
end $$;
-- Dời sau hạn: lúc nộp vẫn ghi số phút trễ tính từ hạn cũ, giữ số sao đã trừ
create or replace function public._job_moved_done() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.moved ->> 'late')::boolean then new.late_min := greatest(coalesce(new.late_min, 0), floor(extract(epoch from (now() - (new.moved ->> 'from')::timestamptz)) / 60)::int); new.penalty := greatest(coalesce(new.penalty, 0), coalesce(old.penalty, 0)); end if;
  return new;
end $$;
drop trigger if exists jobs_moved_done on public.jobs;
create trigger jobs_moved_done before update of status on public.jobs for each row when (old.moved is not null and old.status = 'todo' and new.status = 'done' and not coalesce(new.excused, false)) execute function public._job_moved_done();

create or replace function public.clean_move(p_job bigint, p_days date[], p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; j public.jobs; o jsonb; v_d date; v_star int; v_n int; x date; v_days date[] := array(select distinct u from unnest(p_days) u order by 1);
begin
  perform 1 from public.jobs where id = p_job for update;
  perform pg_advisory_xact_lock(hashtext('clean_move'));   -- 2 bạn chọn cùng ngày bù
  m := public._require_member(); o := public.move_options(p_job);
  if not (o ->> 'ok')::boolean then raise exception '%', o ->> 'why'; end if;
  if o ->> 'k' <> 'clean' then raise exception 'Việc này không phải trực vệ sinh.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Ghi rõ lý do, ít nhất 5 chữ cái.'; end if;
  v_n := (o ->> 'n')::int;
  if v_n = 0 then raise exception 'Chưa còn ngày trống để trực bù. Nộp ảnh vệ sinh hoặc báo quản lý.'; end if;
  if cardinality(v_days) <> v_n then raise exception 'Chọn đủ % ngày trực bù.', v_n; end if;
  foreach x in array v_days loop if not exists (select 1 from public._clean_free() d where d = x) then raise exception 'Ngày % vừa có người đăng ký, chọn ngày khác.', to_char(x, 'DD/MM'); end if; end loop;
  select * into j from public.jobs where id = p_job; v_d := (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date;
  v_star := least((o ->> 'star')::int, greatest(0, coalesce(public.staff_total(j.staff_id), 0)));   -- không trừ xuống dưới 0
  if v_star > 0 then perform public._job_star(j.staff_id, -v_star, format('Dời trực vệ sinh ngày %s', to_char(v_d, 'DD/MM')), null, 'he-thong'); end if;
  perform set_config('app.clean_sync', '1', true);
  update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, updated_at = now(), note = 'Đã dời, trực bù ' || (select string_agg(to_char(u, 'DD/MM'), ' và ' order by u) from unnest(v_days) u) where id = j.id;
  perform set_config('app.clean_sync', '', true);
  delete from public.cleaning where staff_id = j.staff_id and clean_date = v_d and report_date is null;
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by, makeup_for) select u, j.staff_id, public.vn_hm(), m.email, v_d from unnest(v_days) u;
  insert into public.work_moves(staff_id, kind, job_id, title, due_old, days, star, late, reason) values (j.staff_id, 'clean', j.id, 'Trực vệ sinh', j.due_at, v_days, v_star, now() > j.due_at, left(btrim(p_reason), 300));
  insert into public.audit_log(actor, action, target, details) values (m.email, 'CLEAN_MOVE', j.staff_id, jsonb_build_object('from', v_d, 'to', v_days, 'star', v_star));
  return jsonb_build_object('status', 'success', 'star', v_star, 'message', format('Đã dời, trực bù %s%s. Tool báo LINE cho quản lý', (select string_agg(to_char(u, 'DD/MM'), ' và ' order by u) from unnest(v_days) u), case when v_star > 0 then format(', trừ %s sao', v_star) else '' end));
end $$;
-- Edge Function media lấy các lượt vừa dời để báo LINE, mỗi lượt 1 lần
create or replace function public.work_moves_out() returns jsonb language sql security definer set search_path = '' as $$
  with u as (update public.work_moves set line_at = now() where line_at is null returning *)
  select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'dept', s.dept, 'kind', u.kind, 'title', u.title, 'old', u.due_old, 'new', u.due_new, 'days', u.days, 'star', u.star, 'late', u.late, 'reason', u.reason) order by u.id), '[]'::jsonb) from u join public.staff s on s.id = u.staff_id
$$;

-- ===== Việc lặp lại: trực vệ sinh thành thẻ riêng, hạn cuối ca = giờ tan ca =====
create or replace function public.rt_generate(p_date date default null::date)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare d0 date := coalesce(p_date, public.vn_today()); t public.job_templates; r jsonb; dd date; tm jsonb; v_ti int; st record;
  v_due timestamptz; v_start timestamptz; v_lock timestamptz; v_ev timestamptz; v_eom date; v_hm text; v_slot int; v_ok boolean; v_gk text;
  v_keys text[] := '{}'; v_groups text[] := '{}'; n_new int := 0; n_del int := 0; v_detail text; v_stores text[]; v_who text; v_kind text;
  v_id bigint; v_isnew boolean; v_proof text; v_list text[]; v_pmin int; v_pen int; v_info boolean; v_ids text[]; v_step int;
  v_min_after int := coalesce(public.setting_num('RT_MIN_AFTER_START', 60), 0)::int; v_bs text; v_due0 timestamptz; v_pgend text; v_onhm text;
  -- D122 thẻ gộp
  v_cfrom date := coalesce((select (value #>> '{}')::date from public.settings where key = 'COMBO_FROM'), '2026-12-21'::date);
  v_combo jsonb; v_c jsonb; v_ck text; v_cm text; v_span jsonb; v_ih text; v_blk text; v_shared boolean; v_cdue timestamptz; v_cstart timestamptz;
begin
  for t in select * from public.job_templates where active order by row_no loop
    r := t.rule; v_who := coalesce(r ->> 'who', 'at'); v_kind := coalesce(r ->> 'kind', 'group');
    v_stores := array(select jsonb_array_elements_text(coalesce(r -> 'stores', '[]'::jsonb)));
    v_ids := array(select jsonb_array_elements_text(coalesce(r -> 'staff_ids', '[]'::jsonb)));
    v_detail := coalesce(r ->> 'detail', '');
    v_proof := coalesce(nullif(r ->> 'proof', ''), case when coalesce((r ->> 'links_min')::int, 0) > 0 and coalesce((r ->> 'photo_min')::int, 0) = 0 then 'none' else 'photo' end);
    v_list := array(select jsonb_array_elements_text(coalesce(r -> 'checklist', '[]'::jsonb)));
    if v_proof = 'check' and cardinality(v_list) = 0 then v_proof := 'photo'; end if;
    v_pmin := case when v_proof = 'none' then 0 else least(10, greatest(0, coalesce((r ->> 'photo_min')::int, 1))) end;
    v_pen := greatest(0, coalesce((r ->> 'pen_late')::int, 0));
    v_step := greatest(0, coalesce((r ->> 'pen_step')::int, 0));   -- D123: mỗi lần trễ sau trong tháng trừ thêm
    v_info := coalesce((r ->> 'info')::boolean, false);
    for dd in select generate_series(d0, d0 + greatest(coalesce((r ->> 'early_days')::int, 0), case when v_who = 'cleaning' and public._wl_day(d0) then 14 else 0 end), interval '1 day')::date loop
      v_eom := (date_trunc('month', dd) + interval '1 month - 1 day')::date;
      if jsonb_typeof(r -> 'days') = 'array' and not ((r -> 'days') @> to_jsonb(extract(dow from dd)::int)) then continue; end if;
      if jsonb_typeof(r -> 'dom') = 'array' and not ((r -> 'dom') @> to_jsonb(extract(day from dd)::int) or ((r -> 'dom') @> '-1'::jsonb and dd = v_eom)) then continue; end if;
      if coalesce(r ->> 'once', '') <> '' and dd <> (r ->> 'once')::date then continue; end if;
      if jsonb_typeof(r -> 'skip') = 'array' and ((r -> 'skip') ? to_char(dd, 'MM-DD') or (r -> 'skip') ? to_char(dd, 'YYYY-MM-DD')) then continue; end if;
      -- D122: cột "Gộp vào" (từ COMBO_FROM) → việc thành 1 dòng trong thẻ gộp của NV; "Bỏ" → không giao nữa
      v_combo := case when jsonb_typeof(r -> 'combo') = 'array' and jsonb_array_length(r -> 'combo') > 0 and dd >= v_cfrom and not (v_who = 'cleaning' and public._wl_day(dd)) then r -> 'combo' end;   -- D169: trực vệ sinh là thẻ riêng
      continue when v_combo is not null and v_combo @> '[{"k":"off"}]'::jsonb;
      for tm, v_ti in select x.e, x.o::int from jsonb_array_elements(coalesce(r -> 'times', '[]'::jsonb)) with ordinality x(e, o) loop
        v_hm := tm ->> 'hm';
        v_slot := case when v_who = 'slots' then (tm ->> 'slot')::int when v_who in ('at', 'rotate') and v_hm is not null then public._rt_slot_at(v_hm) end;
        v_onhm := case when v_who in ('at', 'rotate') then v_hm end;   -- D51: PG xét theo giờ thật
        for st in
          select s.id, s.dept, public._rt_store(s.dept) store, sh.slots, sh.staff_id is not null has_row,
                 exists (select 1 from public.shifts x where x.staff_id = s.id and x.d between dd - 6 and dd + 6) has_any
            from public.staff s left join public.shifts sh on sh.staff_id = s.id and sh.d = dd
           where not s.hidden and public._rt_store(s.dept) = any(v_stores)
        loop
          v_ok := case
            when v_who in ('slots', 'at') then public._rt_on(st.id, dd, st.slots, v_slot, v_onhm)
            -- chia lượt: người đang làm lúc đó (cùng siêu thị) xếp theo mã NV, mỗi mốc giờ lần lượt 1 người (đổi vòng theo ngày)
            -- D122 thẻ gộp: việc chia lượt thành dòng chung của cả ca (ai đang làm cũng thấy, 1 người tick là xong)
            when v_who = 'rotate' and v_combo is not null then public._rt_on(st.id, dd, st.slots, v_slot, v_onhm)
            when v_who = 'rotate' then public._rt_on(st.id, dd, st.slots, v_slot, v_onhm) and st.id = (
              select c.id from (select s2.id, (row_number() over (order by s2.id))::int - 1 rn, (count(*) over ())::int cnt
                                  from public.staff s2 join public.shifts h2 on h2.staff_id = s2.id and h2.d = dd
                                 where not s2.hidden and public._rt_store(s2.dept) = st.store and public._rt_on(s2.id, dd, h2.slots, v_slot, v_onhm)) c
               where c.rn = (extract(doy from dd)::int + v_ti - 1) % c.cnt)
            when v_who = 'staff' then st.id = any(v_ids)
            when v_who = 'cleaning' then exists (select 1 from public.cleaning c where c.staff_id = st.id and c.clean_date = dd)
              and not (public._wl_day(dd) and exists (select 1 from public.jobs x where x.template_id = t.id and x.staff_id = st.id and (x.status <> 'todo' or x.rejects > 0) and (x.due_at at time zone 'Asia/Ho_Chi_Minh')::date = dd))
            when v_who = 'all' then not coalesce((r ->> 'need_shift')::boolean, false) or cardinality(coalesce(st.slots, '{}')) > 0 or (not st.has_row and not st.has_any)
            else false end;
          continue when not v_ok;
          v_pgend := public._pg_end(st.id, dd);
          if r -> 'shift_end' is not null and jsonb_typeof(r -> 'shift_end') = 'object' then
            v_due := case when v_pgend is not null then public._vn_ts(dd, v_pgend) - ((r -> 'shift_end' ->> 'minus')::int * interval '1 minute')
                          when cardinality(coalesce(st.slots, '{}')) > 0
                          then public._vn_ts(dd, public._rt_slot_hm((select max(x) from unnest(st.slots) x), true)) - ((r -> 'shift_end' ->> 'minus')::int * interval '1 minute')
                          else public._vn_ts(dd, coalesce(r -> 'shift_end' ->> 'fallback', '17:00')) end;
          else
            continue when v_hm is null;
            v_due := public._vn_ts(dd, v_hm);
            -- D51: việc giờ cố định cho mọi người / NV chỉ định (trừ hạn cuối ngày ≥ 22:00) → PG làm hôm đó: dời vào trong giờ làm
            if v_who in ('all', 'staff') and v_pgend is not null and public._hm_min(v_hm) < 22 * 60 then
              v_bs := public._pg_fit(st.id, dd, v_hm, v_min_after);
              if v_bs is not null then v_due := public._vn_ts(dd, v_bs); end if;
            end if;
          end if;
          v_due0 := v_due;
          -- D33: hạn ít nhất RT_MIN_AFTER_START phút (mặc định 60) sau giờ vào ca (PG: giờ vào của khung đăng ký chứa giờ hạn)
          if v_min_after > 0 and v_hm is not null then
            v_bs := case when public._pg_ranges(st.id, dd) is not null then public._pg_start(st.id, dd, v_hm)
                         when cardinality(coalesce(st.slots, '{}')) > 0 then public._rt_block_start(st.slots, public._rt_slot_at(v_hm)) end;
            if v_bs is not null and v_due < public._vn_ts(dd, v_bs) + v_min_after * interval '1 minute' then
              v_due := public._vn_ts(dd, v_bs) + v_min_after * interval '1 minute';
              -- PG: không đẩy hạn quá giờ ra của khung đó
              if v_pgend is not null and v_due > public._vn_ts(dd, (select x ->> 1 from jsonb_array_elements(public._pg_ranges(st.id, dd)) x where x ->> 0 = v_bs limit 1)) then
                v_due := public._vn_ts(dd, (select x ->> 1 from jsonb_array_elements(public._pg_ranges(st.id, dd)) x where x ->> 0 = v_bs limit 1));
              end if;
            end if;
          end if;
          -- mở nộp
          v_start := case when r -> 'open' ->> 'before' is not null then v_due - ((r -> 'open' ->> 'before')::int * interval '1 minute')
                          when r -> 'open' ->> 'fixed' is not null then public._vn_ts(dd, r -> 'open' ->> 'fixed')
                          when r -> 'open' ->> 'days' is not null then public._vn_ts(dd - (r -> 'open' ->> 'days')::int, '00:00')
                          when tm ->> 'start' is not null then public._vn_ts(dd, tm ->> 'start') end;
          if v_who = 'cleaning' and public._wl_day(dd) then v_start := public._vn_ts(dd, '00:00'); end if;   -- D169: thấy thẻ từ lúc đăng ký, tới ngày trực mới nộp
          if v_start >= v_due then v_start := null; end if;
          continue when exists (select 1 from public.jobs x where x.template_id = t.id and x.staff_id = st.id and (x.moved ->> 'from')::timestamptz = v_due);   -- D169: đã dời hạn thì không giao lại
          -- khoá nộp
          v_lock := case when r -> 'late' ->> 'after' is not null then v_due + ((r -> 'late' ->> 'after')::int * interval '1 minute')
                         when coalesce((r -> 'late' ->> 'eod')::boolean, false) then greatest(v_due, public._vn_ts(dd, '23:59')) end;
          -- giờ diễn ra
          v_ev := case when r -> 'event' ->> 'hm' is not null then public._vn_ts(
                    case coalesce(r -> 'event' ->> 'day', 'same') when 'same' then dd when 'last' then v_eom
                         else least(v_eom, date_trunc('month', dd)::date + (greatest(1, (r -> 'event' ->> 'day')::int) - 1)) end,
                    r -> 'event' ->> 'hm') end;
          -- ===== D122 thẻ gộp: hạn theo ca của NV (Đầu ca = vào ca + 30', Cuối ca = ra ca − 15' mở trước 60', Truyền thông = giữa ca) =====
          if v_combo is not null then
            v_span := public._rt_span(st.id, dd, st.slots);
            for v_c in select x from jsonb_array_elements(v_combo) x loop
              v_ck := v_c ->> 'k';
              continue when v_ck is null or v_ck not in ('dau', 'cuoi', 'tt', 'vs', 'vscn');
              continue when v_ck not in ('vs', 'vscn') and v_span is null;   -- không có ca hôm đó → không có thẻ ca
              v_cdue := case v_ck when 'dau' then public._vn_ts(dd, v_span ->> 's') + interval '30 minutes'
                                  when 'cuoi' then public._vn_ts(dd, v_span ->> 'e') - case when public._wl_day(dd) then interval '0' else interval '15 minutes' end   -- D169: hạn = giờ tan ca
                                  when 'tt' then public._vn_ts(dd, v_span ->> 'm') else v_due end;
              v_cstart := case v_ck when 'cuoi' then public._vn_ts(dd, v_span ->> 'e') - interval '75 minutes'
                                    when 'vscn' then coalesce(v_start, v_cdue - interval '60 minutes')   -- D123 🧽 Vệ sinh cuối ngày: hạn giờ trong sheet (22:00)
                                    when 'vs' then coalesce(v_start, case when v_span is not null then public._vn_ts(dd, v_span ->> 's') end)
                                    else public._vn_ts(dd, v_span ->> 's') - interval '15 minutes' end;
              if v_cstart >= v_cdue then v_cstart := null; end if;
              v_cm := coalesce(nullif(v_c ->> 'm', ''), case v_ck when 'dau' then 'tick'
                        when 'tt' then case when v_kind = 'each' and v_who <> 'rotate' then 'att' else 'tick' end
                        else case v_proof when 'check' then 'check' when 'photo' then 'photo' else 'tick' end end);
              if v_cm = 'check' and cardinality(v_list) = 0 then v_cm := 'tick'; end if;
              v_shared := v_kind = 'group' or v_who = 'rotate';
              v_ih := coalesce(v_hm, to_char(v_due0 at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'));
              v_blk := case when v_ck in ('cuoi', 'vs', 'vscn') then case when public._hm_min(v_ih) < 15 * 60 then 'S' else 'T' end
                            else case when to_char(v_cdue at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') < '15:00' then 'S' else 'T' end end;
              v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_cdue);
              continue when v_cdue <= now();
              v_gk := case when v_shared then format('%s|%s|%s|%s|%s', t.id, dd, v_ck, v_blk, st.store) end;
              v_id := null; v_isnew := false;
              insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss, template_id, group_key,
                                      links_min, start_at, lock_at, info, event_at, pushed_at, created_by, combo)
              values (t.type_id, t.title, v_detail, st.id, v_cdue, case v_cm when 'photo' then 'photo' when 'check' then 'check' else 'none' end,
                      case when v_cm = 'photo' then greatest(1, v_pmin) when v_cm = 'check' and v_ck = 'vscn' then v_pmin else 0 end, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6), v_pmin)),
                      case when v_cm = 'check' then v_list else '{}' end, 0, 0, t.id, v_gk, 0, v_cstart, case when v_ck = 'vscn' then v_lock end, false, null, now(), 'lap-lai',
                      jsonb_build_object('k', v_ck, 'm', v_cm, 'sh', v_shared, 'b', v_blk, 'pen', v_pen) || case when v_step > 0 then jsonb_build_object('step', v_step) else '{}'::jsonb end)
              on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                      links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                      photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = 0, pen_miss = 0, lock_at = excluded.lock_at, info = false, event_at = null, combo = excluded.combo
                where public.jobs.status = 'todo'
              returning id, (xmax = 0) into v_id, v_isnew;
              if v_id is not null and v_isnew then n_new := n_new + 1; end if;
              if v_gk is not null then v_groups := v_groups || v_gk; end if;
            end loop;
            continue;
          end if;
          if v_due <= now() then v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_due); continue; end if;
          v_id := null; v_isnew := false;
          v_gk := case when v_kind = 'group' then format('%s|%s|%s|%s', t.id, dd, to_char(v_due0 at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'), st.store) end;
          insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss, template_id, group_key,
                                  links_min, start_at, lock_at, info, event_at, pushed_at, created_by)
          values (t.type_id, case when v_who = 'cleaning' and public._wl_day(dd) then 'Trực vệ sinh theo lịch đăng ký' else t.title end, v_detail, st.id, v_due, v_proof, v_pmin, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6))),
                  case when v_proof = 'check' then v_list else '{}' end, v_pen, case when v_lock is not null then v_pen else 0 end, t.id, v_gk,
                  greatest(0, coalesce((r ->> 'links_min')::int, 0)), v_start, v_lock, v_info, v_ev, now(), 'lap-lai')
          on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                  links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                  photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = excluded.pen_late, pen_miss = excluded.pen_miss,
                  lock_at = excluded.lock_at, info = excluded.info, event_at = excluded.event_at, combo = null
            where public.jobs.status = 'todo'
          returning id, (xmax = 0) into v_id, v_isnew;
          if v_id is not null and v_isnew then n_new := n_new + 1; end if;
          v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_due);
          if v_gk is not null then v_groups := v_groups || v_gk; end if;
        end loop;
      end loop;
    end loop;
  end loop;
  delete from public.jobs j
   where j.template_id is not null and j.created_by = 'lap-lai' and j.status = 'todo' and jsonb_array_length(j.photos) = 0
     and (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date between d0 and d0 + 14
     and not (format('%s|%s|%s', j.template_id, j.staff_id, j.due_at) = any(v_keys));
  get diagnostics n_del = row_count;
  update public.jobs j set group_staff = g.ids
    from (select group_key, array_agg(staff_id order by staff_id) ids from public.jobs where group_key = any(v_groups) group by group_key) g
   where j.group_key = g.group_key and j.group_staff is distinct from g.ids;
  return jsonb_build_object('status', 'success', 'new', n_new, 'removed', n_del, 'date', d0);
end $function$;

-- ===== Nộp thẻ gộp: giữ số sao đã trừ lúc quá giờ =====
create or replace function public.combo_submit(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it jsonb; j public.jobs; v text; ph jsonb; ln text[]; ck int[]; mo text; v_late int; v_name text;
  n_ok int := 0; n_skip int := 0; n_sib int := 0; v_s int; v_pen int; v_day date; v_lbl text; v_maxlate int := 0; v_pen_tot int := 0;
begin
  m := public._require_member();
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Chưa tick mục nào.'; end if;
  if jsonb_array_length(p_items) > 40 then raise exception 'Quá nhiều mục.'; end if;
  for it in select x from jsonb_array_elements(p_items) x loop
    select * into j from public.jobs where id = nullif(it ->> 'id', '')::bigint for update;
    if j.id is null or not public.can_see_staff(j.staff_id) then raise exception 'Không tìm thấy việc.'; end if;
    if m.role = 'employee' and m.staff_id is distinct from j.staff_id then raise exception 'Đây không phải việc của bạn.'; end if;
    if j.combo is null then raise exception 'Việc "%" không thuộc thẻ gộp.', left(j.title, 60); end if;
    if j.status <> 'todo' then n_skip := n_skip + 1; continue; end if;
    v_lbl := left(coalesce(nullif(j.checklist[1], ''), j.title), 60);
    if j.lock_at is not null and now() > j.lock_at then
      raise exception 'Mục "%": đã khoá nộp lúc % (quá hạn).', v_lbl, to_char(j.lock_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'); end if;
    if j.start_at is not null and now() < j.start_at then
      raise exception 'Mục "%": chưa tới giờ, mở lúc %.', v_lbl, to_char(j.start_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'); end if;
    mo := coalesce(j.combo ->> 'm', 'tick'); v := coalesce(nullif(it ->> 'v', ''), 'ok');
    ph := case when jsonb_typeof(it -> 'photos') = 'array' then it -> 'photos' else '[]'::jsonb end;
    ln := array(select btrim(x) from jsonb_array_elements_text(case when jsonb_typeof(it -> 'links') = 'array' then it -> 'links' else '[]'::jsonb end) x where btrim(x) ~* '^https?://\S+$');
    ck := array(select (x)::int from jsonb_array_elements_text(case when jsonb_typeof(it -> 'checks') = 'array' then it -> 'checks' else '[]'::jsonb end) x where x ~ '^\d+$');
    if jsonb_array_length(ph) > 10 then raise exception 'Tối đa 10 ảnh / mục.'; end if;
    if mo = 'yn' then
      if v not in ('none', 'has') then raise exception 'Mục "%": chọn Không phát sinh hoặc Có.', v_lbl; end if;
      if v = 'has' and jsonb_array_length(ph) = 0 then raise exception 'Mục "%": có phát sinh thì cần 1 ảnh.', v_lbl; end if;
    elsif mo = 'photo' then
      if jsonb_array_length(ph) < greatest(1, j.photo_min) then raise exception 'Mục "%": cần % ảnh.', v_lbl, greatest(1, j.photo_min); end if;
    elsif mo = 'att' then
      if jsonb_array_length(ph) + cardinality(ln) < 1 then raise exception 'Mục "%": cần 1 ảnh hoặc 1 link.', v_lbl; end if;
    elsif mo = 'check' then
      if (select count(distinct x) from unnest(ck) x where x between 0 and cardinality(j.checklist) - 1) < cardinality(j.checklist) then
        raise exception 'Tick đủ các mục: %.', array_to_string(j.checklist, ', '); end if;
      if j.photo_min > 0 and jsonb_array_length(ph) < j.photo_min then raise exception 'Mục "%": tick đủ rồi, cần % ảnh báo cáo.', v_lbl, j.photo_min; end if;
    end if;
    if j.links_min > 0 and cardinality(ln) < j.links_min then raise exception 'Mục "%": cần % link.', v_lbl, j.links_min; end if;
    v_late := greatest(0, floor(extract(epoch from (now() - j.due_at)) / 60))::int;
    v_maxlate := greatest(v_maxlate, v_late);
    -- trễ cả thẻ → trừ sao 1 lần / thẻ (mẫu có "Trừ sao khi trễ")
    v_pen := 0; v_day := (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date;
    if v_late > 0 and coalesce((j.combo ->> 'pen')::int, 0) > 0 and not exists (
         select 1 from public.jobs x where x.staff_id = j.staff_id and x.combo ->> 'k' = j.combo ->> 'k' and x.penalty > 0
            and (x.due_at at time zone 'Asia/Ho_Chi_Minh')::date = v_day) then
      v_pen := public._combo_pen(j, v_day); v_pen_tot := v_pen_tot + v_pen;
      perform public._job_star(j.staff_id, -v_pen, format('Thẻ %s nộp trễ %s', public._combo_name(j.combo ->> 'k'), public._mins_txt(v_late)), j.id, 'he-thong');
    end if;
    update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, photos = ph, links = ln, checks = ck,
           note = left(case v when 'none' then 'Không phát sinh' when 'has' then 'Có phát sinh' else coalesce(it ->> 'note', '') end, 1000),
           late_min = v_late, penalty = greatest(v_pen, coalesce(j.penalty, 0)), combo = j.combo || jsonb_build_object('v', v), updated_at = now()
     where id = j.id;
    if j.group_key is not null then
      select name into v_name from public.staff where id = j.staff_id;
      update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, late_min = v_late,
             note = left(coalesce(v_name, j.staff_id) || ' đã làm cho cả ca' || case v when 'none' then ' · Không phát sinh' when 'has' then ' · Có phát sinh' else '' end, 1000),
             combo = combo || jsonb_build_object('v', v), updated_at = now()
       where group_key = j.group_key and id <> j.id and status = 'todo';
      get diagnostics v_s = row_count; n_sib := n_sib + v_s;
    end if;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('status', 'success', 'done', n_ok, 'skipped', n_skip, 'group_done', n_sib, 'late_min', v_maxlate, 'penalty', v_pen_tot,
    'message', case when n_ok = 0 then 'Các mục này đã có người làm rồi ✅'
                    else format('Đã lưu %s mục%s%s%s', n_ok, case when n_sib > 0 then ' · dòng chung xong cho cả ca' else '' end,
                                case when v_maxlate > 0 then ' · trễ ' || public._mins_txt(v_maxlate) else '' end,
                                case when v_pen_tot > 0 then format(' · −%s⭐', v_pen_tot) else '' end) end);
end $$;

-- ===== Việc phải báo cáo không thành bỏ lỡ =====
CREATE OR REPLACE FUNCTION public.job_tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.jobs; n int := 0; h numeric := public.setting_num('JOB_MISS_HOURS', 24); v_pen int;
begin
  for r in select * from public.jobs j where j.status = 'todo' and not j.excused
             and (j.due_at + (h::float8) * interval '1 hour' < now() or (j.lock_at is not null and j.lock_at < now()))
             and not (j.src is null and exists (select 1 from public.commitments c where j.id = any(c.job_ids) and c.status in ('pending', 'committed', 'none') and c.achieved_at is null))
             for update skip locked loop
    v_pen := r.pen_miss;
    -- D123: thẻ gộp có khoá nộp (🧽 Vệ sinh cuối ngày) — tới giờ khoá không ai nộp → mọi người trong ca bị trừ như trễ (tăng dần theo lần trong tháng), 1 lần / thẻ / ngày
    if r.combo is not null and (r.lock_at is not null or public._star_on((r.due_at at time zone 'Asia/Ho_Chi_Minh')::date)) and coalesce((r.combo ->> 'pen')::int, 0) > 0 and not exists (
         select 1 from public.jobs x where x.staff_id = r.staff_id and x.combo ->> 'k' = r.combo ->> 'k' and x.penalty > 0
            and (x.due_at at time zone 'Asia/Ho_Chi_Minh')::date = (r.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then
      v_pen := public._combo_pen(r, (r.due_at at time zone 'Asia/Ho_Chi_Minh')::date);
      if public._star_on((r.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then v_pen := greatest(v_pen, (public._star_cfg() ->> 'job_miss')::int); end if;
    end if;
    -- D169: việc phải báo cáo (đang khoá tool) không thành bỏ lỡ, vẫn chờ nộp. Vệ sinh cuối ngày: tới giờ khoá thì trừ sao 1 lần như cũ
    if public._wl_kind(r) is not null and public._wl_day((r.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then
      if r.lock_at is not null and r.lock_at < now() then
        v_pen := case when r.combo is not null and coalesce((r.combo ->> 'pen')::int, 0) > 0 and coalesce(r.penalty, 0) = 0 then v_pen else 0 end;
        if v_pen > 0 then perform public._job_star(r.staff_id, -v_pen, format('Quá giờ chưa báo cáo: %s (hạn %s)', r.title, to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')), r.id, 'he-thong'); end if;
        update public.jobs set lock_at = null, penalty = greatest(coalesce(penalty, 0), v_pen), updated_at = now() where id = r.id;
      end if;
      continue;
    end if;
    if v_pen > 0 then
      perform public._job_star(r.staff_id, -v_pen, format('Bỏ lỡ việc: %s (hạn %s)', r.title, to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')), r.id, 'he-thong');
    end if;
    update public.jobs set status = 'missed', penalty = v_pen, updated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('missed', n);
end $function$;

-- ===== Không báo lần 2 cho việc đã có khoá =====
create or replace function public._late_auto()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it public.agent_items; j public.jobs; n2 int := 0; nv int := 0; v_due timestamptz; v_hm text; v_g text;
        v_type text := 'Không thực hiện đúng cam kết lần 2'; v_pts numeric := public.setting_num('VIOLATION_POINTS', 2);
        v_hours numeric := greatest(1, least(24, public.setting_num('LATE2_HOURS', 2))); s text; v_first text;
begin
  if coalesce((select value from public.settings where key = 'LATE2_AUTO'), 'true'::jsonb) = 'false'::jsonb then return jsonb_build_object('off', true); end if;
  v_hm := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI');
  if v_hm < '06:30' or v_hm > '22:00' then return jsonb_build_object('quiet', true); end if;
  for it in select * from public.agent_items where kind = 'late' and status = 'open' and job_id is not null order by id for update skip locked loop
    select * into j from public.jobs where id = it.job_id for update;
    if j.id is null or j.status = 'done' or j.excused then continue; end if;
    -- D122: dòng của thẻ gộp → không báo lần 2 / không biên bản; đóng mục, QL nhắc ở 🔔 Nên nhắc ai
    if j.combo is not null then
      update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tro-ly', note = 'Thẻ gộp: không báo lần 2 (QL nhắc ở 🔔 Nên nhắc ai)', updated_at = now() where id = it.id;
      continue;
    end if;
    -- D169: việc đang khoá tool tới khi nộp hoặc dời → không báo lần 2, không biên bản
    if public._wl_kind(j) is not null and public._wl_day((j.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then
      update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tro-ly', note = 'Tool khoá tới khi nộp hoặc dời lịch, không báo lần 2', updated_at = now() where id = it.id;
      continue;
    end if;
    -- NV đang xin miễn / dời việc này → chờ QL quyết
    if exists (select 1 from public.agent_items a where a.status = 'open' and a.kind in ('req_excuse', 'req_delay') and a.job_id = j.id) then continue; end if;
    if coalesce(j.src, '') like 'late2:%' then
      -- ===== Lần 2 vẫn không làm → biên bản =====
      v_first := (select to_char(o.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') from public.jobs o where o.id = nullif(split_part(j.src, ':', 2), '')::bigint);
      update public.jobs set status = 'missed', note = left('Không thực hiện lần 2 — đã lập biên bản', 1000), updated_at = now()
       where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
      for s in select distinct x.staff_id from public.jobs x where (j.group_key is not null and x.group_key = j.group_key) or x.id = j.id loop
        insert into public.violations(staff_id, v_date, v_time, type, note, points, created_by, photos)
        values (s, public.vn_today(), (now() at time zone 'Asia/Ho_Chi_Minh')::time(0), v_type,
                left(format('Việc "%s": quá hạn lần 1%s, Trợ lý đã báo lần 2 hạn %s — vẫn không nộp và không xin miễn / ghi lý do.',
                       regexp_replace(j.title, '^🔔 Lần 2: ', ''), coalesce(' (hạn ' || v_first || ')', ''), to_char(j.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')), 1000),
                v_pts, 'tro-ly', '{}');
        insert into public.score_log(actor, staff_id, kind, action, detail, reason)
        values ('tro-ly', s, 'violation', 'add', jsonb_build_object('date', public.vn_today(), 'type', v_type, 'points', v_pts, 'job', j.id), 'Tự động: không thực hiện lần 2');
        nv := nv + 1;
      end loop;
      update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tro-ly', note = 'Lần 2 vẫn không làm → đã lập biên bản', updated_at = now() where id = it.id;
      insert into public.agent_items(key, kind, urgent, needs_decision, staff_id, job_id, title, detail, data)
      values ('vio2:' || j.id, 'vio2', true, false, it.staff_id, j.id, '📄 Đã lập biên bản: ' || regexp_replace(j.title, '^🔔 Lần 2: ', ''),
              coalesce(it.detail, '') || ' · ' || v_type || ' (−' || v_pts || ' điểm). Xem ở 📋 Giao việc → 🗂️ CV → 📄 Biên bản; xoá biên bản nếu NV có lý do chính đáng.',
              jsonb_build_object('staff', it.data -> 'staff'))
      on conflict (key) do nothing;
    else
      -- ===== Lần 1 quá hạn → báo lần 2 =====
      v_due := now() + make_interval(mins => (v_hours * 60)::int);
      if to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') > '21:30' or (v_due at time zone 'Asia/Ho_Chi_Minh')::date > public.vn_today() then
        v_due := ((public.vn_today() + 1)::timestamp + time '10:00') at time zone 'Asia/Ho_Chi_Minh';
      end if;
      v_g := case when j.group_key is null then null else j.group_key || ':L2' end;
      insert into public.jobs(batch, type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss,
                              created_by, group_key, group_staff, links_min, src)
      select gen_random_uuid(), x.type_id, left('🔔 Lần 2: ' || x.title, 300),
             left('⚠️ Báo lần 2 (lần 1 hạn ' || to_char(x.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || ' chưa nộp). '
                  || 'Không làm được thì bấm 🙋 Xin miễn và GHI RÕ LÝ DO trước hạn. Quá hạn lần 2 sẽ tự lập biên bản "' || v_type || '".'
                  || coalesce(E'\n\n' || nullif(x.detail, ''), ''), 4000),
             x.staff_id, v_due, x.proof, x.photo_min, x.photo_max, x.checklist, 0, 0, 'tro-ly', v_g, x.group_staff, x.links_min, 'late2:' || x.id
        from public.jobs x where (j.group_key is not null and x.group_key = j.group_key) or x.id = j.id;
      update public.jobs set status = 'missed', note = left('Quá hạn lần 1 — đã báo lần 2, hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
       where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
      update public.agent_items set status = 'approved', decided_at = now(), decided_by = 'tro-ly',
             note = 'Tự động báo lần 2, hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), updated_at = now() where id = it.id;
      n2 := n2 + 1;
    end if;
  end loop;
  return jsonb_build_object('round2', n2, 'violations', nv);
end $$;

-- ===== Khoá phía máy chủ =====
create or replace function public._lock_area(p_fn text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_fn in ('job_submit', 'job_receive', 'combo_submit', 'agent_request', 'task_ack', 'todo_list', 'flyer_todo', 'clean_gate', 'clean_register', 'clean_report', 'zone_check',
                  'tiktok_submit', 'flyer_report', 'flyer_detail_save', 'rs_register', 'rs_report', 'mtk_survey_save', 'mtk_log_save', 'mtk_field_save', 'mtk_extra_save',
                  'day_commit_save', 'commit_save', 'commit_target', 'commit_request', 'greview_claim', 'flyer_cust_list', 'flyer_cust_save', 'flyer_cust_delete',
                  'media_add', 'media_drop', 'rs_go', 'rs_done', 'rs_drop', 'rs_shift', 'job_move', 'clean_move') then 'jobs'
    when p_fn in ('submit_daily_report', 'preview_daily_report', 'save_revenue', 'save_media', 'cum_submit', 'day_commit_report', 'commit_report', 'pg_report_save',
                  'save_rating', 'delete_rating', 'delete_report_day', 'day_note_get', 'day_note_save', 'day_sum') then 'input'
    when p_fn in ('score_board', 'leaderboard', 'staff_board', 'staff_sheet', 'streak_board', 'commit_board', 'search_all', 'search_q') then 'view'
    when p_fn in ('busy_register', 'busy_set', 'busy_delete', 'busy_bcnb', 'shift_fix', 'pg_week_save') then 'shift'
  end;
$$;

create or replace function public._lock_req() returns void
language plpgsql stable security definer set search_path = '' as $$
declare f text; a text; hit boolean := false; owe boolean := false; wl boolean := false; m public.memberships;
begin
  begin   -- lỗi khi kiểm tra không được làm sập cả tool
    f := substring(coalesce(current_setting('request.path', true), '') from '/rpc/([A-Za-z0-9_]+)$');
    a := public._lock_area(f);
    if a is null then return; end if;
    hit := public._lock_has(a);
    if not hit and f in ('job_submit', 'combo_submit', 'submit_daily_report', 'day_commit_save', 'day_commit_report', 'commit_save', 'commit_report', 'pg_report_save', 'save_media', 'flyer_report', 'busy_set', 'busy_register', 'pg_week_save') then
      select * into m from public.app_member();
      owe := m.role = 'employee' and jsonb_array_length(public._media_debt(m.staff_id)) > 0;
      -- D169: chỉ chặn hàm không dùng để trả nợ báo cáo; phần nộp việc, báo cáo ngày, nhận cam kết luôn mở
      wl := m.role = 'employee' and f in ('save_media', 'flyer_report', 'busy_set', 'busy_register', 'pg_week_save') and public._work_locked(m.staff_id);
    end if;
  exception when others then return; end;
  if hit then raise exception 'Quản lý đang tạm khoá phần "%" của bạn. Cần dùng thì liên hệ quản lý.', public._lock_name(a); end if;
  if wl then raise exception 'Bạn còn việc quá hạn chưa báo cáo. Mở tool, bấm Báo cáo hoặc Dời lịch rồi làm tiếp.'; end if;
  if owe then raise exception 'Bạn còn báo cáo truyền thông quá giờ. Mở tab Truyền thông nộp đủ rồi làm tiếp.'; end if;
end $$;

-- ===== Roadshow chạy bù có thẻ nhắc =====
create or replace function public._rs_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.roadshow; v_due timestamptz; v_type bigint; v_done boolean;
begin
  if tg_op = 'DELETE' then delete from public.jobs where src = 'rs:' || old.id and status = 'todo'; return old; end if;
  r := new;
  if r.source = 'TT' and (r.makeup_for is null or not public._wl_day(r.rs_date)) then return new; end if;   -- D167; D169: lượt chạy bù có thẻ nhắc
  select id into v_type from public.job_types where name = 'Roadshow';
  v_due := case when r.source = 'TT' then public._rs_due(r.rs_date, r.rs_time, r.makeup_for) else public._vn_ts(r.rs_date, r.rs_time) + (public.setting_num('RS_REPORT_AFTER_MIN', 60)::int * interval '1 minute') end;
  v_done := r.report_date is not null or (r.source <> 'TT' and cardinality(r.photos) >= 3);
  insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by, pushed_at, status, done_at, done_by, done_staff, late_min)
  values (v_type, case when r.source = 'TT' then 'Roadshow chạy bù ' else 'Roadshow ' end || r.rs_time, case when r.source = 'TT' then 'Chạy bù cho ngày ' || to_char(r.makeup_for, 'DD/MM') || '. Chụp ảnh trước khi chạy và ảnh quãng đường, nộp ở tab Truyền thông.' else '📷 Báo cáo: chạy Roadshow ≥ ' || public.setting_num('RS_MIN_KM', 5) || ' km, ≥ ' || public.setting_num('RS_MIN_MIN', 30)
          || ' phút, 3–6 ảnh — nộp ở ☰ Thêm → 🗂️ CV → 🏃 Roadshow' || case when r.moved_from is not null then E'\n📝 ↔ Đã dời từ ' || r.moved_from else '' end end,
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

-- ===== Đăng ký trực vệ sinh: thứ 7 cho tuần sau, khoá sau hạn 60 phút =====
create or replace function public._clean_owe(p_staff text) returns setof public.jobs
language sql stable security definer set search_path = '' as $$
  select j.* from public.jobs j
   where j.staff_id = p_staff and (j.src like 'clreg:%' or j.src like 'clmake:%') and not coalesce(j.excused, false)
     and public.setting_text('CLEAN_GATE', 'true') = 'true'
     and ((j.status = 'todo' and (not public._wl_day(public.vn_today()) or now() >= j.due_at + public._wl_grace())) or (j.status = 'missed' and j.due_at > now() - interval '14 days'
            and not exists (select 1 from public.cleaning c where c.staff_id = p_staff and c.id > coalesce(nullif(split_part(j.src, ':', 4), ''), '0')::bigint)))
     and not exists (select 1 from public.agent_items a where a.kind = 'clean_late' and a.status = 'rejected' and a.data -> 'job_ids' @> to_jsonb(j.id));
$$;

create or replace function public._clean_wait(p_staff text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public._clean_owe(p_staff)) and exists (select 1 from public._clean_days(p_staff));
$$;

create or replace function public.clean_gate() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v jsonb; n int;
begin
  m := public._require_member();
  if m.role <> 'employee' or m.staff_id is null or not public._clean_wait(m.staff_id) then return jsonb_build_object('wait', false); end if;
  select greatest(1, count(*) filter (where status = 'todo')) into n from public._clean_owe(m.staff_id);
  select jsonb_agg(jsonb_build_object('d', d, 'on', w) order by d) into v from (
    select f.d, (select cardinality(coalesce(s.slots, '{}')) > 0 from public.shifts s where s.staff_id = m.staff_id and s.d = f.d) w
      from public._clean_days(m.staff_id) f(d) order by (coalesce((select cardinality(coalesce(s.slots, '{}')) = 0 from public.shifts s where s.staff_id = m.staff_id and s.d = f.d), false)), f.d limit 5) x;
  return jsonb_build_object('wait', true, 'n', n, 'days', v, 'makeup', exists (select 1 from public._clean_owe(m.staff_id) where src like 'clmake:%'));
end $$;

create or replace function public._clean_reg_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.staff_id is not distinct from old.staff_id then return null; end if;
  perform set_config('app.clean_sync', '1', true);
  update public.jobs set status = 'done', done_at = now(), done_by = 'tu-dong', updated_at = now(), note = 'Đã đăng ký vệ sinh ngày ' || to_char(new.clean_date, 'DD/MM')
   where id = (select id from public.jobs where staff_id = new.staff_id and status = 'todo' and (src like 'clreg:%' or src like 'clmake:%') order by due_at, id limit 1);
  perform set_config('app.clean_sync', '', true);
  if public._wl_day(new.clean_date) then begin perform public.rt_generate(); exception when others then null; end; end if;   -- D169: đăng ký xong thấy thẻ việc ngay
  return null;
end $$;

create or replace function public.clean_register(p_staff text, p_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_name text;
begin
  m := public._member_for_staff(p_staff);
  if p_date < public.vn_today() then raise exception 'Không thể đăng ký ngày đã qua.'; end if;
  -- D169: đăng ký mở vào thứ 7 cho tuần sau. Ngày khác chỉ người được giao đăng ký / trực bù
  if m.role = 'employee' and public._wl_day(public.vn_today()) then
    if extract(isodow from public.vn_today()) <> 6 and not exists (select 1 from public.jobs j where j.staff_id = p_staff and (j.src like 'clreg:%' or j.src like 'clmake:%') and j.status in ('todo', 'missed') and j.due_at > now() - interval '14 days' and not coalesce(j.excused, false)) then
      raise exception 'Đăng ký trực vệ sinh mở vào thứ 7 hàng tuần, cho tuần sau.'; end if;
    if p_date <> public.vn_today() and not exists (select 1 from public._clean_days(p_staff) d where d = p_date) and exists (select 1 from public._clean_free() d where d = p_date) then
      raise exception 'Ngày % chưa mở đăng ký, chỉ chọn được tới %.', to_char(p_date, 'DD/MM'), to_char(public._clean_open_to(), 'DD/MM'); end if;
  end if;
  select s.name into v_name from public.cleaning c join public.staff s on s.id = c.staff_id where c.clean_date = p_date and not s.hidden limit 1;
  if v_name is not null then raise exception 'Ngày % đã có % đăng ký (mỗi ngày 1 người).', to_char(p_date, 'DD/MM'), v_name; end if;
  insert into public.cleaning(clean_date, staff_id, reg_time, created_by) values (p_date, p_staff, public.vn_hm(), m.email);
  return jsonb_build_object('status', 'success', 'message', 'Đã đăng ký vệ sinh ngày ' || to_char(p_date, 'DD/MM'));
end $$;


-- Livestream tối thiểu 3 ảnh mỗi kênh như MXH (chủ quản 31/12)
update public.media_cfg set cfg = cfg || '{"live_min":3}'::jsonb where id = 1;

revoke all on function public._wl_cfg(), public._wl_day(date), public._wl_grace(), public._wl_kind(public.jobs), public._wl_on_shift(text, date), public._work_debt(text), public._work_locked(text), public._move_opts(text, timestamptz),
  public._clean_open_to(), public._clean_days(text), public._job_moved_done(), public.work_gate(), public.move_options(bigint), public.job_move(bigint, timestamptz, text), public.clean_move(bigint, date[], text), public.work_moves_out(),
  public.rt_generate(date), public.job_tick(), public._late_auto(), public._clean_owe(text), public._clean_wait(text), public._clean_reg_done(), public.clean_gate(), public.clean_register(text, date), public.combo_submit(jsonb) from public, anon, authenticated;
grant execute on function public.work_gate(), public.move_options(bigint), public.job_move(bigint, timestamptz, text), public.clean_move(bigint, date[], text), public.clean_gate(), public.clean_register(text, date), public.combo_submit(jsonb) to authenticated;
grant execute on function public.work_moves_out(), public.rt_generate(date), public.job_tick() to service_role;
