-- 30/11/2026 Giao việc cho QL (chủ quản chốt):
-- 1) Gộp hạng mục trùng do viết hoa khác nhau (Hàng hóa / Hàng Hóa …): giữ hạng mục có nhiều mẫu việc lặp lại / nhiều việc nhất, chuyển việc + mẫu sang đó, xoá bản trùng.
-- 2) Đồng bộ trang tính việc lặp lại tìm hạng mục KHÔNG phân biệt hoa thường (hết sinh hạng mục trùng).
-- 3) JOB_SCORE: điểm từng việc theo loại — hàng ngày 1 · hàng tuần 3 · hàng tháng 5 · phát sinh 2; đúng hạn đủ điểm, trễ × 0.5, bỏ lỡ × 0 (chỉ hiển thị, chưa cộng vào xếp hạng).
do $$
declare g record; v_keep bigint;
begin
  for g in select lower(btrim(name)) k from public.job_types group by 1 having count(*) > 1 loop
    select t.id into v_keep from public.job_types t where lower(btrim(t.name)) = g.k
      order by (select count(*) from public.job_templates m where m.type_id = t.id) desc, (select count(*) from public.jobs j where j.type_id = t.id) desc, t.id limit 1;
    update public.jobs set type_id = v_keep where type_id in (select id from public.job_types where lower(btrim(name)) = g.k and id <> v_keep);
    update public.job_templates set type_id = v_keep where type_id in (select id from public.job_types where lower(btrim(name)) = g.k and id <> v_keep);
    delete from public.job_types where lower(btrim(name)) = g.k and id <> v_keep;
  end loop;
end $$;

create or replace function public._rt_save_templates(p_rows jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_type bigint; n int := 0; v_off int; v_name text;
begin
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu không hợp lệ.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_type := null; v_name := left(btrim(coalesce(r ->> 'type', '')), 60);
    if v_name <> '' then
      select id into v_type from public.job_types where lower(btrim(name)) = lower(v_name) order by id limit 1;
      if v_type is null then
        insert into public.job_types(name, icon, sort, tg) values (v_name, coalesce(nullif(r ->> 'icon', ''), '🔁'), 20, coalesce((r -> 'rule' ->> 'tg')::boolean, true))
        on conflict (name) do update set active = true returning id into v_type;
      else
        update public.job_types set tg = coalesce((r -> 'rule' ->> 'tg')::boolean, tg), active = true where id = v_type;
      end if;
    end if;
    insert into public.job_templates(key, row_no, title, rule, raw, type_id, active, updated_at)
    values (r ->> 'key', coalesce((r ->> 'row')::int, 0), left(r ->> 'title', 200), coalesce(r -> 'rule', '{}'::jsonb), coalesce(r -> 'raw', '{}'::jsonb), v_type, true, now())
    on conflict (key) do update set row_no = excluded.row_no, title = excluded.title, rule = excluded.rule, raw = excluded.raw, type_id = excluded.type_id, active = true, updated_at = now();
    n := n + 1;
  end loop;
  update public.job_templates set active = false, updated_at = now()
   where active and key not in (select x ->> 'key' from jsonb_array_elements(p_rows) x);
  get diagnostics v_off = row_count;
  insert into public.settings(key, value, updated_by) values ('RT_LAST', jsonb_build_object('at', now(), 'by', p_actor, 'n', n, 'off', v_off), p_actor)
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('status', 'success', 'n', n, 'off', v_off);
end $$;
revoke execute on function public._rt_save_templates(jsonb, text) from public, anon, authenticated;
grant execute on function public._rt_save_templates(jsonb, text) to service_role;

insert into public.settings(key, value, updated_by) values
  ('JOB_SCORE', '{"daily": 1, "weekly": 3, "monthly": 5, "adhoc": 2, "late": 0.5, "miss": 0}'::jsonb, 'chu-quan')
on conflict (key) do nothing;