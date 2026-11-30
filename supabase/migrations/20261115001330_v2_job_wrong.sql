-- 30/11/2026 Chủ quản: "Công việc báo cáo sai, QL từ chối thì không được tính điểm mà còn bị trừ 50% số điểm nếu báo cáo đúng. Đưa vào thống kê các công việc báo cáo sai".
-- jobs.rejects = số lần QL từ chối báo cáo (bắt nộp lại). Đếm tự động khi việc từ "done" về "todo" với ghi chú "QL yêu cầu nộp lại…"
-- (📥 Duyệt: ảnh chưa đạt / chưa đúng ảnh chụp màn hình; nút 🚫 Báo cáo sai ở Giao việc → Kết quả báo cáo). QL "Mở lại việc" thường không tính.
-- Điểm (giao diện, JOB_SCORE.wrong = −0.5): việc có rejects > 0 → không đạt, điểm = −50% điểm của việc.
alter table public.jobs add column if not exists rejects int not null default 0;
alter table public.jobs add column if not exists rejected_at timestamptz;
alter table public.jobs add column if not exists reject_note text;

create or replace function public._job_reject_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'done' and new.status = 'todo' and coalesce(new.note, '') like 'QL yêu cầu nộp lại%' then
    new.rejects := coalesce(old.rejects, 0) + 1; new.rejected_at := now(); new.reject_note := left(new.note, 500);
  end if;
  return new;
end $$;
drop trigger if exists jobs_reject_count on public.jobs;
create trigger jobs_reject_count before update on public.jobs for each row execute function public._job_reject_count();
revoke execute on function public._job_reject_count() from public, anon, authenticated;

-- Gắn lại các lần từ chối trước đây (📥 Duyệt đã bấm "nộp lại")
update public.jobs j set rejects = greatest(j.rejects, 1), rejected_at = coalesce(j.rejected_at, a.decided_at),
       reject_note = coalesce(j.reject_note, left('QL yêu cầu nộp lại: ' || case when a.kind = 'photo_flag' then 'ảnh báo cáo chưa đạt' else 'ảnh chưa đúng ảnh chụp màn hình báo cáo' end, 500))
  from public.agent_items a
 where a.job_id = j.id and a.kind in ('shot_check', 'photo_flag') and a.status = 'rejected';

-- QL đánh dấu 1 báo cáo đã nộp là SAI → NV phải nộp lại (hạn mới), việc bị tính báo cáo sai
create or replace function public.job_reject(p_id bigint, p_note text default '', p_due timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; j public.jobs; v_due timestamptz;
begin
  m := public._job_mgr();
  select * into j from public.jobs where id = p_id for update;
  if j.id is null or not public.can_see_staff(j.staff_id) then raise exception 'Không tìm thấy việc.'; end if;
  if j.status <> 'done' or j.excused then raise exception 'Chỉ đánh dấu sai được việc NV đã nộp.'; end if;
  v_due := coalesce(p_due, greatest(j.due_at, now() + interval '2 hours'));
  if v_due <= now() then raise exception 'Hạn nộp lại phải sau bây giờ.'; end if;
  update public.jobs set status = 'todo', done_at = null, done_by = null, done_staff = null, late_min = 0, due_at = v_due,
         pushed_at = null, reminded_at = null, remind5_at = null, overdue_at = null, nag_at = null, escalated_at = null,
         note = left('QL yêu cầu nộp lại: báo cáo sai' || case when coalesce(btrim(p_note), '') <> '' then ' (' || btrim(p_note) || ')' else '' end, 1000), updated_at = now()
   where id = j.id or (j.group_key is not null and group_key = j.group_key and done_staff is not distinct from j.done_staff and status = 'done' and not excused);
  insert into public.audit_log(actor, action, target, details) values (m.email, 'JOB_REJECT', p_id::text, jsonb_build_object('title', j.title, 'note', p_note));
  return jsonb_build_object('status', 'success', 'staff_id', coalesce(j.done_staff, j.staff_id), 'title', j.title, 'due', v_due,
    'message', 'Đã đánh dấu báo cáo sai — NV phải nộp lại trước ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'));
end $$;
revoke execute on function public.job_reject(bigint, text, timestamptz) from public, anon;
grant execute on function public.job_reject(bigint, text, timestamptz) to authenticated;

update public.settings set value = value || '{"wrong": -0.5}'::jsonb, updated_at = now() where key = 'JOB_SCORE' and not (value ? 'wrong');