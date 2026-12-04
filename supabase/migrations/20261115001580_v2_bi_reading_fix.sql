-- D63 (04/12) Sửa đọc số BI
--  • CONTEST_BI_SPLIT: BI tính % trên thẻ NV theo target siêu thị ÷ số này (TGDĐ 4, Topzone 5 — khớp số bán siêu thị),
--    khác target mình giao (CONTEST_SPLIT 3 / 4). Sau mig 1570 số bán quy từ thẻ bị đội 33% / 25% → sửa lại ở đây
--  • Môn thẻ ghi "chưa có số liệu" = 0%
--  • Ảnh thi đua không ghi ngày → lấy theo giờ chụp · ảnh cần đọc lại · ảnh doanh thu trong ngày tách khỏi lũy kế tháng
insert into public.settings(key, value) values ('CONTEST_BI_SPLIT', '{"TGDĐ": 4, "Topzone": 5}'::jsonb)
on conflict (key) do update set value = excluded.value;

-- Avapos (SIM/VAS) tính bằng tiền: target giao 6,00 là số tròn nên tool đoán nhầm là "số lượng"
insert into public.item_measures(name, measure, updated_by) values ('Avapos (SIM/VAS)', 'dtqd', 'mig 1580')
on conflict (name) do nothing;

-- 1) Tính lại số quy từ thẻ sau khi đổi cách chia (chỉ lần quy đổi mới nhất của mỗi NV + môn)
do $$
declare x record; v_right numeric; n int := 0;
begin
  for x in
    select distinct on (p.staff_id, e ->> 'name') p.id, p.staff_id, p.month, p.as_of, e ->> 'name' as item,
           (e ->> 'pct')::numeric as pct, (e ->> 'value')::numeric as val, i.store_target, b.value ->> s.dept as bi_n
    from public.bi_proposals p
    cross join lateral jsonb_array_elements(p.items) e
    join public.staff s on s.id = p.staff_id
    join public.items i on i.store = s.dept and i.name = e ->> 'name'
    join public.settings b on b.key = 'CONTEST_BI_SPLIT'
    where p.status = 'approved' and p.created_at > '2026-12-03 14:55+00' and e ->> 'value' is not null and not e ? 'base'
      and i.store_target > 0 and b.value ? s.dept
    order by p.staff_id, e ->> 'name', p.as_of desc, p.created_at desc
  loop
    v_right := round(x.pct * round(x.store_target / x.bi_n::numeric, 2) / 100, 2);
    if round(v_right - x.val, 2) <> 0 then
      insert into public.item_adjustments(staff_id, item_name, adj_date, delta, note, created_by)
      values (x.staff_id, x.item, x.as_of, v_right - x.val, 'Sửa quy đổi % thẻ BI (D63)', 'mig 1580');
      insert into public.score_log(actor, staff_id, kind, action, detail, reason)
      values ('mig 1580', x.staff_id, 'cumulative', 'bi_fix', jsonb_build_object('as_of', x.as_of, 'item', x.item, 'from', x.val, 'to', v_right, 'proposal', x.id), 'Sửa quy đổi % thẻ BI');
      n := n + 1;
    end if;
  end loop;
  raise notice 'bi_fix: %', n;
end $$;

-- 2) Thẻ mới nhất trong tháng: môn "chưa có số liệu" → lũy kế 0
do $$
declare c record; m text; v_tool numeric; n int := 0;
begin
  for c in
    select distinct on (f.staff_id) f.staff_id, f.data_through, f.data, date_trunc('month', f.data_through)::date as month
    from public.bi_files f
    where f.kind = 'staff_card' and f.status = 'ok' and f.staff_id is not null and f.data_through >= date_trunc('month', public.vn_today())::date
      and not coalesce((f.data -> '_check' ->> 'hold')::boolean, false)
    order by f.staff_id, f.data_through desc, f.processed_at desc
  loop
    continue when exists (select 1 from public.locked_dates where d = c.data_through);
    for m in select jsonb_array_elements_text(coalesce(c.data -> 'nodata_programs', '[]'::jsonb)) loop
      continue when not exists (select 1 from public.monthly_targets t, jsonb_array_elements(t.items) e where t.staff_id = c.staff_id and t.month = c.month and e ->> 'name' = m);
      v_tool := public._cum_tool(c.staff_id, m, c.month, c.data_through);
      if round(v_tool, 4) <> 0 then
        insert into public.item_adjustments(staff_id, item_name, adj_date, delta, note, created_by)
        values (c.staff_id, m, c.data_through, -v_tool, 'BI chưa có số → 0% (D63)', 'mig 1580');
        insert into public.score_log(actor, staff_id, kind, action, detail, reason)
        values ('mig 1580', c.staff_id, 'cumulative', 'bi_zero', jsonb_build_object('as_of', c.data_through, 'item', m, 'from', v_tool, 'to', 0), 'BI chưa có số → 0%');
        n := n + 1;
      end if;
    end loop;
  end loop;
  raise notice 'bi_zero: %', n;
end $$;

-- 3) Ảnh thi đua đã đọc nhưng không có ngày → ngày theo giờ chụp (chụp trước 09:30 = số hết hôm trước)
update public.bi_files set data_through = case when (captured_at at time zone 'Asia/Ho_Chi_Minh')::time < '09:30'
    then (captured_at at time zone 'Asia/Ho_Chi_Minh')::date - 1 else (captured_at at time zone 'Asia/Ho_Chi_Minh')::date end
where kind = 'store_contest' and status = 'ok' and data_through is null and captured_at is not null;

-- 4) Ảnh bị đọc sai → cho tool đọc lại: thi đua không còn chương trình nào; doanh thu trong ngày bị đọc thiếu target
update public.bi_files set status = 'error', kind = 'other', channel = null, month = null, data_through = null,
  error = '⏳ Đọc lại theo cách mới (D63)', processed_at = now() - interval '1 hour',
  data = jsonb_strip_nulls(jsonb_build_object('tries', 1, 'busy', 1, '_want', data ->> '_want', '_sha', data ->> '_sha'))
where status = 'ok' and processed_at > now() - interval '3 days' and (
  (kind = 'store_contest' and jsonb_array_length(coalesce(data -> 'programs', '[]'::jsonb)) = 0)
  or (kind = 'store_revenue' and data -> 'revenue' ->> 'target' is null));

-- 5) Hai ảnh doanh thu trong ngày 03/12 11:56 (target ngày 100 / 267) từng ghi như lũy kế tháng → chuyển sang "trong ngày"
update public.bi_files set channel = null, month = null,
  data = (data - 'revenue') || jsonb_build_object('view', 'day', 'stores', jsonb_build_array(jsonb_build_object(
    'store_code', store_code, 'channel', channel, 'dt_qd', data -> 'revenue' -> 'dt_qd', 'target_day', data -> 'revenue' -> 'target',
    'avg3m', data -> 'revenue' -> 'avg3m', 'vs3m_pct', data -> 'revenue' -> 'vs3m_pct', 'ssg_pct', data -> 'revenue' -> 'ssg_pct')))
where kind = 'store_revenue' and status = 'ok' and channel is not null
  and captured_at in ('2026-12-03 04:56:00+00') and (data -> 'revenue' ->> 'target')::numeric < 500;
