-- D34 🚀 Sắp ca lên HRM bằng 1 nút (29/11/2026, chủ quản chốt): duyệt ca → bấm "🚀 Sắp ca lên HRM" trong tool → mở trang Phân ca ngày (HRM)
-- → bấm dấu trang "⚡ Nhập ca tool" (chạy trong trình duyệt đã đăng nhập HRM của QL) → tự chọn siêu thị, nhập 7 ngày (chỉ NV All In One), Cập nhật từng ngày,
-- kiểm tra lại, đánh dấu đã nhập HRM. Trang tuần "Quản lý phân ca" lấy dữ liệu từ Phân ca ngày.
-- Mã dùng 1 lần (12 giờ) gắn 1 bản xếp ca đã duyệt; Edge Function "hrm" đọc / báo xong bằng mã (không cần đăng nhập tool trên trang HRM).
create table if not exists public.hrm_tokens (
  token text primary key,
  plan_id bigint not null references public.shift_plans(id) on delete cascade,
  created_by text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours',
  used_at timestamptz,
  result jsonb
);
alter table public.hrm_tokens enable row level security;
revoke all on public.hrm_tokens from anon, authenticated;
alter table public.shift_plans add column if not exists hrm_result jsonb;

create or replace function public.hrm_token_create(p_plan bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; p public.shift_plans; v_tok text;
begin
  m := public._job_mgr();
  select * into p from public.shift_plans where id = p_plan;
  if p.id is null then raise exception 'Không tìm thấy bản xếp ca.'; end if;
  if p.status <> 'approved' then raise exception 'Bản xếp ca chưa duyệt — bấm ✅ Duyệt trước.'; end if;
  v_tok := replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  insert into public.hrm_tokens(token, plan_id, created_by) values (v_tok, p.id, m.email);
  return jsonb_build_object('status', 'success', 'token', v_tok, 'store', p.store, 'week', p.week);
end $$;

-- Edge Function (service role): lịch cần nhập theo mã — chỉ NV thuộc bộ phận được đếm (XEPCA_CFG.count_pos, mặc định All In One)
create or replace function public._hrm_plan(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.hrm_tokens; p public.shift_plans; v_pos jsonb; v_staff jsonb := '{}'::jsonb; r jsonb; d date; v_days jsonb := '[]'::jsonb;
begin
  select * into t from public.hrm_tokens where token = p_token;
  if t.token is null or t.expires_at < now() then raise exception 'Mã hết hạn hoặc không đúng — bấm lại 🚀 Sắp ca lên HRM trong tool.'; end if;
  select * into p from public.shift_plans where id = t.plan_id;
  if p.status <> 'approved' then raise exception 'Bản xếp ca đã bị sửa và chưa duyệt lại.'; end if;
  v_pos := coalesce((select value -> 'count_pos' from public.settings where key = 'XEPCA_CFG'), '["All In One"]'::jsonb);
  for d in select generate_series(p.week, p.week + 6, interval '1 day')::date loop v_days := v_days || to_jsonb(d); end loop;
  for r in select * from jsonb_array_elements(p.rows) loop
    if coalesce(r ->> 'pos', '') <> '' and not exists (select 1 from jsonb_array_elements_text(v_pos) k where lower(r ->> 'pos') like '%' || lower(k) || '%') then continue; end if;
    v_staff := v_staff || jsonb_build_object(r ->> 'id', jsonb_build_object('name', r ->> 'name',
      'days', (select coalesce(jsonb_object_agg(dd, coalesce(p.grid -> ((r ->> 'id') || '|' || dd), '[]'::jsonb)), '{}'::jsonb)
                 from jsonb_array_elements_text(v_days) dd)));
  end loop;
  return jsonb_build_object('store', p.store, 'week', p.week, 'days', v_days, 'staff', v_staff, 'plan_id', p.id);
end $$;

create or replace function public._hrm_done(p_token text, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.hrm_tokens;
begin
  select * into t from public.hrm_tokens where token = p_token;
  if t.token is null or t.expires_at < now() then raise exception 'Mã hết hạn.'; end if;
  update public.hrm_tokens set used_at = now(), result = p_result where token = p_token;
  if coalesce((p_result ->> 'ok')::boolean, false) then
    update public.shift_plans set hrm_by = t.created_by, hrm_at = now(), hrm_result = p_result where id = t.plan_id and status = 'approved';
  else
    update public.shift_plans set hrm_result = p_result where id = t.plan_id;
  end if;
  insert into public.audit_log(actor, action, target, details) values (t.created_by, 'HRM_FILL', t.plan_id::text, p_result);
  return jsonb_build_object('status', 'success');
end $$;

revoke execute on function public.hrm_token_create(bigint), public._hrm_plan(text), public._hrm_done(text, jsonb) from public, anon, authenticated;
grant execute on function public.hrm_token_create(bigint) to authenticated;
grant execute on function public._hrm_plan(text), public._hrm_done(text, jsonb) to service_role;
