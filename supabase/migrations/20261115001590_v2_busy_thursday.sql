-- D65 (04/12, chủ quản): đăng ký bận / OFF phải xong trước 22:00 THỨ 5 hằng tuần, bắt đầu từ tuần sau (thứ 5 ngày 10/12 cho tuần 14–20/12).
--  Tuần trước mốc BUSY_THU_FROM vẫn giữ hạn thứ 6.
insert into public.settings(key, value) values ('BUSY_THU_FROM', '"2026-12-14"'::jsonb) on conflict (key) do update set value = excluded.value;

create or replace function public.busy_deadline(p_date date) returns timestamptz
language sql stable set search_path = '' as $$
  select ((date_trunc('week', p_date)::date - case when date_trunc('week', p_date)::date >= public.setting_text('BUSY_THU_FROM', '2026-12-14')::date then 4 else 3 end)
    + public.setting_text('BUSY_DEADLINE_HM', '22:00')::time) at time zone 'Asia/Ho_Chi_Minh';
$$;

-- "thứ 5" / "thứ 6" theo ngày hạn
create or replace function public._busy_thu(p timestamptz) returns text language sql stable set search_path = '' as $$
  select 'thứ ' || (extract(isodow from p at time zone 'Asia/Ho_Chi_Minh')::int + 1);
$$;

-- Sửa lời báo lỗi + mục "Việc cần làm" trong các hàm đang chạy (giữ nguyên phần còn lại)
do $do$
declare f record; def text; new text; a int; b int;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('busy_set', 'busy_register') loop
    def := pg_get_functiondef(f.oid);
    new := replace(def, '(hạn % thứ 6 %)', '(hạn % %)');
    new := replace(new, 'to_char(v_dl at time zone ''Asia/Ho_Chi_Minh'', ''DD/MM'');', 'public._busy_thu(v_dl) || '' '' || to_char(v_dl at time zone ''Asia/Ho_Chi_Minh'', ''DD/MM'');');
    if new = def or position('_busy_thu' in new) = 0 then raise exception 'không sửa được %', f.proname; end if;
    execute new;
  end loop;

  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'todo_list';
  a := position('-- Đăng ký bận / OFF tuần sau' in def);
  b := position('select case when type = ''OFF'' then ''OFF cả ngày''' in def);
  if a = 0 or b <= a then raise exception 'không tìm thấy đoạn lịch bận trong todo_list'; end if;
  new := left(def, a - 1) || $blk$-- Đăng ký bận / OFF tuần sau: nhắc ngày hạn và 1 ngày trước đó
  v_dl := public.busy_deadline(date_trunc('week', d)::date + 7);
  if d between (v_dl at time zone 'Asia/Ho_Chi_Minh')::date - 1 and (v_dl at time zone 'Asia/Ho_Chi_Minh')::date and now() < v_dl then
    select count(*) into v_n from public.busy where staff_id = p_staff and busy_date between date_trunc('week', d)::date + 7 and date_trunc('week', d)::date + 13;
    o := o || jsonb_build_object('k', 'busy', 'icon', '🗓️', 'lv', case when d = (v_dl at time zone 'Asia/Ho_Chi_Minh')::date then 'warn' else 'info' end,
      't', format('Đăng ký bận/OFF tuần sau trước %s %s %s', public.setting_text('BUSY_DEADLINE_HM', '22:00'), public._busy_thu(v_dl), to_char(v_dl at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')),
      'd', case when v_n > 0 then format('Đã đăng ký %s ngày', v_n) else 'Chưa đăng ký ngày nào — sau hạn phải nhờ quản lý' end, 'go', 'cv:busy');
  end if;
  $blk$ || substr(def, b);
  execute new;
end $do$;

revoke execute on function public._busy_thu(timestamptz) from public, anon;
grant execute on function public._busy_thu(timestamptz) to authenticated, service_role;
