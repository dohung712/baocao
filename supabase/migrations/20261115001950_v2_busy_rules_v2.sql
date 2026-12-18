-- D119 (18/12, chủ quản sửa rule ca):
--  · Đăng ký Bận phải chọn ít nhất 1 ca (không còn "bận cả ngày" chưa ghi ca); OFF = nghỉ cả ngày như cũ.
--  · Mỗi siêu thị (bộ phận NV: TGDĐ / Topzone) mỗi ngày tối đa BUSY_MAX_STORE (2) NV đăng ký bận + OFF — cả T2–CN.
--    Thay giới hạn cũ BUSY_MAX_WEEKDAY (3 người/ngày T2–T6, tính chung). QL đăng ký hộ không bị giới hạn.
--  · Hạn đăng ký bận / OFF tuần sau: 12:00 thứ 5 (BUSY_DEADLINE_HM).
--  · Rule xếp ca (XEPCA_CFG): hạn chế khối 1-2 và 3-6 (avoid), cho ca gãy (gap_ok), không tự xếp OFF khi NV không đăng ký (off_registered_only).
insert into public.settings(key, value) values ('BUSY_DEADLINE_HM', '"12:00"'::jsonb) on conflict (key) do update set value = excluded.value;
insert into public.settings(key, value) values ('BUSY_MAX_STORE', '2'::jsonb) on conflict (key) do nothing;
update public.settings set value = value || '{"avoid": ["1-2", "3-6"], "gap_ok": true, "off_registered_only": true, "no_short": true}'::jsonb where key = 'XEPCA_CFG';

create or replace function public.busy_set(p_staff text, p_date date, p_type text, p_shifts integer[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_n int; v_max int := public.setting_num('BUSY_MAX_STORE', 2)::int; v_dl timestamptz; v_old public.busy; v_sh int[]; v_dept text;
begin
  m := public._member_for_staff(p_staff);
  if p_type not in ('OFF', 'BAN', 'NONE') then raise exception 'Loại không hợp lệ.'; end if;
  if m.role = 'employee' then
    if p_date < public.vn_today() then raise exception 'Không sửa được ngày đã qua.'; end if;
    if public.setting_text('BUSY_LOCK_ENABLED', 'true') = 'true' then
      v_dl := public.busy_deadline(p_date);
      if now() > v_dl then
        raise exception 'Đã quá hạn đăng ký bận/OFF cho tuần % (hạn % %). Liên hệ quản lý để đăng ký hộ.',
          to_char(date_trunc('week', p_date), 'DD/MM'), public.setting_text('BUSY_DEADLINE_HM', '12:00'), public._busy_thu(v_dl) || ' ' || to_char(v_dl at time zone 'Asia/Ho_Chi_Minh', 'DD/MM');
      end if;
    end if;
  end if;
  select * into v_old from public.busy where staff_id = p_staff and busy_date = p_date;
  if p_type = 'NONE' then
    delete from public.busy where staff_id = p_staff and busy_date = p_date;
    return jsonb_build_object('status', 'success', 'message', 'Đã bỏ đăng ký ngày ' || to_char(p_date, 'DD/MM'));
  end if;
  v_sh := case when p_type = 'OFF' then '{}' else array(select distinct x from unnest(coalesce(p_shifts, '{}')) x where x between 1 and 6 order by x) end;
  if p_type = 'BAN' and cardinality(v_sh) = 0 then
    raise exception 'Chọn ca bận (Ca 1–6) rồi mới đăng ký được. Nghỉ cả ngày thì chọn OFF.';
  end if;
  if v_old.id is null and m.role = 'employee' then
    select dept into v_dept from public.staff where id = p_staff;
    select count(*) into v_n from public.busy b join public.staff s on s.id = b.staff_id
      where b.busy_date = p_date and not s.hidden and b.staff_id <> p_staff and coalesce(s.dept, '') = coalesce(v_dept, '');
    if v_n >= v_max then
      return jsonb_build_object('status', 'full', 'message', format('Ngày %s siêu thị %s đã đủ %s người đăng ký bận / OFF — liên hệ quản lý.', to_char(p_date, 'DD/MM'), coalesce(nullif(v_dept, ''), 'của bạn'), v_max));
    end if;
  end if;
  insert into public.busy(busy_date, staff_id, type, shifts, created_by) values (p_date, p_staff, p_type, v_sh, m.email)
  on conflict (busy_date, staff_id) do update set type = excluded.type, shifts = excluded.shifts, created_by = excluded.created_by;
  return jsonb_build_object('status', 'success', 'message',
    'Đã lưu ' || case when p_type = 'OFF' then 'OFF' else 'bận ca ' || array_to_string(v_sh, ', ') end || ' ngày ' || to_char(p_date, 'DD/MM'));
end $$;

-- Rule bằng chữ ở ⚙️ Rule xếp ca theo bản chủ quản sửa 18/12 (bỏ "không sắp ca 1 xong về rồi chiều lên làm")
update public.settings set value = value
  || jsonb_build_object('rule_items', '[
    {"t": "1. Ưu tiên sắp ca 123 / 456, hạn chế sắp 12 và 3456", "on": true},
    {"t": "2. Tuyệt đối không sắp 1 ngày đi làm 1 ca", "on": true},
    {"t": "3. Mỗi ngày đi làm ít nhất 3 tiếng, tối đa 14 tiếng", "on": true},
    {"t": "4. Được sắp ca gãy (sáng về, chiều lên lại) khi cần", "on": true},
    {"t": "5. NV không đăng ký OFF thì không sắp OFF (dư người vẫn để dư)", "on": true},
    {"t": "6. Tuyệt đối không sắp thiếu người", "on": true},
    {"t": "Số ngày làm sáng (trước 18h) của các NV gần bằng nhau", "on": true},
    {"t": "Ca gãy / đúp (4 ca khác 1-2-3-4): số ngày mỗi NV trong tuần chênh tối đa 1", "on": true},
    {"t": "Tổng giờ công tuần chia đều; NV làm ít ngày thì giờ trung bình mỗi ngày cao hơn", "on": true},
    {"t": "Ca sắp xong chưa đạt thì bấm sắp lại", "on": true}]'::jsonb)
  || jsonb_build_object('text_rules', E'1. Ưu tiên sắp ca 123 / 456, hạn chế sắp 12 và 3456\n2. Tuyệt đối không sắp 1 ngày đi làm 1 ca\n3. Mỗi ngày đi làm ít nhất 3 tiếng, tối đa 14 tiếng\n4. Được sắp ca gãy (sáng về, chiều lên lại) khi cần\n5. NV không đăng ký OFF thì không sắp OFF (dư người vẫn để dư)\n6. Tuyệt đối không sắp thiếu người\nSố ngày làm sáng (trước 18h) của các NV gần bằng nhau\nCa gãy / đúp (4 ca khác 1-2-3-4): số ngày mỗi NV trong tuần chênh tối đa 1\nTổng giờ công tuần chia đều; NV làm ít ngày thì giờ trung bình mỗi ngày cao hơn\nCa sắp xong chưa đạt thì bấm sắp lại')
  where key = 'XEPCA_CFG';
