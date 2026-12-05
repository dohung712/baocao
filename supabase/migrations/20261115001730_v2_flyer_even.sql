-- D11b Tờ rơi chia đều tuyệt đối theo người + hạn chung ngày cuối đợt (05/12/2026, chủ quản chốt):
--  • Tổng tờ ÷ số người tham gia → mỗi người đúng phần bằng nhau (lệch tối đa 1 tờ khi chia không chẵn).
--  • Tuyến lớn hơn phần 1 người thì tách cho nhiều người; tuyến nhỏ thì 1 người nhận nhiều tuyến liền nhau (theo thứ tự danh mục).
--  • Tuỳ chọn "Đề xuất đi chung": tuyến có từ 2 người → ghi rõ đi chung với ai (app, thẻ việc, Telegram).
--  • Mọi tuyến trong đợt cùng 1 hạn: ngày cuối đợt + giờ hạn. Số ngày đợt 1–7 (mặc định 3).
--  • p_preview = true: chỉ tính và trả kế hoạch, không ghi gì (QL xem trước rồi mới tạo).
alter table public.flyer_campaigns add column if not exists go_together boolean not null default false;

drop function if exists public.flyer_generate(int, date, int, text, text[], text);
create or replace function public.flyer_generate(p_qty int, p_start date default null, p_days int default null, p_deadline_hm text default null,
  p_exclude text[] default '{}', p_name text default null, p_together boolean default true, p_preview boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; v_start date := coalesce(p_start, public.vn_today() + 1);
  v_hm text := coalesce(nullif(btrim(p_deadline_hm), ''), public.setting_text('FLYER_DEADLINE_HM', '20:00'));
  v_days int := coalesce(p_days, 3); v_end date; v_pool text[]; v_np int; v_left int; r record;
  v_routes jsonb := '[]'::jsonb; v_segs jsonb := '[]'::jsonb; v_plan jsonb := '{}'::jsonb; v_nseg int; v_seg int; v_rem int;
  v_q int; v_k int; v_i int; v_j int; v_need int; v_x int; v_key text; v_sid text; v_tasks jsonb := '[]'::jsonb; v_people jsonb;
  v_camp bigint; v_task bigint; t record; a record; v_name text; v_min int; v_max int; v_npl int;
begin
  m := public._flyer_mgr();
  if coalesce(p_qty, 0) < 1 then raise exception 'Nhập số lượng tờ rơi cần phát.'; end if;
  if v_hm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Giờ hạn không đúng (vd 20:00).'; end if;
  if v_start < public.vn_today() then raise exception 'Ngày bắt đầu không được ở quá khứ.'; end if;
  if v_days not between 1 and 7 then raise exception 'Số ngày của đợt từ 1 đến 7.'; end if;
  v_end := v_start + v_days - 1;
  -- người tham gia: ai lâu chưa phát xếp trước (nhận phần đầu danh sách tuyến)
  select array_agg(x.id order by x.last nulls first, x.sort, x.name) into v_pool from (
    select s.id, s.sort, s.name, (select max(ft.due_date) from public.flyer_assign fa join public.flyer_tasks ft on ft.id = fa.task_id where fa.staff_id = s.id) as last
    from public.staff s where not s.hidden and not (s.id = any(coalesce(p_exclude, '{}')))) x;
  v_np := coalesce(array_length(v_pool, 1), 0);
  if v_np = 0 then raise exception 'Chưa có nhân sự để chia.'; end if;
  -- 1) chọn tuyến: lâu chưa phát trước, tới khi đủ số tờ (tuyến cuối có thể lấy một phần)
  v_left := p_qty;
  for r in select * from public.flyer_routes where active order by coalesce(last_used, date '1900-01-01'), sort, id loop
    exit when v_left <= 0;
    v_q := least(r.qty, v_left);
    v_routes := v_routes || jsonb_build_object('id', r.id, 'name', r.name, 'map', r.map_url, 'qty', v_q, 'sort', r.sort,
      'people', case when v_q < r.qty / 2.0 then 1 else r.people end);
    v_left := v_left - v_q;
  end loop;
  if v_left > 0 then raise exception 'Các tuyến đang bật chỉ có % tờ, thiếu % tờ so với % tờ cần phát. Thêm tuyến hoặc tăng số lượng tuyến.', p_qty - v_left, v_left, p_qty; end if;
  -- xếp lại theo thứ tự danh mục để phần của mỗi người là các tuyến gần nhau
  select jsonb_agg(x order by (x ->> 'sort')::int, (x ->> 'id')::bigint) into v_routes from jsonb_array_elements(v_routes) x;
  -- 2) tuyến cần nhiều người (2–4) chia sẵn thành từng đoạn
  for v_i in 0 .. jsonb_array_length(v_routes) - 1 loop
    v_q := (v_routes -> v_i ->> 'qty')::int; v_k := greatest(1, least((v_routes -> v_i ->> 'people')::int, v_q));
    for v_j in 1 .. v_k loop
      v_segs := v_segs || jsonb_build_object('ri', v_i, 'qty', case when v_j <= v_q % v_k then v_q / v_k + 1 else v_q / v_k end);
    end loop;
  end loop;
  -- 3) cắt dải: người thứ i nhận đúng phần của mình, hết tuyến thì nối sang tuyến kế
  v_nseg := jsonb_array_length(v_segs); v_seg := 0; v_rem := (v_segs -> 0 ->> 'qty')::int;
  for v_i in 1 .. v_np loop
    v_need := p_qty / v_np + case when v_i <= p_qty % v_np then 1 else 0 end;
    v_sid := v_pool[v_i];
    while v_need > 0 loop
      v_x := least(v_need, v_rem); v_key := v_segs -> v_seg ->> 'ri';
      v_plan := jsonb_set(v_plan, array[v_key], coalesce(v_plan -> v_key, '{}'::jsonb) || jsonb_build_object(v_sid, coalesce((v_plan -> v_key ->> v_sid)::int, 0) + v_x));
      v_need := v_need - v_x; v_rem := v_rem - v_x;
      if v_rem = 0 and v_seg < v_nseg - 1 then v_seg := v_seg + 1; v_rem := (v_segs -> v_seg ->> 'qty')::int; end if;
    end loop;
  end loop;
  -- 4) kế hoạch: tuyến → người (giữ thứ tự người như danh sách tham gia)
  for v_i in 0 .. jsonb_array_length(v_routes) - 1 loop
    v_tasks := v_tasks || jsonb_build_object('route_id', (v_routes -> v_i ->> 'id')::bigint, 'route_name', v_routes -> v_i ->> 'name', 'map_url', v_routes -> v_i ->> 'map',
      'qty', (v_routes -> v_i ->> 'qty')::int,
      'assigns', (select coalesce(jsonb_agg(jsonb_build_object('staff_id', p.sid, 'name', s.name, 'qty', (v_plan -> v_i::text ->> p.sid)::int) order by p.ord), '[]'::jsonb)
        from unnest(v_pool) with ordinality p(sid, ord) join public.staff s on s.id = p.sid where v_plan -> v_i::text ? p.sid));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', p.sid, 'name', s.name, 'qty', x.q, 'routes', x.n) order by p.ord), '[]'::jsonb), min(x.q), max(x.q), count(*)
    into v_people, v_min, v_max, v_npl
    from unnest(v_pool) with ordinality p(sid, ord) join public.staff s on s.id = p.sid
    cross join lateral (select sum((e.value ->> p.sid)::int)::int q, count(*)::int n from jsonb_each(v_plan) e where e.value ? p.sid) x where x.q > 0;
  v_name := coalesce(nullif(btrim(p_name), ''), 'Đợt phát tờ rơi ' || to_char(v_start, 'DD/MM'));
  if p_preview then
    return jsonb_build_object('status', 'preview', 'name', v_name, 'total_qty', p_qty, 'start_date', v_start, 'end_date', v_end, 'deadline_hm', v_hm,
      'go_together', coalesce(p_together, true), 'tasks', v_tasks, 'people', v_people, 'min', v_min, 'max', v_max);
  end if;
  -- 5) ghi đợt: mọi tuyến cùng hạn = ngày cuối đợt + giờ hạn
  insert into public.flyer_campaigns(name, total_qty, start_date, end_date, deadline_hm, created_by, go_together)
    values (v_name, p_qty, v_start, v_end, v_hm, m.email, coalesce(p_together, true)) returning id into v_camp;
  for t in select x.value as j from jsonb_array_elements(v_tasks) x loop
    insert into public.flyer_tasks(campaign_id, route_id, route_name, map_url, qty, due_date, due_hm)
      values (v_camp, (t.j ->> 'route_id')::bigint, t.j ->> 'route_name', t.j ->> 'map_url', (t.j ->> 'qty')::int, v_end, v_hm) returning id into v_task;
    insert into public.flyer_assign(task_id, staff_id, qty)
      select v_task, e.value ->> 'staff_id', (e.value ->> 'qty')::int from jsonb_array_elements(t.j -> 'assigns') e;
    update public.flyer_routes set last_used = v_start where id = (t.j ->> 'route_id')::bigint;
  end loop;
  -- thẻ việc: ghi lại "đi chung với" sau khi đủ người
  for a in select fa.id from public.flyer_assign fa join public.flyer_tasks ft on ft.id = fa.task_id where ft.campaign_id = v_camp loop perform public._fl_job_sync_one(a.id); end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_GENERATE', v_camp::text,
    jsonb_build_object('qty', p_qty, 'tasks', jsonb_array_length(v_tasks), 'people', v_npl, 'days', v_days, 'together', coalesce(p_together, true)));
  return jsonb_build_object('status', 'success', 'campaign_id', v_camp,
    'message', format('Đã tạo đợt %s tờ: %s người, mỗi người %s tờ, %s tuyến · phát %s → hạn chung %s %s',
      p_qty, v_npl, case when v_min = v_max then v_min::text else v_min || '–' || v_max end, jsonb_array_length(v_tasks), to_char(v_start, 'DD/MM'), to_char(v_end, 'DD/MM'), v_hm));
