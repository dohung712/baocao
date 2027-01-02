-- D184 (02/01/2027, chủ quản): đăng ký chạy roadshow cá nhân theo tuần. Cả nhóm 3 lượt mỗi ngày, mỗi lượt 1 bạn, mỗi bạn 2 đến 3 ngày khác nhau.
--   Không trùng giờ (cách ≥ RS_GAP_MIN phút). Ngày làm dưới 8 tiếng chỉ giờ ngoài ca. Chưa đăng ký đủ thì màn hình đăng ký che các chức năng khác (js/rs-week.js).
--   Lượt đăng ký là 1 dòng roadshow source = 'DK': có thẻ việc nhắc trong ngày, báo cáo ở tab Truyền thông như D167 (rs_go dùng lại lượt đó).
--   Trong tuần này luật "đủ 4 bạn, thiếu thì cả ca chạy bù" của D167 tạm thay: chỉ bạn đã đăng ký mà không chạy mới phải hẹn chạy bù. Ai chạy thêm vẫn báo cáo được.
--   Mở tuần khác: sửa cài đặt RS_WEEK (from, to, due). Hết ngày "to" thì tự về luật D167.
insert into public.settings(key, value) values ('RS_WEEK', '{"on":true,"from":"2027-01-04","to":"2027-01-10","due":"2027-01-02T22:00:00+07:00","per_day":3,"min":2,"max":3,"hours":8}'::jsonb)
on conflict (key) do update set value = excluded.value;

create or replace function public._rs_wk() returns jsonb language sql stable security definer set search_path = '' as $$
  select value from public.settings where key = 'RS_WEEK' and jsonb_typeof(value) = 'object' and coalesce((value ->> 'on')::boolean, false)
$$;
create or replace function public._rs_wk_in(p_d date) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p_d between (w ->> 'from')::date and (w ->> 'to')::date from public._rs_wk() w), false)
$$;
-- Số bạn cần chạy của 1 ngày
create or replace function public._rs_need(p_d date) returns int language sql stable security definer set search_path = '' as $$
  select case when public._rs_wk_in(p_d) then (public._rs_wk() ->> 'per_day')::int else (public._media_cfg() ->> 'rs_people')::int end
$$;
-- Ai phải đăng ký, và đã có mấy ngày (lượt đăng ký đã dời thành chạy bù vẫn tính cho ngày gốc)
create or replace function public._rs_wk_who() returns table(staff_id text, name text, n int) language sql stable security definer set search_path = '' as $$
  select s.id, s.name, (select count(distinct coalesce(r.makeup_for, r.rs_date))::int from public.roadshow r
      where r.staff_id = s.id and (r.source = 'DK' or r.makeup_for is not null) and public._rs_wk_in(coalesce(r.makeup_for, r.rs_date)))
    from public.staff s where s.dept in ('TGDĐ', 'Topzone') and not s.hidden
     and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
$$;
-- 1 ngày của 1 bạn: giờ còn chọn được (bỏ qua lượt chưa chạy của chính bạn), số lượt còn trống, ai đã lấy giờ nào
create or replace function public._rs_wk_day(p_staff text, p_d date) returns jsonb language sql stable security definer set search_path = '' as $$
  with w as (select * from public._rs_work(p_staff, p_d)), h as (select coalesce(sum(b - a), 0) / 60.0 v from w),
  l as (select k, public.setting_num('RS_MIN_MIN', 30)::int + 15 n, public.setting_num('RS_GAP_MIN', 45) gap, (k ->> 'hours')::numeric lim, coalesce(public._media_cfg() ->> 'rs_run_hm', '17:00') last from public._rs_wk() k),
  o as (select r.rs_time, r.source, s.name from public.roadshow r join public.staff s on s.id = r.staff_id
         where r.rs_date = p_d and r.staff_id <> p_staff and (r.source <> 'TT' or (r.makeup_for is not null and r.report_date is null))),
  me as (select r.* from public.roadshow r where r.rs_date = p_d and r.staff_id = p_staff),
  c as (select greatest(0, (l.k ->> 'per_day')::int - (select count(*) from o where source = 'DK'))::int free,
               exists (select 1 from me where source = 'DK' and (start_at is not null or report_date is not null)) done, exists (select 1 from me where makeup_for is not null and report_date is null) mk from l)
  select jsonb_build_object('d', p_d, 'hours', round(h.v, 1), 'known', exists (select 1 from public.shifts where staff_id = p_staff and d = p_d), 'inside', h.v >= l.lim, 'left', c.free, 'done', c.done, 'mk', c.mk,
    'mine', (select min(rs_time) from me where source = 'DK' and start_at is null and report_date is null),
    'taken', coalesce((select jsonb_agg(jsonb_build_object('t', rs_time, 'name', name) order by rs_time) from o), '[]'::jsonb),
    'times', case when c.free = 0 or c.done or c.mk then '[]'::jsonb else coalesce((select jsonb_agg(t.hm order by t.hm) from (select to_char(time '00:00' + g * interval '30 minutes', 'HH24:MI') hm, g * 30 mi from generate_series(0, 47) g) t
      where public.rs_valid_time(t.hm) and t.hm <= l.last and public._vn_ts(p_d, t.hm) > now()
        and (h.v >= l.lim or not exists (select 1 from w where t.mi < w.b and t.mi + l.n > w.a))
        and not exists (select 1 from o where abs(public._hm_min(o.rs_time) - t.mi) < l.gap)), '[]'::jsonb) end) from h, l, c
