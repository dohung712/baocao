-- D70 (04/12, chủ quản): cam kết bám sát hằng ngày
--  1) NV tự chọn hành động, thời gian làm phải nằm trong kỳ cam kết (từ lúc cam kết → giờ báo cáo kết quả)
--  2) Số trên ảnh BI thẻ NV (QL úp) đạt % đã cam kết → tool tự hoàn tất cam kết + đóng thẻ việc hành động
--  3) Lưu % hiện tại + target BI của môn để NV thấy còn thiếu bao nhiêu · 4) nhắc mỗi sáng (COMMIT_DAILY_HM, "" = tắt)
alter table public.commitments
  add column if not exists cur_pct numeric, add column if not exists cur_through date, add column if not exists cur_at timestamptz,
  add column if not exists base numeric, add column if not exists base_sl boolean, add column if not exists achieved_at timestamptz;
alter table public.commit_rounds add column if not exists daily_on date;
insert into public.settings(key, value) values ('COMMIT_DAILY_HM', '"08:15"'::jsonb) on conflict (key) do nothing;

-- NV cam kết 1 môn: thời gian hành động trong kỳ cam kết; % cam kết phải cao hơn hiện tại
create or replace function public.commit_save(p_id bigint, p_target numeric, p_qty text, p_actions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; c public.commitments; rd public.commit_rounds; a jsonb; v_due timestamptz; v_at timestamptz; v_ids bigint[] := '{}';
  v_lbl jsonb := '{"hoc":"📚 Đi học","tangca":"⏰ Tăng ca","video":"🎬 Quay video","rs":"🏃 Chạy RS","khac":"✍️ Hành động"}'::jsonb; v_t text; v_n int := 0; v_rep bigint;
begin
  m := public._require_member();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if m.role = 'employee' and m.staff_id is distinct from c.staff_id then raise exception 'Đây không phải cam kết của bạn.'; end if;
  select * into rd from public.commit_rounds where id = c.round_id;
  if c.status = 'reported' then raise exception 'Đã báo cáo kết quả, không sửa cam kết được.'; end if;
  if c.achieved_at is not null then raise exception 'Môn này đã hoàn tất cam kết.'; end if;
  if p_target is null or p_target <= coalesce(c.cur_pct, c.pct_now, 0) or p_target > 1000 then raise exception 'Mức cam kết phải cao hơn số hiện tại của môn (đang % phần trăm).', coalesce(c.cur_pct, c.pct_now, 0); end if;
  if now() > rd.report_at then raise exception 'Đã tới kỳ báo cáo — không sửa cam kết nữa.'; end if;
  if jsonb_typeof(coalesce(p_actions, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_actions, '[]'::jsonb)) = 0 then raise exception 'Thêm ít nhất 1 hành động.'; end if;
  if jsonb_array_length(p_actions) > 8 then raise exception 'Tối đa 8 hành động / môn.'; end if;
  -- gỡ thẻ việc hành động cũ chưa làm (sửa cam kết)
  delete from public.jobs where id = any(c.job_ids) and status = 'todo' and src is null;
  for a in select * from jsonb_array_elements(p_actions) loop
    v_t := a ->> 'type'; if v_t is null or not (v_lbl ? v_t) then raise exception 'Chọn loại hành động.'; end if;
    v_due := nullif(a ->> 'due', '')::timestamptz; v_at := nullif(a ->> 'at', '')::timestamptz;
    if v_due is null then raise exception 'Hành động "%" chưa có hạn.', coalesce(a ->> 'text', v_lbl ->> v_t); end if;
    if v_due < now() - interval '5 minutes' then raise exception 'Hạn của hành động "%" đã qua.', coalesce(a ->> 'text', v_lbl ->> v_t); end if;
    if v_due > rd.report_at then raise exception 'Thời gian làm hành động phải nằm trong kỳ cam kết (trước %).', to_char(rd.report_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'); end if;
    v_ids := v_ids || public._commit_job(c.staff_id, (v_lbl ->> v_t) || ' · ' || c.item || coalesce(': ' || nullif(btrim(a ->> 'text'), ''), ''),
      '🎯 Cam kết môn ' || c.item || ' (đang ' || coalesce(round(c.pct_now)::text, '?') || '%, cam kết ' || coalesce(round(p_target)::text, '?') || '% tới ' || to_char(rd.next_date, 'DD/MM') || ')'
        || case v_t when 'hoc' then E'\n📷 Nộp ảnh màn hình đã học xong.' when 'video' then E'\n🔗 Dán link video (TikTok / Drive).' when 'tangca' then E'\n✅ Tăng ca xong bấm hoàn thành, ghi số bán được vào ghi chú.'
             when 'rs' then E'\n🏃 Đăng ký khung giờ ở CV → Roadshow (không trùng, cách 45 phút) rồi bấm hoàn thành.' else E'\n📷 Nộp ảnh kết quả.' end,
      v_due, case when v_at is not null and v_at < v_due then v_at end, v_t, null, m.email);
    v_n := v_n + 1;
  end loop;
  -- 1 thẻ "báo cáo kết quả cam kết" / NV / vòng (dùng chung các môn), mở nộp từ 7:00 kỳ sau
  select id into v_rep from public.jobs where src = 'commit:r' || rd.id || ':' || c.staff_id limit 1;
  if v_rep is null then
    v_rep := public._commit_job(c.staff_id, '🎯 Báo cáo kết quả cam kết ' || to_char(rd.round_date, 'DD/MM'), 'Báo cáo kết quả từng môn đã cam kết ở trang 🎯 Cam kết.',
      rd.report_at, rd.report_at - interval '3 hours', 'bao', 'commit:r' || rd.id || ':' || c.staff_id, m.email);
  end if;
  update public.commitments set status = 'committed', target_pct = p_target, qty = left(coalesce(p_qty, ''), 200), actions = p_actions,
         committed_at = coalesce(committed_at, now()), late = late or (committed_at is null and now() > rd.deadline), job_ids = v_ids || v_rep
   where id = c.id;
  return jsonb_build_object('status', 'success', 'jobs', v_n, 'message', format('✅ Đã cam kết môn %s — tạo %s thẻ việc', c.item, v_n));
end $$;

-- NV báo cáo kết quả (môn đã tự hoàn tất thì không cần)
create or replace function public.commit_report(p_id bigint, p_text text, p_pct numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments; rd public.commit_rounds; v_left int;
begin
  m := public._require_member();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if m.role = 'employee' and m.staff_id is distinct from c.staff_id then raise exception 'Đây không phải cam kết của bạn.'; end if;
  if c.achieved_at is not null then raise exception 'Môn này đã hoàn tất cam kết, không cần báo cáo.'; end if;
  if length(btrim(coalesce(p_text, ''))) < 3 then raise exception 'Ghi kết quả đã làm được (số bán, hành động đã làm).'; end if;
  select * into rd from public.commit_rounds where id = c.round_id;
  update public.commitments set status = 'reported', report_text = left(p_text, 1000), reported_at = now(),
         pct_new = coalesce(pct_new, p_pct), verdict = coalesce(verdict, case when p_pct is not null and c.target_pct is not null then case when p_pct >= c.target_pct then 'dat' else 'chua' end end)
   where id = c.id;
  select count(*) into v_left from public.commitments where round_id = c.round_id and staff_id = c.staff_id and status in ('pending', 'committed', 'none') and achieved_at is null;
  if v_left = 0 then
    update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = c.staff_id,
           late_min = greatest(0, floor(extract(epoch from (now() - due_at)) / 60))::int, updated_at = now()
     where src = 'commit:r' || rd.id || ':' || c.staff_id and status = 'todo';
  end if;
  return jsonb_build_object('status', 'success', 'message', 'Đã báo cáo kết quả môn ' || c.item);
end $$;

-- Tool (service_role) gọi khi BI mới đạt % cam kết: ghi Đạt, đóng thẻ việc hành động còn dở; mọi môn xong thì đóng luôn thẻ báo cáo
create or replace function public._commit_achieve(p_id bigint, p_pct numeric, p_through date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.commitments; v_jobs int := 0;
begin
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or c.achieved_at is not null or c.status not in ('committed', 'reported') or c.target_pct is null
     or c.target_pct <= coalesce(c.pct_now, 0) or p_pct is null or p_pct < c.target_pct then return jsonb_build_object('done', false); end if;
  update public.commitments set achieved_at = now(), verdict = 'dat', pct_new = p_pct, cur_pct = p_pct, cur_through = p_through, cur_at = now() where id = c.id;
  update public.jobs set status = 'done', done_at = now(), done_by = 'tu-dong (đạt cam kết)', done_staff = c.staff_id, late_min = 0,
         detail = left(coalesce(detail, '') || E'\n🏆 Tự hoàn tất: BI ' || round(p_pct) || '% đã đạt cam kết ' || round(c.target_pct) || '%.', 2000), updated_at = now()
   where id = any(c.job_ids) and status = 'todo' and src is null;
  get diagnostics v_jobs = row_count;
  if not exists (select 1 from public.commitments where round_id = c.round_id and staff_id = c.staff_id and status in ('pending', 'committed', 'none') and achieved_at is null) then
    update public.jobs set status = 'done', done_at = now(), done_by = 'tu-dong (đạt cam kết)', done_staff = c.staff_id, late_min = 0, updated_at = now()
     where src = 'commit:r' || c.round_id || ':' || c.staff_id and status = 'todo';
  end if;
  return jsonb_build_object('done', true, 'jobs', v_jobs);
end $$;

-- QL sửa mục tiêu 1 môn: nâng mục tiêu quá số hiện tại thì mở lại cam kết đã hoàn tất
create or replace function public.commit_target(p_id bigint, p_target numeric, p_qty text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments; v_reopen boolean;
begin
  m := public._job_mgr();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if p_target is not null and (p_target < 0 or p_target > 1000) then raise exception 'Mục tiêu %% không hợp lệ.'; end if;
  v_reopen := c.achieved_at is not null and p_target is not null and coalesce(c.pct_new, c.cur_pct, 0) < p_target;
  update public.commitments set target_pct = p_target, qty = left(coalesce(p_qty, ''), 200), achieved_at = case when v_reopen then null else achieved_at end,
    verdict = case when v_reopen then null when pct_new is not null and p_target is not null then case when pct_new >= p_target then 'dat' else 'chua' end else verdict end,
    pct_new = case when v_reopen then null else pct_new end
   where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_TARGET', p_id::text, jsonb_build_object('from', c.target_pct, 'to', p_target, 'qty', p_qty));
  return jsonb_build_object('status', 'success', 'message', 'Đã sửa mục tiêu môn ' || c.item);
end $$;

revoke execute on function public._commit_achieve(bigint, numeric, date) from public, anon, authenticated;
grant execute on function public._commit_achieve(bigint, numeric, date) to service_role;
revoke execute on function public.commit_save(bigint, numeric, text, jsonb), public.commit_report(bigint, text, numeric), public.commit_target(bigint, numeric, text) from public, anon;
grant execute on function public.commit_save(bigint, numeric, text, jsonb), public.commit_report(bigint, text, numeric), public.commit_target(bigint, numeric, text) to authenticated;
