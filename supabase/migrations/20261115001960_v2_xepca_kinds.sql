-- D120 🗓️ Xếp ca — rule chủ quản duyệt 18/12:
--  · 4 loại ngày: ☀️ sáng / 🌙 tối / 🔁 dài / ✂️ gãy ("đúp" = dài + gãy); số ngày mỗi loại chia đều các NV (chênh ≤ 1)
--  · hạn chế 2 ngày liền cùng loại (tính cả CN tuần trước), hạn chế tối (22h) → Ca 1 hôm sau
--  · tổng giờ tuần chênh ≤ 4h, tránh ngày < 4.5h khi tuần có ngày ≥ 13h, NV thích sáng / tối (tự học + QL sửa)
-- Bộ xếp ca chạy ở trình duyệt (v2/js/lib-xepca.js) — ở đây chỉ thêm thông số mặc định + chữ rule.
update public.settings set value = jsonb_build_object('fair_kinds', true, 'no_consec', true, 'late_early', true, 'hour_gap', 4, 'short_long', true, 'nv_pref', '{}'::jsonb)
  || value
  || jsonb_build_object('rule_items', '[
    {"t": "1. NV không đăng ký OFF hợp lệ thì luôn đi làm", "on": true},
    {"t": "2. Không sắp trùng ca bận NV đã đăng ký", "on": true},
    {"t": "3. Tuyệt đối không sắp thiếu người", "on": true},
    {"t": "4. Mỗi ngày đi làm ít nhất 2 ca, 3–14 tiếng", "on": true},
    {"t": "5. Không dư người (dư vì không ai đăng ký OFF thì để dư)", "on": true},
    {"t": "6. Số ngày sáng / tối / đúp (dài + gãy) của các NV chia đều, chênh tối đa 1", "on": true},
    {"t": "7. Hạn chế 2 ngày liền cùng loại (sáng-sáng, tối-tối, đúp-đúp), tính cả CN tuần trước", "on": true},
    {"t": "8. Hạn chế hôm trước làm tới 22h mà hôm sau vào Ca 1 — ưu tiên vào từ Ca 2", "on": true},
    {"t": "9. Tổng giờ tuần các NV chênh tối đa 4 tiếng; NV làm ít ngày thì giờ mỗi ngày cao hơn", "on": true},
    {"t": "10. Tránh ngày dưới 4.5 tiếng khi cùng tuần NV có ngày từ 13 tiếng", "on": true},
    {"t": "11. Ưu tiên sắp ca 123 / 456, hạn chế 12 và 3456, ca gãy chỉ khi cần", "on": true},
    {"t": "12. NV thích sáng / tối: tự học 4 tuần trước, QL sửa được — chỉ là ưu tiên nhẹ", "on": true},
    {"t": "13. Cặp trái ca: Thy ↔ Nhân, Hiếu ↔ Quỳnh Anh", "on": true},
    {"t": "Ca sắp xong chưa đạt thì bấm sắp lại", "on": true}]'::jsonb)
  || jsonb_build_object('text_rules', E'1. NV không đăng ký OFF hợp lệ thì luôn đi làm\n2. Không sắp trùng ca bận NV đã đăng ký\n3. Tuyệt đối không sắp thiếu người\n4. Mỗi ngày đi làm ít nhất 2 ca, 3–14 tiếng\n5. Không dư người (dư vì không ai đăng ký OFF thì để dư)\n6. Số ngày sáng / tối / đúp (dài + gãy) của các NV chia đều, chênh tối đa 1\n7. Hạn chế 2 ngày liền cùng loại (sáng-sáng, tối-tối, đúp-đúp), tính cả CN tuần trước\n8. Hạn chế hôm trước làm tới 22h mà hôm sau vào Ca 1 — ưu tiên vào từ Ca 2\n9. Tổng giờ tuần các NV chênh tối đa 4 tiếng; NV làm ít ngày thì giờ mỗi ngày cao hơn\n10. Tránh ngày dưới 4.5 tiếng khi cùng tuần NV có ngày từ 13 tiếng\n11. Ưu tiên sắp ca 123 / 456, hạn chế 12 và 3456, ca gãy chỉ khi cần\n12. NV thích sáng / tối: tự học 4 tuần trước, QL sửa được — chỉ là ưu tiên nhẹ\n13. Cặp trái ca: Thy ↔ Nhân, Hiếu ↔ Quỳnh Anh\nCa sắp xong chưa đạt thì bấm sắp lại')
  where key = 'XEPCA_CFG';
