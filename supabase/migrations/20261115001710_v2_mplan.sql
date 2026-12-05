-- D81 🎯 Kế hoạch triển khai của quản lý: 1 bảng việc có hạn (1 lần / hằng ngày / theo thứ), thông tin quan trọng, 4 yếu tố báo cáo vùng.
-- Chỉ quản lý / chủ sở hữu xem, sửa và nhận thông báo. Nội dung là dữ liệu (nhập trong tool), không ghi trong mã nguồn.
create table if not exists public.mplan_item (
  id bigint generated always as identity primary key,
  kind text not null default 'task' check (kind in ('task', 'info')),
  grp text not null default 'vh',
  title text not null check (btrim(title) <> ''),
  detail text not null default '',
  pic text not null default '',
  store text not null default '',                 -- '' = cả 2 siêu thị
  repeat text not null default 'once' check (repeat in ('once', 'daily', 'weekly')),
  dows int[] not null default '{}',               -- weekly: 0 = CN … 6 = T7
  start_date date,
  due_date date,                                  -- once: ngày hạn · lặp: ngày kết thúc (trống = không hết)
  due_hm text not null default '17:00' check (due_hm ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  prio smallint not null default 2 check (prio between 1 and 3),
  remind boolean not null default true,
  status text not null default 'todo' check (status in ('todo', 'doing', 'blocked', 'done')),
  result text not null default '',
  link text not null default '',
  src text not null default '',
  sort int not null default 0,
  done_at timestamptz,
  done_by text,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'info' or repeat <> 'once' or due_date is not null)
);
create table if not exists public.mplan_done (       -- hoàn thành từng ngày của việc lặp lại
  item_id bigint not null references public.mplan_item(id) on delete cascade,
  d date not null,
  note text not null default '',
  by_email text,
  at timestamptz not null default now(),
  primary key (item_id, d)
);
create table if not exists public.mplan_vtb (        -- 4 yếu tố cơ bản báo cáo lên vùng, theo từng siêu thị
  store text not null,
  factor text not null check (factor in ('ngoai', 'trong', 'tainguyen', 'cohoi')),
  done boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (store, factor)
);
create table if not exists public.mplan_sent (       -- chống gửi trùng thông báo (chỉ máy chủ dùng)
  key text primary key,
  at timestamptz not null default now()
);
alter table public.mplan_item enable row level security;
alter table public.mplan_done enable row level security;
alter table public.mplan_vtb enable row level security;
alter table public.mplan_sent enable row level security;
drop policy if exists mplan_item_mgr on public.mplan_item;
create policy mplan_item_mgr on public.mplan_item for all to authenticated using (public.is_manager()) with check (public.is_manager());
drop policy if exists mplan_done_mgr on public.mplan_done;
create policy mplan_done_mgr on public.mplan_done for all to authenticated using (public.is_manager()) with check (public.is_manager());
drop policy if exists mplan_vtb_mgr on public.mplan_vtb;
create policy mplan_vtb_mgr on public.mplan_vtb for all to authenticated using (public.is_manager()) with check (public.is_manager());
revoke all on public.mplan_item, public.mplan_done, public.mplan_vtb, public.mplan_sent from anon, public, authenticated;
grant select, insert, update, delete on public.mplan_item, public.mplan_done, public.mplan_vtb to authenticated;
grant all on public.mplan_item, public.mplan_done, public.mplan_vtb, public.mplan_sent to service_role;
