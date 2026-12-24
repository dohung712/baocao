-- D153: (1) ảnh vệ sinh nộp ở thẻ việc hay ở Lịch vệ sinh đều tính 1 lần báo cáo; (2) chưa đăng ký lịch vệ sinh thì cảnh báo + tạm khoá chức năng khác
insert into public.settings(key, value) values ('CLEAN_GATE', 'true'::jsonb) on conflict (key) do nothing;

-- Việc này có phải thẻ nộp ảnh của người trực vệ sinh không
create or replace function public._is_clean_job(p_tpl bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.job_templates t where t.id = p_tpl and t.rule ->> 'who' = 'cleaning');
$$;

-- ===== 1. Thẻ việc → Lịch vệ sinh =====
create or replace function public._clean_from_job(j public.jobs) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ph text[]; v_id bigint; v_d date := (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date; v_at timestamp := coalesce(j.done_at, now()) at time zone 'Asia/Ho_Chi_Minh';
begin
  if jsonb_typeof(to_jsonb(j.photos)) <> 'array' then return false; end if;
  ph := array(select x ->> 'id' from jsonb_array_elements(to_jsonb(j.photos)) x where coalesce(x ->> 'id', '') <> '');
  if cardinality(ph) = 0 then return false; end if;
  -- hạn có thể đã dời vài ngày khi quản lý bắt nộp lại
  select id into v_id from public.cleaning where staff_id = j.staff_id and clean_date between v_d - 3 and v_d order by clean_date desc, id limit 1;
  if v_id is null then return false; end if;
  -- ảnh đã nộp thẳng ở Lịch vệ sinh thì giữ, chỉ lấy ngày nộp sớm hơn
  update public.cleaning c set photos = case when exists (select 1 from unnest(c.photos) x where x like 'v2:%') then c.photos else ph end,
         report_time = case when c.report_date is null or v_at::date < c.report_date then to_char(v_at, 'HH24:MI') else c.report_time end,
         report_date = least(c.report_date, v_at::date),
         late_at = case when least(c.report_date, v_at::date) <= c.clean_date then null else c.late_at end
   where c.id = v_id;
  return true;
end $$;
create or replace function public._clean_job_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public._is_clean_job(new.template_id) then return null; end if;
  if new.status = 'done' and not coalesce(new.excused, false) then perform public._clean_from_job(new);
  elsif old.status = 'done' and new.status = 'todo' then   -- quản lý bắt nộp lại: bỏ ảnh cũ, giữ ngày nộp lần đầu (không thành trễ)
    update public.cleaning c set photos = '{}' where c.staff_id = new.staff_id and c.clean_date = (old.due_at at time zone 'Asia/Ho_Chi_Minh')::date
       and not exists (select 1 from unnest(c.photos) x where x like 'v2:%');
  end if;
  return null;
end $$;
drop trigger if exists jobs_clean_sync on public.jobs;
create trigger jobs_clean_sync after update of status, photos on public.jobs for each row
  when (new.template_id is not null and (new.status = 'done' or old.status = 'done')) execute function public._clean_job_sync();

-- ===== Lịch vệ sinh → thẻ việc =====
create or replace function public.clean_report(p_date date, p_photos text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; r public.cleaning;
begin
  select c.* into r from public.cleaning c left join public.staff s on s.id = c.staff_id where c.clean_date = p_date order by coalesce(s.hidden, true), c.id limit 1;
  if r.id is null then raise exception 'Ngày này chưa có ai đăng ký vệ sinh.'; end if;
  m := public._member_for_staff(r.staff_id);
  if p_date > public.vn_today() then raise exception 'Chưa tới ngày vệ sinh, chưa thể nộp ảnh.'; end if;
  if cardinality(r.photos) > 0 then raise exception 'Ngày này đã nộp ảnh. Cần sửa thì nhờ quản lý xoá ảnh cũ.'; end if;
  if coalesce(cardinality(p_photos), 0) not between 3 and 6 or exists (select 1 from unnest(p_photos) x where x !~ '^v2:clean/') then raise exception 'Cần 4 ảnh vệ sinh: WC, bàn ăn, phòng kho, gương WC.'; end if;
  update public.cleaning set photos = p_photos, report_date = coalesce(report_date, public.vn_today()), report_time = coalesce(report_time, public.vn_hm()) where id = r.id;
  perform set_config('app.clean_sync', '1', true);
  update public.jobs j set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, updated_at = now(),
         late_min = greatest(0, floor(extract(epoch from (now() - j.due_at)) / 60))::int, note = format('Đã nộp %s ảnh ở Lịch vệ sinh', cardinality(p_photos))
   where j.staff_id = r.staff_id and j.status in ('todo', 'missed') and (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date = p_date and public._is_clean_job(j.template_id);
  perform set_config('app.clean_sync', '', true);
  return jsonb_build_object('status', 'success', 'message', 'Đã nộp báo cáo vệ sinh ngày ' || to_char(p_date, 'DD/MM'));
end $$;

-- ===== 2. Chưa đăng ký lịch vệ sinh =====
-- Đăng ký 1 ngày (hoặc được đổi vào trực) = xong 1 việc "đăng ký" đang nợ, xong ngay không chờ máy chủ
create or replace function public._clean_reg_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.staff_id is not distinct from old.staff_id then return null; end if;
  perform set_config('app.clean_sync', '1', true);
  update public.jobs set status = 'done', done_at = now(), done_by = 'tu-dong', updated_at = now(), note = 'Đã đăng ký vệ sinh ngày ' || to_char(new.clean_date, 'DD/MM')
   where id = (select id from public.jobs where staff_id = new.staff_id and status = 'todo' and (src like 'clreg:%' or src like 'clmake:%') order by due_at, id limit 1);
  perform set_config('app.clean_sync', '', true);
  return null;
end $$;
drop trigger if exists cleaning_reg_done on public.cleaning;
create trigger cleaning_reg_done after insert or update of staff_id on public.cleaning for each row execute function public._clean_reg_done();

-- Các việc đăng ký còn nợ: đang chờ, hoặc đã bỏ lỡ trong 14 ngày mà từ đó chưa đăng ký ngày nào. Việc bù được quản lý miễn thì không tính
create or replace function public._clean_owe(p_staff text) returns setof public.jobs
language sql stable security definer set search_path = '' as $$
  select j.* from public.jobs j
   where j.staff_id = p_staff and (j.src like 'clreg:%' or j.src like 'clmake:%') and not coalesce(j.excused, false)
     and public.setting_text('CLEAN_GATE', 'true') = 'true'
     and (j.status = 'todo' or (j.status = 'missed' and j.due_at > now() - interval '14 days'
            and not exists (select 1 from public.cleaning c where c.staff_id = p_staff and c.id > coalesce(nullif(split_part(j.src, ':', 4), ''), '0')::bigint)))
     and not exists (select 1 from public.agent_items a where a.kind = 'clean_late' and a.status = 'rejected' and a.data -> 'job_ids' @> to_jsonb(j.id));
$$;
-- 14 ngày tới còn ngày nào trống
create or replace function public._clean_free() returns setof date
language sql stable security definer set search_path = '' as $$
  select d::date from generate_series(public.vn_today() + 1, public.vn_today() + 14, interval '1 day') d
   where not exists (select 1 from public.cleaning c join public.staff s on s.id = c.staff_id where c.clean_date = d::date and not s.hidden) order by 1;
$$;
create or replace function public._clean_wait(p_staff text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public._clean_owe(p_staff)) and exists (select 1 from public._clean_free());
$$;
-- Màn hình khoá: còn phải đăng ký mấy ngày + 5 ngày trống gần nhất (ngày nghỉ của mình xếp sau cùng)
create or replace function public.clean_gate() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; v jsonb; n int;
begin
  m := public._require_member();
  if m.role <> 'employee' or m.staff_id is null or not public._clean_wait(m.staff_id) then return jsonb_build_object('wait', false); end if;
  select greatest(1, count(*) filter (where status = 'todo')) into n from public._clean_owe(m.staff_id);
  select jsonb_agg(jsonb_build_object('d', d, 'on', w) order by d) into v from (
    select f.d, (select cardinality(coalesce(s.slots, '{}')) > 0 from public.shifts s where s.staff_id = m.staff_id and s.d = f.d) w
      from public._clean_free() f(d) order by (coalesce((select cardinality(coalesce(s.slots, '{}')) = 0 from public.shifts s where s.staff_id = m.staff_id and s.d = f.d), false)), f.d limit 5) x;
  return jsonb_build_object('wait', true, 'n', n, 'days', v, 'makeup', exists (select 1 from public._clean_owe(m.staff_id) where src like 'clmake:%'));
end $$;

create or replace function public._clean_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  if current_setting('app.clean_sync', true) = '1' or public._is_clean_job(new.template_id) then return new; end if;
  m := public.app_member();
  if m.role = 'employee' and m.staff_id is not null and public._clean_wait(m.staff_id) then
    raise exception 'Bạn chưa đăng ký lịch vệ sinh nên các chức năng khác đang tạm khoá. Mở lại tool, chọn 1 ngày trực là dùng được ngay.';
  end if;
  return new;
end $$;
drop trigger if exists jobs_clean_gate on public.jobs;
create trigger jobs_clean_gate before update on public.jobs for each row
  when (old.status = 'todo' and new.status = 'done' and not coalesce(new.excused, false)) execute function public._clean_gate();
create or replace function public._clean_gate_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  if new.report_date <> public.vn_today() or coalesce(new.compensation, '') in ('PHAT_TRE', 'TIKTOK_PHAT') then return new; end if;
  m := public.app_member();
  if m.role = 'employee' and m.staff_id = new.staff_id and public._clean_wait(m.staff_id) then
    raise exception 'Bạn chưa đăng ký lịch vệ sinh nên chưa gửi báo cáo được. Mở lại tool, chọn 1 ngày trực là gửi được ngay.';
  end if;
  return new;
end $$;
drop trigger if exists daily_results_clean_gate on public.daily_results;
create trigger daily_results_clean_gate before insert on public.daily_results for each row execute function public._clean_gate_report();

-- Việc vệ sinh tự hoàn tất theo Lịch vệ sinh thì không vướng khoá cam kết (giữ nguyên phần còn lại của D131)
create or replace function public._commit_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  if current_setting('app.clean_sync', true) = '1' then return new; end if;
  m := public.app_member();
  if m.role = 'employee' and m.staff_id is not null and public._commit_wait(m.staff_id) then
    raise exception 'Nhận cam kết hôm nay trước rồi mới hoàn tất việc khác. Mở trang Hôm nay, bấm Nhận cam kết.';
  end if;
  return new;
end $$;

revoke all on function public._is_clean_job(bigint), public._clean_from_job(public.jobs), public._clean_job_sync(), public._clean_reg_done(), public._clean_owe(text), public._clean_free(),
  public._clean_wait(text), public._clean_gate(), public._clean_gate_report(), public._commit_gate(), public.clean_gate(), public.clean_report(date, text[]) from public, anon, authenticated;
grant execute on function public.clean_gate(), public.clean_report(date, text[]) to authenticated;

-- Ảnh đã nộp ở thẻ việc từ 01/12 mà Lịch vệ sinh chưa ghi: ghi lại, bỏ dấu trễ nếu nộp đúng ngày
do $$ declare j public.jobs; begin
  for j in select x.* from public.jobs x where x.status = 'done' and not coalesce(x.excused, false) and x.due_at >= '2026-12-01' and public._is_clean_job(x.template_id) order by x.due_at loop
    perform public._clean_from_job(j);
  end loop;
end $$;
