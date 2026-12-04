-- D71 (04/12, chủ quản): NV cam kết xong chỉ được tự sửa trong 30 phút (COMMIT_EDIT_MIN); sau đó khoá, muốn đổi phải gửi yêu cầu sửa cho quản lý duyệt
alter table public.commitments
  add column if not exists req jsonb, add column if not exists req_at timestamptz, add column if not exists req_pushed_at timestamptz,
  add column if not exists req_ok boolean, add column if not exists req_note text not null default '', add column if not exists req_by text,
  add column if not exists req_done_at timestamptz, add column if not exists req_done_pushed_at timestamptz;
insert into public.settings(key, value) values ('COMMIT_EDIT_MIN', '30'::jsonb) on conflict (key) do nothing;

create or replace function public._commit_edit_min() returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::int from public.settings where key = 'COMMIT_EDIT_MIN'), 30) $$;

create or replace function public._commit_check(c public.commitments, rd public.commit_rounds, p_target numeric, p_actions jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a jsonb; v_due timestamptz; v_t text;
begin
  if c.status = 'reported' then raise exception 'Đã báo cáo kết quả, không sửa cam kết được.'; end if;
  if c.achieved_at is not null then raise exception 'Môn này đã hoàn tất cam kết.'; end if;
  if p_target is null or p_target <= coalesce(c.cur_pct, c.pct_now, 0) or p_target > 1000 then raise exception 'Mức cam kết phải cao hơn số hiện tại của môn (đang % phần trăm).', coalesce(c.cur_pct, c.pct_now, 0); end if;
  if now() > rd.report_at then raise exception 'Đã tới kỳ báo cáo — không sửa cam kết nữa.'; end if;
  if jsonb_typeof(coalesce(p_actions, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_actions, '[]'::jsonb)) = 0 then raise exception 'Thêm ít nhất 1 hành động.'; end if;
  if jsonb_array_length(p_actions) > 8 then raise exception 'Tối đa 8 hành động / môn.'; end if;
  for a in select * from jsonb_array_elements(p_actions) loop
    v_t := a ->> 'type';
    if v_t is null or v_t not in ('hoc', 'tangca', 'video', 'rs', 'khac') then raise exception 'Chọn loại hành động.'; end if;
    v_due := nullif(a ->> 'due', '')::timestamptz;
    if v_due is null then raise exception 'Mỗi hành động cần có thời gian làm.'; end if;
    if v_due < now() - interval '5 minutes' then raise exception 'Thời gian làm của một hành động đã qua.'; end if;
    if v_due > rd.report_at then raise exception 'Thời gian làm hành động phải nằm trong kỳ cam kết (trước %).', to_char(rd.report_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'); end if;
  end loop;
end $$;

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
  if m.role = 'employee' and c.status = 'committed' and c.committed_at is not null and now() > c.committed_at + make_interval(mins => public._commit_edit_min()) then
    raise exception 'Đã quá % phút, cam kết đã khoá — bấm "Yêu cầu sửa" để gửi quản lý duyệt.', public._commit_edit_min(); end if;
  perform public._commit_check(c, rd, p_target, p_actions);
  -- gỡ thẻ việc hành động cũ chưa làm (sửa cam kết)
  delete from public.jobs where id = any(c.job_ids) and status = 'todo' and src is null;
  v_ids := array(select id from public.jobs where id = any(c.job_ids) and status = 'done' and src is null);   -- việc đã làm xong giữ trong cam kết
  for a in select * from jsonb_array_elements(p_actions) loop
    v_t := a ->> 'type'; v_due := (a ->> 'due')::timestamptz; v_at := nullif(a ->> 'at', '')::timestamptz;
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
         committed_at = coalesce(committed_at, now()), req = null, late = late or (committed_at is null and now() > rd.deadline), job_ids = v_ids || v_rep
   where id = c.id;
  return jsonb_build_object('status', 'success', 'jobs', v_n, 'message', format('✅ Đã cam kết môn %s — tạo %s thẻ việc', c.item, v_n));
end $$;

-- NV gửi yêu cầu sửa cam kết đã khoá (gửi lại thì thay yêu cầu cũ)
create or replace function public.commit_request(p_id bigint, p_target numeric, p_qty text, p_actions jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments; rd public.commit_rounds;
begin
  m := public._require_member();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or m.staff_id is distinct from c.staff_id then raise exception 'Đây không phải cam kết của bạn.'; end if;
  if c.status <> 'committed' then raise exception 'Môn này không ở trạng thái đã cam kết.'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Ghi lý do muốn sửa.'; end if;
  select * into rd from public.commit_rounds where id = c.round_id;
  perform public._commit_check(c, rd, p_target, p_actions);
  update public.commitments set req = jsonb_build_object('target', p_target, 'qty', left(coalesce(p_qty, ''), 200), 'actions', p_actions, 'reason', left(btrim(p_reason), 300)),
         req_at = now(), req_pushed_at = null, req_ok = null, req_note = '', req_by = null, req_done_at = null, req_done_pushed_at = null
   where id = c.id;
  return jsonb_build_object('status', 'success', 'message', '📨 Đã gửi yêu cầu sửa, chờ quản lý duyệt. Cam kết cũ vẫn giữ tới khi được duyệt.');
end $$;

-- QL duyệt / từ chối. Duyệt: áp cam kết mới (hành động đã trễ giờ trong lúc chờ → lùi thêm 2 giờ, không quá giờ báo cáo)
create or replace function public.commit_request_decide(p_id bigint, p_ok boolean, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments; rd public.commit_rounds; v_acts jsonb;
begin
  m := public._job_mgr();
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or not public.can_see_staff(c.staff_id) then raise exception 'Không tìm thấy cam kết.'; end if;
  if c.req is null then raise exception 'Yêu cầu này đã được xử lý.'; end if;
  select * into rd from public.commit_rounds where id = c.round_id;
  if p_ok then
    select jsonb_agg(case when (x ->> 'due')::timestamptz < now() then jsonb_set(x, '{due}', to_jsonb(least(now() + interval '2 hours', rd.report_at))) else x end order by n)
      into v_acts from jsonb_array_elements(c.req -> 'actions') with ordinality as t(x, n);
    perform public.commit_save(c.id, (c.req ->> 'target')::numeric, c.req ->> 'qty', v_acts);
  end if;
  update public.commitments set req = null, req_ok = p_ok, req_note = left(coalesce(btrim(p_note), ''), 300), req_by = m.email, req_done_at = now(), req_done_pushed_at = null where id = c.id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_REQUEST', c.id::text, jsonb_build_object('ok', p_ok, 'note', p_note, 'req', c.req, 'old_target', c.target_pct));
  return jsonb_build_object('status', 'success', 'message', case when p_ok then 'Đã duyệt, cam kết được cập nhật' else 'Đã từ chối yêu cầu sửa' end);
end $$;

revoke execute on function public._commit_edit_min(), public._commit_check(public.commitments, public.commit_rounds, numeric, jsonb) from public, anon, authenticated;
revoke execute on function public.commit_save(bigint, numeric, text, jsonb), public.commit_request(bigint, numeric, text, jsonb, text), public.commit_request_decide(bigint, boolean, text) from public, anon;
grant execute on function public.commit_save(bigint, numeric, text, jsonb), public.commit_request(bigint, numeric, text, jsonb, text), public.commit_request_decide(bigint, boolean, text) to authenticated;
