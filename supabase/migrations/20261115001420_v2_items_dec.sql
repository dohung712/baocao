-- 02/12/2026 D49 Môn thi đua tháng 12 (chủ quản dán danh sách, chưa có ảnh thi đua T12):
--   • Môn theo siêu thị như T11: TGDĐ 11 môn, Topzone 8 môn (danh sách bên dưới). Môn không còn → ẩn (lịch sử giữ nguyên).
--   • Target tạm = target siêu thị T11 × 120%; môn gộp = cộng các môn T11; "Cho vay tiền mặt và mở thẻ tín dụng" = vay T11 + số thẻ T11 × 15 triệu;
--     "Bảo hiểm NCC" tạm = BH Tổng T11 × 120%; "Avapos (SIM/VAS)" chờ ảnh thi đua (T11 tính số lượng, T12 tính DT → chưa có target, chưa hiện trong báo cáo).
--   • Chia đều cho NV từng siêu thị (monthly_targets tháng 12). Úp ảnh thi đua T12 lên thì tool cập nhật lại.
--   • Môn trọng tâm tháng 12 (Cam kết, PUSH_FOCUS) đổi sang tên môn mới.
do $$
declare d record; v_src numeric; v_bs int; v_ps int; v_f boolean; v_l boolean; v_n int; v_day numeric; sid text; v_items jsonb;
begin
  if exists (select 1 from public.items where name = 'Cho vay tiền mặt và mở thẻ tín dụng') then return; end if;
  create temp table _dec(store text, sort int, name text, src text[], card boolean, wait boolean) on commit drop;
  insert into _dec values
    ('TGDĐ', 1, 'Điện thoại & Tablet Android', '{"Điện thoại & Tablet Android"}', false, false),
    ('TGDĐ', 2, 'Laptop', '{"Laptop"}', false, false),
    ('TGDĐ', 3, 'Đồng hồ', '{"Đồng hồ & Smartwatch"}', false, false),
    ('TGDĐ', 4, 'Loa Phụ Kiện', '{"Loa Phụ Kiện"}', false, false),
    ('TGDĐ', 5, 'Điện thoại Vivo – Realme', '{"Điện thoại Vivo","Điện thoại Realme"}', false, false),
    ('TGDĐ', 6, 'Trả chậm FE, Samsung F+, Shinhan, MC, Ví trả sau', '{"Trả chậm FECREDIT, SAMSUNG","Ví trả sau"}', false, false),
    ('TGDĐ', 7, 'Cho vay tiền mặt và mở thẻ tín dụng', '{"Vay tiền mặt"}', true, false),
    ('TGDĐ', 8, 'Avapos (SIM/VAS)', '{"Sim ĐMX","Sim SL","VAS"}', false, true),
    ('TGDĐ', 9, 'Bảo hiểm Tổng', '{"Bảo hiểm Tổng"}', false, false),
    ('TGDĐ', 10, 'Bảo hiểm NCC', '{"Bảo hiểm Tổng"}', false, false),
    ('TGDĐ', 11, 'Trả chậm Homecredit', '{"Trả chậm Homecredit"}', false, false),
    ('Topzone', 1, 'Topzone', '{"Topzone"}', false, false),
    ('Topzone', 2, 'Loa Phụ Kiện', '{"Loa Phụ Kiện"}', false, false),
    ('Topzone', 3, 'Trả chậm FE, Samsung F+, Shinhan, MC, Ví trả sau', '{"Trả chậm FECREDIT, SAMSUNG","Ví trả sau"}', false, false),
    ('Topzone', 4, 'Cho vay tiền mặt và mở thẻ tín dụng', '{"Vay tiền mặt"}', true, false),
    ('Topzone', 5, 'Avapos (SIM/VAS)', '{"VAS"}', false, true),
    ('Topzone', 6, 'Bảo hiểm Tổng', '{"Bảo hiểm Tổng"}', false, false),
    ('Topzone', 7, 'Bảo hiểm NCC', '{"Bảo hiểm Tổng"}', false, false),
    ('Topzone', 8, 'Trả chậm Homecredit', '{"Trả chậm Homecredit"}', false, false);
  alter table _dec add column st numeric, add column bs int, add column ps int, add column f boolean, add column l boolean;   -- target siêu thị T12 tạm + sao / cờ lấy từ môn T11
  -- tính hết từ số T11 TRƯỚC khi ghi (BH NCC lấy BH Tổng T11, không lấy BH Tổng vừa ×120%)
  for d in select * from _dec loop
    select coalesce(sum(store_target), 0), max(bonus_star), max(penalty_star), bool_or(focus), bool_or(low_target)
      into v_src, v_bs, v_ps, v_f, v_l from public.items where store = d.store and name = any(d.src);
    if d.card then v_src := v_src + 15 * coalesce((select store_target from public.items where store = d.store and name = 'Mở thẻ tín dụng VPBank'), 0); end if;
    v_src := case when d.wait then 0 else round(v_src * 1.2, 2) end;
    update _dec set st = v_src, bs = v_bs, ps = v_ps, f = v_f, l = v_l where store = d.store and name = d.name;
  end loop;
  for d in select * from _dec loop
    v_src := d.st; v_bs := d.bs; v_ps := d.ps; v_f := d.f; v_l := d.l;
    v_n := greatest(1, (select count(*) from public.monthly_targets t join public.staff s on s.id = t.staff_id where t.month = '2026-12-01' and lower(s.dept) = lower(d.store)));
    v_day := case when v_src > 0 then greatest(0.001, round(v_src / v_n / 26, 3)) else 1 end;   -- items.target phải > 0 (môn chờ ảnh: không hiện trong báo cáo vì chưa có target tháng)
    insert into public.items(store, name, target, bonus_star, penalty_star, is_x2, sort, active, focus, low_target, store_target, store_pct, store_pct_at)
    values (d.store, d.name, v_day, coalesce(nullif(v_bs, 0), 100), coalesce(nullif(v_ps, 0), 50), false, d.sort, true, coalesce(v_f, false), coalesce(v_l, false), nullif(v_src, 0), null, null)
    on conflict (store, name) do update set target = excluded.target, sort = excluded.sort, active = true, store_target = excluded.store_target, store_pct = null, store_pct_at = null;
  end loop;
  -- môn không còn trong danh sách → ẩn
  update public.items i set active = false where i.store in ('TGDĐ', 'Topzone') and i.active and not exists (select 1 from _dec x where x.store = i.store and x.name = i.name);
  -- target tháng 12 từng NV = target siêu thị ÷ số NV của siêu thị (môn chờ ảnh: chưa có target)
  for sid in select t.staff_id from public.monthly_targets t where t.month = '2026-12-01' loop
    select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'target', round(x.st / greatest(1, (select count(*) from public.monthly_targets t2 join public.staff s2 on s2.id = t2.staff_id where t2.month = '2026-12-01' and lower(s2.dept) = lower(x.store))), 2)) order by x.sort), '[]'::jsonb)
      into v_items from _dec x join public.staff s on lower(s.dept) = lower(x.store) where s.id = sid and x.st > 0;
    update public.monthly_targets set items = v_items, updated_by = 'tro-ly (T11 × 120%, chờ ảnh thi đua T12)', updated_at = now() where staff_id = sid and month = '2026-12-01';
  end loop;
  -- môn trọng tâm tháng 12 (Cam kết)
  update public.settings set value = jsonb_set(coalesce(value, '{}'::jsonb), '{2026-12}', jsonb_build_object(
    'TGD', '["Điện thoại & Tablet Android","Trả chậm Homecredit","Điện thoại Vivo – Realme","Bảo hiểm Tổng","Loa Phụ Kiện","Avapos (SIM/VAS)"]'::jsonb,
    'AAR', '["Trả chậm Homecredit","Trả chậm FE, Samsung F+, Shinhan, MC, Ví trả sau","Cho vay tiền mặt và mở thẻ tín dụng","Bảo hiểm Tổng","Avapos (SIM/VAS)"]'::jsonb))
  where key = 'PUSH_FOCUS';
end $$;
