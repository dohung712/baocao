-- D124 (19/12/2026): bi_files.month luôn là "YYYY-MM".
-- Vài dòng nhập tay ghi "YYYY-MM-01" làm tab Số liệu lấy nhầm tháng (lớn hơn "YYYY-MM") và lọc sạch số cả tháng.
update public.bi_files set month = left(month, 7) where month ~ '^\d{4}-\d{2}-\d{2}';

create or replace function public._bi_month_norm() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.month ~ '^\d{4}-\d{2}-\d{2}' then new.month := left(new.month, 7); end if;
  return new;
end $$;
revoke all on function public._bi_month_norm() from public, anon, authenticated;

drop trigger if exists bi_files_month_norm on public.bi_files;
create trigger bi_files_month_norm before insert or update of month on public.bi_files
  for each row execute function public._bi_month_norm();
