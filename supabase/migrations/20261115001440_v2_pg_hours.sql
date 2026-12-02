-- 02/12/2026 D51 PG làm theo GIỜ RIÊNG đã đăng ký (pg_schedule.ranges), không theo khung ca All In One (SHIFT_SLOTS) — chủ quản:
--   "ca đăng ký giờ nào thì đúng trong khung giờ đó, gửi công việc cho chính xác giờ".
--   Trước: lịch PG được quy ra ca All In One (trùng ≥ 30 phút là tính cả ca) → VD Diện 08:00–15:30 bị tính ca 15:00–18:00 → nhận việc hạn 16:00 khi đã về.
--   Nay (rt_generate): NV có lịch PG ngày đó →
--     • việc theo giờ (at / chia lượt): chỉ giao khi giờ hạn nằm TRONG khung giờ PG đăng ký (tính cả đúng giờ ra ca)
--     • việc theo ca (slots): khung giờ PG phải trùng ca ≥ 30 phút (như cũ, nhưng tính theo giờ thật)
--     • việc "trước khi hết ca": hạn = giờ ra ca PG thật (không phải giờ hết ca All In One)
--     • hạn tối thiểu sau giờ vào ca (RT_MIN_AFTER_START): tính từ giờ vào của khung PG chứa giờ hạn
--   NV không có lịch PG: giữ nguyên cách tính theo ca.

