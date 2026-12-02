-- 02/12/2026 D50 🔔 Hộp thông báo trong tool (chủ quản: "thấy thông báo nhưng bấm vào thì không xem lại được"):
--   push_log ghi thêm nội dung (body) + đường dẫn (url) + đã đọc (read_at) → chuông 🔔 trên thanh đầu: xem lại mọi thông báo của chính mình (30 ngày),
--   chấm đỏ số chưa đọc, bấm 1 thông báo = đánh dấu đã đọc + mở đúng trang. Bấm thông báo trên điện thoại → mở tool và hiện lại đúng thông báo đó.
alter table public.push_log add column if not exists body text, add column if not exists url text, add column if not exists read_at timestamptz;
create index if not exists push_log_staff_at on public.push_log(staff_id, at desc);
-- thông báo cũ (trước khi có hộp) coi như đã đọc
update public.push_log set read_at = coalesce(clicked_at, at) where read_at is null;

-- đánh dấu đã đọc (chỉ thông báo của chính mình); p_ids null = tất cả
create or replace function public.notif_read(p_ids bigint[] default null)
returns int language plpgsql security definer set search_path = '' as $$
declare v_sid text := (public.app_member()).staff_id; n int;
begin
  if v_sid is null then return 0; end if;
  update public.push_log set read_at = now() where staff_id = v_sid and read_at is null and (p_ids is null or id = any(p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.notif_read(bigint[]) from public, anon;
grant execute on function public.notif_read(bigint[]) to authenticated;