$$;
-- Số ngày đã chạy, đã qua hạn hoặc đã dời: không đổi được nữa
create or replace function public._rs_wk_fix(p_staff text) returns int language sql stable security definer set search_path = '' as $$
  select count(distinct coalesce(r.makeup_for, r.rs_date))::int from public.roadshow r where r.staff_id = p_staff and public._rs_wk_in(coalesce(r.makeup_for, r.rs_date))
     and (r.makeup_for is not null or (r.source = 'DK' and (r.start_at is not null or r.report_date is not null or now() >= public._rs_due(r.rs_date, r.rs_time, null))))
$$;
-- Tối đa được mấy ngày: ngày vượt mức tối thiểu chỉ cho khi vẫn đủ lượt cho các bạn chưa đăng ký đủ
create or replace function public._rs_wk_cap(p_staff text) returns int language sql stable security definer set search_path = '' as $$
  select greatest((w ->> 'min')::int, least((w ->> 'max')::int, (
      (select coalesce(sum(greatest(0, (w ->> 'per_day')::int - (select count(*) from public.roadshow r where r.rs_date = g.d::date and r.source = 'DK' and r.staff_id <> p_staff))), 0)
         from generate_series(greatest((w ->> 'from')::date, public.vn_today())::timestamp, (w ->> 'to')::date::timestamp, interval '1 day') g(d))
      - (select coalesce(sum(greatest(0, (w ->> 'min')::int - x.n)), 0) from public._rs_wk_who() x where x.staff_id <> p_staff)
      + public._rs_wk_fix(p_staff))::int)) from public._rs_wk() w
$$;

-- Màn hình đăng ký. Nhân viên: của mình. Quản lý: cả nhóm, thêm p_staff để đăng ký hộ
create or replace function public.rs_week(p_staff text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; w jsonb := public._rs_wk(); mgr boolean; v_s text; v_n int; v_req int; v_days jsonb; v_out jsonb; v_from date; v_to date;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  if w is null or public.vn_today() > (w ->> 'to')::date then return '{"on":false}'::jsonb; end if;
  if p_staff is not null then perform public._member_for_staff(p_staff); end if;
  v_s := coalesce(p_staff, case when not mgr then m.staff_id end); v_from := (w ->> 'from')::date; v_to := (w ->> 'to')::date;
  v_out := w || jsonb_build_object('now', now(), 'mgr', mgr, 'staff', v_s, 'need', false,
    'plan', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'l', coalesce((select jsonb_agg(jsonb_build_object('t', r.rs_time, 'name', s.name, 'staff', r.staff_id, 'done', r.report_date is not null) order by r.rs_time)
        from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = g.d::date and r.source = 'DK'), '[]'::jsonb)) order by g.d) from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') g(d)),
    'who', (select coalesce(jsonb_agg(jsonb_build_object('id', x.staff_id, 'name', x.name, 'n', x.n) order by x.n, x.name), '[]'::jsonb) from public._rs_wk_who() x));
  select x.n into v_n from public._rs_wk_who() x where x.staff_id = v_s;
  if v_n is null then return v_out; end if;   -- quản lý, PG: không phải đăng ký
  select jsonb_agg(public._rs_wk_day(v_s, g.d::date) order by g.d) into v_days from generate_series(greatest(v_from, public.vn_today())::timestamp, v_to::timestamp, interval '1 day') g(d);
  v_req := least((w ->> 'min')::int, v_n + (select count(*) from jsonb_array_elements(v_days) x where x -> 'mine' = 'null'::jsonb and jsonb_array_length(x -> 'times') > 0)::int);
  return v_out || jsonb_build_object('n', v_n, 'req', v_req, 'fix', public._rs_wk_fix(v_s), 'cap', public._rs_wk_cap(v_s), 'days', v_days,
    'edit', mgr or v_n < v_req or now() < (w ->> 'due')::timestamptz, 'need', not mgr and v_n < v_req and not public._locked(v_s, 'jobs'));
