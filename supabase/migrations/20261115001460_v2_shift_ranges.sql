-- 02/12/2026 D51b Hiện ca PG đúng giờ đăng ký (chủ quản: "PG đăng ký từ 13h mà hiện Ca 3–5 · 12:00–21:00")
--   shifts.ranges = giờ làm thật của PG (copy từ pg_schedule) → giao diện hiện "13:00–21:00" thay vì quy ra ca All In One.
alter table public.shifts add column if not exists ranges jsonb;

create or replace function public._shift_ranges() returns trigger language plpgsql set search_path = '' as $$
begin
  new.ranges := (select case when p.off then '[]'::jsonb else p.ranges end from public.pg_schedule p where p.staff_id = new.staff_id and p.d = new.d);
  return new;
end $$;
drop trigger if exists shift_ranges on public.shifts;
create trigger shift_ranges before insert or update on public.shifts for each row execute function public._shift_ranges();

create or replace function public._pg_to_shift() returns trigger language plpgsql set search_path = '' as $$
begin
  update public.shifts set ranges = case when new.off then '[]'::jsonb else new.ranges end where staff_id = new.staff_id and d = new.d;
  return null;
end $$;
drop trigger if exists pg_to_shift on public.pg_schedule;
create trigger pg_to_shift after insert or update on public.pg_schedule for each row execute function public._pg_to_shift();

update public.shifts s set ranges = case when p.off then '[]'::jsonb else p.ranges end from public.pg_schedule p where p.staff_id = s.staff_id and p.d = s.d;
