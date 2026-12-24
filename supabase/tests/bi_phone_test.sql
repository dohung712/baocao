-- D152 mã gửi ảnh của iPhone: đúng mã, hết hạn mức, bị xoá, người tạo mất quyền, người dùng thường không đọc được
\set ON_ERROR_STOP 1
begin;
create or replace function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAIL: %', t; end if; end $$;
select set_config('app.claim_admin', '1', true) \g /dev/null
insert into public.memberships(email, role, stores, active) values ('bpq@x.vn', 'manager', '{Topzone}', true);
insert into public.bi_phones(email, label, key_hash) values ('bpq@x.vn', 'thử', repeat('a', 64));
do $$
declare r jsonb; h text := repeat('a', 64);
begin
  r := public.bi_phone_hit(h); perform pg_temp.ok(r ->> 'email' = 'bpq@x.vn' and (select n = 1 and d = public.vn_today() from public.bi_phones where key_hash = h), 'mã đúng ' || r::text);
  perform pg_temp.ok(public.bi_phone_hit(repeat('b', 64)) ->> 'err' = 'key', 'mã lạ');
  update public.bi_phones set n = 80 where key_hash = h; perform pg_temp.ok(public.bi_phone_hit(h) ->> 'err' = 'max', 'đủ 80 ảnh');
  update public.bi_phones set d = d - 1 where key_hash = h; r := public.bi_phone_hit(h); perform pg_temp.ok(r ? 'id' and (select n = 1 from public.bi_phones where key_hash = h), 'sang ngày đếm lại');
  update public.memberships set active = false where email = 'bpq@x.vn'; perform pg_temp.ok(public.bi_phone_hit(h) ->> 'err' = 'key', 'người tạo đã nghỉ');
  update public.memberships set active = true where email = 'bpq@x.vn'; update public.bi_phones set off_at = now() where key_hash = h; perform pg_temp.ok(public.bi_phone_hit(h) ->> 'err' = 'key', 'máy đã xoá');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.bi_phone_hit(text)', 'execute') and not has_function_privilege('anon', 'public.bi_phone_hit(text)', 'execute'), 'chỉ máy chủ gọi');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.bi_phones', 'select') and not has_table_privilege('anon', 'public.bi_phones', 'insert'), 'bảng kín');
end $$;
rollback;
