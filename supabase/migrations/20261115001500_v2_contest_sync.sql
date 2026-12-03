-- D59 (03/12): target môn thi đua lấy thẳng từ ảnh BC Thi đua (chủ quản: target tạm T11 × 120% "đến khi có ảnh thi đua thì cập nhật lại"; môn không có target → bỏ)
--  • BI_ALIAS: tên môn trên BI → tên môn trong tool (khoá: chữ thường, không dấu, bỏ ký tự đặc biệt)
--  • _contest_sync: mỗi lần đọc ảnh BC Thi đua → cập nhật target siêu thị + % đạt; target đổi thì chia đều lại cho NV trong tháng
insert into public.settings(key, value) values ('BI_ALIAS', '{
  "loa": "Loa Phụ Kiện",
  "tra cham home credit": "Trả chậm Homecredit",
  "tra cham khong tinh hc vi tra sau": "Trả chậm FE, Samsung F+, Shinhan, MC, Ví trả sau",
  "sim vas": "Avapos (SIM/VAS)",
  "vay tien mat mo the": "Cho vay tiền mặt và mở thẻ tín dụng",
  "dong ho smartwatch": "Đồng hồ",
  "tablet dien thoai android": "Điện thoại & Tablet Android",
  "dien thoai vivo realme": "Điện thoại Vivo – Realme",
  "bao hiem tong": "Bảo hiểm Tổng",
  "bao hiem ncc": "Bảo hiểm NCC"
}'::jsonb) on conflict (key) do update set value = excluded.value;

-- p_rows: [{store: "TGDĐ" | "Topzone", name: tên môn trong tool, target, pct}]
create or replace function public._contest_sync(p_rows jsonb, p_month date, p_through date, p_actor text) returns int
language plpgsql security definer set search_path = '' as $$
declare r jsonb; it public.items; v_t numeric; v_n int; n int := 0; v_each numeric; m record;
begin
  if p_month <> date_trunc('month', public.vn_today())::date then return 0; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_t := (r ->> 'target')::numeric; continue when v_t is null or v_t < 0.05;
    select * into it from public.items where store = r ->> 'store' and name = r ->> 'name';
    continue when it.id is null;
    select greatest(1, count(*)) into v_n from public.monthly_targets t join public.staff s on s.id = t.staff_id where t.month = p_month and lower(s.dept) = lower(it.store) and not s.hidden;
    update public.items set store_pct = (r ->> 'pct')::numeric, store_pct_at = p_through where id = it.id;
    v_each := round(v_t / v_n, 2);
    if it.store_target is distinct from v_t or not it.active then
      update public.items set store_target = v_t, target = greatest(0.001, round(v_t / v_n / 26, 3)), active = true where id = it.id;
      for m in select t.staff_id, t.items from public.monthly_targets t join public.staff s on s.id = t.staff_id where t.month = p_month and lower(s.dept) = lower(it.store) and not s.hidden loop
        update public.monthly_targets set items = case
            when exists (select 1 from jsonb_array_elements(m.items) e where e ->> 'name' = it.name)
            then (select jsonb_agg(case when e ->> 'name' = it.name then jsonb_set(e, '{target}', to_jsonb(v_each)) else e end order by o) from jsonb_array_elements(m.items) with ordinality x(e, o))
            else coalesce(m.items, '[]'::jsonb) || jsonb_build_object('name', it.name, 'target', v_each) end,
          updated_by = p_actor, updated_at = now() where staff_id = m.staff_id and month = p_month;
      end loop;
      insert into public.score_log(actor, staff_id, kind, action, detail, reason) values (p_actor, null, 'target', 'bi_contest', jsonb_build_object('store', it.store, 'item', it.name, 'from', it.store_target, 'to', v_t, 'each', v_each), 'Target từ ảnh BC Thi đua');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public._contest_sync(jsonb, date, date, text) from public, anon, authenticated;
grant execute on function public._contest_sync(jsonb, date, date, text) to service_role;

-- Môn không có target tháng 12 ở Topzone (ảnh 03/12: Topzone target 0,01 = chưa giao; Vay + mở thẻ: "siêu thị không có target") → ẩn, bỏ khỏi target NV và môn trọng tâm. Lịch sử giữ nguyên.
update public.items set active = false where store = 'Topzone' and name in ('Topzone', 'Cho vay tiền mặt và mở thẻ tín dụng');
update public.monthly_targets t set items = coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(t.items) with ordinality x(e, o) where e ->> 'name' not in ('Topzone', 'Cho vay tiền mặt và mở thẻ tín dụng')), '[]'::jsonb), updated_at = now()
  from public.staff s where s.id = t.staff_id and s.dept = 'Topzone' and t.month = '2026-12-01';
update public.settings set value = jsonb_set(value, '{2026-12,AAR}', (value #> '{2026-12,AAR}') - 'Cho vay tiền mặt và mở thẻ tín dụng') where key = 'PUSH_FOCUS' and value #> '{2026-12,AAR}' is not null;