end $$;

-- Lưu: p_picks = [{"d":"2027-01-04","t":"08:00"}, …] là toàn bộ các ngày muốn chạy, thay lượt cũ chưa chạy
create or replace function public.rs_week_save(p_staff text, p_picks jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; w jsonb := public._rs_wk(); mgr boolean; v_n int; v_fix int; v_k int; v_cap int; v_req int; x record; j jsonb;
begin
  m := public._member_for_staff(p_staff); mgr := m.role in ('owner', 'manager');
  if w is null or public.vn_today() > (w ->> 'to')::date then raise exception 'Chưa mở đăng ký roadshow.'; end if;
  perform pg_advisory_xact_lock(hashtext('rs_week'));   -- nhiều bạn bấm cùng lúc: xếp hàng, không ai trùng ai
  select y.n into v_n from public._rs_wk_who() y where y.staff_id = p_staff;
  if v_n is null then raise exception 'Bạn này không thuộc danh sách chạy roadshow.'; end if;
  if jsonb_typeof(p_picks) is distinct from 'array' then raise exception 'Chọn ngày và giờ chạy.'; end if;
  v_req := (public.rs_week(p_staff) ->> 'req')::int;
  if not mgr and now() >= (w ->> 'due')::timestamptz and v_n >= v_req then raise exception 'Đã hết giờ đổi lịch. Cần đổi thì nhờ quản lý.'; end if;
  v_fix := public._rs_wk_fix(p_staff); v_k := jsonb_array_length(p_picks); v_cap := public._rs_wk_cap(p_staff);
  if (select count(distinct e ->> 'd') from jsonb_array_elements(p_picks) e) <> v_k then raise exception 'Mỗi ngày chỉ đăng ký 1 lượt.'; end if;
  if v_fix + v_k > (w ->> 'max')::int then raise exception 'Mỗi bạn đăng ký tối đa % ngày.', w ->> 'max'; end if;
  if not mgr and v_fix + v_k > v_cap then raise exception 'Hết suất ngày thứ %, phải chừa chỗ cho các bạn chưa đăng ký. Bạn chọn % ngày nhé.', v_cap + 1, v_cap; end if;
  if not mgr and v_fix + v_k < v_req then raise exception 'Chọn ít nhất % ngày.', v_req; end if;
  delete from public.roadshow r where r.staff_id = p_staff and r.source = 'DK' and r.start_at is null and r.report_date is null and public._rs_wk_in(r.rs_date) and now() < public._rs_due(r.rs_date, r.rs_time, null);
  for x in select (e ->> 'd')::date d, e ->> 't' t from jsonb_array_elements(p_picks) e order by 1 loop
    if x.d is null or x.t is null or not public._rs_wk_in(x.d) or x.d < public.vn_today() then raise exception 'Ngày chạy không hợp lệ.'; end if;
    j := public._rs_wk_day(p_staff, x.d);
    if (j ->> 'left')::int = 0 then raise exception 'Ngày % vừa đủ % lượt, chọn ngày khác.', to_char(x.d, 'DD/MM'), w ->> 'per_day'; end if;
    if not (j -> 'times') ? x.t then raise exception 'Giờ % ngày % không chọn được: trùng bạn khác hoặc trùng ca làm. Chọn giờ khác.', x.t, to_char(x.d, 'DD/MM'); end if;
    insert into public.roadshow(rs_date, staff_id, rs_time, reg_time, source, created_by) values (x.d, p_staff, x.t, public.vn_hm(), 'DK', m.email);
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'RS_WEEK', p_staff, jsonb_build_object('picks', p_picks));
  return jsonb_build_object('status', 'success', 'message', case when v_k = 0 then 'Đã bỏ lịch roadshow' else format('Đã đăng ký %s ngày chạy roadshow', v_k) end);
exception when unique_violation then raise exception 'Bạn đã có lượt ở giờ này, chọn giờ khác.';
end $$;

