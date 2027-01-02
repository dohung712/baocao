-- D132: mốc thứ 2, chọn môn chỉ quản lý · sức bán: NV tự chỉnh, không dưới min, không sửa của bạn khác
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('email', e)::text, true) $$;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
create or replace function pg_temp.fails(q text, like_ text) returns void language plpgsql as $$ begin execute q; raise exception 'KHONG_LOI'; exception when others then if sqlerrm not like like_ then raise exception 'FAIL: % → %', q, sqlerrm; end if; end $$;
insert into public.staff(id, name, dept) values ('wk1', 'Wk Một', 'TGDĐ'), ('wk2', 'Wk Hai', 'TGDĐ'), ('wk4', 'Wk Bốn', 'Quản Lý');
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, staff_id, stores, active) values ('wk1@x.vn', 'employee', 'wk1', '{TGDĐ}', true), ('wk2@x.vn', 'employee', 'wk2', '{TGDĐ}', true), ('wkq@x.vn', 'owner', 'wk4', '{}', true);
insert into public.settings(key, value) values ('STAFF_MIN', jsonb_build_object(to_char(public.vn_today(), 'YYYY-MM'), '{"all": 110, "wk1": 120}'::jsonb)) on conflict (key) do update set value = excluded.value;
insert into public.bi_files(file_id, kind, channel, staff_id, month, data_through, status, data) values
  ('wkC', 'staff_card', 'TGD', 'wk1', to_char(public.vn_today(), 'YYYY-MM'), public.vn_today(), 'ok', '{"staff":{"revenue_qd":200,"revenue_target":600}}');
do $$
declare r jsonb; fl numeric := 600 * 1.2 / extract(day from (date_trunc('month', public.vn_today()) + interval '1 month - 1 day')); w date := public.vn_today() + 1;
begin
  perform pg_temp.as_user('wk1@x.vn');
  r := public.staff_power_save('wk1', fl + 5); perform pg_temp.ok((select power from public.staff_power where staff_id = 'wk1') = fl + 5, 'lưu sức bán');
  perform pg_temp.fails('select public.staff_power_save(''wk1'', 5)', '%Không thấp hơn mức min%');
  perform pg_temp.fails('select public.staff_power_save(''wk1'', 99999)', '%quá lớn%');
  perform pg_temp.fails('select public.staff_power_save(''wk2'', 50)', '%của mình%');
  perform pg_temp.fails(format('select public.week_pick_save(''TGD'', %L, ''["A"]'')', w), '%Chỉ quản lý%');
  perform pg_temp.as_user('wk2@x.vn');
  perform pg_temp.fails('select public.staff_power_save(''wk2'', 50)', '%Chưa có target%');
  perform pg_temp.as_user('wkq@x.vn');
  -- D177: chưa đặt mức min thì sàn = đích siêu thị của tháng
  update public.settings set value = '{}'::jsonb where key = 'STAFF_MIN';
  insert into public.settings(key, value) values ('STORE_GOAL', jsonb_build_object('pct', 130, 'rev', null, 'months', jsonb_build_object(to_char(public.vn_today(), 'YYYY-MM'), '{"pct": 105}'::jsonb))) on conflict (key) do update set value = excluded.value;
  fl := 600 * 1.05 / extract(day from (date_trunc('month', public.vn_today()) + interval '1 month - 1 day'));
  r := public.staff_power_save('wk1', fl); perform pg_temp.ok(abs((r ->> 'floor')::numeric - fl) < 0.01, 'sàn theo đích tháng');
  perform pg_temp.fails(format('select public.staff_power_save(''wk1'', %s)', fl - 1), '%Không thấp hơn mức min%');
  r := public.staff_power_save('wk1', null); perform pg_temp.ok((select power is null from public.staff_power where staff_id = 'wk1'), 'QL trả về tự động');
  r := public.week_pick_save('TGD', w, '["A","B",""]'); perform pg_temp.ok(r -> 'items' = '["A", "B"]'::jsonb, 'lưu môn ' || r::text);
  r := public.week_pick_save('TGD', w, '[]'); perform pg_temp.ok((select items = '[]'::jsonb from public.week_picks where branch = 'TGD' and week_end = w), 'về tool chọn');
  perform pg_temp.fails(format('select public.week_pick_save(''TGD'', %L, ''["A"]'')', w + 20), '%tuần mới%');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.staff_power_save(text,numeric)', 'execute') and not has_function_privilege('anon', 'public.week_pick_save(text,date,jsonb)', 'execute'), 'anon không gọi được');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.staff_power', 'insert'), 'chỉ ghi qua hàm');
end $$;
-- NV không thấy sức bán của bạn khác
select pg_temp.as_user('wk2@x.vn') \g /dev/null
set local role authenticated;
do $$ begin if (select count(*) from public.staff_power) <> 0 then raise exception 'FAIL: NV thấy số của bạn khác'; end if; end $$;
reset role;
rollback;