end $$;

-- Thẻ việc tờ rơi: thêm "phát từ … hạn …" và "đi chung với …" khi đợt bật đề xuất đi chung
create or replace function public._fl_job_sync_one(p_assign bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.flyer_assign; t public.flyer_tasks; c public.flyer_campaigns; v_due timestamptz; v_type bigint; v_done boolean; v_with text;
begin
  select * into a from public.flyer_assign where id = p_assign;
  if a.id is null then return; end if;
  select * into t from public.flyer_tasks where id = a.task_id;
  if t.id is null then return; end if;
  select * into c from public.flyer_campaigns where id = t.campaign_id;
  select id into v_type from public.job_types where name = 'Tờ rơi';
  v_due := public._vn_ts(t.due_date, coalesce(nullif(t.due_hm, ''), '20:00'));
  v_done := a.done_at is not null and cardinality(a.photos) >= 1;
  select string_agg(s.name, ', ' order by s.sort, s.name) into v_with from public.flyer_assign o join public.staff s on s.id = o.staff_id where o.task_id = t.id and o.staff_id <> a.staff_id;
  insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by, status, done_at, done_by, done_staff, late_min)
  values (v_type, 'Phát tờ rơi: ' || t.route_name, '📷 Báo cáo: phát ' || coalesce(nullif(a.qty, 0), t.qty) || ' tờ tuyến ' || t.route_name
          || case when c.id is not null and c.start_date < t.due_date then E'\n📅 Phát từ ' || to_char(c.start_date, 'DD/MM') || ', hạn chung ' || to_char(t.due_date, 'DD/MM') || ' ' || t.due_hm else '' end
          || case when v_with is not null then case when coalesce(c.go_together, false) then E'\n👥 Đi chung với: ' else E'\n👥 Cùng tuyến: ' end || v_with else '' end
          || case when t.map_url <> '' then E'\n📝 Bản đồ: ' || t.map_url else '' end || E'\n📝 Nộp ảnh chụp màn hình album ở ☰ Thêm → 🗂️ CV → 📄 Tờ rơi',
          a.staff_id, v_due, 'none', 0, 6, 'fl:' || a.id, 'flyer',
          case when v_done then 'done' else 'todo' end, case when v_done then a.done_at end, case when v_done then 'flyer' end, case when v_done then a.staff_id end,
          case when v_done then greatest(0, floor(extract(epoch from (a.done_at - v_due)) / 60))::int else 0 end)
  on conflict (src) where src is not null do update set
    title = excluded.title, detail = excluded.detail, staff_id = excluded.staff_id,
    due_at = case when public.jobs.status = 'todo' then excluded.due_at else public.jobs.due_at end,
    status = case when v_done then 'done' when public.jobs.status = 'done' and public.jobs.done_by = 'flyer' then 'todo' else public.jobs.status end,
    done_at = case when v_done then a.done_at when public.jobs.done_by = 'flyer' then null else public.jobs.done_at end,
    done_by = case when v_done then 'flyer' when public.jobs.done_by = 'flyer' then null else public.jobs.done_by end,
    done_staff = case when v_done then a.staff_id else public.jobs.done_staff end,
    late_min = case when v_done then greatest(0, floor(extract(epoch from (a.done_at - public.jobs.due_at)) / 60))::int else public.jobs.late_min end,
    updated_at = now();
