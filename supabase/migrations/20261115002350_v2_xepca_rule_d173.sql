-- D173 🗓️ Rule xếp ca mới (chủ quản chốt 01/01/2027): NV có OFF so giờ TB mỗi ngày, tránh ngày < 7h, ngày dài nghỉ giữa Ca 3, bù 4 tuần.
-- Bộ xếp ca ở trình duyệt (v2/js/lib-xepca.js); ở đây đặt thông số và sửa chữ rule 6, 9, 10, 11 trong ⚙️ Rule xếp ca (giữ nguyên bật / tắt).
update public.settings set value = value || '{"off_fair": true, "dup_break": true, "carry4": true, "short_h": 7}'::jsonb where key = 'XEPCA_CFG';
update public.settings set value = value || jsonb_build_object('rule_items', (
    select coalesce(jsonb_agg(e || jsonb_build_object('t', case when e->>'t' like '6. %' then to_jsonb('6. Số ngày sáng / tối / đúp (dài + gãy) của các NV chia đều, chênh tối đa 1, nhớ 4 tuần trước để bù — 1 ngày OFF tính như 1 ngày sáng'::text) when e->>'t' like '9. %' then to_jsonb('9. Tổng giờ tuần các NV đi đủ ngày chênh tối đa 4 tiếng; NV có OFF thì tổng giờ ít hơn, trung bình mỗi ngày đi làm hơn NV không OFF 1–3 tiếng'::text) when e->>'t' like '10. %' then to_jsonb('10. Tránh ngày dưới 7 tiếng (56, 12, 45…), chỉ dùng khi không còn cách khác'::text) when e->>'t' like '11. %' then to_jsonb('11. Ưu tiên nhất là ca 123 / 456, ít ngày dài / gãy nhất có thể; buộc phải làm dài thì nghỉ giữa Ca 3 (12 + 45 / 456); không làm lẻ Ca 1 hoặc Ca 6; hạn chế 12 và 3456'::text) else e->'t' end) order by n), '[]'::jsonb)
      from jsonb_array_elements(value->'rule_items') with ordinality as x(e, n)))
  where key = 'XEPCA_CFG' and jsonb_typeof(value->'rule_items') = 'array';
update public.settings set value = value || jsonb_build_object('text_rules', (
    select coalesce(string_agg(e->>'t', E'\n' order by n), '') from jsonb_array_elements(value->'rule_items') with ordinality as x(e, n)
     where coalesce((e->>'on')::boolean, true)))
  where key = 'XEPCA_CFG' and jsonb_typeof(value->'rule_items') = 'array';
