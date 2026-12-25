-- D157 (25/12/2026, chủ quản) Báo cáo cuối ngày: tổng quan từng nhân viên.
--  day_notes: phần NV ghi thêm mỗi ngày = tìm khách (đã liên hệ, đã hẹn, làm bằng cách nào) + giải trình môn từ 3 ngày liền chưa về số
--  day_sum: gom mọi số trong ngày của từng NV (môn, cam kết, việc được giao, tìm khách, đánh giá Google, sao) cho ảnh báo cáo và trang "Báo cáo ngày" của QL
begin;
create table if not exists public.day_notes (
  d date not null, staff_id text not null references public.staff(id) on update cascade on delete cascade,
  leads jsonb not null default '{}'::jsonb,   -- {n: khách đã liên hệ, hen: khách hẹn tới / đã chốt, note: làm bằng cách nào}
  why jsonb not null default '[]'::jsonb,     -- [{n: tên môn, t: lý do và cách xử lý}]
  updated_by text, updated_at timestamptz not null default now(), primary key (d, staff_id));
create index if not exists day_notes_staff on public.day_notes (staff_id, d desc);
alter table public.day_notes enable row level security;
revoke all on public.day_notes from public, anon, authenticated;   -- chỉ đọc / ghi qua hàm
grant all on public.day_notes to service_role;

-- Số ngày báo cáo liền nhau chưa về số, tính cả ngày p_date nếu đã nộp. Khác _item_streak (chuỗi trừ sao): ngày chọn tăng ca vẫn tính là chưa về.
create or replace function public._miss_days(p_staff text, p_item text, p_date date) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.daily_results r
   where r.staff_id = p_staff and r.item_name = p_item and r.report_date <= p_date and r.status = 'Chưa về'
     and r.report_date > coalesce((select max(x.report_date) from public.daily_results x
           where x.staff_id = p_staff and x.item_name = p_item and x.report_date <= p_date and x.status = 'Về số'), '-infinity'::date)
$$;

