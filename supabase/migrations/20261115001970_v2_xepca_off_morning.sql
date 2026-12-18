-- D121 🗓️ Xếp ca (chủ quản 18/12): 1 ngày OFF tính như 1 ngày sáng khi chia đều (OFF 2 ngày → tuần đó chỉ cần 1 ngày sáng).
-- Bộ xếp ca ở trình duyệt (v2/js/lib-xepca.js); ở đây chỉ sửa chữ rule 6 trong ⚙️ Rule xếp ca.
update public.settings set value = value
  || jsonb_build_object('rule_items', (select jsonb_agg(case when e->>'t' like '6. %' then jsonb_build_object('t', '6. Số ngày sáng / tối / đúp (dài + gãy) của các NV chia đều, chênh tối đa 1 — 1 ngày OFF tính như 1 ngày sáng (OFF 2 ngày thì chỉ cần 1 ngày sáng)', 'on', coalesce((e->>'on')::boolean, true)) else e end order by n) from jsonb_array_elements(value->'rule_items') with ordinality as x(e, n)))
  || jsonb_build_object('text_rules', replace(value->>'text_rules', '6. Số ngày sáng / tối / đúp (dài + gãy) của các NV chia đều, chênh tối đa 1', '6. Số ngày sáng / tối / đúp (dài + gãy) của các NV chia đều, chênh tối đa 1 — 1 ngày OFF tính như 1 ngày sáng (OFF 2 ngày thì chỉ cần 1 ngày sáng)'))
  where key = 'XEPCA_CFG' and jsonb_typeof(value->'rule_items') = 'array';
