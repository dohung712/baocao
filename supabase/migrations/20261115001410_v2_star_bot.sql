-- 01/12/2026 D48 ⭐ Bot sao + thưởng nóng mới (chủ quản):
--  1. Gợi ý thưởng chọn nhanh (HOT_PICKS) dựng từ lịch sử bán thêm / thưởng nóng tháng 11 (đã quy về trần 1000⭐) → NV bấm chọn trong ô 🎁 Bán thêm
--  2. Xoá sao cũ: tổng sao mọi người về 0 (giữ sao báo cáo từ 01/12), rồi cộng thưởng hạng tháng 11 (bảng chốt cuối tháng chủ quản gửi)
--     (bản chốt 17/11 là giữa tháng → thay bằng bảng cuối tháng; từ nay chỉ chốt thưởng hạng khi tháng đã hết)
--  3. Thưởng nóng / bán thêm tối đa HOT_MAX = 1000⭐ (trigger chặn ở DB cho mọi đường ghi)
--  4. Bot sao (Edge Function notify, _shared/starbot.ts): sao NV kiếm / bị trừ trong ngày + gợi ý phân bổ sao cho môn thi đua quan trọng;
--     môn target thấp NV bán trong 1 ngày ≥ 30% target tháng siêu thị → tạo đề xuất thưởng nóng (30%→600 · 40%→800 · ≥50%→1000) + báo QL ngay
--     Luật "> x lần target ngày" (hot_staff_pct ~ X8) TẠM DỪNG (HOT_DAY_RULE = false).

insert into public.settings(key, value) values
  ('HOT_MAX', '1000'::jsonb),
  ('HOT_TIERS', '[[30,600],[40,800],[50,1000]]'::jsonb),
  ('HOT_DAY_RULE', 'false'::jsonb),
  ('STARBOT_ON', 'true'::jsonb),
  ('STARBOT_HM', '"22:30"'::jsonb),
  ('HOT_PICKS', '[
    {"t":"iPhone / Apple ≥ 40 triệu hoặc iPhone + Home","s":1000},
    {"t":"iPhone Pro Max + phụ kiện / FE","s":800},
    {"t":"Đồng hồ thông minh cao cấp (Garmin, Apple Watch)","s":700},
    {"t":"Gia dụng lớn (tủ lạnh, máy giặt) / góp Home Credit","s":600},
    {"t":"Làm hồ sơ vay / trả góp","s":600},
    {"t":"Phụ kiện Apple (Pencil, AirPods)","s":300},
    {"t":"Điện thoại Android (Xiaomi, Samsung…)","s":300},
    {"t":"Camera / đồng hồ phổ thông / cáp sạc","s":200}
  ]'::jsonb)
on conflict (key) do nothing;
update public.settings set value = value || '{"hot_stars":1000,"hot_staff_pct":0}'::jsonb where key = 'STAR_POINTS';