end $$;

-- QL sửa ngày / giờ hạn / số tờ: chỉ chia lại số tờ khi đổi số tờ (giữ phần riêng từng người khi chỉ đổi hạn)
create or replace function public.flyer_task_update(p_task bigint, p_date date, p_hm text, p_qty int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; t public.flyer_tasks; v_n int;
begin
  m := public._flyer_mgr();
  select * into t from public.flyer_tasks where id = p_task;
  if t.id is null then raise exception 'Không tìm thấy tuyến trong đợt.'; end if;
  if p_hm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Giờ hạn không đúng (vd 20:00).'; end if;
  if coalesce(p_qty, 0) < 1 then raise exception 'Số tờ phải lớn hơn 0.'; end if;
  update public.flyer_tasks set due_date = p_date, due_hm = p_hm, qty = p_qty, notified_at = case when (due_date, due_hm) is distinct from (p_date, p_hm) then null else notified_at end,
    reminded_at = case when (due_date, due_hm) is distinct from (p_date, p_hm) then null else reminded_at end where id = p_task;
  select count(*) into v_n from public.flyer_assign where task_id = p_task;
  if v_n > 0 and (p_qty <> t.qty or (select sum(qty) from public.flyer_assign where task_id = p_task) <> p_qty) then
    update public.flyer_assign a set qty = case when x.rn <= p_qty % v_n then ceil(p_qty::numeric / v_n)::int else floor(p_qty::numeric / v_n)::int end
    from (select id, row_number() over (order by id) rn from public.flyer_assign where task_id = p_task) x where a.id = x.id;
  end if;
  update public.flyer_campaigns c set start_date = least(c.start_date, (select min(due_date) from public.flyer_tasks where campaign_id = c.id)),
    end_date = (select max(due_date) from public.flyer_tasks where campaign_id = c.id),
    total_qty = (select sum(qty) from public.flyer_tasks where campaign_id = c.id) where c.id = t.campaign_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_TASK_UPDATE', p_task::text, jsonb_build_object('date', p_date, 'hm', p_hm, 'qty', p_qty));
  return jsonb_build_object('status', 'success', 'message', 'Đã cập nhật ' || t.route_name);
end $$;

-- Màn Tờ rơi: thêm go_together của đợt
create or replace function public.flyer_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v_mgr boolean; v_routes jsonb := '[]'::jsonb; v_camps jsonb;
begin
  m := public._require_member();
  v_mgr := m.role in ('owner', 'manager');
  if v_mgr then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.sort, r.id), '[]'::jsonb) into v_routes from public.flyer_routes r;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'total_qty', c.total_qty, 'start_date', c.start_date, 'end_date', c.end_date,
      'deadline_hm', c.deadline_hm, 'created_at', c.created_at, 'go_together', c.go_together,
      'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'route_id', t.route_id, 'route_name', t.route_name, 'map_url', t.map_url, 'qty', t.qty,
          'due_date', t.due_date, 'due_hm', t.due_hm,
          'assigns', (select coalesce(jsonb_agg(jsonb_build_object('staff_id', a.staff_id, 'name', s.name, 'dept', s.dept, 'qty', a.qty, 'photos', a.photos, 'done_at', a.done_at) order by s.sort, s.name), '[]'::jsonb)
                      from public.flyer_assign a join public.staff s on s.id = a.staff_id where a.task_id = t.id))
        order by t.due_date, t.id), '[]'::jsonb) from public.flyer_tasks t where t.campaign_id = c.id)) order by c.start_date desc, c.id desc), '[]'::jsonb)
    into v_camps from public.flyer_campaigns c where c.end_date >= public.vn_today() - 30;
  return jsonb_build_object('routes', v_routes, 'campaigns', v_camps, 'today', public.vn_today(), 'deadline_hm', public.setting_text('FLYER_DEADLINE_HM', '20:00'));
