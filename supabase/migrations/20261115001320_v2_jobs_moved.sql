-- 30/11/2026 Chủ quản: "Các công việc nhân viên dời lịch chưa hiển thị trong thống kê".
-- Việc được duyệt dời hạn: việc gốc = done + excused + note "↔ Dời hạn sang …"; việc mới (bản sao) trước đây không có dấu liên kết.
-- Từ nay bản sao mang src 'moved:<id gốc>' (dời hạn) / 'late:<id gốc>' (nộp bù) + giữ template_id của việc gốc (tính đúng loại hàng ngày / tuần).
-- Bản sao do agent tạo (created_by 'agent:…') nên rt_generate không xoá (chỉ xoá việc 'lap-lai').
create or replace function public._agent_clone(p_job public.jobs, p_due timestamptz, p_prefix text, p_actor text)
returns integer language plpgsql security definer set search_path = '' as $$
declare n int; v_group text := case when p_job.group_key is null then null else p_job.group_key || ':' || to_char(p_due at time zone 'Asia/Ho_Chi_Minh', 'DDHH24MI') end;
begin
  insert into public.jobs(batch, type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss,
                          created_by, group_key, group_staff, links_min, template_id, src)
  select gen_random_uuid(), x.type_id, left(p_prefix || x.title, 300), x.detail, x.staff_id, p_due, x.proof, x.photo_min, x.photo_max, x.checklist, 0, 0,
         p_actor, v_group, x.group_staff, x.links_min, x.template_id,
         case when p_prefix like 'Nộp bù%' then 'late:' else 'moved:' end || x.id
    from public.jobs x
   where (p_job.group_key is not null and x.group_key = p_job.group_key) or x.id = p_job.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public._agent_clone(public.jobs, timestamptz, text, text) from public, anon, authenticated;

-- Gắn lại các việc đã dời trước đây: bản sao cùng NV, giờ hạn = giờ trong ghi chú "Dời hạn sang HH:MI DD/MM", do agent tạo
update public.jobs c set src = 'moved:' || o.id, template_id = coalesce(c.template_id, o.template_id)
  from public.jobs o
 where o.excused and o.note ~ 'Dời hạn sang \d{2}:\d{2} \d{2}/\d{2}'
   and c.staff_id = o.staff_id and c.id <> o.id and c.src is null and c.created_by like 'agent:%'
   and c.due_at = (to_timestamp(extract(year from o.due_at at time zone 'Asia/Ho_Chi_Minh')::int || ' ' || substring(o.note from 'Dời hạn sang (\d{2}:\d{2} \d{2}/\d{2})'), 'YYYY HH24:MI DD/MM')::timestamp at time zone 'Asia/Ho_Chi_Minh');
update public.jobs c set src = 'late:' || o.id, template_id = coalesce(c.template_id, o.template_id)
  from public.jobs o
 where o.status = 'missed' and o.note ~ 'Cho nộp bù đến \d{2}:\d{2} \d{2}/\d{2}'
   and c.staff_id = o.staff_id and c.id <> o.id and c.src is null and c.created_by like 'agent:%' and c.title like 'Nộp bù: %'
   and c.due_at = (to_timestamp(extract(year from o.due_at at time zone 'Asia/Ho_Chi_Minh')::int || ' ' || substring(o.note from 'Cho nộp bù đến (\d{2}:\d{2} \d{2}/\d{2})'), 'YYYY HH24:MI DD/MM')::timestamp at time zone 'Asia/Ho_Chi_Minh');