-- 3. Trần 1000⭐
create or replace function public._hot_cap() returns trigger language plpgsql set search_path = '' as $$
declare v_max int := coalesce((select (value #>> '{}')::int from public.settings where key = 'HOT_MAX'), 1000);
begin
  if v_max > 0 and new.stars > v_max then new.stars := v_max; end if;
  return new;
end $$;
drop trigger if exists hot_cap on public.extra_proposals;
create trigger hot_cap before insert or update of stars on public.extra_proposals for each row execute function public._hot_cap();
drop trigger if exists hot_cap on public.hot_bonuses;
create trigger hot_cap before insert or update of stars on public.hot_bonuses for each row execute function public._hot_cap();
update public.extra_proposals set stars = stars where status = 'Chờ duyệt' and stars > 1000;
update public.hot_bonuses set stars = stars where status = 'Chờ duyệt' and stars > 1000;

-- 4. Thưởng nóng theo bậc % target tháng siêu thị; bot quét cả báo cáo nộp / sửa ngoài app
alter table public.hot_bonuses add column if not exists notified_at timestamptz;
update public.hot_bonuses set notified_at = now() where notified_at is null;

create or replace function public._hot_check(p_staff text, p_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; tiers jsonb; v_day boolean; v_tp numeric; v_max int; r record; v_reason text; v_stars int; v_pct numeric; t jsonb; v_new jsonb := '[]'::jsonb; v_id bigint;
begin
  select value into cfg from public.settings where key = 'STAR_POINTS';
  cfg := coalesce(cfg, '{}'::jsonb);
  tiers := coalesce((select value from public.settings where key = 'HOT_TIERS'), '[[30,600],[40,800],[50,1000]]'::jsonb);
  v_day := coalesce((select (value #>> '{}')::boolean from public.settings where key = 'HOT_DAY_RULE'), false);
  v_tp := coalesce((cfg ->> 'hot_staff_pct')::numeric, 0);
  v_max := coalesce((select (value #>> '{}')::int from public.settings where key = 'HOT_MAX'), 1000);
  for r in
    select dr.item_name, dr.actual, i.target day_target, i.store_target
    from public.daily_results dr
    join public._staff_items(p_staff, p_date) i on i.name = dr.item_name
    where dr.staff_id = p_staff and dr.report_date = p_date and dr.status in ('Về số', 'Chưa về') and i.low_target and dr.actual > 0
  loop
    v_reason := null; v_stars := 0;
    if coalesce(r.store_target, 0) > 0 then
      v_pct := 100 * r.actual / r.store_target;
      for t in select * from jsonb_array_elements(tiers) loop
        if v_pct >= (t ->> 0)::numeric then v_stars := greatest(v_stars, (t ->> 1)::int); end if;
      end loop;
      if v_stars > 0 then v_reason := format('Bán %s = %s%% target tháng siêu thị (%s) trong 1 ngày', trim_scale(r.actual), round(v_pct), trim_scale(r.store_target)); end if;
    end if;
    if v_reason is null and v_day and v_tp > 0 and coalesce(r.day_target, 0) > 0 and r.actual > r.day_target * v_tp / 100 then
      v_reason := format('Bán %s = %s%% target ngày (%s)', trim_scale(r.actual), round(100 * r.actual / r.day_target), trim_scale(r.day_target));
      v_stars := coalesce((cfg ->> 'hot_stars')::int, v_max);
    end if;
    continue when v_reason is null;
    v_stars := least(v_stars, v_max);
    insert into public.hot_bonuses(staff_id, report_date, item_name, actual, day_target, store_target, reason, stars)
    values (p_staff, p_date, r.item_name, r.actual, r.day_target, r.store_target, v_reason, v_stars)
    on conflict (staff_id, report_date, item_name) do nothing returning id into v_id;
    if v_id is not null then
      v_new := v_new || jsonb_build_object('id', v_id, 'item', r.item_name, 'actual', r.actual, 'reason', v_reason, 'stars', v_stars);
      v_id := null;
    end if;
  end loop;
  return v_new;
end $$;

create or replace function public.check_hot_bonus(p_staff text, p_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._member_for_staff(p_staff);
  return jsonb_build_object('status', 'success', 'hot', public._hot_check(p_staff, p_date));
end $$;

create or replace function public._hot_scan(p_date date)
returns int language plpgsql security definer set search_path = '' as $$
declare s text; n int := 0;
begin
  for s in select distinct staff_id from public.daily_results where report_date = p_date and actual > 0 loop
    n := n + jsonb_array_length(public._hot_check(s, p_date));
  end loop;
  return n;
end $$;
revoke execute on function public._hot_check(text, date), public._hot_scan(date), public._hot_cap() from public, anon, authenticated;
grant execute on function public._hot_check(text, date), public._hot_scan(date) to service_role;
revoke execute on function public.check_hot_bonus(text, date) from public, anon;
grant execute on function public.check_hot_bonus(text, date) to authenticated;

-- Thưởng hạng: chỉ chốt khi tháng đã hết (tránh chốt giữa tháng như 17/11)
create or replace function public.rank_reward_close(p_month date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.memberships; v_m date := date_trunc('month', p_month)::date; x record; n int := 0; t int := 0;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được chốt thưởng hạng.'; end if;
  if v_m > public.vn_today() then raise exception 'Tháng này chưa bắt đầu.'; end if;
  if (v_m + interval '1 month')::date > public.vn_today() then raise exception 'Tháng chưa kết thúc — chỉ chốt thưởng hạng từ ngày 1 tháng sau (xem đề xuất thì được).'; end if;
  for x in select * from public.rank_reward_preview(v_m) p where p.stars > 0 and not p.closed loop
    insert into public.rank_rewards(month, staff_id, dept, rank, score, stars, closed_by) values (v_m, x.staff_id, x.dept, x.rank, x.total, x.stars, m.email)
    on conflict (month, staff_id) do nothing;
    continue when not found;
    insert into public.star_adjustments(staff_id, delta, kind, reason, created_by)
      values (x.staff_id, x.stars, 'adjust', format('Thưởng hạng %s tháng %s (%s)', x.rank, to_char(v_m, 'MM/YYYY'), x.dept), m.email);
    insert into public.score_log(actor, staff_id, kind, action, detail, reason)
      values (m.email, x.staff_id, 'star', 'rank_reward', jsonb_build_object('delta', x.stars, 'rank', x.rank, 'month', v_m), format('Thưởng hạng %s tháng %s', x.rank, to_char(v_m, 'MM/YYYY')));
    n := n + 1; t := t + x.stars;
  end loop;
  return jsonb_build_object('status', 'success', 'count', n, 'message', case when n = 0 then 'Không có ai cần chốt (đã chốt rồi hoặc chưa có điểm).' else format('Đã cộng %s⭐ cho %s nhân viên', t, n) end);
end $$;
revoke execute on function public.rank_reward_close(date) from public, anon;
grant execute on function public.rank_reward_close(date) to authenticated;

-- 2. Xoá sao cũ → 0 (giữ sao từ báo cáo / điều chỉnh từ 01/12), cộng thưởng hạng tháng 11 chốt cuối tháng. Chạy 1 lần.
do $$
declare s record; v_old int; v_dec int; v_who text := 'tro-ly (chủ quản yêu cầu 01/12)';
begin
  if exists (select 1 from public.star_adjustments where reason like 'Reset kỳ mới tháng 12/2026%') then return; end if;
  for s in select id from public.staff loop
    v_dec := coalesce((select sum(star_change)::int from public.daily_results where staff_id = s.id and report_date >= '2026-12-01'), 0)
      + coalesce((select sum(delta)::int from public.star_adjustments where staff_id = s.id and created_at >= '2026-12-01T00:00:00+07'), 0)
      + coalesce((select sum(stars)::int from public.extra_proposals where staff_id = s.id and status = 'Đã duyệt' and report_date >= '2026-12-01'), 0)
      + coalesce((select sum(reward)::int from public.tiktok_submissions where staff_id = s.id and submit_date >= '2026-12-01'), 0);
    v_old := public.staff_total(s.id) - v_dec;
    continue when v_old is null or v_old = 0;
    insert into public.star_adjustments(staff_id, delta, kind, reason, created_by)
      values (s.id, -v_old, 'reset', format('Reset kỳ mới tháng 12/2026 — xoá sao cũ (%s → 0)', v_old), v_who);
    insert into public.score_log(actor, staff_id, kind, action, detail, reason)
      values (v_who, s.id, 'star', 'reset', jsonb_build_object('from', v_old, 'to', 0, 'keep_dec', v_dec), 'Reset kỳ mới tháng 12/2026');
  end loop;
  delete from public.rank_rewards where month = '2026-11-01';
  insert into public.rank_rewards(month, staff_id, dept, rank, score, stars, closed_by)
  select '2026-11-01', x.sid, x.dept, x.rk, x.sc, x.st, v_who from (values
    ('204201', 'TGDĐ', 1, 50.78, 4000), ('269167', 'TGDĐ', 2, 49.57, 3500), ('29649', 'TGDĐ', 3, 34.43, 3000), ('259623', 'TGDĐ', 4, 33.48, 2500),
    ('183180', 'Topzone', 1, 64.05, 4000), ('98486', 'Topzone', 2, 59.76, 3500), ('189769', 'Topzone', 3, 57.55, 3000), ('170266', 'Topzone', 4, 57.38, 2500), ('45500', 'Topzone', 5, 44.92, 2000)
  ) as x(sid, dept, rk, sc, st) where exists (select 1 from public.staff where id = x.sid);
  insert into public.star_adjustments(staff_id, delta, kind, reason, created_by)
    select staff_id, stars, 'adjust', format('Thưởng hạng %s tháng 11/2026 (%s) — chốt cuối tháng', rank, dept), v_who from public.rank_rewards where month = '2026-11-01';
  insert into public.score_log(actor, staff_id, kind, action, detail, reason)
    select v_who, staff_id, 'star', 'rank_reward', jsonb_build_object('delta', stars, 'rank', rank, 'month', month), format('Thưởng hạng %s tháng 11/2026 (chốt cuối tháng)', rank) from public.rank_rewards where month = '2026-11-01';
end $$;