end $$;

-- Việc tờ rơi của NV theo khung đợt: quá hạn / đang trong đợt (hạn chung) / sắp bắt đầu (1–7 ngày)
create or replace function public.flyer_todo(p_staff text, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; d date := coalesce(p_date, public.vn_today()); o jsonb := '[]'::jsonb; v_s text; v_due boolean;
begin
  m := public._member_for_staff(p_staff);
  select string_agg(t.route_name || ' (' || to_char(t.due_date, 'DD/MM') || ')', ' · ' order by t.due_date) into v_s from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id
    where a.staff_id = p_staff and a.done_at is null and t.due_date < d and t.due_date >= d - 14;
  if v_s is not null then o := o || jsonb_build_object('k', 'fl_over', 'icon', '📄', 'lv', 'bad', 't', 'Tờ rơi quá hạn chưa báo cáo', 'd', left(v_s, 160), 'go', 'cv:flyer'); end if;
  select string_agg(t.route_name || ' · ' || a.qty || ' tờ · hạn ' || case when t.due_date = d then 'hôm nay ' else to_char(t.due_date, 'DD/MM') || ' ' end || t.due_hm, ' | ' order by t.due_date, t.due_hm),
      bool_or(t.due_date = d)
    into v_s, v_due from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id join public.flyer_campaigns c on c.id = t.campaign_id
    where a.staff_id = p_staff and a.done_at is null and c.start_date <= d and t.due_date >= d;
  if v_s is not null then o := o || jsonb_build_object('k', 'fl_today', 'icon', '📄', 'lv', case when v_due then 'warn' else 'info' end,
    't', case when v_due then 'Hôm nay hết hạn phát tờ rơi' else 'Đang có đợt phát tờ rơi' end, 'd', left(v_s, 160), 'go', 'cv:flyer'); end if;
  select string_agg('từ ' || to_char(c.start_date, 'DD/MM') || ' ' || t.route_name || ' · ' || a.qty || ' tờ · hạn ' || to_char(t.due_date, 'DD/MM'), ' | ' order by c.start_date, t.id)
    into v_s from public.flyer_assign a join public.flyer_tasks t on t.id = a.task_id join public.flyer_campaigns c on c.id = t.campaign_id
    where a.staff_id = p_staff and a.done_at is null and c.start_date between d + 1 and d + 7;
  if v_s is not null then o := o || jsonb_build_object('k', 'fl_next', 'icon', '📄', 'lv', 'info', 't', 'Sắp phát tờ rơi', 'd', left(v_s, 160), 'go', 'cv:flyer'); end if;
  return o;
end $$;

revoke execute on function public.flyer_generate(int, date, int, text, text[], text, boolean, boolean) from public, anon;
grant execute on function public.flyer_generate(int, date, int, text, text[], text, boolean, boolean) to authenticated;
revoke execute on function public._fl_job_sync_one(bigint) from public, anon, authenticated;
