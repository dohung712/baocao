-- D159 (25/12/2026, chủ quản chốt): ⭐ Sao tự động. Mỗi siêu thị chia môn thành 6 nhóm, agent đề xuất ngày 1 + thứ 2, 10:00 tự áp dụng.
--  • star_levels: mức sao của từng môn, có hiệu lực từ ngày d_from (sửa báo cáo cũ vẫn tính theo mức của ngày đó)
--  • star_plans: danh sách agent đề xuất, quản lý đổi được trước khi áp dụng; từ trial_from tới trước from chỉ gửi xem thử
--  • star_fines: phí đăng ký bận và phạt không báo cáo (mỗi người mỗi ngày 1 lần)
--  • Trước ngày STAR_AUTO.from mọi cách tính giữ nguyên như cũ.
begin;

create table if not exists public.star_levels (
  id bigint generated always as identity primary key,
  dept text not null, item text not null, d_from date not null,
  g text not null check (g in ('push', 'near', 'care', 'hard', 'keep', 'done')),
  bonus integer not null check (bonus >= 0), pen integer not null check (pen >= 0),
  by_email text, at timestamptz not null default now());
create index if not exists star_levels_i on public.star_levels(dept, item, d_from desc, id desc);
create table if not exists public.star_plans (
  id bigint generated always as identity primary key,
  dept text not null, d_from date not null,
  status text not null default 'open' check (status in ('open', 'on', 'trial')),
  rows jsonb not null default '[]'::jsonb, data_to date, stale boolean not null default false,
  created_at timestamptz not null default now(), done_at timestamptz, by_email text,
  unique (dept, d_from));
create table if not exists public.star_fines (
  staff_id text not null references public.staff(id) on update cascade on delete cascade,
  d date not null, kind text not null check (kind in ('busy', 'noreport')), amount integer not null default 0,
  at timestamptz not null default now(), primary key (staff_id, d, kind));
alter table public.star_levels enable row level security; alter table public.star_plans enable row level security; alter table public.star_fines enable row level security;
revoke all on public.star_levels, public.star_plans, public.star_fines from anon, authenticated;
grant select, insert, update, delete on public.star_levels, public.star_plans, public.star_fines to service_role;

insert into public.settings(key, value) values ('STAR_AUTO', '{"on": true, "trial_from": "2026-12-28", "from": "2027-01-01"}'::jsonb) on conflict (key) do nothing;

create or replace function public._star_cfg() returns jsonb
language sql stable security definer set search_path = '' as $$
  select '{"on": false, "trial_from": "2099-01-01", "from": "2099-01-01", "at": "10:00", "max_push": 3, "half": 50, "m15_from": 3, "m2_from": 5,
    "cap_item": 500, "cap_job": 300, "job_late": 50, "job_miss": 100, "no_report": 300, "no_report_hm": "12:00", "busy": 100, "x2_days": [5, 6, 7],
    "push": [500, 250], "near": [300, 100], "care": [200, 100], "hard": [200, 0], "keep": [100, 0], "done": [0, 0]}'::jsonb
    || coalesce((select value from public.settings where key = 'STAR_AUTO' and jsonb_typeof(value) = 'object'), '{}'::jsonb);
$$;
create or replace function public._star_on(p_d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((c ->> 'on')::boolean, false) and p_d >= (c ->> 'from')::date from public._star_cfg() c;
$$;
-- Mức sao của môn trong ngày p_d; môn chưa được xếp nhóm thì tính như Quan tâm. Luật mới chưa chạy → không có dòng nào.
create or replace function public._star_level(p_dept text, p_item text, p_d date) returns table(g text, bonus integer, pen integer)
language sql stable security definer set search_path = '' as $$
  select coalesce(l.g, 'care'), coalesce(l.bonus, (c -> 'care' ->> 0)::int), coalesce(l.pen, (c -> 'care' ->> 1)::int)
  from public._star_cfg() c left join lateral (select x.g, x.bonus, x.pen from public.star_levels x
    where x.dept = p_dept and x.item = p_item and x.d_from <= p_d
      and not (x.g = 'done' and x.d_from < date_trunc('month', p_d)::date)   -- 'đã về' của tháng trước không kéo sang tháng mới
    order by x.d_from desc, x.id desc limit 1) l on true
  where public._star_on(p_d);
$$;
create or replace function public._star_group(p_dept text, p_item text, p_d date) returns text
language sql stable security definer set search_path = '' as $$ select g from public._star_level(p_dept, p_item, p_d) $$;

-- ---------- Hàm cũ, thêm nhánh luật mới (trước ngày bắt đầu chạy y như cũ) ----------
CREATE OR REPLACE FUNCTION public._staff_items(p_staff text, p_date date DEFAULT NULL::date)
 RETURNS SETOF items
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select * from public.staff where id = p_staff),
  d as (select date_trunc('month', coalesce(p_date, public.vn_today()))::date m),
  mt as (select t.items from public.monthly_targets t, d where t.staff_id = p_staff and t.month = d.m
           and jsonb_typeof(t.items) = 'array' and jsonb_array_length(t.items) > 0),
  contest as (
    select btrim(e ->> 'name') name, (e ->> 'target')::numeric tgt, o
    from mt, jsonb_array_elements(mt.items) with ordinality x(e, o)
    where btrim(coalesce(e ->> 'name', '')) <> '' and (e ->> 'target')::numeric > 0
  ),
  from_contest as (
    select i.id, i.store, c.name, public._daily_target(c.tgt / public._work_days(p_staff, (select m from d))) target,
           coalesce(t.bonus_star, i.bonus_star) bonus_star, coalesce(t.penalty_star, i.penalty_star) penalty_star,
           i.is_x2, c.o::int sort, true active, i.created_at, i.is_x3, i.focus, i.low_target, i.store_target, i.store_pct, i.store_pct_at, c.o
    from contest c cross join s
    cross join lateral (select * from public.items i where i.name = c.name
                        order by (lower(i.store) = lower(s.dept)) desc, (i.store = 'Chung') desc, i.active desc, i.sort, i.id limit 1) i
    left join public.staff_targets t on t.staff_id = p_staff and t.item_name = c.name
    where i.active   -- môn bị bỏ tích "Bật" ở Môn & Sao thì không hiện trong báo cáo ngày
  ),
  cand as (
    select i.*,
      row_number() over (partition by i.name order by (lower(i.store) = lower(s.dept)) desc, (i.store = 'Chung') desc, i.sort, i.id) rn,
      min(case when i.active then i.sort::bigint * 1000000000 + i.id end) over (partition by i.name) ord
    from public.items i, s
    where not exists (select 1 from contest) and (
      case when cardinality(s.assigned_items) > 0 then i.name = any(s.assigned_items)
      else i.store = 'Chung' or lower(i.store) = lower(s.dept) end)
  )
  select z.id, z.store, z.name, z.target, coalesce(lv.bonus, z.bonus_star), coalesce(lv.pen, z.penalty_star), z.is_x2 and lv.bonus is null, z.sort, z.active, z.created_at, z.is_x3 and lv.bonus is null, z.focus, z.low_target, z.store_target, z.store_pct, z.store_pct_at from (
    select f.id, f.store, f.name, f.target, f.bonus_star, f.penalty_star, f.is_x2, f.sort, f.active, f.created_at, f.is_x3,
           f.focus, f.low_target, f.store_target, f.store_pct, f.store_pct_at, f.o::bigint k from from_contest f
    union all
    select c.id, c.store, c.name, coalesce(t.target, c.target), coalesce(t.bonus_star, c.bonus_star), coalesce(t.penalty_star, c.penalty_star),
           c.is_x2, c.sort, c.active, c.created_at, c.is_x3, c.focus, c.low_target, c.store_target, c.store_pct, c.store_pct_at, c.ord
    from cand c left join public.staff_targets t on t.staff_id = p_staff and t.item_name = c.name
    where c.rn = 1 and c.active   -- dòng được chọn (bộ phận trước, rồi Chung) đang tắt thì ẩn môn
  ) z cross join s left join lateral public._star_level(s.dept, z.name, coalesce(p_date, public.vn_today())) lv on true order by z.k
