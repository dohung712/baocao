-- 01/12/2026 Chủ quản: nút 💵 Quỹ nhập nhanh cho NV — NV nhập ghi thẳng vào sổ quỹ, chỉ được sửa / xoá khoản của mình trong 5 PHÚT (trước: 24 giờ);
-- QL / chủ quản sửa, xoá mọi lúc. Có nhật ký audit_log như cũ.
create or replace function public.fund_save(p_id bigint, p_kind text, p_title text, p_amount bigint, p_date date, p_category text, p_person text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.fund_tx; v_id bigint;
begin
  m := public._require_member();
  if p_kind not in ('thu', 'chi') then raise exception 'Chọn Thu hoặc Chi.'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'Nhập tên khoản thu/chi.'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Số tiền phải lớn hơn 0.'; end if;
  if p_date is null or p_date > public.vn_today() + 31 then raise exception 'Ngày không hợp lệ.'; end if;
  if p_id is null then
    insert into public.fund_tx(kind, title, amount, tx_date, category, person, note, created_by, updated_by)
    values (p_kind, btrim(p_title), p_amount, p_date, coalesce(p_category, ''), btrim(coalesce(p_person, '')), btrim(coalesce(p_note, '')), m.email, m.email)
    returning id into v_id;
    insert into public.audit_log(actor, action, target, details) values (m.email, 'FUND_ADD', v_id::text,
      jsonb_build_object('kind', p_kind, 'title', btrim(p_title), 'amount', p_amount, 'date', p_date));
    return jsonb_build_object('status', 'success', 'id', v_id, 'message', case when p_kind = 'thu' then '💰 Đã lưu khoản thu' else '💸 Đã lưu khoản chi' end);
  end if;
  select * into o from public.fund_tx where id = p_id for update;
  if o.id is null then raise exception 'Không tìm thấy khoản này.'; end if;
  if not (m.role in ('owner', 'manager') or (o.created_by = m.email and o.created_at > now() - interval '5 minutes')) then
    raise exception 'Chỉ quản lý được sửa (người nhập sửa được trong 5 phút).';
  end if;
  update public.fund_tx set kind = p_kind, title = btrim(p_title), amount = p_amount, tx_date = p_date, category = coalesce(p_category, ''),
    person = btrim(coalesce(p_person, '')), note = btrim(coalesce(p_note, '')), updated_by = m.email, updated_at = now() where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FUND_EDIT', p_id::text,
    jsonb_build_object('before', jsonb_build_object('kind', o.kind, 'title', o.title, 'amount', o.amount, 'date', o.tx_date, 'category', o.category, 'person', o.person),
                       'after', jsonb_build_object('kind', p_kind, 'title', btrim(p_title), 'amount', p_amount, 'date', p_date, 'category', p_category, 'person', p_person)));
  return jsonb_build_object('status', 'success', 'id', p_id, 'message', 'Đã cập nhật');
end $$;

create or replace function public.fund_delete(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; o public.fund_tx;
begin
  m := public._require_member();
  select * into o from public.fund_tx where id = p_id;
  if o.id is null then raise exception 'Không tìm thấy khoản này.'; end if;
  if not (m.role in ('owner', 'manager') or (o.created_by = m.email and o.created_at > now() - interval '5 minutes')) then
    raise exception 'Chỉ quản lý được xoá (người nhập xoá được trong 5 phút).';
  end if;
  delete from public.fund_tx where id = p_id;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FUND_DELETE', p_id::text,
    jsonb_build_object('kind', o.kind, 'title', o.title, 'amount', o.amount, 'date', o.tx_date, 'category', o.category, 'person', o.person, 'note', o.note));
  return jsonb_build_object('status', 'success', 'message', 'Đã xoá');
end $$;

-- Nhật ký quỹ cho mọi thành viên xem (audit_log chỉ chủ quản đọc được)