-- Ai phải chọn lịch chạy bù của ngày p_d. Trong tuần đăng ký (RS_WEEK): chỉ bạn đã đăng ký ngày đó mà chưa chạy. Ngoài tuần đó: như D167
create or replace function public._rs_owe(p_d date, p_staff text default null) returns table(staff_id text) language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s
   where s.dept in ('TGDĐ', 'Topzone') and (p_staff is null or s.id = p_staff) and now() >= public._media_due(p_d, 'rs_hm')
     and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
     and not exists (select 1 from public.roadshow r where r.staff_id = s.id and ((r.rs_date = p_d and (r.start_at is not null or r.report_date is not null)) or r.makeup_for = p_d))
     and case when public._rs_wk_in(p_d) then exists (select 1 from public.roadshow r where r.staff_id = s.id and r.rs_date = p_d and r.source = 'DK')
         else exists (select 1 from public.shifts h where h.staff_id = s.id and h.d = p_d and cardinality(h.slots) > 0)
          and not exists (select 1 from public.busy b where b.staff_id = s.id and b.busy_date = p_d and b.type = 'OFF')
          and (select count(distinct r.staff_id) from public.roadshow r where r.rs_date = p_d and r.report_date is not null) < (public._media_cfg() ->> 'rs_people')::int end
$$;

-- Dời lịch (D167): thêm lượt đăng ký theo tuần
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
  -- D184: bỏ lượt đã đăng ký theo tuần → chính lượt đó thành lượt chạy bù, thẻ việc đi theo
  if r.id is null then select * into r from public.roadshow where staff_id = p_staff and rs_date = p_for and source = 'DK' and start_at is null and report_date is null order by id limit 1 for update; end if;
  if r.id is null then
    insert into public.roadshow(rs_date, staff_id, rs_time, reg_time, source, created_by, makeup_for, moved_from, moved_at, moved_by, moved_n)
      values (p_date, p_staff, p_time, public.vn_hm(), 'TT', m.email, p_for, to_char(p_for, 'DD/MM'), now(), m.email, 1);
  else
    update public.roadshow set source = 'TT', makeup_for = p_for, moved_from = coalesce(moved_from, to_char(p_for, 'DD/MM')), rs_date = p_date, rs_time = p_time, moved_at = now(), moved_by = m.email, moved_n = coalesce(r.moved_n, 0) + 1, line_at = null where id = r.id;
  end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'RS_SHIFT', p_staff, jsonb_build_object('for', p_for, 'to', p_date || ' ' || p_time, 'n', coalesce(r.moved_n, 0) + 1));
  return jsonb_build_object('status', 'success', 'message', format('Đã hẹn chạy bù lúc %s ngày %s', p_time, to_char(p_date, 'DD/MM')));
exception when unique_violation then raise exception 'Bạn đã có lượt ở giờ này, chọn giờ khác.';
end $$;

create or replace function public.rs_drop(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.roadshow; mgr boolean;
begin
  select * into r from public.roadshow where id = p_id for update;
  if r.id is null then raise exception 'Không tìm thấy lượt chạy.'; end if;
  m := public._member_for_staff(r.staff_id); mgr := m.role in ('owner', 'manager');
  if not mgr and r.report_date is not null then raise exception 'Đã báo cáo xong, nhờ quản lý bỏ lượt.'; end if;
  if not mgr and now() >= public._rs_due(r.rs_date, r.rs_time, r.makeup_for) then raise exception 'Đã qua giờ báo cáo, nhờ quản lý bỏ lượt.'; end if;
  if not mgr and r.start_at is null then raise exception 'Lượt này chưa chạy.'; end if;
  if (r.source = 'TT' and (r.makeup_for is null or r.start_at is null)) or (r.source = 'DK' and r.start_at is null) then delete from public.roadshow where id = r.id;
  else update public.roadshow set start_at = null, done_at = null, shots = '[]', photos = '{}', km = null, minutes = null, report_date = null, report_time = null where id = r.id; end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'RS_DROP', r.staff_id, jsonb_build_object('date', r.rs_date, 'time', r.rs_time));
  return jsonb_build_object('status', 'success', 'photos', to_jsonb(r.photos));
end $$;

