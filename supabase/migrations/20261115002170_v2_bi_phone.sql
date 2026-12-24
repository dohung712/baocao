-- D151 (24/12/2026, chủ quản) Gõ lưng iPhone gửi ảnh BI: mỗi máy 1 mã riêng. Mã chỉ gửi được ảnh, không đọc được số liệu.
--  Bảng chỉ lưu dấu vân tay (SHA-256) của mã; mã thật chỉ hiện 1 lần lúc tạo. Xoá máy = mã hết tác dụng ngay.
begin;
create table if not exists public.bi_phones (
  id bigint generated always as identity primary key, email text not null, label text not null default '' check (length(label) <= 40),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'), created_at timestamptz not null default now(), off_at timestamptz,
  last_at timestamptz, last_msg text, d date, n int not null default 0);   -- n = số ảnh đã gửi trong ngày d
alter table public.bi_phones enable row level security;
revoke all on public.bi_phones from public, anon, authenticated;
grant all on public.bi_phones to service_role;

-- Kiểm mã + đếm lượt. Trả {id, email} nếu được gửi, {err} nếu không. Người tạo mã nghỉ hoặc hết quyền quản lý thì mã cũng hết tác dụng.
create or replace function public.bi_phone_hit(p_hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.bi_phones; t date := public.vn_today();
begin
  select * into p from public.bi_phones where key_hash = p_hash and off_at is null for update;
  if p.id is null or not exists (select 1 from public.memberships m where m.email = p.email and m.active and m.role in ('owner', 'manager')) then return jsonb_build_object('err', 'key'); end if;
  if p.d = t and p.n >= 80 then return jsonb_build_object('err', 'max'); end if;
  update public.bi_phones set n = case when d = t then n + 1 else 1 end, d = t, last_at = now() where id = p.id;
  return jsonb_build_object('id', p.id, 'email', p.email);
end $$;
revoke execute on function public.bi_phone_hit(text) from public, anon, authenticated;
grant execute on function public.bi_phone_hit(text) to service_role;
commit;
