-- D60 (03/12): nhân viên "chưa có số" — target doanh thu T12 còn trống nên điểm doanh thu = 0; tên môn trên thẻ không khớp tên trong tool
update public.settings set value = value || '{"tra cham khong tinh hc":"Trả chậm FE, Samsung F+, Shinhan, MC, Ví trả sau","vi tra sau":"Trả chậm FE, Samsung F+, Shinhan, MC, Ví trả sau","vay tien mat":"Cho vay tiền mặt và mở thẻ tín dụng","mo the":"Cho vay tiền mặt và mở thẻ tín dụng"}'::jsonb where key = 'BI_ALIAS';
-- target doanh thu tháng = MT trên thẻ BI (chỉ người đang trống)
update public.monthly_targets t set revenue_target = c.mt, updated_at = now()
  from (select distinct on (staff_id) staff_id, (data -> 'staff' ->> 'revenue_target')::numeric mt from public.bi_files
         where kind = 'staff_card' and status = 'ok' and month = '2026-12' and (data -> 'staff' ->> 'revenue_target') is not null order by staff_id, processed_at desc) c
 where t.staff_id = c.staff_id and t.month = '2026-12-01' and t.revenue_target is null and c.mt > 0;
-- thẻ + bảng thi đua tháng 12 đã đọc: đổi tên môn, bỏ môn chưa giao target
create or replace function pg_temp.k(s text) returns text language sql as $f$ select btrim(regexp_replace(regexp_replace(lower(public._fold(s)), '[^a-z0-9 ]', ' ', 'g'), '\s+', ' ', 'g')) $f$;
create or replace function pg_temp.al(s text) returns text language sql as $f$
  select coalesce((select x.v from public.settings st, jsonb_each_text(st.value) x(ak, v) where st.key = 'BI_ALIAS' and (x.ak = pg_temp.k(s) or (s ~ '(\.\.\.|…)\s*$' and length(pg_temp.k(s)) >= 12 and x.ak like pg_temp.k(s) || '%')) order by (x.ak = pg_temp.k(s)) desc limit 1), s) $f$;
update public.bi_files b set data = b.data
  || jsonb_build_object('programs', coalesce((select jsonb_agg(e || jsonb_build_object('name', pg_temp.al(e ->> 'name')) order by o) from jsonb_array_elements(b.data -> 'programs') with ordinality x(e, o)
       where coalesce((e ->> 'pct')::numeric, 0) <= 2000 and (b.kind <> 'store_contest' or coalesce((e ->> 'target')::numeric, 0) >= 0.05)), '[]'::jsonb))
  || case when jsonb_typeof(b.data -> 'nodata_programs') = 'array' then jsonb_build_object('nodata_programs', coalesce((select jsonb_agg(distinct pg_temp.al(n)) from jsonb_array_elements_text(b.data -> 'nodata_programs') n
       where not exists (select 1 from jsonb_array_elements(b.data -> 'programs') p where pg_temp.al(p ->> 'name') = pg_temp.al(n))), '[]'::jsonb)) else '{}'::jsonb end
 where b.status = 'ok' and b.month = '2026-12' and b.kind in ('staff_card', 'store_contest') and jsonb_typeof(b.data -> 'programs') = 'array';