-- Thẻ việc của lượt đăng ký
create or replace function public._rs_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.roadshow; v_due timestamptz; v_type bigint; v_done boolean;
begin
  if tg_op = 'DELETE' then delete from public.jobs where src = 'rs:' || old.id and status = 'todo'; return old; end if;
  r := new;
  if r.source = 'TT' and (r.makeup_for is null or not public._wl_day(r.rs_date)) then return new; end if;   -- D167; D169: lượt chạy bù có thẻ nhắc
  select id into v_type from public.job_types where name = 'Roadshow';
  v_due := case when r.source in ('TT', 'DK') then public._rs_due(r.rs_date, r.rs_time, r.makeup_for) else public._vn_ts(r.rs_date, r.rs_time) + (public.setting_num('RS_REPORT_AFTER_MIN', 60)::int * interval '1 minute') end;
  v_done := r.report_date is not null or (r.source not in ('TT', 'DK') and cardinality(r.photos) >= 3);
  insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, src, created_by, pushed_at, status, done_at, done_by, done_staff, late_min)
  values (v_type, case when r.source = 'TT' then 'Roadshow chạy bù ' else 'Roadshow ' end || r.rs_time, case when r.source = 'TT' then 'Chạy bù cho ngày ' || to_char(r.makeup_for, 'DD/MM') || '. Chụp ảnh trước khi chạy và ảnh quãng đường, nộp ở tab Truyền thông.' when r.source = 'DK' then 'Lượt bạn đã đăng ký. Chụp ảnh trước khi chạy và ảnh quãng đường, nộp ở tab Truyền thông.' else '📷 Báo cáo: chạy Roadshow ≥ ' || public.setting_num('RS_MIN_KM', 5) || ' km, ≥ ' || public.setting_num('RS_MIN_MIN', 30)
          || ' phút, 3–6 ảnh — nộp ở ☰ Thêm → 🗂️ CV → 🏃 Roadshow' || case when r.moved_from is not null then E'\n📝 ↔ Đã dời từ ' || r.moved_from else '' end end,
          r.staff_id, v_due, 'none', 0, 6, 'rs:' || r.id, 'roadshow', case when r.source in ('NV', 'DK') then now() end,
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

-- Số bạn cần chạy theo tuần đăng ký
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
    'rule', (c - 'who' - 'region') || jsonb_build_object('rs_km', public.setting_num('RS_MIN_KM', 5), 'rs_min', public.setting_num('RS_MIN_MIN', 30), 'rs_people', public._rs_need(d0)),
    'cfg', case when mgr then c end, 'days', v_days, 'rs', v_rs, 'region', v_rg, 'debt', case when mgr then '[]'::jsonb else public._media_debt(m.staff_id) end,
    'plan', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'staff', r.staff_id, 'name', s.name, 'd', r.rs_date, 'time', r.rs_time, 'for', r.makeup_for, 'n', r.moved_n) order by r.rs_date, r.rs_time)
      from public.roadshow r join public.staff s on s.id = r.staff_id where r.makeup_for is not null and r.start_at is null and r.report_date is null and (mgr or r.staff_id = m.staff_id)), '[]'::jsonb),
    'owe', case when mgr then coalesce((select jsonb_agg(s.name order by s.name) from public._rs_owe(d0) o join public.staff s on s.id = o.staff_id), '[]'::jsonb) end);
end $$;

