-- D109 (10/12, chủ quản): % cam kết của NV không được thấp hơn tiến độ để môn về 100% tới hết ngày trước ngày báo cáo.
-- VD vòng 10/12 báo cáo 14/12 (số BI tới hết 13/12) → tối thiểu 13/31 = 41,9% → làm tròn lên 42%.
-- Vòng vắt tháng (ngày báo cáo là ngày 1, chấm theo tháng mới tính từ 0) → không đặt sàn.
create or replace function public._commit_min(rd public.commit_rounds) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when date_trunc('month', rd.next_date - 1) <> date_trunc('month', rd.next_date) then 0
    else ceil(extract(day from rd.next_date - 1) * 100.0 / extract(day from (date_trunc('month', rd.next_date) + interval '1 month - 1 day'))) end $$;

create or replace function public._commit_check(c public.commitments, rd public.commit_rounds, p_target numeric, p_actions jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a jsonb; v_due timestamptz; v_t text;
begin
  if c.status = 'reported' then raise exception 'Đã báo cáo kết quả, không sửa cam kết được.'; end if;
  if c.achieved_at is not null then raise exception 'Môn này đã hoàn tất cam kết.'; end if;
  if p_target is null or p_target <= coalesce(c.cur_pct, c.pct_now, 0) or p_target > 1000 then raise exception 'Mức cam kết phải cao hơn số hiện tại của môn (đang % phần trăm).', coalesce(c.cur_pct, c.pct_now, 0); end if;
  if p_target < public._commit_min(rd) then raise exception 'Mức cam kết tối thiểu % phần trăm: tiến độ để môn về 100%% tới hết ngày % (ngày / số ngày trong tháng).', public._commit_min(rd), to_char(rd.next_date - 1, 'DD/MM'); end if;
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

revoke execute on function public._commit_min(public.commit_rounds), public._commit_check(public.commitments, public.commit_rounds, numeric, jsonb) from public, anon, authenticated;