-- Số cho form: ngày liền chưa về TRƯỚC p_date của từng môn + phần đã ghi
create or replace function public.day_note_get(p_staff text, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._member_for_staff(p_staff);
  return jsonb_build_object(
    'miss', (select coalesce(jsonb_object_agg(i.name, public._miss_days(p_staff, i.name, p_date - 1)), '{}'::jsonb) from public._staff_items(p_staff, p_date) i),
    'note', (select jsonb_build_object('leads', n.leads, 'why', n.why) from public.day_notes n where n.staff_id = p_staff and n.d = p_date));
end $$;

create or replace function public.day_note_save(p_staff text, p_date date, p_leads jsonb, p_why jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_n int; v_h int; v_t text; v_why jsonb;
begin
  m := public._member_for_staff(p_staff);
  if p_date is null or p_date > public.vn_today() or p_date < public.vn_today() - 7 then raise exception 'Chỉ ghi được cho 7 ngày gần đây.'; end if;
  if m.role = 'employee' and exists (select 1 from public.locked_dates x where x.d = p_date) then raise exception 'Ngày % đã khoá sổ.', to_char(p_date, 'DD/MM'); end if;
  if coalesce(p_leads ->> 'n', '0') !~ '^\d{1,3}$' or coalesce(p_leads ->> 'hen', '0') !~ '^\d{1,3}$' then raise exception 'Số khách không hợp lệ (0 tới 999).'; end if;
  v_n := coalesce(p_leads ->> 'n', '0')::int; v_h := coalesce(p_leads ->> 'hen', '0')::int; v_t := left(btrim(coalesce(p_leads ->> 'note', '')), 600);
  if v_h > v_n then raise exception 'Khách hẹn không thể nhiều hơn khách đã liên hệ.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('n', w.n, 't', w.t) order by w.o), '[]'::jsonb) into v_why from (
    select left(btrim(e ->> 'n'), 200) n, left(btrim(e ->> 't'), 300) t, o
      from jsonb_array_elements(case when jsonb_typeof(p_why) = 'array' then p_why else '[]'::jsonb end) with ordinality y(e, o)
     where o <= 60 and btrim(coalesce(e ->> 'n', '')) <> '' and btrim(coalesce(e ->> 't', '')) <> '') w;
  insert into public.day_notes(d, staff_id, leads, why, updated_by) values (p_date, p_staff, jsonb_build_object('n', v_n, 'hen', v_h, 'note', v_t), v_why, m.email)
  on conflict (d, staff_id) do update set leads = excluded.leads, why = excluded.why, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('status', 'success');
end $$;

-- p_staff null: mọi NV (chỉ QL). Có p_staff: 1 người, chính mình hoặc QL.
create or replace function public.day_sum(p_date date, p_staff text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare m public.memberships; v_g jsonb := public._greview_cfg();
begin
  if p_date is null then raise exception 'Chưa chọn ngày.'; end if;
  if p_staff is null then
    m := public._require_member();
    if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý xem được báo cáo của mọi người.'; end if;
  else m := public._member_for_staff(p_staff); end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'dept', s.dept,
      'off', (select coalesce(array_length(f.slots, 1), 0) = 0 and coalesce(jsonb_array_length(case when jsonb_typeof(to_jsonb(f.ranges)) = 'array' then to_jsonb(f.ranges) end), 0) = 0
                from public.shifts f where f.staff_id = s.id and f.d = p_date),
      'at', (select max(r.submitted_at) from public.daily_results r where r.staff_id = s.id and r.report_date = p_date and r.compensation not in ('PHAT_TRE', 'TIKTOK_PHAT')),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('n', r.item_name, 'a', r.actual, 'pct', r.rate_pct, 'star', r.star_change, 'st', r.status, 'comp', r.compensation,
                    't', coalesce(i.target, case when r.rate_pct > 0 then round(r.actual * 100 / r.rate_pct, 2) end),
                    'prev', (select y.actual from public.daily_results y where y.staff_id = s.id and y.item_name = r.item_name and y.report_date < p_date and y.status in ('Về số', 'Chưa về') order by y.report_date desc, y.id desc limit 1),
                    'miss', case when r.status = 'Về số' then 0 else public._miss_days(s.id, r.item_name, p_date) end) order by r.id), '[]'::jsonb)
                  from public.daily_results r left join lateral (select x.target from public._staff_items(s.id, p_date) x where x.name = r.item_name limit 1) i on true
                 where r.staff_id = s.id and r.report_date = p_date and r.compensation not in ('PHAT_TRE', 'TIKTOK_PHAT')),
      'pen', (select coalesce(jsonb_agg(jsonb_build_object('n', r.item_name, 'star', r.star_change) order by r.id), '[]'::jsonb)
                from public.daily_results r where r.staff_id = s.id and r.report_date = p_date and r.compensation in ('PHAT_TRE', 'TIKTOK_PHAT')),
      'rev', (select e.amount from public.revenue_entries e where e.staff_id = s.id and e.entry_date = p_date and e.kind = 'daily'),
      'commit', (select jsonb_build_object('rev', c.rev, 'need', c.rev_need, 'ok', c.accepted_at is not null, 'rep', c.rep) from public.day_commits c where c.staff_id = s.id and c.d = p_date),
      'jobs', (select jsonb_build_object('n', count(*), 'done', count(*) filter (where j.status = 'done'), 'late', count(*) filter (where j.status = 'done' and coalesce(j.late_min, 0) > 0),
                    'miss', count(*) filter (where j.status = 'missed'), 'open', count(*) filter (where j.status = 'todo'),
                    'left', coalesce(jsonb_agg(jsonb_build_object('t', j.title, 'miss', j.status = 'missed') order by j.due_at) filter (where j.status <> 'done'), '[]'::jsonb))
                 from public.jobs j where j.staff_id = s.id and not coalesce(j.excused, false)
                  and j.due_at >= (p_date::timestamp at time zone 'Asia/Ho_Chi_Minh') and j.due_at < ((p_date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')),
      'gg', case when coalesce((v_g ->> 'on')::boolean, false) and v_g -> 'depts' ? s.dept then jsonb_build_object(
                    'hits', (select count(*) from public.greview_hits h where h.staff_id = s.id and h.d = p_date),
                    'ok', (select count(*) from public.greview_claims h where h.staff_id = s.id and h.d = p_date and h.st = 'ok'),
                    'wait', (select count(*) from public.greview_claims h where h.staff_id = s.id and h.d = p_date and h.st = 'new')) end,
      'media', (select jsonb_build_object('posts', q.posts, 'line', q.line_reports) from public.media_reports q where q.staff_id = s.id and q.report_date = p_date),
      'leads', n.leads, 'why', coalesce(n.why, '[]'::jsonb),
      'extra', (select jsonb_build_object('t', p.content, 'star', p.stars, 'st', p.status) from public.extra_proposals p where p.staff_id = s.id and p.report_date = p_date order by p.id limit 1),
      'total', public.staff_total(s.id)) order by s.sort, s.id)
    from public.staff s left join public.day_notes n on n.staff_id = s.id and n.d = p_date
    where not s.hidden and (p_staff is null or s.id = p_staff) and not public._is_pg(s.id)
      and (p_staff is not null or s.dept in ('TGDĐ', 'Topzone') or exists (select 1 from public.daily_results r where r.staff_id = s.id and r.report_date = p_date))), '[]'::jsonb);
end $$;

revoke execute on function public._miss_days(text, text, date) from public, anon, authenticated;
revoke execute on function public.day_note_get(text, date), public.day_note_save(text, date, jsonb, jsonb), public.day_sum(date, text) from public, anon;
grant execute on function public.day_note_get(text, date), public.day_note_save(text, date, jsonb, jsonb), public.day_sum(date, text) to authenticated;

-- Khoá "Nhập số liệu" (D154) chặn cả phần ghi thêm này
create or replace function public._lock_area(p_fn text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_fn in ('job_submit', 'job_receive', 'combo_submit', 'agent_request', 'task_ack', 'todo_list', 'flyer_todo', 'clean_gate', 'clean_register', 'clean_report', 'zone_check',
                  'tiktok_submit', 'flyer_report', 'flyer_detail_save', 'rs_register', 'rs_report', 'mtk_survey_save', 'mtk_log_save', 'mtk_field_save', 'mtk_extra_save',
                  'day_commit_save', 'commit_save', 'commit_target', 'commit_request', 'greview_claim') then 'jobs'
    when p_fn in ('submit_daily_report', 'preview_daily_report', 'save_revenue', 'save_media', 'cum_submit', 'day_commit_report', 'commit_report', 'pg_report_save',
                  'save_rating', 'delete_rating', 'delete_report_day', 'day_note_get', 'day_note_save', 'day_sum') then 'input'
    when p_fn in ('score_board', 'leaderboard', 'staff_board', 'staff_sheet', 'streak_board', 'commit_board', 'search_all', 'search_q') then 'view'
    when p_fn in ('busy_register', 'busy_set', 'busy_delete', 'busy_bcnb', 'shift_fix', 'pg_week_save') then 'shift'
  end;
$$;
commit;
