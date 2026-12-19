-- D126 (19/12/2026) Cam kết hằng ngày của NV: tool đề xuất số theo mức min + 2–3 môn (Edge Function notify, _shared/dayplan.ts),
-- NV bấm nhận hoặc tăng (day_commit_save), số BI sáng hôm sau tự chấm. 1 dòng / NV / ngày.
create table if not exists public.day_commits (
  d date not null,
  staff_id text not null references public.staff(id) on delete cascade,
  -- số BI lúc đề xuất (triệu đồng)
  through date, target numeric, sold numeric, min_pct numeric, goal_pct numeric, fc numeric,
  rev_need numeric not null default 0,
  items jsonb not null default '[]'::jsonb,      -- [{n: môn, q: số cần hôm nay, sl: tính theo cái, p: % đang có, b: target môn, g: giu|keo|xa}]
  -- NV nhận
  rev numeric, pick jsonb, accepted_at timestamptz,
  -- BI chấm
  got_rev numeric, got_items jsonb, got_days int, verdict text check (verdict in ('dat', 'gan', 'chua')), graded_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (d, staff_id)
);
create index if not exists day_commits_staff on public.day_commits (staff_id, d desc);
alter table public.day_commits enable row level security;
revoke all on public.day_commits from public, anon, authenticated;
grant select on public.day_commits to authenticated;
grant all on public.day_commits to service_role;
drop policy if exists day_commits_read on public.day_commits;
create policy day_commits_read on public.day_commits for select to authenticated
  using ((select public.is_manager()) or staff_id = (select (public.app_member()).staff_id));

-- NV nhận cam kết hôm nay: chỉ bằng hoặc cao hơn số tool đề xuất; nhận rồi vẫn tăng thêm được, không giảm
create or replace function public.day_commit_save(p_rev numeric, p_items jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; c public.day_commits; v_rev numeric; v_items jsonb;
begin
  m := public._require_member();
  if m.staff_id is null then raise exception 'Tài khoản chưa gắn mã nhân viên.'; end if;
  select * into c from public.day_commits x where x.d = public.vn_today() and x.staff_id = m.staff_id for update;
  if c.staff_id is null then raise exception 'Hôm nay chưa có số đề xuất. Chờ tool đọc xong ảnh BI rồi mở lại.'; end if;
  v_rev := greatest(coalesce(p_rev, 0), c.rev_need, coalesce(c.rev, 0));
  if v_rev > greatest(c.rev_need, 10) * 20 then raise exception 'Số cam kết quá lớn, kiểm tra lại đơn vị (triệu đồng).'; end if;
  select coalesce(jsonb_agg(jsonb_set(t.e, '{q}', to_jsonb(least(greatest(coalesce(y.q, 0), (t.e ->> 'q')::numeric), (t.e ->> 'q')::numeric * 50))) order by t.o), '[]'::jsonb)
    into v_items
    from jsonb_array_elements(coalesce(c.pick, c.items)) with ordinality t(e, o)
    left join lateral (
      select (z ->> 'q')::numeric q from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) z
       where z ->> 'n' = t.e ->> 'n' and jsonb_typeof(z -> 'q') = 'number' limit 1) y on true;
  update public.day_commits x set rev = v_rev, pick = v_items, accepted_at = coalesce(x.accepted_at, now()), updated_at = now()
   where x.d = c.d and x.staff_id = c.staff_id;
  return jsonb_build_object('status', 'success', 'rev', v_rev, 'items', v_items,
    'message', case when c.accepted_at is null then 'Đã nhận cam kết hôm nay' else 'Đã tăng cam kết' end);
end $$;
revoke all on function public.day_commit_save(numeric, jsonb) from public, anon;
grant execute on function public.day_commit_save(numeric, jsonb) to authenticated;

-- Thông báo của NV gom thành 3 tin mỗi ca: tin không gấp chỉ nằm trong chuông 🔔, không đẩy lên điện thoại
alter table public.push_log add column if not exists held boolean not null default false;