create or replace function public._pg_ranges(p_staff text, p_d date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p.off then '[]'::jsonb else coalesce(p.ranges, '[]'::jsonb) end from public.pg_schedule p where p.staff_id = p_staff and p.d = p_d
$$;

-- có làm lúc đó không: lịch PG (nếu có) → theo giờ thật; không có → theo ca
create or replace function public._rt_on(p_staff text, p_d date, p_slots int[], p_slot int, p_hm text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._pg_ranges(p_staff, p_d); m int; s0 int; s1 int;
begin
  if r is null then return p_slot is not null and coalesce(p_slots, '{}') @> array[p_slot]; end if;
  if p_hm is not null then
    m := public._hm_min(p_hm);
    return m is not null and exists (select 1 from jsonb_array_elements(r) x where m >= public._hm_min(x ->> 0) and m <= public._hm_min(x ->> 1));
  end if;
  if p_slot is null then return false; end if;
  s0 := public._hm_min(public._rt_slot_hm(p_slot, false)); s1 := public._hm_min(public._rt_slot_hm(p_slot, true));
  return s0 is not null and s1 is not null and exists (select 1 from jsonb_array_elements(r) x
    where least(s1, public._hm_min(x ->> 1)) - greatest(s0, public._hm_min(x ->> 0)) >= least(30, s1 - s0));
end $$;

-- giờ ra ca PG (khung cuối) / giờ vào của khung PG chứa giờ hạn
create or replace function public._pg_end(p_staff text, p_d date)
returns text language sql stable security definer set search_path = '' as $$
  select x ->> 1 from jsonb_array_elements(public._pg_ranges(p_staff, p_d)) x order by public._hm_min(x ->> 1) desc limit 1
$$;
create or replace function public._pg_start(p_staff text, p_d date, p_hm text)
returns text language sql stable security definer set search_path = '' as $$
  select x ->> 0 from jsonb_array_elements(public._pg_ranges(p_staff, p_d)) x
   where public._hm_min(p_hm) between public._hm_min(x ->> 0) and public._hm_min(x ->> 1)
   order by public._hm_min(x ->> 0) limit 1
$$;
-- việc giao cho mọi người giờ cố định (VD 16:00) mà PG hôm đó làm giờ khác → dời hạn vào trong giờ làm của PG:
--   sau giờ ra của khung trước → đúng giờ ra khung đó; trước giờ vào đầu tiên → giờ vào + p_after phút (không quá giờ ra). Trong giờ làm / OFF → giữ nguyên (null)
create or replace function public._pg_fit(p_staff text, p_d date, p_hm text, p_after int)
returns text language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._pg_ranges(p_staff, p_d); m int := public._hm_min(p_hm); e text; a int; b int;
begin
  if r is null or jsonb_array_length(r) = 0 or m is null then return null; end if;
  if exists (select 1 from jsonb_array_elements(r) x where m between public._hm_min(x ->> 0) and public._hm_min(x ->> 1)) then return null; end if;
  select x ->> 1 into e from jsonb_array_elements(r) x where public._hm_min(x ->> 1) <= m order by public._hm_min(x ->> 1) desc limit 1;
  if e is not null then return e; end if;
  select public._hm_min(x ->> 0), public._hm_min(x ->> 1) into a, b from jsonb_array_elements(r) x order by public._hm_min(x ->> 0) limit 1;
  a := least(b, a + greatest(0, coalesce(p_after, 0)));
  return to_char(make_time(a / 60, a % 60, 0), 'HH24:MI');
end $$;
revoke execute on function public._pg_ranges(text, date), public._rt_on(text, date, int[], int, text), public._pg_end(text, date), public._pg_start(text, date, text), public._pg_fit(text, date, text, int) from public, anon, authenticated;

create or replace function public.rt_generate(p_date date default null::date)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare d0 date := coalesce(p_date, public.vn_today()); t public.job_templates; r jsonb; dd date; tm jsonb; v_ti int; st record;
  v_due timestamptz; v_start timestamptz; v_lock timestamptz; v_ev timestamptz; v_eom date; v_hm text; v_slot int; v_ok boolean; v_gk text;
  v_keys text[] := '{}'; v_groups text[] := '{}'; n_new int := 0; n_del int := 0; v_detail text; v_stores text[]; v_who text; v_kind text;
  v_id bigint; v_isnew boolean; v_proof text; v_list text[]; v_pmin int; v_pen int; v_info boolean; v_ids text[];
  v_min_after int := coalesce(public.setting_num('RT_MIN_AFTER_START', 60), 0)::int; v_bs text; v_due0 timestamptz; v_pgend text; v_onhm text;
begin
  for t in select * from public.job_templates where active order by row_no loop
    r := t.rule; v_who := coalesce(r ->> 'who', 'at'); v_kind := coalesce(r ->> 'kind', 'group');
    v_stores := array(select jsonb_array_elements_text(coalesce(r -> 'stores', '[]'::jsonb)));
    v_ids := array(select jsonb_array_elements_text(coalesce(r -> 'staff_ids', '[]'::jsonb)));
    v_detail := coalesce(r ->> 'detail', '');
    v_proof := coalesce(nullif(r ->> 'proof', ''), case when coalesce((r ->> 'links_min')::int, 0) > 0 and coalesce((r ->> 'photo_min')::int, 0) = 0 then 'none' else 'photo' end);
    v_list := array(select jsonb_array_elements_text(coalesce(r -> 'checklist', '[]'::jsonb)));
    if v_proof = 'check' and cardinality(v_list) = 0 then v_proof := 'photo'; end if;
    v_pmin := case when v_proof = 'none' then 0 else least(10, greatest(0, coalesce((r ->> 'photo_min')::int, 1))) end;
    v_pen := greatest(0, coalesce((r ->> 'pen_late')::int, 0));
    v_info := coalesce((r ->> 'info')::boolean, false);
    for dd in select generate_series(d0, d0 + coalesce((r ->> 'early_days')::int, 0), interval '1 day')::date loop
      v_eom := (date_trunc('month', dd) + interval '1 month - 1 day')::date;
      if jsonb_typeof(r -> 'days') = 'array' and not ((r -> 'days') @> to_jsonb(extract(dow from dd)::int)) then continue; end if;
      if jsonb_typeof(r -> 'dom') = 'array' and not ((r -> 'dom') @> to_jsonb(extract(day from dd)::int) or ((r -> 'dom') @> '-1'::jsonb and dd = v_eom)) then continue; end if;
      if coalesce(r ->> 'once', '') <> '' and dd <> (r ->> 'once')::date then continue; end if;
      if jsonb_typeof(r -> 'skip') = 'array' and ((r -> 'skip') ? to_char(dd, 'MM-DD') or (r -> 'skip') ? to_char(dd, 'YYYY-MM-DD')) then continue; end if;
      for tm, v_ti in select x.e, x.o::int from jsonb_array_elements(coalesce(r -> 'times', '[]'::jsonb)) with ordinality x(e, o) loop
        v_hm := tm ->> 'hm';
        v_slot := case when v_who = 'slots' then (tm ->> 'slot')::int when v_who in ('at', 'rotate') and v_hm is not null then public._rt_slot_at(v_hm) end;
        v_onhm := case when v_who in ('at', 'rotate') then v_hm end;   -- D51: PG xét theo giờ thật
        for st in
          select s.id, s.dept, public._rt_store(s.dept) store, sh.slots, sh.staff_id is not null has_row,
                 exists (select 1 from public.shifts x where x.staff_id = s.id and x.d between dd - 6 and dd + 6) has_any
            from public.staff s left join public.shifts sh on sh.staff_id = s.id and sh.d = dd
           where not s.hidden and public._rt_store(s.dept) = any(v_stores)
        loop
          v_ok := case
            when v_who in ('slots', 'at') then public._rt_on(st.id, dd, st.slots, v_slot, v_onhm)
            -- chia lượt: người đang làm lúc đó (cùng siêu thị) xếp theo mã NV, mỗi mốc giờ lần lượt 1 người (đổi vòng theo ngày)
            when v_who = 'rotate' then public._rt_on(st.id, dd, st.slots, v_slot, v_onhm) and st.id = (
              select c.id from (select s2.id, (row_number() over (order by s2.id))::int - 1 rn, (count(*) over ())::int cnt
                                  from public.staff s2 join public.shifts h2 on h2.staff_id = s2.id and h2.d = dd
                                 where not s2.hidden and public._rt_store(s2.dept) = st.store and public._rt_on(s2.id, dd, h2.slots, v_slot, v_onhm)) c
               where c.rn = (extract(doy from dd)::int + v_ti - 1) % c.cnt)
            when v_who = 'staff' then st.id = any(v_ids)
            when v_who = 'cleaning' then exists (select 1 from public.cleaning c where c.staff_id = st.id and c.clean_date = dd)
            when v_who = 'all' then not coalesce((r ->> 'need_shift')::boolean, false) or cardinality(coalesce(st.slots, '{}')) > 0 or (not st.has_row and not st.has_any)
            else false end;
          continue when not v_ok;
          v_pgend := public._pg_end(st.id, dd);
          if r -> 'shift_end' is not null and jsonb_typeof(r -> 'shift_end') = 'object' then
            v_due := case when v_pgend is not null then public._vn_ts(dd, v_pgend) - ((r -> 'shift_end' ->> 'minus')::int * interval '1 minute')
                          when cardinality(coalesce(st.slots, '{}')) > 0
                          then public._vn_ts(dd, public._rt_slot_hm((select max(x) from unnest(st.slots) x), true)) - ((r -> 'shift_end' ->> 'minus')::int * interval '1 minute')
                          else public._vn_ts(dd, coalesce(r -> 'shift_end' ->> 'fallback', '17:00')) end;
          else
            continue when v_hm is null;
            v_due := public._vn_ts(dd, v_hm);
            -- D51: việc giờ cố định cho mọi người / NV chỉ định (trừ hạn cuối ngày ≥ 22:00) → PG làm hôm đó: dời vào trong giờ làm
            if v_who in ('all', 'staff') and v_pgend is not null and public._hm_min(v_hm) < 22 * 60 then
              v_bs := public._pg_fit(st.id, dd, v_hm, v_min_after);
              if v_bs is not null then v_due := public._vn_ts(dd, v_bs); end if;
            end if;
          end if;
          v_due0 := v_due;
          -- D33: hạn ít nhất RT_MIN_AFTER_START phút (mặc định 60) sau giờ vào ca (PG: giờ vào của khung đăng ký chứa giờ hạn)
          if v_min_after > 0 and v_hm is not null then
            v_bs := case when public._pg_ranges(st.id, dd) is not null then public._pg_start(st.id, dd, v_hm)
                         when cardinality(coalesce(st.slots, '{}')) > 0 then public._rt_block_start(st.slots, public._rt_slot_at(v_hm)) end;
            if v_bs is not null and v_due < public._vn_ts(dd, v_bs) + v_min_after * interval '1 minute' then
              v_due := public._vn_ts(dd, v_bs) + v_min_after * interval '1 minute';
              -- PG: không đẩy hạn quá giờ ra của khung đó
              if v_pgend is not null and v_due > public._vn_ts(dd, (select x ->> 1 from jsonb_array_elements(public._pg_ranges(st.id, dd)) x where x ->> 0 = v_bs limit 1)) then
                v_due := public._vn_ts(dd, (select x ->> 1 from jsonb_array_elements(public._pg_ranges(st.id, dd)) x where x ->> 0 = v_bs limit 1));
              end if;
            end if;
          end if;
          -- mở nộp
          v_start := case when r -> 'open' ->> 'before' is not null then v_due - ((r -> 'open' ->> 'before')::int * interval '1 minute')
                          when r -> 'open' ->> 'fixed' is not null then public._vn_ts(dd, r -> 'open' ->> 'fixed')
                          when r -> 'open' ->> 'days' is not null then public._vn_ts(dd - (r -> 'open' ->> 'days')::int, '00:00')
                          when tm ->> 'start' is not null then public._vn_ts(dd, tm ->> 'start') end;
          if v_start >= v_due then v_start := null; end if;
          -- khoá nộp
          v_lock := case when r -> 'late' ->> 'after' is not null then v_due + ((r -> 'late' ->> 'after')::int * interval '1 minute')
                         when coalesce((r -> 'late' ->> 'eod')::boolean, false) then greatest(v_due, public._vn_ts(dd, '23:59')) end;
          -- giờ diễn ra
          v_ev := case when r -> 'event' ->> 'hm' is not null then public._vn_ts(
                    case coalesce(r -> 'event' ->> 'day', 'same') when 'same' then dd when 'last' then v_eom
                         else least(v_eom, date_trunc('month', dd)::date + (greatest(1, (r -> 'event' ->> 'day')::int) - 1)) end,
                    r -> 'event' ->> 'hm') end;
          if v_due <= now() then v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_due); continue; end if;
          v_id := null; v_isnew := false;
          v_gk := case when v_kind = 'group' then format('%s|%s|%s|%s', t.id, dd, to_char(v_due0 at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'), st.store) end;
          insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss, template_id, group_key,
                                  links_min, start_at, lock_at, info, event_at, pushed_at, created_by)
          values (t.type_id, t.title, v_detail, st.id, v_due, v_proof, v_pmin, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6))),
                  case when v_proof = 'check' then v_list else '{}' end, v_pen, case when v_lock is not null then v_pen else 0 end, t.id, v_gk,
                  greatest(0, coalesce((r ->> 'links_min')::int, 0)), v_start, v_lock, v_info, v_ev, now(), 'lap-lai')
          on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                  links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                  photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = excluded.pen_late, pen_miss = excluded.pen_miss,
                  lock_at = excluded.lock_at, info = excluded.info, event_at = excluded.event_at
            where public.jobs.status = 'todo'
          returning id, (xmax = 0) into v_id, v_isnew;
          if v_id is not null and v_isnew then n_new := n_new + 1; end if;
          v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_due);
          if v_gk is not null then v_groups := v_groups || v_gk; end if;
        end loop;
      end loop;
    end loop;
  end loop;
  delete from public.jobs j
   where j.template_id is not null and j.created_by = 'lap-lai' and j.status = 'todo' and jsonb_array_length(j.photos) = 0
     and (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date between d0 and d0 + 7
     and not (format('%s|%s|%s', j.template_id, j.staff_id, j.due_at) = any(v_keys));
  get diagnostics n_del = row_count;
  update public.jobs j set group_staff = g.ids
    from (select group_key, array_agg(staff_id order by staff_id) ids from public.jobs where group_key = any(v_groups) group by group_key) g
   where j.group_key = g.group_key and j.group_staff is distinct from g.ids;
  return jsonb_build_object('status', 'success', 'new', n_new, 'removed', n_del, 'date', d0);
end $function$;
