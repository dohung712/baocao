-- D61 (03/12/2026, chủ quản chốt): QL miễn được MỌI việc chưa xong — kể cả việc tool tự tạo (📊 Úp ảnh BI cho Agent Thi Đua, ⭐ chọn môn…)
--   • _job_excuse: đánh dấu miễn 1 việc (+ cả ca nếu việc cả ca), hoàn sao đã trừ, đóng mục trễ trong 📥 Duyệt
--   • job_excuse(p_id, p_note, p_all): nút 🆓 Miễn trong hộp quản lý việc (QL, đúng phạm vi bộ phận)
--   • agent_decide thêm thao tác 'excuse': nút 🆓 Miễn ở mục ⏰ Việc trễ trong 📥 Duyệt

create or replace function public._job_excuse(j public.jobs, p_by text, p_note text) returns integer
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare r public.jobs; n int := 0;
begin
  for r in select * from public.jobs x
            where (x.id = j.id or (j.group_key is not null and x.group_key = j.group_key))
              and x.status in ('todo', 'missed') and x.excused is not true for update loop
    if r.penalty > 0 then perform public._job_star(r.staff_id, r.penalty, 'Hoàn sao (QL miễn việc): ' || r.title, r.id, p_by); end if;
    update public.jobs set status = 'done', excused = true, done_at = now(), done_by = p_by, late_min = 0, penalty = 0,
           note = left('Được miễn: ' || coalesce(nullif(trim(p_note), ''), 'QL miễn'), 1000), updated_at = now()
     where id = r.id;
    n := n + 1;
  end loop;
  -- mục ⏰ Việc trễ đang mở của các việc này → đóng
  update public.agent_items set status = 'done', note = 'QL đã miễn việc', decided_at = now(), decided_by = p_by, updated_at = now()
   where status = 'open' and kind = 'late' and job_id in (select id from public.jobs x where x.id = j.id or (j.group_key is not null and x.group_key = j.group_key));
  return n;
end $$;

create or replace function public.job_excuse(p_id bigint, p_note text default '', p_all boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; j public.jobs; r public.jobs; n int := 0;
begin
  m := public._job_mgr();
  select * into j from public.jobs where id = p_id;
  if j.id is null or not public.can_see_staff(j.staff_id) then raise exception 'Không tìm thấy việc.'; end if;
  if j.excused then raise exception 'Việc này đã được miễn / dời rồi.'; end if;
  if j.status = 'done' then raise exception 'Việc đã nộp xong, không cần miễn.'; end if;
  for r in select * from public.jobs x where (x.id = p_id or (p_all and j.batch is not null and x.batch = j.batch))
             and x.status in ('todo', 'missed') and x.excused is not true and public.can_see_staff(x.staff_id) loop
    n := n + public._job_excuse(r, m.email, p_note);
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'JOB_EXCUSE', p_id::text, jsonb_build_object('title', j.title, 'n', n, 'all', p_all));
  return jsonb_build_object('status', 'success', 'n', n, 'message', format('Đã miễn %s việc', n));
end $$;

revoke execute on function public._job_excuse(public.jobs, text, text) from public, anon, authenticated;
revoke execute on function public.job_excuse(bigint, text, boolean) from public, anon;
grant execute on function public.job_excuse(bigint, text, boolean) to authenticated;

