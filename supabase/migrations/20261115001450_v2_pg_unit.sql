-- 02/12/2026 D52 Báo cáo PG: thống nhất đơn vị doanh thu = NGHÌN ĐỒNG (PG_REV_UNIT)
--   Dữ liệu cũ lẫn lộn: phần lớn nhập nghìn (4190 = 4,19 triệu), vài ngày nhập đồng (4190000). Ô nhập trước ghi "triệu đ" nên dễ nhầm.
--   Quy tắc tự sửa (cả dữ liệu cũ lẫn mỗi lần lưu): DT chính ≥ 1.000.000 → là đồng → ÷ 1000; DT món bán kèm ≥ 100.000 → là đồng → ÷ 1000.
insert into public.settings(key, value) values ('PG_REV_UNIT', '"nghìn đ"'::jsonb) on conflict (key) do nothing;

create or replace function public._pg_norm() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.revenue >= 1000000 then new.revenue := round(new.revenue / 1000, 3); end if;
  new.addons := coalesce((select jsonb_agg(case when coalesce((a ->> 'revenue')::numeric, 0) >= 100000
                                                then jsonb_set(a, '{revenue}', to_jsonb(round((a ->> 'revenue')::numeric / 1000, 3))) else a end)
                          from jsonb_array_elements(coalesce(new.addons, '[]'::jsonb)) a), '[]'::jsonb);
  return new;
end $$;
drop trigger if exists pg_norm on public.pg_reports;
create trigger pg_norm before insert or update on public.pg_reports for each row execute function public._pg_norm();
update public.pg_reports set revenue = revenue where revenue >= 1000000 or exists (select 1 from jsonb_array_elements(addons) a where coalesce((a ->> 'revenue')::numeric, 0) >= 100000);
