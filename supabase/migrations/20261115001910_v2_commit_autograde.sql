-- D114 (17/12, chủ quản): cam kết — TOOL TỰ CHẤM theo số BI, bỏ thẻ "🎯 Báo cáo kết quả cam kết"
--  Số liệu 14 ngày tới 17/12: thẻ 🎯 bị lỡ 27/36 (kéo theo thẻ "🔔 Lần 2" + biên bản). Chủ quản chọn: tool tự chấm theo BI, NV không phải báo cáo.
--  1) commit_save không tạo thẻ 🎯 nữa (chỉ thẻ hành động NV chọn).
--  2) Thẻ 🎯 đang mở + thẻ "🔔 Lần 2: 🎯 Báo cáo kết quả cam kết…" đang mở → tự đóng (miễn, không trừ sao); mục "Việc trễ" của chúng trong 📥 Duyệt đóng theo.
--  3) _commit_autograde (service_role, Edge advisor commitEval gọi khi có ảnh BI thẻ NV tới hạn): ghi % + Đạt / Chưa đạt,
--     dòng đã cam kết → "đã báo cáo" (tool), hành động còn dở → bỏ lỡ KHÔNG trừ sao (như NV tự báo cáo, D89).

create or replace function public.commit_save(p_id bigint, p_target numeric, p_qty text, p_actions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; c public.commitments; rd public.commit_rounds; a jsonb; v_due timestamptz; v_at timestamptz; v_ids bigint[] := '{}';
  v_lbl jsonb := '{"hoc":"📚 Đi học","tangca":"⏰ Tăng ca","video":"🎬 Quay video","rs":"🏃 Chạy RS","khac":"✍️ Hành động"}'::jsonb; v_t text; v_n int := 0;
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
  -- D114: KHÔNG còn thẻ "🎯 Báo cáo kết quả cam kết" — tool tự chấm theo BI (_commit_autograde)
  update public.commitments set status = 'committed', target_pct = p_target, qty = left(coalesce(p_qty, ''), 200), actions = p_actions,
         committed_at = coalesce(committed_at, now()), req = null, late = late or (committed_at is null and now() > rd.deadline), job_ids = v_ids
   where id = c.id;
  return jsonb_build_object('status', 'success', 'jobs', v_n, 'message', format('✅ Đã cam kết môn %s — tạo %s thẻ việc', c.item, v_n));
end $$;
revoke execute on function public.commit_save(bigint, numeric, text, jsonb) from public, anon;
grant execute on function public.commit_save(bigint, numeric, text, jsonb) to authenticated;

-- Tool chấm 1 dòng cam kết theo % BI (p_pct null = không có số → chỉ đóng)
create or replace function public._commit_autograde(p_id bigint, p_pct numeric, p_through date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.commitments; v_v text; v_n int := 0; v_jobs bigint[];
begin
  select * into c from public.commitments where id = p_id for update;
  if c.id is null or c.achieved_at is not null then return jsonb_build_object('done', false); end if;
  v_v := case when p_pct is not null and c.target_pct is not null then case when p_pct >= c.target_pct then 'dat' else 'chua' end end;
  update public.commitments set pct_new = coalesce(p_pct, pct_new), verdict = coalesce(v_v, verdict),
         cur_pct = coalesce(p_pct, cur_pct), cur_through = coalesce(p_through, cur_through),
         status = case when status = 'committed' then 'reported' else status end,
         reported_at = case when status = 'committed' then coalesce(reported_at, now()) else reported_at end,
         report_text = case when status = 'committed' and coalesce(report_text, '') = ''
                            then left('🤖 Tool tự chấm theo BI' || coalesce(' tới hết ' || to_char(p_through, 'DD/MM'), '') || coalesce(': ' || round(p_pct, 1) || '%', ': chưa có số')
                                      || coalesce(' / cam kết ' || round(c.target_pct) || '%', ''), 1000) else report_text end
   where id = c.id;
  if c.status = 'committed' then
    with x as (
      update public.jobs set status = 'missed', penalty = 0, updated_at = now(),
             note = left(coalesce(nullif(note, '') || ' · ', '') || 'Chưa làm — tự đóng khi tool chấm kết quả cam kết theo BI (không trừ sao)', 1000)
       where id = any(c.job_ids) and status = 'todo' and src is null and not excused
      returning id)
    select array_agg(id) into v_jobs from x;
    v_n := coalesce(array_length(v_jobs, 1), 0);
    if v_n > 0 then
      update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tu-dong', note = 'Đã chấm kết quả cam kết theo BI', updated_at = now()
       where status = 'open' and kind = 'late' and job_id = any(v_jobs);
    end if;
  end if;
  return jsonb_build_object('done', true, 'verdict', v_v, 'closed', v_n);
end $$;
revoke execute on function public._commit_autograde(bigint, numeric, date) from public, anon, authenticated;
grant execute on function public._commit_autograde(bigint, numeric, date) to service_role;

-- Đóng thẻ 🎯 đang mở (và thẻ "🔔 Lần 2" của chúng) — miễn, không trừ sao
with j as (
  update public.jobs set status = 'done', excused = true, done_at = now(), done_by = 'tu-dong', updated_at = now(),
         note = left(coalesce(nullif(note, '') || ' · ', '') || 'Bỏ thẻ báo cáo: tool tự chấm kết quả cam kết theo BI', 1000)
   where status = 'todo' and (src like 'commit:r%' or (src like 'late2:%' and title like '🔔 Lần 2: 🎯 Báo cáo kết quả cam kết%'))
  returning id)
update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tu-dong', note = 'Bỏ thẻ báo cáo cam kết (tool tự chấm theo BI)', updated_at = now()
 where status = 'open' and job_id in (select id from j);
