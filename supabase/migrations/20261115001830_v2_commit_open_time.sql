-- D89 (07/12, chủ quản): vòng cam kết
--  1) QL chọn GIỜ khi mở vòng: hạn cam kết (trong ngày cam kết) và giờ báo cáo kết quả (ngày báo cáo). Không chọn thì lấy COMMIT_DEADLINE_HM như cũ.
--  2) Thẻ việc HÀNH ĐỘNG của cam kết (NV tự chọn) không còn tự thành "bỏ lỡ" / trừ sao sau JOB_MISS_HOURS:
--     ở lại danh sách (báo quá hạn) cho tới khi NV nộp xong, NV báo cáo kết quả môn, QL miễn (🆓), hoặc BI đạt cam kết (tự hoàn tất).
--  Đã báo cáo / đã hoàn tất trước đây: không đổi gì (luật cũ).

drop function if exists public.commit_round_open(date, jsonb, text[]);
create or replace function public.commit_round_open(p_date date, p_rows jsonb, p_items text[], p_deadline timestamptz default null, p_report timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; v_id bigint; v_next date := public._commit_next(p_date); r jsonb; n int := 0; v_hm text := public.setting_text('COMMIT_DEADLINE_HM', '09:00'); v_dl timestamptz; v_rp timestamptz;
begin
  m := public._job_mgr();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Chưa chọn NV / môn nào.'; end if;
  if p_report is not null then v_next := (p_report at time zone 'Asia/Ho_Chi_Minh')::date; end if;
  v_dl := coalesce(p_deadline, public._vn_ts(p_date, v_hm)); v_rp := coalesce(p_report, public._vn_ts(v_next, v_hm));
  if v_rp <= v_dl then raise exception 'Giờ báo cáo phải sau hạn cam kết.'; end if;
  select id into v_id from public.commit_rounds where round_date = p_date;
  if v_id is null then
    insert into public.commit_rounds(round_date, next_date, deadline, report_at, items, created_by)
    values (p_date, v_next, v_dl, v_rp, coalesce(p_items, '{}'), m.email) returning id into v_id;
  else
    update public.commit_rounds set items = (select array(select distinct x from unnest(items || coalesce(p_items, '{}')) x)),
      next_date = case when p_report is not null then v_next else next_date end,
      deadline = case when p_deadline is not null then v_dl else deadline end,
      report_at = case when p_report is not null then v_rp else report_at end,
      remind_at = case when p_deadline is not null and v_dl > now() then null else remind_at end,
      auto_at = case when p_deadline is not null and v_dl > now() then null else auto_at end
     where id = v_id;
    if p_deadline is not null and v_dl > now() then update public.commitments set status = 'pending' where round_id = v_id and status = 'none'; end if;
    if p_report is not null then update public.jobs set due_at = v_rp, start_at = v_rp - interval '3 hours', updated_at = now() where src like 'commit:r' || v_id || ':%' and status = 'todo'; end if;
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not public.can_see_staff(r ->> 'staff_id') then continue; end if;
    insert into public.commitments(round_id, staff_id, item, pct_now, pct_expected, pct_next_expected, data_through, target_pct)
    values (v_id, r ->> 'staff_id', left(r ->> 'item', 120), nullif(r ->> 'pct_now', '')::numeric, nullif(r ->> 'pct_expected', '')::numeric,
            nullif(r ->> 'pct_next_expected', '')::numeric, nullif(r ->> 'data_through', '')::date, nullif(r ->> 'pct_next_expected', '')::numeric)
    on conflict (round_id, staff_id, item) do update set pct_now = excluded.pct_now, pct_expected = excluded.pct_expected,
      pct_next_expected = excluded.pct_next_expected, data_through = excluded.data_through;
    n := n + 1;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'COMMIT_OPEN', v_id::text, jsonb_build_object('date', p_date, 'rows', n, 'deadline', v_dl, 'report', v_rp));
  return jsonb_build_object('status', 'success', 'id', v_id, 'n', n, 'message', format('Đã mở vòng cam kết %s: %s môn cần cam kết (hạn %s)', to_char(p_date, 'DD/MM'), n, to_char(v_dl at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')));
end $$;
revoke execute on function public.commit_round_open(date, jsonb, text[], timestamptz, timestamptz) from public, anon;
grant execute on function public.commit_round_open(date, jsonb, text[], timestamptz, timestamptz) to authenticated;

-- Tới giờ khoá → bỏ lỡ (như cũ), trừ thẻ việc hành động của cam kết còn mở (chưa báo cáo, chưa đạt)
create or replace function public.job_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.jobs; n int := 0; h numeric := public.setting_num('JOB_MISS_HOURS', 24);
begin
  for r in select * from public.jobs j where j.status = 'todo' and not j.excused
             and (j.due_at + (h::float8) * interval '1 hour' < now() or (j.lock_at is not null and j.lock_at < now()))
             and not (j.src is null and exists (select 1 from public.commitments c where j.id = any(c.job_ids) and c.status in ('pending', 'committed', 'none') and c.achieved_at is null))
             for update skip locked loop
    if r.pen_miss > 0 then
      perform public._job_star(r.staff_id, -r.pen_miss, format('Bỏ lỡ việc: %s (hạn %s)', r.title, to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')), r.id, 'he-thong');
    end if;
    update public.jobs set status = 'missed', penalty = r.pen_miss, updated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('missed', n);
end $$;

-- 3) Thẻ "🎯 Báo cáo kết quả cam kết": NV báo cáo kết quả trên LINE nhóm doanh thu → chụp màn hình nộp vào thẻ (≥ 1 ảnh) mới hoàn tất
create or replace function public._commit_job(p_staff text, p_title text, p_detail text, p_due timestamptz, p_start timestamptz, p_kind text, p_src text, p_by text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_bao boolean := coalesce(p_kind, '') = 'bao';
begin
  insert into public.jobs(title, detail, staff_id, due_at, start_at, proof, photo_min, photo_max, links_min, created_by, src)
  values (left(p_title, 200),
          left(coalesce(p_detail, '') || case when v_bao then E'\n📲 BẮT BUỘC: báo cáo kết quả cam kết trên LINE nhóm doanh thu → chụp màn hình đã báo cáo, nộp vào thẻ này để hoàn tất công việc.'
                                              else E'\n📲 BẮT BUỘC: báo cáo trên LINE nhóm siêu thị → chụp màn hình báo cáo nộp vào thẻ này (Agent Thi Đua kiểm tra).' end, 2000),
          p_staff, p_due, p_start, 'photo', 1, 6, case when p_kind = 'video' then 1 else 0 end, p_by, p_src)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public._commit_job(text, text, text, timestamptz, timestamptz, text, text, text) from public, anon, authenticated;

-- thẻ báo cáo kết quả đang mở → cũng bắt nộp ảnh
update public.jobs set proof = 'photo', photo_min = greatest(photo_min, 1), photo_max = greatest(photo_max, 6),
       detail = left(detail || E'\n📲 BẮT BUỘC: báo cáo kết quả cam kết trên LINE nhóm doanh thu → chụp màn hình đã báo cáo, nộp vào thẻ này để hoàn tất công việc.', 2000)
 where status = 'todo' and src like 'commit:r%' and detail not like '%LINE nhóm doanh thu%';

-- NV báo cáo kết quả 1 môn: hành động còn dở của môn đó được đóng (ghi giờ trễ, không trừ sao)
create or replace function public.commit_report(p_id bigint, p_text text, p_pct numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; c public.commitments; rd public.commit_rounds;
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
  update public.jobs set status = 'done', done_at = now(), done_by = 'tu-dong (báo cáo kết quả)', done_staff = c.staff_id,
         late_min = greatest(0, floor(extract(epoch from (now() - due_at)) / 60))::int,
         detail = left(coalesce(detail, '') || E'\n📨 Đóng khi NV báo cáo kết quả môn.', 2000), updated_at = now()
   where id = any(c.job_ids) and status = 'todo' and src is null;
  -- thẻ "Báo cáo kết quả" KHÔNG tự xong: NV báo cáo trên LINE doanh thu → chụp màn hình nộp vào thẻ (job_submit); BI đạt hết thì _commit_achieve tự đóng
  return jsonb_build_object('status', 'success', 'message', 'Đã báo cáo kết quả môn ' || c.item);
end $$;
