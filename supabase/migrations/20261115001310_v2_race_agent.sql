-- D43 🏁 Agent Nhắc Nhở Thi Đua (30/11/2026, chủ quản chốt)
--  • Bản tin Agent lưu vào advisor_reports (kind 'race') · máy chủ (service_role) gọi được rank_pool (NV All In One)
--  • Cài đặt: RACE_ON · RACE_TIME (Telegram QL 21:00) · RACE_NV_TIME (nhắc NV 20:00) · RACE_DATA_HM (từ 09:00 tạo việc QL úp ảnh BI còn thiếu) · RACE_STALE_DAYS (số cũ > 2 ngày)
--  • MỌI hành động cam kết (học / tăng ca / video / RS / khác) phải báo cáo trên LINE + chụp màn hình nộp vào thẻ việc (≥ 1 ảnh)
alter table public.advisor_reports drop constraint if exists advisor_reports_kind_check;
alter table public.advisor_reports add constraint advisor_reports_kind_check check (kind in ('biz', 'people', 'day', 'week', 'month', 'race'));
grant execute on function public.rank_pool() to service_role;

insert into public.settings(key, value, updated_by) values
  ('RACE_ON', 'true'::jsonb, 'chu-quan'), ('RACE_TIME', '"21:00"'::jsonb, 'chu-quan'), ('RACE_NV_TIME', '"20:00"'::jsonb, 'chu-quan'),
  ('RACE_DATA_HM', '"09:00"'::jsonb, 'chu-quan'), ('RACE_STALE_DAYS', '2'::jsonb, 'chu-quan')
on conflict (key) do nothing;

create or replace function public._commit_job(p_staff text, p_title text, p_detail text, p_due timestamptz, p_start timestamptz, p_kind text, p_src text, p_by text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_act boolean := coalesce(p_kind, '') <> 'bao';
begin
  insert into public.jobs(title, detail, staff_id, due_at, start_at, proof, photo_min, photo_max, links_min, created_by, src)
  values (left(p_title, 200),
          left(coalesce(p_detail, '') || case when v_act then E'\n📲 BẮT BUỘC: báo cáo trên LINE nhóm siêu thị → chụp màn hình báo cáo nộp vào thẻ này (Agent Thi Đua kiểm tra).' else '' end, 2000),
          p_staff, p_due, p_start,
          case when v_act then 'photo' else 'none' end, case when v_act then 1 else 0 end, 6,
          case when p_kind = 'video' then 1 else 0 end, p_by, p_src)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public._commit_job(text, text, text, timestamptz, timestamptz, text, text, text) from public, anon, authenticated;

-- Thẻ hành động cam kết đang mở → cũng bắt nộp ảnh báo cáo LINE
update public.jobs j set proof = 'photo', photo_min = greatest(j.photo_min, 1),
       detail = left(j.detail || E'\n📲 BẮT BUỘC: báo cáo trên LINE nhóm siêu thị → chụp màn hình báo cáo nộp vào thẻ này (Agent Thi Đua kiểm tra).', 2000)
 where j.status = 'todo' and coalesce(j.src, '') not like 'commit:r%' and j.detail not like '%báo cáo trên LINE%'
   and j.id in (select unnest(job_ids) from public.commitments);