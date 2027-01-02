-- D175: hộp tin chờ gửi LINE + các mục Telegram đã tắt
\set ON_ERROR_STOP on
begin;
do $$
declare a jsonb; b jsonb; v jsonb; n int; r record;
begin
  -- mục đã tắt / đổi giờ trong NOTIFY_ITEMS, chạy trên cài đặt trống vẫn đủ
  select value into v from public.settings where key = 'NOTIFY_ITEMS';
  if (select count(*) from jsonb_array_elements(v) e where e ->> 'on' = 'false' and e ->> 'id' in ('jobdue','cleanam','jobday','daily','weekly','score','jobweek','race','busydl','dayshot')) <> 10 then raise exception 'thiếu mục tắt: %', v; end if;
  if (select e ->> 'time' from jsonb_array_elements(v) e where e ->> 'id' = 'dayshot') <> '22:30' then raise exception 'giờ ảnh tổng kết'; end if;
  if (select e ->> 'dow' from jsonb_array_elements(v) e where e ->> 'id' = 'busydl') <> '3' then raise exception 'nhắc bận phải là thứ 4'; end if;
  if (select value ->> 'pics' from public.settings where key = 'LINE_ITEMS') <> 'true' then raise exception 'LINE_ITEMS'; end if;

  insert into public.line_outbox(kind, period, messages, push_at, expire_at) values
    ('day', 'a', '[{"type":"text","text":"1"}]', now() + interval '30 minutes', now() + interval '1 day'),
    ('week', 'a', '[{"type":"text","text":"2"}]', now() - interval '1 minute', now() + interval '1 day'),
    ('pics', 'a', '[{"type":"text","text":"3"}]', now() - interval '9 minutes', now() - interval '1 minute');
  begin
    insert into public.line_outbox(kind, period, messages, push_at, expire_at) values ('day', 'a', '[{}]', now(), now()); raise exception 'xếp trùng mà không chặn';
  exception when unique_violation then null; end;

  -- gửi bằng hạn mức: chỉ tin hết giờ chờ, không lấy tin đã quá hạn
  a := public.line_out_claim(true); if a ->> 'kind' <> 'week' then raise exception 'push lấy sai: %', a; end if;
  if public.line_out_claim(true) is not null then raise exception 'push lấy cả tin chưa hết giờ chờ'; end if;
  -- có người nhắn: lấy tin đang chờ; tin đang gửi dở thì không ai lấy lại
  b := public.line_out_claim(); if b ->> 'kind' <> 'day' then raise exception 'reply lấy sai: %', b; end if;
  if public.line_out_claim() is not null then raise exception 'lấy trùng tin đang gửi'; end if;
  -- gửi hỏng thì trả về hàng chờ, gửi được thì xong
  perform public.line_out_done((b ->> 'id')::bigint, false, null, 'LINE 400');
  perform public.line_out_done((a ->> 'id')::bigint, true, 'push');
  b := public.line_out_claim(); if b ->> 'kind' <> 'day' then raise exception 'hỏng thì phải lấy lại được'; end if;
  perform public.line_out_done((b ->> 'id')::bigint, true, 'reply');
  select * into r from public.line_outbox where kind = 'day'; if r.status <> 'sent' or r.via <> 'reply' or r.tries <> 2 or r.err is not null then raise exception 'trạng thái: %', r; end if;
  -- lượt trước chết giữa chừng: 3 phút sau lấy lại
  update public.line_outbox set status = 'sending', claimed_at = now() - interval '4 minutes' where kind = 'day';
  if public.line_out_claim() ->> 'kind' <> 'day' then raise exception 'không lấy lại tin treo'; end if;
  -- quá hạn: báo 1 lần rồi thôi; thử đủ 6 lần cũng bỏ
  v := public.line_out_expired(); if jsonb_array_length(v) <> 1 or v -> 0 ->> 'kind' <> 'pics' then raise exception 'quá hạn: %', v; end if;
  if jsonb_array_length(public.line_out_expired()) <> 0 then raise exception 'báo quá hạn 2 lần'; end if;
  update public.line_outbox set status = 'wait', tries = 6 where kind = 'day';
  if public.line_out_claim() is not null then raise exception 'quá 6 lần vẫn lấy'; end if;
  if public.line_out_expired() -> 0 ->> 'kind' <> 'day' then raise exception 'quá 6 lần phải bỏ'; end if;
  -- nhân viên và khách không đọc, không gọi được
  foreach v in array array['"anon"'::jsonb, '"authenticated"'::jsonb] loop
    if has_table_privilege(v #>> '{}', 'public.line_outbox', 'select') or has_function_privilege(v #>> '{}', 'public.line_out_claim(boolean)', 'execute') then raise exception '% đọc được hộp tin LINE', v; end if;
  end loop;
end $$;
rollback;
