-- D66 (04/12, chủ quản): QL tạo nhầm vòng cam kết → XOÁ (cả vòng / 1 NV / 1 môn) · SỬA (ngày, hạn cam kết, giờ báo cáo, mục tiêu từng môn)
--  Thẻ việc chưa xong của phần bị xoá được gỡ theo (đã trừ sao thì hoàn lại); việc NV đã làm xong giữ nguyên.
create or replace function public.commit_delete(p_round bigint, p_staff text default null, p_id bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; rd public.commit_rounds; c public.commitments; j public.jobs; n int := 0; v_jobs int := 0; v_staff text[] := '{}'; v_sid text; v_left int; v_gone boolean := false; v_snap jsonb := '[]'::jsonb;
begin
  m := public._job_mgr();
  select * into rd from public.commit_rounds where id = p_round for update;
  if rd.id is null then raise exception 'Không tìm thấy vòng cam kết.'; end if;
  for c in select * from public.commitments x where x.round_id = p_round and (p_staff is null or x.staff_id = p_staff) and (p_id is null or x.id = p_id) and public.can_see_staff(x.staff_id) loop
    for j in select * from public.jobs y where y.id = any(c.job_ids) and y.status <> 'done' and coalesce(y.src, '') not like 'commit:r%' loop
      if j.penalty > 0 then perform public._job_star(j.staff_id, j.penalty, 'Hoàn sao (xoá cam kết): ' || j.title, j.id, m.email); end if;
      delete from public.jobs where id = j.id; v_jobs := v_jobs + 1;
    end loop;
    v_snap := v_snap || to_jsonb(c);
    delete from public.commitments where id = c.id;
    v_staff := array_append(v_staff, c.staff_id); n := n + 1;
  end loop;
  if n = 0 then raise exception 'Không có cam kết nào để xoá.'; end if;
  -- NV không còn môn nào trong vòng → gỡ thẻ "báo cáo kết quả"
  for v_sid in select distinct unnest(v_staff) loop
    continue when exists (select 1 from public.commitments where round_id = p_round and staff_id = v_sid);
    for j in select * from public.jobs y where y.src = 'commit:r' || p_round || ':' || v_sid and y.status <> 'done' loop
      if j.penalty > 0 then perform public._job_star(j.staff_id, j.penalty, 'Hoàn sao (xoá cam kết): ' || j.title, j.id, m.email); end if;
      delete from public.jobs where id = j.id; v_jobs := v_jobs + 1;
    end loop;
  end loop;
  select count(*) into v_left from public.commitments where round_id = p_round;
  if v_left = 0 then delete from public.commit_rounds where id = p_round; v_gone := true; end if;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_DELETE', p_round::text, jsonb_build_object('date', rd.round_date, 'staff', p_staff, 'id', p_id, 'n', n, 'jobs', v_jobs, 'rows', v_snap));
  return jsonb_build_object('status', 'success', 'round_deleted', v_gone, 'n', n, 'message', format('Đã xoá %s môn cam kết · gỡ %s thẻ việc%s', n, v_jobs, case when v_gone then ' · vòng đã trống nên xoá luôn' else '' end));
end $$;

create or replace function public.commit_round_edit(p_round bigint, p_date date, p_deadline timestamptz, p_report timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; rd public.commit_rounds; v_next date; v_open boolean;
begin
  m := public._job_mgr();
  select * into rd from public.commit_rounds where id = p_round for update;
  if rd.id is null then raise exception 'Không tìm thấy vòng cam kết.'; end if;
  if p_date is null or p_deadline is null or p_report is null then raise exception 'Nhập đủ ngày, hạn cam kết và giờ báo cáo.'; end if;
  if p_report <= p_deadline then raise exception 'Giờ báo cáo phải sau hạn cam kết.'; end if;
  if exists (select 1 from public.commit_rounds where round_date = p_date and id <> p_round) then raise exception 'Đã có vòng khác ngày % — xoá vòng này hoặc chọn ngày khác.', to_char(p_date, 'DD/MM'); end if;
  v_next := (p_report at time zone 'Asia/Ho_Chi_Minh')::date; v_open := p_deadline > now();
  update public.commit_rounds set round_date = p_date, next_date = v_next, deadline = p_deadline, report_at = p_report,
    remind_at = case when v_open then null else remind_at end, auto_at = case when v_open then null else auto_at end,
    summary_at = case when v_open then null else summary_at end, eval_at = case when v_next > public.vn_today() then null else eval_at end
   where id = p_round;
  if v_open then update public.commitments set status = 'pending' where round_id = p_round and status = 'none'; end if;
  update public.jobs set due_at = p_report, start_at = p_report - interval '3 hours', updated_at = now() where src like 'commit:r' || p_round || ':%' and status = 'todo';
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_EDIT', p_round::text, jsonb_build_object('from', to_jsonb(rd), 'date', p_date, 'deadline', p_deadline, 'report', p_report));
  return jsonb_build_object('status', 'success', 'message', 'Đã sửa vòng cam kết ' || to_char(p_date, 'DD/MM'));
end $$;

-- QL sửa mục tiêu 1 môn
create or replace function public.commit_target(p_id bigint, p_target numeric, p_qty text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments;
begin
  m := public._job_mgr();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if p_target is not null and (p_target < 0 or p_target > 1000) then raise exception 'Mục tiêu %% không hợp lệ.'; end if;
  update public.commitments set target_pct = p_target, qty = left(coalesce(p_qty, ''), 200),
    verdict = case when pct_new is not null and p_target is not null then case when pct_new >= p_target then 'dat' else 'chua' end else verdict end
   where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_TARGET', p_id::text, jsonb_build_object('from', c.target_pct, 'to', p_target, 'qty', p_qty));
  return jsonb_build_object('status', 'success', 'message', 'Đã sửa mục tiêu môn ' || c.item);
end $$;

revoke execute on function public.commit_delete(bigint, text, bigint), public.commit_round_edit(bigint, date, timestamptz, timestamptz), public.commit_target(bigint, numeric, text) from public, anon;
grant execute on function public.commit_delete(bigint, text, bigint), public.commit_round_edit(bigint, date, timestamptz, timestamptz), public.commit_target(bigint, numeric, text) to authenticated;