$function$;

CREATE OR REPLACE FUNCTION public._item_streak(p_staff text, p_item text, p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; n int := 0; v_reset date;
begin
  if public._star_on(p_date) then   -- D159: chỉ đếm trong tháng, từ ngày luật mới chạy; ngày được thưởng (kể cả nửa mức) hoặc bán từ nửa target thì đếm lại
    for r in select status, star_change, rate_pct from public.daily_results
             where staff_id = p_staff and item_name = p_item and report_date < p_date
               and report_date >= greatest(date_trunc('month', p_date)::date, (public._star_cfg() ->> 'from')::date)
             order by report_date desc, id desc loop
      exit when r.status = 'Về số' or r.star_change > 0 or coalesce(r.rate_pct, 0) >= (public._star_cfg() ->> 'half')::numeric;
      n := n + 1;
    end loop;
    return n;
  end if;
  if public.setting_text('AUTO_STREAK_ENABLED', 'ON') = 'OFF' then return 0; end if;
  select reset_date into v_reset from public.staff where id = p_staff;
  for r in select status, compensation from public.daily_results
           where staff_id = p_staff and item_name = p_item and report_date < p_date
             and (v_reset is null or report_date > v_reset)
           order by report_date desc, id desc loop
    exit when r.status = 'Về số';
    if r.status = 'Chưa về' and r.compensation <> 'TANG_CA' then n := n + 1; end if;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public._item_no_pen(p_staff text, p_item text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not public._star_on(public.vn_today()) and coalesce((
    select (r ->> 'noPen')::boolean
    from public.settings st0
    cross join lateral jsonb_array_elements(case when jsonb_typeof(st0.value) = 'array' then st0.value else '[]'::jsonb end) r
    where st0.key = 'ITEM_RULES'
      and (r ->> 'item' = '*' or r ->> 'item' = p_item)
      and (coalesce(jsonb_array_length(r -> 'staffIds'), 0) = 0 or (r -> 'staffIds') ? p_staff)
      and (coalesce(jsonb_array_length(r -> 'stores'), 0) = 0 or (r -> 'stores') ? (select dept from public.staff where id = p_staff))
    order by (case when coalesce(jsonb_array_length(r -> 'staffIds'), 0) > 0 then 100 else 0 end)
           + (case when coalesce(jsonb_array_length(r -> 'stores'), 0) > 0 then 10 else 0 end)
           + (case when r ->> 'item' <> '*' then 1 else 0 end) desc
    limit 1), false)
$function$;

CREATE OR REPLACE FUNCTION public._compute_report(p_staff text, p_date date, p_reports jsonb, p_extra_item text, p_extra_stars integer, p_actor text, p_at timestamp with time zone, p_dry boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  st public.staff;
  it public.items;
  v_items public.items[];
  inp jsonb := '{}'::jsonb;
  e jsonb; v_name text; v_comp text; v_actual numeric;
  rows jsonb := '[]'::jsonb; row jsonb;
  v_rate numeric; v_star int; v_status text;
  v_old int; v_pool numeric; v_total int;
  v_rules jsonb; v_rule jsonb;
  v_streak int; v_ot numeric; v_pen numeric; v_mult numeric; v_needed int;
  v_late record; v_count int; v_step int;
  v_extra text := btrim(coalesce(p_extra_item, ''));
  v_extra_stars int := greatest(0, least(100000, coalesce(p_extra_stars, 0)));
  v_prop record;
  i int;
  v_new boolean := public._star_on(p_date); v_cfg jsonb := public._star_cfg(); v_x2 int := 1; v_cap int; v_k int;
  v_tt_start date; v_tt_pen int; v_due date; v_tt public.tiktok_submissions;
begin
  select * into st from public.staff where id = p_staff;
  if st.id is null then raise exception 'Nhân viên không tồn tại.'; end if;
  if p_date is null or p_date > (p_at at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày báo cáo không hợp lệ.'; end if;
  v_items := array(select x from public._staff_items(p_staff, p_date) x);
  if coalesce(array_length(v_items, 1), 0) = 0 then raise exception 'Nhân viên chưa có môn thi đua.'; end if;
  -- Đọc & kiểm tra số liệu gửi lên
  for e in select * from jsonb_array_elements(coalesce(p_reports, '[]'::jsonb)) loop
    v_comp := coalesce(e ->> 'compensation', '');
    continue when v_comp in ('PHAT_TRE', 'TIKTOK_PHAT');
    v_name := e ->> 'itemName';
    if v_name is null or inp ? v_name or not exists (select 1 from unnest(v_items) x where x.name = v_name) then
      raise exception 'Môn thi đua không hợp lệ hoặc bị trùng: %', coalesce(v_name, '?');
    end if;
    begin v_actual := (e ->> 'actual')::numeric; exception when others then v_actual := null; end;
    if v_actual is null or v_actual < 0 then raise exception 'Thực đạt phải là số không âm (%).', v_name; end if;
    inp := inp || jsonb_build_object(v_name, jsonb_build_object('actual', v_actual, 'comp', v_comp));
  end loop;
  if (select count(*) from jsonb_object_keys(inp)) <> array_length(v_items, 1) then
    raise exception 'Cần nhập đầy đủ % môn được giao.', array_length(v_items, 1);
  end if;
  -- Bước 1: % đạt, sao thưởng
  foreach it in array v_items loop
    v_actual := (inp -> it.name ->> 'actual')::numeric;
    v_rate := v_actual / nullif(it.target, 0);
    if v_new then   -- D159: thưởng theo nhóm môn của ngày báo cáo; bán từ half% target ngày được nửa mức; T6 – CN x2
      v_x2 := case when (v_cfg -> 'x2_days') @> to_jsonb(extract(isodow from p_date)::int) then 2 else 1 end;
      v_star := case when v_rate >= 1 then it.bonus_star * v_x2 when v_rate * 100 >= (v_cfg ->> 'half')::numeric then round(it.bonus_star * v_x2 / 2.0) else 0 end;
      v_status := case when v_rate >= 1 then 'Về số' else 'Chưa về' end; v_comp := 'DUNG_SAO';
    elsif v_rate >= 1 then
      v_star := it.bonus_star * case when it.is_x3 and v_rate >= public.setting_num('TRIPLE_BONUS_RATE', 200) / 100 then 3
                                    when (it.is_x2 or it.is_x3) and v_rate >= public.setting_num('DOUBLE_BONUS_RATE', 150) / 100 then 2 else 1 end;
      v_status := 'Về số'; v_comp := 'DUNG_SAO';
    else
      v_star := 0; v_status := 'Chưa về';
      v_comp := case when inp -> it.name ->> 'comp' = 'TANG_CA' then 'TANG_CA' else 'DUNG_SAO' end;
    end if;
    rows := rows || (jsonb_build_object('itemName', it.name, 'target', it.target, 'actual', v_actual,
      'rate', round(coalesce(v_rate, 0) * 100), 'starChange', v_star, 'status', v_status,
      'compensation', v_comp, 'streak', 0, 'needed', 0, 'isX2', it.is_x2, 'isX3', it.is_x3)
      || case when v_new then jsonb_build_object('auto', true, 'x2', v_x2 = 2, 'g', public._star_group(st.dept, it.name, p_date)) else '{}'::jsonb end);
  end loop;
  -- Bước 2: chuỗi, tăng ca, trừ sao theo quỹ
  select coalesce(sum(star_change), 0) into v_old from public.daily_results
   where staff_id = p_staff and report_date = p_date;
  v_total := coalesce(public.staff_total(p_staff), 0);
  v_pool := v_total - v_old + (select coalesce(sum(greatest(0, (r ->> 'starChange')::int)), 0) from jsonb_array_elements(rows) r);
  select coalesce(value, '[]'::jsonb) into v_rules from public.settings where key = 'ITEM_RULES';
  if v_rules is null or jsonb_typeof(v_rules) <> 'array' then v_rules := '[]'::jsonb; end if;
  if v_new then
    -- D159: ngày trống đầu không trừ; có bán nhưng dưới half% trừ nửa mức; trống lâu x1,5 rồi x2; trần mỗi ngày; không trừ xuống dưới 0 sao
    for i in 0 .. jsonb_array_length(rows) - 1 loop
      row := rows -> i; it := v_items[i + 1];
      v_streak := public._item_streak(p_staff, it.name, p_date);
      v_needed := 0;
      if row ->> 'status' <> 'Về số' and (row ->> 'starChange')::int = 0 and (row ->> 'actual')::numeric * 100 < (v_cfg ->> 'half')::numeric * it.target and v_streak >= 1 then
        v_needed := round(it.penalty_star * case when v_streak >= (v_cfg ->> 'm2_from')::int then 2 when v_streak >= (v_cfg ->> 'm15_from')::int then 1.5 else 1 end
                          * case when (row ->> 'actual')::numeric > 0 then 0.5 else 1 end);
      end if;
      rows := jsonb_set(rows, array[i::text], row || jsonb_build_object('streak', v_streak, 'needed', v_needed,
        'compensation', case when row ->> 'status' <> 'Về số' and (row ->> 'starChange')::int = 0 then 'GHI_NHAN' else 'DUNG_SAO' end));
    end loop;
    v_cap := least((v_cfg ->> 'cap_item')::int, greatest(0, v_pool))::int;
    for i, v_needed in select (o - 1)::int, (r ->> 'needed')::int from jsonb_array_elements(rows) with ordinality x(r, o) where (r ->> 'needed')::int > 0 order by 2 desc, 1 loop
      v_k := least(v_needed, v_cap); v_cap := v_cap - v_k; v_pool := v_pool - v_k;
      if v_k > 0 then rows := jsonb_set(rows, array[i::text], (rows -> i) || jsonb_build_object('starChange', -v_k, 'compensation', 'DUNG_SAO')); end if;
    end loop;
  end if;
  for i in 0 .. case when v_new then -1 else jsonb_array_length(rows) - 1 end loop
    row := rows -> i;
    continue when row ->> 'status' = 'Về số';
    it := v_items[i + 1];
    v_streak := public._item_streak(p_staff, it.name, p_date);
    select r into v_rule from jsonb_array_elements(v_rules) r
     where (r ->> 'item' = '*' or r ->> 'item' = it.name)
       and (coalesce(jsonb_array_length(r -> 'staffIds'), 0) = 0 or (r -> 'staffIds') ? p_staff)
       and (coalesce(jsonb_array_length(r -> 'stores'), 0) = 0 or (r -> 'stores') ? st.dept)
     order by (case when coalesce(jsonb_array_length(r -> 'staffIds'), 0) > 0 then 100 else 0 end)
            + (case when coalesce(jsonb_array_length(r -> 'stores'), 0) > 0 then 10 else 0 end)
            + (case when r ->> 'item' <> '*' then 1 else 0 end) desc
     limit 1;
    v_ot := case when nullif(v_rule ->> 'ot', '') is not null then (v_rule ->> 'ot')::numeric else public.setting_num('STREAK_OVERTIME', 3) end;
    v_pen := case when coalesce((v_rule ->> 'noPen')::boolean, false) then 1e9
                  when nullif(v_rule ->> 'pen', '') is not null then (v_rule ->> 'pen')::numeric
                  else public.setting_num('STREAK_PENALTY_STAR', 5) end;
    v_mult := public.setting_num('PEN_M1', 1);
    if v_streak >= public.setting_num('PEN_T4_MIN', 8) then v_mult := public.setting_num('PEN_M4', 5);
    elsif v_streak >= public.setting_num('PEN_T3_MIN', 6) then v_mult := public.setting_num('PEN_M3', 2);
    elsif v_streak >= public.setting_num('PEN_T2_MIN', 4) then v_mult := public.setting_num('PEN_M2', 1.5); end if;
    v_needed := round(it.penalty_star * v_mult);
    v_comp := row ->> 'compensation'; v_star := 0;
    if v_streak < v_ot and v_streak < v_pen then v_comp := 'GHI_NHAN';
    elsif v_streak < v_pen then v_comp := 'TANG_CA';
    else
      if v_streak < v_ot then v_comp := 'DUNG_SAO'; end if;
      if v_comp = 'DUNG_SAO' then
        if v_pool >= v_needed then v_star := -v_needed; v_pool := v_pool - v_needed; else v_comp := 'TANG_CA'; end if;
      end if;
    end if;
    rows := jsonb_set(rows, array[i::text], row || jsonb_build_object('compensation', v_comp, 'starChange', v_star, 'streak', v_streak, 'needed', v_needed));
  end loop;
  -- Bước 3: kỷ luật nộp trễ
  select * into v_late from public.daily_results
   where staff_id = p_staff and report_date = p_date and compensation = 'PHAT_TRE' order by id limit 1;
  if v_late.id is not null then
    rows := rows || jsonb_build_object('itemName', v_late.item_name, 'actual', v_late.actual, 'rate', null,
      'starChange', case when v_new then greatest(v_late.star_change, -greatest(0, v_pool)::int) else v_late.star_change end, 'status', v_late.status, 'compensation', 'PHAT_TRE', 'streak', 0);
  elsif public.is_after_cutoff(p_date, p_at) and not (v_new and exists (select 1 from public.star_fines f where f.staff_id = p_staff and f.d = p_date and f.kind = 'noreport')) then
    v_step := public.setting_num('LATE_STEP', 100)::int;
    select 1 + count(*) into v_count from public.daily_results
     where staff_id = p_staff and report_date <> p_date and compensation = 'PHAT_TRE'
       and date_trunc('month', report_date) = date_trunc('month', p_date::timestamp);
    rows := rows || jsonb_build_object('itemName', '[Kỷ Luật] Báo cáo sau ' || replace(public.setting_text('CUTOFF_TIME', '22:20'), ':', 'h') || ' (Lần ' || v_count || ')',
      'actual', 1, 'rate', null, 'starChange', case when v_new then -least(v_step * v_count, greatest(0, v_pool))::int else -v_step * v_count end, 'status', 'Nộp trễ', 'compensation', 'PHAT_TRE', 'streak', 0);
  end if;
  -- Bước 4: phạt TikTok trễ hạn — mỗi kỳ (Thứ 3/Thứ 6) chưa nộp bị trừ trên báo cáo của từng ngày cho tới khi nộp
  v_tt_start := nullif(public.setting_text('TIKTOK_START_DATE', ''), '')::date;
  if v_tt_start is not null then
    v_tt_pen := public.setting_num('TIKTOK_PENALTY', 300)::int;
    for v_due in select d from public.tiktok_due_dates(v_tt_start, p_date - 1) d loop
      select * into v_tt from public.tiktok_submissions where staff_id = p_staff and due = v_due;
      continue when v_tt.id is not null and v_tt.status = 'MIỄN';
      if v_tt.id is null or v_tt.submit_date >= p_date then
        rows := rows || jsonb_build_object('itemName', '[Kỷ Luật] TikTok trễ hạn ' || case extract(dow from v_due) when 2 then 'Thứ 3' else 'Thứ 6' end || ' ' || to_char(v_due, 'DD/MM'),
          'actual', 0, 'rate', null, 'starChange', -v_tt_pen, 'status', 'Phạt TikTok', 'compensation', 'TIKTOK_PHAT', 'streak', 0);
      end if;
    end loop;
  end if;
  if p_dry then
    return jsonb_build_object('status', 'preview', 'rows', rows, 'total_before', v_total,
      'day_change', (select coalesce(sum((r ->> 'starChange')::int), 0) from jsonb_array_elements(rows) r),
      'old_day_change', v_old);
  end if;
  -- Ghi: thay toàn bộ báo cáo của ngày (giữ dòng phạt TikTok)
  delete from public.daily_results where staff_id = p_staff and report_date = p_date;
  insert into public.daily_results(report_date, staff_id, staff_name, item_name, actual, rate_pct, star_change, status, compensation, submitted_by, submitted_at)
  select p_date, p_staff, st.name, r ->> 'itemName', coalesce((r ->> 'actual')::numeric, 0), (r ->> 'rate')::numeric,
         coalesce((r ->> 'starChange')::int, 0), r ->> 'status', r ->> 'compensation', p_actor, p_at
  from jsonb_array_elements(rows) r;
  -- Đề xuất bán thêm (giữ nguyên nếu đã được duyệt / từ chối)
  select * into v_prop from public.extra_proposals where staff_id = p_staff and report_date = p_date order by id limit 1;
  if v_prop.id is not null then
    if v_prop.status = 'Chờ duyệt' then
      if v_extra = '' then delete from public.extra_proposals where id = v_prop.id;
      else update public.extra_proposals set content = v_extra, stars = v_extra_stars, staff_name = st.name where id = v_prop.id; end if;
    end if;
  elsif v_extra <> '' then
    insert into public.extra_proposals(report_date, staff_id, staff_name, content, stars) values (p_date, p_staff, st.name, v_extra, v_extra_stars);
  end if;
  insert into public.audit_log(actor, action, target, details) values (p_actor, 'SUBMIT_DAILY', p_staff, jsonb_build_object('date', p_date));
  return jsonb_build_object('status', 'success', 'rows', rows, 'total_star', public.staff_total(p_staff),
    'day_change', (select coalesce(sum((r ->> 'starChange')::int), 0) from jsonb_array_elements(rows) r));
end $function$;

CREATE OR REPLACE FUNCTION public.job_tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.jobs; n int := 0; h numeric := public.setting_num('JOB_MISS_HOURS', 24); v_pen int;
begin
  for r in select * from public.jobs j where j.status = 'todo' and not j.excused
             and (j.due_at + (h::float8) * interval '1 hour' < now() or (j.lock_at is not null and j.lock_at < now()))
             and not (j.src is null and exists (select 1 from public.commitments c where j.id = any(c.job_ids) and c.status in ('pending', 'committed', 'none') and c.achieved_at is null))
             for update skip locked loop
    v_pen := r.pen_miss;
    -- D123: thẻ gộp có khoá nộp (🧽 Vệ sinh cuối ngày) — tới giờ khoá không ai nộp → mọi người trong ca bị trừ như trễ (tăng dần theo lần trong tháng), 1 lần / thẻ / ngày
    if r.combo is not null and (r.lock_at is not null or public._star_on((r.due_at at time zone 'Asia/Ho_Chi_Minh')::date)) and coalesce((r.combo ->> 'pen')::int, 0) > 0 and not exists (
         select 1 from public.jobs x where x.staff_id = r.staff_id and x.combo ->> 'k' = r.combo ->> 'k' and x.penalty > 0
            and (x.due_at at time zone 'Asia/Ho_Chi_Minh')::date = (r.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then
      v_pen := public._combo_pen(r, (r.due_at at time zone 'Asia/Ho_Chi_Minh')::date);
      if public._star_on((r.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then v_pen := greatest(v_pen, (public._star_cfg() ->> 'job_miss')::int); end if;
    end if;
    if v_pen > 0 then
      perform public._job_star(r.staff_id, -v_pen, format('Bỏ lỡ việc: %s (hạn %s)', r.title, to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')), r.id, 'he-thong');
    end if;
    update public.jobs set status = 'missed', penalty = v_pen, updated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('missed', n);
end $function$;

CREATE OR REPLACE FUNCTION public.busy_gate(p_staff text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_why jsonb;
begin
  perform public._member_for_staff(p_staff);
  select coalesce(jsonb_object_agg(w::text, why), '{}'::jsonb) into v_why from (
    select w::date w, public._busy_lock_why(p_staff, w::date) why from generate_series(date_trunc('week', public.vn_today())::date, date_trunc('week', public.vn_today())::date + 35, interval '7 days') w) x where why is not null;
  return public._busy_need(p_staff) || case when public._star_on(public.vn_today()) then jsonb_build_object('fee', (public._star_cfg() ->> 'busy')::int, 'star', public.staff_total(p_staff)) else '{}'::jsonb end || jsonb_build_object('locks', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(v_why) k), 'why', v_why);
end $function$;

-- ---------- Trừ sao: không xuống dưới 0, việc trễ / bỏ lỡ có trần mỗi ngày, hoàn đúng số đã trừ ----------
create or replace function public._job_star(p_staff text, p_delta integer, p_reason text, p_job bigint, p_actor text) returns void
language plpgsql security definer set search_path = '' as $$
declare v int := coalesce(p_delta, 0); v_used int;
begin
  if v = 0 then return; end if;
  if public._star_on(public.vn_today()) then
    if v < 0 then
      if p_job is not null then
        select coalesce(-sum((l.detail ->> 'delta')::int), 0) into v_used from public.score_log l
         where l.staff_id = p_staff and l.kind = 'star' and l.action = 'job' and nullif(l.detail ->> 'job', '') is not null and (l.detail ->> 'delta')::int < 0
           and (l.at at time zone 'Asia/Ho_Chi_Minh')::date = public.vn_today();
        v := -least(-v, greatest(0, (public._star_cfg() ->> 'cap_job')::int - v_used));
      end if;
      v := -least(-v, greatest(0, coalesce(public.staff_total(p_staff), 0)));
    elsif p_job is not null then   -- hoàn: không quá số thật sự đã trừ cho việc này
      select least(v, greatest(0, coalesce(-sum((l.detail ->> 'delta')::int), 0))) into v from public.score_log l
       where l.staff_id = p_staff and l.kind = 'star' and l.action = 'job' and l.detail ->> 'job' = p_job::text;
    end if;
    if v = 0 then return; end if;
  end if;
  insert into public.star_adjustments(staff_id, delta, kind, reason, created_by) values (p_staff, v, 'adjust', p_reason, p_actor);
  insert into public.score_log(actor, staff_id, kind, action, detail, reason)
  values (p_actor, p_staff, 'star', 'job', jsonb_build_object('delta', v, 'job', p_job), p_reason);
end $$;

-- Trừ tay cũng dừng ở 0 (đặt lại sao đầu tháng không đụng tới)
create or replace function public._star_floor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'adjust' and new.delta < 0 and public._star_on(public.vn_today()) then
    new.delta := -least(-new.delta, greatest(0, coalesce(public.staff_total(new.staff_id), 0)));
    if new.delta = 0 then return null; end if;
  end if;
  return new;
end $$;
drop trigger if exists star_adjustments_floor on public.star_adjustments;
create trigger star_adjustments_floor before insert on public.star_adjustments for each row execute function public._star_floor();

-- Việc chưa đặt mức trừ riêng thì dùng mức chung. Bỏ qua: quản lý, PG, việc nhắc lần 2 và việc agent tự sinh (src), việc chỉ để đọc.
-- Việc chung cả ca: người nộp trễ không bị trừ (họ làm giúp cả ca), không ai làm thì cả ca bị trừ mức bỏ lỡ. Thẻ gộp: 1 lần mỗi thẻ.
create or replace function public._job_star_pen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if new.staff_id is null or new.status <> 'todo' or coalesce(new.src, '') <> '' or coalesce(new.info, false)
     or not public._star_on((new.due_at at time zone 'Asia/Ho_Chi_Minh')::date) then return new; end if;
  if not exists (select 1 from public.staff s where s.id = new.staff_id and s.dept in ('TGDĐ', 'Topzone'))
     or exists (select 1 from public.memberships m where m.staff_id = new.staff_id and m.active and m.role in ('owner', 'manager')) then return new; end if;
  c := public._star_cfg();
  if new.combo is not null then
    if coalesce((new.combo ->> 'pen')::int, 0) = 0 then new.combo := new.combo || jsonb_build_object('pen', (c ->> 'job_late')::int); end if;
    return new;
  end if;
  if new.group_key is null and coalesce(new.pen_late, 0) = 0 then new.pen_late := (c ->> 'job_late')::int; end if;
  if coalesce(new.pen_miss, 0) = 0 then new.pen_miss := greatest((c ->> 'job_miss')::int, new.pen_late); end if;
  return new;
end $$;
drop trigger if exists jobs_star_pen on public.jobs;
create trigger jobs_star_pen before insert or update of pen_late, pen_miss, combo, due_at on public.jobs for each row execute function public._job_star_pen();

-- ---------- Đăng ký bận: mỗi ngày 1 lần phí (không trừ xuống dưới 0), 0 sao thì chưa đăng ký được; bỏ đăng ký hoặc bị từ chối thì hoàn đúng số đã trừ;
-- quản lý đăng ký hộ thì không thu. OFF không tính phí vì đã có bước BCNB + quản lý duyệt (đổi: STAR_AUTO.busy_off = true) ----------
create or replace function public._busy_fee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_staff text := coalesce(new.staff_id, old.staff_id); v_d date := coalesce(new.busy_date, old.busy_date); v_paid int; v_fee int; v_want boolean; v_off boolean := coalesce((public._star_cfg() ->> 'busy_off')::boolean, false);
begin
  if not public._star_on(public.vn_today()) or v_d < public.vn_today() then return null; end if;
  if not exists (select 1 from public.staff where id = v_staff) then return null; end if;
  v_want := tg_op <> 'DELETE' and (new.type = 'BAN' or v_off) and not (coalesce(new.need_ok, false) and new.off_ok is false)
    and exists (select 1 from public.memberships m where lower(m.email) = lower(new.created_by) and m.role = 'employee' and m.active);
  select amount into v_paid from public.star_fines where staff_id = v_staff and d = v_d and kind = 'busy';
  if v_want and v_paid is null then
    if tg_op = 'UPDATE' and old.created_by is not distinct from new.created_by and (old.type = 'BAN' or v_off) and not (coalesce(old.need_ok, false) and old.off_ok is false) then return null; end if;   -- đăng ký từ trước khi có luật
    v_fee := (public._star_cfg() ->> 'busy')::int;
    if v_fee <= 0 then return null; end if;
    if coalesce(public.staff_total(v_staff), 0) <= 0 then
      raise exception 'Bạn đang có 0 sao nên chưa đăng ký bận được. Có sao lại là mở ngay. Cần gấp thì nhờ quản lý mở riêng.';
    end if;
    v_fee := least(v_fee, public.staff_total(v_staff));
    insert into public.star_fines(staff_id, d, kind, amount) values (v_staff, v_d, 'busy', v_fee);
    perform public._job_star(v_staff, -v_fee, 'Đăng ký bận ngày ' || to_char(v_d, 'DD/MM'), null, 'tu-dong');
  elsif not v_want and v_paid is not null then
    delete from public.star_fines where staff_id = v_staff and d = v_d and kind = 'busy';
    perform public._job_star(v_staff, v_paid, 'Hoàn sao đăng ký bận ngày ' || to_char(v_d, 'DD/MM'), null, 'tu-dong');
  end if;
  return null;
end $$;
drop trigger if exists busy_fee on public.busy;
create trigger busy_fee after insert or update or delete on public.busy for each row execute function public._busy_fee();

-- ---------- Agent xếp nhóm ----------
create or replace function public._star_branch(p_dept text) returns text language sql immutable set search_path = '' as $$ select case p_dept when 'TGDĐ' then 'TGD' when 'Topzone' then 'AAR' end $$;

create or replace function public._star_make(p_dept text, p_d date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare c jsonb := public._star_cfg(); v_to date; v_new boolean; v_stale boolean; v_rows jsonb; v_id bigint; v_prev jsonb;
begin
  select id into v_id from public.star_plans where dept = p_dept and d_from = p_d;
  if v_id is not null then return v_id; end if;
  select max(data_through) into v_to from public.bi_files where kind = 'store_contest' and status = 'ok' and channel = public._star_branch(p_dept) and data_through < p_d;
  v_new := v_to is null or date_trunc('month', v_to) < date_trunc('month', p_d);   -- đầu tháng: chưa có số tháng mới, dựa vào kết quả tháng trước
  v_stale := v_to is null or v_to < p_d - 3;
  select rows into v_prev from public.star_plans where dept = p_dept and d_from < p_d order by d_from desc limit 1;
  with it as (select i.name, min(i.sort) sort from public.items i where i.active and i.store in (p_dept, 'Chung') group by 1),
  n as (select it.name, it.sort, k.rate_month pct, k.forecast fc,
          (select (r ->> 'pct')::numeric from jsonb_array_elements(coalesce(v_prev, '[]'::jsonb)) r where r ->> 'name' = it.name limit 1) pct0,
          (select r ->> 'g' from jsonb_array_elements(coalesce(v_prev, '[]'::jsonb)) r where r ->> 'name' = it.name limit 1) g0,
          (select l.g from public.star_levels l where l.dept = p_dept and l.item = it.name and l.d_from <= p_d and l.d_from >= date_trunc('month', p_d)::date order by l.d_from desc, l.id desc limit 1) gl,
          -- đầu tháng: môn trọng tâm quản lý đã chọn cho tháng mới (PUSH_FOCUS) được ưu tiên vào Chủ lực
          v_new and exists (select 1 from public.settings f, jsonb_array_elements_text(case when jsonb_typeof(f.value -> to_char(p_d, 'YYYY-MM') -> public._star_branch(p_dept)) = 'array' then f.value -> to_char(p_d, 'YYYY-MM') -> public._star_branch(p_dept) else '[]'::jsonb end) x
            where f.key = 'PUSH_FOCUS' and lower(trim(x)) = lower(trim(it.name))) foc
        from it left join lateral (select s.rate_month, s.forecast from public.store_contest s where s.name = it.name and s.branch = public._star_branch(p_dept) order by s.updated_at desc limit 1) k on true),
  a as (select *, row_number() over (partition by (foc or (fc >= 30 and fc < 80)) order by foc desc, fc desc nulls last, sort) rk from n),
  b as (select *, case when v_stale and gl is not null then gl when foc and rk <= (c ->> 'max_push')::int then 'push' when fc is null then 'care' when not v_new and pct >= 100 then 'done' when fc >= 110 then 'keep'
      when fc >= 80 then 'near' when fc < 30 then 'hard' when rk <= (c ->> 'max_push')::int then 'push' else 'care' end g from a)
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'g', g, 'bonus', (c -> g ->> 0)::int, 'pen', (c -> g ->> 1)::int, 'pct', pct, 'fc', fc,
      'foc', foc, 'gain', case when not v_new and pct0 is not null and pct >= pct0 then round(pct - pct0, 1) end, 'g0', g0) order by array_position(array['push', 'near', 'care', 'hard', 'keep', 'done'], g), fc desc nulls last, sort), '[]'::jsonb) into v_rows from b;
  if v_rows = '[]'::jsonb then return null; end if;
  insert into public.star_plans(dept, d_from, rows, data_to, stale) values (p_dept, p_d, v_rows, v_to, v_stale) returning id into v_id;
  return v_id;
end $$;

create or replace function public._star_apply(p_id bigint, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.star_plans; v_on boolean;
begin
  select * into p from public.star_plans where id = p_id for update;
  if p.id is null then raise exception 'Không tìm thấy danh sách.'; end if;
  if p.status <> 'open' then return to_jsonb(p) || '{"already": true}'::jsonb; end if;
  v_on := public._star_on(p.d_from);
  if v_on then
    insert into public.star_levels(dept, item, d_from, g, bonus, pen, by_email)
    select p.dept, r ->> 'name', p.d_from, r ->> 'g', (r ->> 'bonus')::int, (r ->> 'pen')::int, p_by from jsonb_array_elements(p.rows) r;
  end if;
  update public.star_plans set status = case when v_on then 'on' else 'trial' end, done_at = now(), by_email = p_by where id = p_id returning * into p;
  insert into public.audit_log(actor, action, target, details) values (p_by, 'STAR_PLAN', p.dept, jsonb_build_object('d', p.d_from, 'status', p.status));
  return to_jsonb(p);
end $$;

-- Đổi nhóm / mức sao 1 môn: đang có danh sách chờ thì sửa danh sách, không thì có hiệu lực từ hôm nay
create or replace function public._star_set(p_dept text, p_item text, p_g text, p_bonus integer, p_pen integer, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c jsonb := public._star_cfg(); p public.star_plans; cur record; v_g text; v_b int; v_p int; v_where text;
begin
  if p_g is not null and p_g not in ('push', 'near', 'care', 'hard', 'keep', 'done') then raise exception 'Nhóm môn không hợp lệ.'; end if;
  if coalesce(p_bonus, 0) not between 0 and 5000 or coalesce(p_pen, 0) not between 0 and 2000 then raise exception 'Mức sao không hợp lệ.'; end if;
  if not exists (select 1 from public.items where name = p_item and active and store in (p_dept, 'Chung')) then raise exception 'Siêu thị % không có môn %.', p_dept, p_item; end if;
  select * into p from public.star_plans where dept = p_dept and (status = 'open' or (status = 'trial' and not public._star_on(public.vn_today()))) order by d_from desc limit 1 for update;
  if p.id is not null then
    select r ->> 'g' g, (r ->> 'bonus')::int b, (r ->> 'pen')::int pen into cur from jsonb_array_elements(p.rows) r where r ->> 'name' = p_item;
  else
    if not public._star_on(public.vn_today()) then raise exception 'Chưa có danh sách nào để sửa. Agent gửi danh sách đầu tiên ngày %.', to_char((c ->> 'trial_from')::date, 'DD/MM'); end if;
    select l.g, l.bonus b, l.pen into cur from public._star_level(p_dept, p_item, public.vn_today()) l;
  end if;
  v_g := coalesce(p_g, cur.g, 'care');
  v_b := coalesce(p_bonus, case when p_g is null then cur.b end, (c -> v_g ->> 0)::int); v_p := coalesce(p_pen, case when p_g is null then cur.pen end, (c -> v_g ->> 1)::int);
  if p.id is not null then
    update public.star_plans set rows = coalesce((select jsonb_agg(case when r ->> 'name' = p_item then r || jsonb_build_object('g', v_g, 'bonus', v_b, 'pen', v_p, 'by', p_by) else r end order by o) from jsonb_array_elements(p.rows) with ordinality x(r, o)), '[]'::jsonb)
      || case when cur.g is null then jsonb_build_array(jsonb_build_object('name', p_item, 'g', v_g, 'bonus', v_b, 'pen', v_p, 'by', p_by)) else '[]'::jsonb end where id = p.id;
    v_where := p.status;
  else
    insert into public.star_levels(dept, item, d_from, g, bonus, pen, by_email) values (p_dept, p_item, public.vn_today(), v_g, v_b, v_p, p_by); v_where := 'now';
  end if;
  insert into public.audit_log(actor, action, target, details) values (p_by, 'STAR_SET', p_dept, jsonb_build_object('item', p_item, 'g', v_g, 'bonus', v_b, 'pen', v_p));
  return jsonb_build_object('dept', p_dept, 'item', p_item, 'g', v_g, 'bonus', v_b, 'pen', v_p, 'where', v_where, 'd', case when p.id is not null then p.d_from else public.vn_today() end);
end $$;

create or replace function public._star_cfg_set(p jsonb, p_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k text; v jsonb; o jsonb := '{}'::jsonb;
begin
  for k, v in select * from jsonb_each(p) loop
    if k in ('cap_item', 'cap_job', 'job_late', 'job_miss', 'no_report', 'busy') and jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 5000 then o := o || jsonb_build_object(k, (v #>> '{}')::numeric::int);
    elsif k = 'max_push' and jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 10 then o := o || jsonb_build_object(k, (v #>> '{}')::numeric::int);
    elsif k = 'at' and v #>> '{}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then o := o || jsonb_build_object(k, v);
    elsif k in ('push', 'near', 'care', 'hard', 'keep') and jsonb_typeof(v) = 'array' and jsonb_array_length(v) = 2 and (v ->> 0)::numeric between 0 and 5000 and (v ->> 1)::numeric between 0 and 2000 then
      o := o || jsonb_build_object(k, jsonb_build_array((v ->> 0)::numeric::int, (v ->> 1)::numeric::int));
    else raise exception 'Mức % không hợp lệ.', k; end if;
  end loop;
  insert into public.settings(key, value, updated_by) values ('STAR_AUTO', o, p_by) on conflict (key) do update set value = public.settings.value || excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log(actor, action, target, details) values (p_by, 'STAR_CFG', 'STAR_AUTO', o);
  return public._star_cfg();
end $$;

-- Lượt 10 phút của agent: trả về các việc vừa làm để nhắn quản lý
create or replace function public.star_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c jsonb := public._star_cfg(); t date := public.vn_today(); hm text := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'); ev jsonb := '[]'::jsonb;
  v_dept text; v_id bigint; v_to date; p public.star_plans; r record; v_pre int;
begin
  if not coalesce((c ->> 'on')::boolean, false) or t < (c ->> 'trial_from')::date then return ev; end if;
  perform pg_advisory_xact_lock(hashtext('star_tick'));
  if (extract(isodow from t) = 1 or extract(day from t) = 1) and hm >= '07:30' then
    foreach v_dept in array array['TGDĐ', 'Topzone'] loop
      if exists (select 1 from public.star_plans where dept = v_dept and d_from = t) then continue; end if;
      select max(data_through) into v_to from public.bi_files where kind = 'store_contest' and status = 'ok' and channel = public._star_branch(v_dept);
      if hm < '09:00' and coalesce(v_to, t - 9) < t - 1 then continue; end if;   -- chờ số BI hôm qua, tới 09:00 thì dùng số gần nhất
      v_id := public._star_make(v_dept, t);
      if v_id is not null then ev := ev || jsonb_build_array(jsonb_build_object('t', 'plan') || (select to_jsonb(x) from public.star_plans x where x.id = v_id)); end if;
    end loop;
  end if;
  for p in select * from public.star_plans where status = 'open' and d_from <= t and (d_from < t or hm >= c ->> 'at') and created_at < now() - interval '30 minutes' order by id loop
    ev := ev || jsonb_build_array(jsonb_build_object('t', 'applied') || public._star_apply(p.id, 'tu-dong'));
  end loop;
  if public._star_on(t) then
    -- môn đủ 100% lũy kế → 0 / 0 từ hôm nay
    for r in select i.store_dept dept, s.name, s.rate_month from (values ('TGDĐ', 'TGD'), ('Topzone', 'AAR')) i(store_dept, br)
        join public.store_contest s on s.branch = i.br and s.rate_month >= 100
        where exists (select 1 from public.items x where x.active and x.name = s.name and x.store in (i.store_dept, 'Chung'))
          and date_trunc('month', (select max(b.data_through) from public.bi_files b where b.kind = 'store_contest' and b.status = 'ok' and b.channel = i.br)) = date_trunc('month', t)
          and not exists (select 1 from public.star_levels l where l.dept = i.store_dept and l.item = s.name and l.g = 'done' and l.d_from >= date_trunc('month', t)::date) loop
      insert into public.star_levels(dept, item, d_from, g, bonus, pen, by_email) values (r.dept, r.name, t, 'done', 0, 0, 'tu-dong');
      ev := ev || jsonb_build_array(jsonb_build_object('t', 'done', 'dept', r.dept, 'item', r.name, 'pct', r.rate_month));
    end loop;
    -- hôm qua có ca mà không báo cáo
    if hm >= c ->> 'no_report_hm' and public._star_on(t - 1) and (c ->> 'no_report')::int > 0 then
      for r in select s.id, s.name from public.staff s where not s.hidden and s.dept in ('TGDĐ', 'Topzone') and s.id !~* '^test' and coalesce(s.name, '') !~* '^test'
          and exists (select 1 from public.memberships m where m.staff_id = s.id and m.active and m.role = 'employee')
          and exists (select 1 from public.shifts h where h.staff_id = s.id and h.d = t - 1 and (coalesce(cardinality(h.slots), 0) > 0 or coalesce(to_jsonb(h.ranges), 'null'::jsonb) not in ('[]'::jsonb, 'null'::jsonb)))
          and not exists (select 1 from public.busy b where b.staff_id = s.id and b.busy_date = t - 1 and b.type = 'OFF' and not (b.need_ok and b.off_ok is not true))
          and not exists (select 1 from public.locked_dates k where k.d = t - 1)
          and not exists (select 1 from public.daily_results x where x.staff_id = s.id and x.report_date = t - 1 and x.compensation <> 'TIKTOK_PHAT')
          and exists (select 1 from public._staff_items(s.id, t - 1))
          and not exists (select 1 from public.star_fines f where f.staff_id = s.id and f.d = t - 1 and f.kind = 'noreport') loop
        v_pre := greatest(0, coalesce(public.staff_total(r.id), 0));
        insert into public.star_fines(staff_id, d, kind, amount) values (r.id, t - 1, 'noreport', least(v_pre, (c ->> 'no_report')::int));
        perform public._job_star(r.id, -(c ->> 'no_report')::int, 'Không báo cáo ngày ' || to_char(t - 1, 'DD/MM'), null, 'tu-dong');
        ev := ev || jsonb_build_array(jsonb_build_object('t', 'noreport', 'staff', r.id, 'name', r.name, 'd', t - 1, 'amount', least(v_pre, (c ->> 'no_report')::int)));
      end loop;
    end if;
  end if;
  return ev;
end $$;

-- ---------- Cho giao diện ----------
create or replace function public._star_mgr() returns public.memberships
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships;
begin
  m := public._require_member();
  if m.role not in ('owner', 'manager') then raise exception 'Chỉ quản lý được dùng chức năng này.'; end if;
  return m;
end $$;
create or replace function public._star_scope(m public.memberships, p_dept text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin if m.role <> 'owner' and not (p_dept = any(coalesce(m.stores, '{}'))) then raise exception 'Ngoài phạm vi của bạn.'; end if; end $$;

-- Luật + mức sao từng môn hôm nay (nhân viên: siêu thị của mình; quản lý: thêm danh sách đang chờ)
create or replace function public.star_view() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.memberships; c jsonb := public._star_cfg(); t date := public.vn_today(); v_mgr boolean; v_dept text;
begin
  m := public._require_member(); v_mgr := m.role in ('owner', 'manager');
  select dept into v_dept from public.staff where id = m.staff_id;
  return jsonb_build_object('cfg', c, 'today', t, 'on', public._star_on(t), 'mgr', v_mgr, 'dept', v_dept,
    'levels', case when public._star_on(t) then coalesce((select jsonb_agg(jsonb_build_object('dept', q.dept, 'name', q.name, 'g', l.g, 'bonus', l.bonus, 'pen', l.pen) order by q.dept, q.sort) from (
        select d dept, i.name, min(i.sort) sort from unnest(array['TGDĐ', 'Topzone']) d join public.items i on i.active and i.store in (d, 'Chung')
         where m.role = 'owner' or (m.role = 'manager' and d = any(coalesce(m.stores, '{}'))) or d = v_dept group by 1, 2) q
        cross join lateral public._star_level(q.dept, q.name, t) l), '[]'::jsonb) else '[]'::jsonb end,
    'plans', case when v_mgr then coalesce((select jsonb_agg(to_jsonb(x) order by x.dept) from (select distinct on (dept) * from public.star_plans z
         where m.role = 'owner' or z.dept = any(coalesce(m.stores, '{}')) order by dept, d_from desc) x), '[]'::jsonb) else '[]'::jsonb end);
end $$;
create or replace function public.star_set(p_dept text, p_item text, p_g text default null, p_bonus integer default null, p_pen integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._star_mgr();
begin perform public._star_scope(m, p_dept); return public._star_set(p_dept, p_item, p_g, p_bonus, p_pen, m.email); end $$;
create or replace function public.star_approve(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._star_mgr();
begin perform public._star_scope(m, (select dept from public.star_plans where id = p_id)); return public._star_apply(p_id, m.email); end $$;
create or replace function public.star_cfg_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships := public._star_mgr();
begin if m.role <> 'owner' then raise exception 'Chỉ chủ quản đổi được mức chung.'; end if; return public._star_cfg_set(p, m.email); end $$;

revoke execute on function public._star_cfg(), public._star_on(date), public._star_level(text, text, date), public._star_group(text, text, date), public._star_floor(), public._job_star_pen(), public._busy_fee(),
  public._star_branch(text), public._star_make(text, date), public._star_apply(bigint, text), public._star_set(text, text, text, integer, integer, text), public._star_cfg_set(jsonb, text), public.star_tick(),
  public._star_mgr(), public._star_scope(public.memberships, text), public.star_view(), public.star_set(text, text, text, integer, integer), public.star_approve(bigint), public.star_cfg_save(jsonb),
  public._job_star(text, integer, text, bigint, text) from public, anon, authenticated;
grant execute on function public._star_cfg(), public._star_make(text, date), public._star_apply(bigint, text), public._star_set(text, text, text, integer, integer, text), public._star_cfg_set(jsonb, text), public.star_tick() to service_role;
grant execute on function public.star_view(), public.star_set(text, text, text, integer, integer), public.star_approve(bigint), public.star_cfg_save(jsonb) to authenticated;
commit;