create or replace function public.media_watch(p_date date default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; d0 date := least(coalesce(p_date, public.vn_today()), public.vn_today()); c jsonb := public._media_cfg(); mgr boolean; v_from date; v_days jsonb; v_jobs jsonb; v_fl jsonb;
begin
  m := public._require_member(); mgr := m.role in ('owner', 'manager');
  v_from := greatest(d0 - 6, coalesce(nullif(c ->> 'from', '')::date, d0));
  select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date,
      'items', (select jsonb_agg(jsonb_build_object('kind', k.kind, 'channel', k.ch, 'name', (select name from public.staff where id = w.s), 'off', public._media_off(w.s, g.d::date),
            'n', coalesce(jsonb_array_length(x.shots), 0), 'min', (c ->> (k.kind || '_min'))::int, 'ok', x.done_at is not null, 'late', coalesce(x.late, false), 'at', x.done_at, 'due', public._media_due(g.d::date, k.kind || '_hm')) order by k.o)
          from (values ('mxh', 'tz', 1), ('mxh', 'tgdd', 2), ('live', 'tz', 3), ('live', 'tgdd', 4)) k(kind, ch, o)
          left join public.media_days x on x.d = g.d::date and x.kind = k.kind and x.channel = k.ch cross join lateral (select public._media_who(g.d::date, k.kind, k.ch) s) w),
      'rs', jsonb_build_object('need', public._rs_need(g.d::date), 'due', public._media_due(g.d::date, 'rs_hm'),
          'done', (select coalesce(jsonb_agg(distinct s.name), '[]'::jsonb) from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = g.d::date and r.report_date is not null),
          'moved', (select coalesce(jsonb_agg(distinct s.name), '[]'::jsonb) from public.roadshow r join public.staff s on s.id = r.staff_id where r.makeup_for = g.d::date))) order by g.d desc), '[]'::jsonb)
    into v_days from generate_series(v_from::timestamp, d0::timestamp, interval '1 day') g(d);
  -- việc lặp lại nhóm Truyền thông: đúng ngày, hoặc hôm nay thì cả việc nộp trước được (hạn trong 3 ngày tới)
  select coalesce(jsonb_agg(jsonb_build_object('title', y.title, 'live', y.title ~* 'live', 'due', y.due_at, 'total', y.total, 'done', y.done, 'off', not y.active, 'miss', case when mgr then y.miss else '[]'::jsonb end) order by y.due_at, y.title), '[]'::jsonb)
    into v_jobs from (
      select t.title, t.active, j.due_at, count(*) total, count(*) filter (where j.status = 'done') done, coalesce(jsonb_agg(s.name order by s.name) filter (where j.status <> 'done'), '[]'::jsonb) miss
        from public.jobs j join public.job_templates t on t.id = j.template_id join public.staff s on s.id = j.staff_id
       where t.raw ->> 'nhom viec' ~* 'truyền thông' and (mgr or j.staff_id = m.staff_id)
         and j.due_at >= public._vn_ts(d0, '00:00') and j.due_at < public._vn_ts(d0 + case when d0 = public.vn_today() then 4 else 1 end, '00:00')
       group by t.title, t.active, j.due_at) y;
  select jsonb_build_object('name', c1.name, 'from', c1.start_date, 'to', c1.end_date, 'total', count(a.id), 'done', count(a.done_at), 'qty', coalesce(sum(a.qty), 0), 'done_qty', coalesce(sum(coalesce(a.done_qty, a.qty)) filter (where a.done_at is not null), 0))
    into v_fl from public.flyer_campaigns c1 join public.flyer_tasks t on t.campaign_id = c1.id join public.flyer_assign a on a.task_id = t.id
   where c1.start_date <= d0 and c1.end_date >= d0 - 2 and (mgr or a.staff_id = m.staff_id) group by c1.id order by c1.end_date desc, c1.id desc limit 1;
  return jsonb_build_object('d', d0, 'days', v_days, 'jobs', v_jobs, 'flyer', v_fl);
end $$;

create or replace function public.media_facts(p_date date) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('d', p_date, 'cfg', public._media_cfg() || jsonb_build_object('rs_people', public._rs_need(p_date)),
    'days', (select jsonb_agg(jsonb_build_object('kind', k.kind, 'channel', k.ch, 'staff', w.s, 'name', (select name from public.staff where id = w.s), 'off', public._media_off(w.s, p_date),
        'n', coalesce(jsonb_array_length(x.shots), 0), 'shots', coalesce(x.shots, '[]'::jsonb), 'min', (public._media_cfg() ->> (k.kind || '_min'))::int) order by k.o)
      from (values ('mxh', 'tz', 1), ('mxh', 'tgdd', 2), ('live', 'tz', 3), ('live', 'tgdd', 4)) k(kind, ch, o)
      left join public.media_days x on x.d = p_date and x.kind = k.kind and x.channel = k.ch cross join lateral (select public._media_who(p_date, k.kind, k.ch) s) w),
    'rs', coalesce((select jsonb_agg(jsonb_build_object('staff', r.staff_id, 'name', s.name, 'channel', r.channel, 'done', r.report_date is not null, 'photos', to_jsonb(r.photos), 'start_at', r.start_at) order by r.start_at, r.id)
      from public.roadshow r join public.staff s on s.id = r.staff_id where r.rs_date = p_date and (r.start_at is not null or r.report_date is not null)), '[]'::jsonb),
    'owe', coalesce((select jsonb_agg(jsonb_build_object('staff', s.id, 'name', s.name) order by s.name) from public._rs_owe(p_date) o join public.staff s on s.id = o.staff_id), '[]'::jsonb),
    'region', (select to_jsonb(g) from public.media_region g where g.d = p_date))
$$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_rs_wk', '_rs_wk_in', '_rs_need', '_rs_wk_who', '_rs_wk_day', '_rs_wk_cap', '_rs_wk_fix', '_rs_owe', 'media_facts') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('rs_week', 'rs_week_save') loop
    execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