create or replace function public.agent_decide(p_ids bigint[], p_action text, p_due timestamptz default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it public.agent_items; j public.jobs; n int := 0; v_due timestamptz; v_notify jsonb := '[]'::jsonb; v_msg text; r public.roadshow;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được duyệt.'; end if;
  if p_action not in ('approve', 'close', 'reject', 'excuse') then raise exception 'Thao tác không hợp lệ.'; end if;
  for it in select * from public.agent_items where id = any(p_ids[1:200]) and status = 'open' for update loop
    if it.staff_id is not null and not public.can_see_staff(it.staff_id) then continue; end if;
    j := null;
    if it.job_id is not null then select * into j from public.jobs where id = it.job_id for update; end if;
    v_msg := null;
    if it.kind = 'rs_move' then
      if p_action = 'approve' then
        r := public._rs_do_move((it.data ->> 'rs_id')::bigint, (it.data ->> 'to_date')::date, it.data ->> 'to_time', m.email);
        v_msg := format('Đồng ý dời Roadshow sang %s ngày %s', r.rs_time, to_char(r.rs_date, 'DD/MM'));
      elsif p_action = 'reject' then
        v_msg := format('Yêu cầu dời Roadshow %s %s chưa được duyệt — giữ lịch cũ', it.data ->> 'from_time', to_char((it.data ->> 'from_date')::date, 'DD/MM'))
                 || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
      end if;
    elsif p_action = 'excuse' and j.id is not null then
      -- D61: QL miễn thẳng việc trễ / bỏ lỡ (không cần NV xin miễn), hoàn sao đã trừ
      if public._job_excuse(j, m.email, coalesce(nullif(trim(p_note), ''), 'QL miễn')) > 0 then v_msg := 'Được miễn việc "' || j.title || '"'; end if;
    elsif p_action = 'approve' and j.id is not null then
      if it.kind = 'late' then
        if j.status = 'done' and not j.excused then v_msg := null;
        else
          v_due := coalesce(p_due, now() + interval '2 hours');
          if v_due <= now() then raise exception 'Hạn nộp bù phải sau bây giờ.'; end if;
          perform public._agent_clone(j, v_due, 'Nộp bù: ', 'agent:' || m.email);
          update public.jobs set status = 'missed', note = left('Cho nộp bù đến ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Được nộp bù "' || j.title || '" đến ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
        end if;
      elsif it.kind = 'req_delay' then
        v_due := coalesce(p_due, (it.data ->> 'due_new')::timestamptz);
        if j.status = 'todo' and not j.excused and v_due > now() then
          perform public._agent_clone(j, v_due, case when j.title like '↔ %' then '' else '↔ ' end, 'agent:' || m.email);
          update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, late_min = 0,
                 note = left('↔ Dời hạn sang ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Đồng ý dời hạn "' || j.title || '" sang ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM');
        end if;
      elsif it.kind = 'req_excuse' then
        if j.status = 'todo' then
          update public.jobs set status = 'done', excused = true, done_at = now(), done_by = m.email, late_min = 0,
                 note = left('Được miễn: ' || it.detail, 1000), updated_at = now()
           where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
          v_msg := 'Được miễn việc "' || j.title || '"';
        end if;
      end if;
    elsif p_action = 'reject' and it.kind in ('shot_check', 'photo_flag') and j.id is not null then
      v_due := coalesce(p_due, now() + interval '2 hours');
      update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = v_due,
             pushed_at = null, reminded_at = null, remind5_at = null, overdue_at = null, nag_at = null, escalated_at = null,
             note = left('QL yêu cầu nộp lại: ' || case when it.kind = 'photo_flag' then 'ảnh báo cáo chưa đạt' else 'ảnh chưa đúng ảnh chụp màn hình báo cáo' end || case when coalesce(p_note, '') <> '' then ' (' || p_note || ')' else '' end, 1000), updated_at = now()
       where status = 'done' and not excused and (id = j.id or (j.group_key is not null and group_key = j.group_key and done_staff is not distinct from j.done_staff));
      v_msg := 'Ảnh báo cáo "' || j.title || '" ' || case when it.kind = 'photo_flag' then 'chưa đạt (ảnh không đúng việc / ảnh cũ / ảnh trùng)' else 'chưa đúng ảnh chụp màn hình' end || ' — nộp lại trước ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
    elsif p_action = 'reject' and it.kind in ('req_delay', 'req_excuse') and j.id is not null then
      v_msg := 'Yêu cầu ' || case when it.kind = 'req_delay' then 'dời hạn' else 'miễn' end || ' "' || j.title || '" chưa được duyệt' || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end;
    end if;
    update public.agent_items set status = case p_action when 'approve' then 'approved' when 'excuse' then 'approved' when 'reject' then 'rejected' else 'done' end,
           decided_at = now(), decided_by = m.email, note = left(coalesce(p_note, ''), 500), updated_at = now()
     where id = it.id;
    if v_msg is not null and it.staff_id is not null then
      v_notify := v_notify || jsonb_build_object('staff_id', it.staff_id, 'job_id', it.job_id, 'text', v_msg,
                    'group', coalesce((select jsonb_agg(staff_id) from public.jobs where j.group_key is not null and group_key = j.group_key), jsonb_build_array(it.staff_id)));
    end if;
    n := n + 1;
  end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'AGENT_DECIDE', array_to_string(p_ids, ','), jsonb_build_object('action', p_action, 'n', n));
  return jsonb_build_object('status', 'success', 'n', n, 'notify', v_notify,
    'message', case when n = 0 then 'Không còn mục nào chờ duyệt' else format('Đã xử lý %s mục', n) end);
end $$;

revoke execute on function public.agent_decide(bigint[], text, timestamptz, text) from public, anon;
grant execute on function public.agent_decide(bigint[], text, timestamptz, text) to authenticated;
