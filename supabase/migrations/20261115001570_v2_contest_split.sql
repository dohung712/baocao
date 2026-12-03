-- D62 (03/12): target thi đua siêu thị chia cho NV theo số CỐ ĐỊNH (chủ quản: TGDĐ chia 3, Topzone chia 4), không chia theo số người
--  • CONTEST_SPLIT: {bộ phận: số chia}; bộ phận không khai → vẫn chia theo số NV có target tháng
--  • _contest_split: chia 1 môn cho NV trong tháng (dùng chung cho đọc ảnh thi đua + lần áp dụng ngay bên dưới)
insert into public.settings(key, value) values ('CONTEST_SPLIT', '{"TGDĐ": 3, "Topzone": 4}'::jsonb)
on conflict (key) do update set value = excluded.value;

create or replace function public._contest_split(p_item bigint, p_month date, p_actor text) returns int
language plpgsql security definer set search_path = '' as $$
declare it public.items; v_n numeric; v_each numeric; v_before jsonb; m record; n int := 0;
begin
  select * into it from public.items where id = p_item;
  if it.id is null or it.store_target is null or it.store_target < 0.05 then return 0; end if;
  select (value ->> it.store)::numeric into v_n from public.settings where key = 'CONTEST_SPLIT';
  if v_n is null or v_n <= 0 then
    select greatest(1, count(*)) into v_n from public.monthly_targets t join public.staff s on s.id = t.staff_id where t.month = p_month and lower(s.dept) = lower(it.store) and not s.hidden;
  end if;
  v_each := round(it.store_target / v_n, 2);
  update public.items set target = greatest(0.001, round(it.store_target / v_n / 26, 3)) where id = it.id;
  select jsonb_object_agg(t.staff_id, (select e -> 'target' from jsonb_array_elements(t.items) e where e ->> 'name' = it.name limit 1)) into v_before
    from public.monthly_targets t join public.staff s on s.id = t.staff_id where t.month = p_month and lower(s.dept) = lower(it.store) and not s.hidden;
  for m in select t.staff_id, t.items from public.monthly_targets t join public.staff s on s.id = t.staff_id where t.month = p_month and lower(s.dept) = lower(it.store) and not s.hidden loop
    update public.monthly_targets set items = case
        when exists (select 1 from jsonb_array_elements(m.items) e where e ->> 'name' = it.name)
        then (select jsonb_agg(case when e ->> 'name' = it.name then jsonb_set(e, '{target}', to_jsonb(v_each)) else e end order by o) from jsonb_array_elements(m.items) with ordinality x(e, o))
        else coalesce(m.items, '[]'::jsonb) || jsonb_build_object('name', it.name, 'target', v_each) end,
      updated_by = p_actor, updated_at = now() where staff_id = m.staff_id and month = p_month;
    n := n + 1;
  end loop;
  insert into public.score_log(actor, staff_id, kind, action, detail, reason) values (p_actor, null, 'target', 'bi_contest',
    jsonb_build_object('store', it.store, 'item', it.name, 'to', it.store_target, 'split', v_n, 'each', v_each, 'before', v_before), 'Chia target thi đua siêu thị cho NV');
  return n;
end $$;
revoke execute on function public._contest_split(bigint, date, text) from public, anon, authenticated;
grant execute on function public._contest_split(bigint, date, text) to service_role;

create or replace function public._contest_sync(p_rows jsonb, p_month date, p_through date, p_actor text) returns int
language plpgsql security definer set search_path = '' as $$
declare r jsonb; it public.items; v_t numeric; n int := 0;
begin
  if p_month <> date_trunc('month', public.vn_today())::date then return 0; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_t := (r ->> 'target')::numeric; continue when v_t is null or v_t < 0.05;
    select * into it from public.items where store = r ->> 'store' and name = r ->> 'name';
    continue when it.id is null;
    update public.items set store_pct = (r ->> 'pct')::numeric, store_pct_at = p_through where id = it.id;
    if it.store_target is distinct from v_t or not it.active then
      update public.items set store_target = v_t, active = true where id = it.id;
      perform public._contest_split(it.id, p_month, p_actor);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public._contest_sync(jsonb, date, date, text) from public, anon, authenticated;
grant execute on function public._contest_sync(jsonb, date, date, text) to service_role;

-- Áp dụng ngay cho tháng hiện tại: mọi môn đang bật, có target siêu thị, thuộc bộ phận trong CONTEST_SPLIT
select public._contest_split(i.id, date_trunc('month', public.vn_today())::date, 'chu-quan (chia 3 / chia 4)')
from public.items i
where i.active and i.store_target >= 0.05
  and i.store in (select jsonb_object_keys(value) from public.settings where key = 'CONTEST_SPLIT');
