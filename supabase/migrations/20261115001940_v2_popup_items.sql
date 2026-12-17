-- D117 (17/12): 🏷️ In Popup giá — bảng giá chung để in popup.
-- Quản lý nạp file giá ERP (mẫu in 58) trên trang v2/inpopup.html → mỗi nhóm ngành (DT, LT, PK…) thay nguyên nhóm.
-- Mọi thành viên đang hoạt động đọc để quét mã / tick in; phần tick, số bản, sửa tay lưu riêng trên từng máy.
create table if not exists public.popup_items (
  id text primary key,                 -- mã popup: mã SP, hoặc 'g:<mã nhỏ nhất>' khi gộp các màu cùng giá
  grp text not null,                   -- nhóm file giá: DT, LT, TB, WB, PK… (nạp lại nhóm nào thì thay cả nhóm)
  item jsonb not null,                 -- {id, codes[], name, list, sale, promo[], specs[], inst, date, tag, src, colors[]}
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists popup_items_grp on public.popup_items (grp);
alter table public.popup_items enable row level security;
drop policy if exists popup_items_read on public.popup_items;
create policy popup_items_read on public.popup_items for select to authenticated using ((select public.is_member()));
revoke all on public.popup_items from public, anon, authenticated;
grant select on public.popup_items to authenticated;
grant all on public.popup_items to service_role;

-- Nạp 1 nhóm: xoá cả nhóm cũ rồi ghi danh sách mới (mã trùng ở nhóm khác thì chuyển sang nhóm này)
create or replace function public.popup_put(p_grp text, p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_manager() then raise exception 'Chỉ quản lý được nạp bảng giá chung.'; end if;
  p_grp := left(trim(coalesce(p_grp, '')), 60);
  if p_grp = '' or p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Thiếu nhóm giá hoặc danh sách sản phẩm.'; end if;
  if jsonb_array_length(p_items) > 5000 then raise exception 'Quá 5000 popup trong 1 nhóm.'; end if;
  delete from public.popup_items where grp = p_grp;
  insert into public.popup_items (id, grp, item, updated_at, updated_by)
  select distinct on (x ->> 'id') x ->> 'id', p_grp, x, now(), (select auth.jwt() ->> 'email')
    from jsonb_array_elements(p_items) x
   where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') <> ''
   order by x ->> 'id'
  on conflict (id) do update set grp = excluded.grp, item = excluded.item, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  get diagnostics n = row_count;
  return n;
end $$;

-- Xoá 1 nhóm khỏi giá chung
create or replace function public.popup_drop(p_grp text)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_manager() then raise exception 'Chỉ quản lý được xoá bảng giá chung.'; end if;
  delete from public.popup_items where grp = p_grp;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.popup_put(text, jsonb) from public, anon;
revoke execute on function public.popup_drop(text) from public, anon;
grant execute on function public.popup_put(text, jsonb) to authenticated;
grant execute on function public.popup_drop(text) to authenticated;
