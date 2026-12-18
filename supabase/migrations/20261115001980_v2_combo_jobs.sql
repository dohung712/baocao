-- D122 (18/12/2026, chủ quản chốt, áp dụng từ T2 21/12 = setting COMBO_FROM): GOM VIỆC NV thành THẺ GỘP
--   Trước: ~11 thẻ / NV / ngày, ~20 thông báo / NV / ngày (chỉ 11% được bấm mở). Nay mỗi NV mỗi ngày tối đa:
--   🌅 Đầu ca (hạn vào ca + 30')   · 📣 Truyền thông (giữa ca)   · 🌙 Cuối ca (hạn ra ca − 15', mở nộp trước 60')
--   🎯 Thi đua (hành động đã cam kết) · 🧹 Vệ sinh tuần (ngày QL chọn)
--   Cấu hình ở trang tính "Việc lặp lại (mẫu mới)" cột "Gộp vào": Đầu ca / Cuối ca / Truyền thông / Vệ sinh tuần / Riêng / Bỏ
--     (thêm "(khi có)" = dòng Không phát sinh / Có + ảnh; "(tick)" = chỉ tick; "(ảnh)" = cần ảnh).
--   Mỗi dòng của thẻ vẫn là 1 việc trong bảng jobs (cột combo = {k, m, sh, b, pen}):
--     k = dau | cuoi | tt | vs | td · m = tick | check | photo | yn | att (ảnh hoặc link) · sh = dòng chung cả ca (1 người tick là xong, ghi ai làm) · b = S/T (ca sáng / tối)
--   Ca gãy: Đầu ca 1 lần theo giờ vào đầu tiên, Cuối ca theo giờ ra cuối cùng.
--   Không "🔔 Lần 2" / biên bản tự động cho thẻ gộp; trễ cả thẻ → trừ sao 1 lần / thẻ (nếu mẫu có "Trừ sao khi trễ").

alter table public.jobs add column if not exists combo jsonb;
create index if not exists jobs_combo_due_idx on public.jobs (due_at) where combo is not null;

insert into public.settings(key, value, updated_by) values ('COMBO_FROM', '"2026-12-21"'::jsonb, 'D122')
on conflict (key) do nothing;

-- Giờ vào đầu tiên / ra cuối cùng / giữa khung dài nhất của NV trong ngày (lịch PG nếu có, không thì theo ca All In One)
create or replace function public._rt_span(p_staff text, p_d date, p_slots int[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._pg_ranges(p_staff, p_d); s int; e int; best int := -1; m int; x jsonb; sl int; prev int; cs int; ce int;
  hm text;
begin
  if r is not null then
    for x in select y from jsonb_array_elements(r) y loop
      cs := public._hm_min(x ->> 0); ce := public._hm_min(x ->> 1);
      continue when cs is null or ce is null or ce <= cs;
      s := least(coalesce(s, cs), cs); e := greatest(coalesce(e, ce), ce);
      if ce - cs > best then best := ce - cs; m := (cs + ce) / 2; end if;
    end loop;
  else
    if cardinality(coalesce(p_slots, '{}')) = 0 then return null; end if;
    for sl in select distinct u from unnest(p_slots) u order by 1 loop
      if prev is null or sl <> prev + 1 then
        if cs is not null and ce - cs > best then best := ce - cs; m := (cs + ce) / 2; end if;
        cs := public._hm_min(public._rt_slot_hm(sl, false));
      end if;
      ce := public._hm_min(public._rt_slot_hm(sl, true));
      continue when cs is null or ce is null;
      s := least(coalesce(s, cs), cs); e := greatest(coalesce(e, ce), ce);
      prev := sl;
    end loop;
    if cs is not null and ce is not null and ce - cs > best then best := ce - cs; m := (cs + ce) / 2; end if;
  end if;
  if s is null or e is null then return null; end if;
  m := (m / 5) * 5;
  return jsonb_build_object('s', to_char(make_time(s / 60, s % 60, 0), 'HH24:MI'), 'e', to_char(make_time(least(e, 1439) / 60, least(e, 1439) % 60, 0), 'HH24:MI'),
                            'm', to_char(make_time(m / 60, m % 60, 0), 'HH24:MI'));
end $$;
revoke execute on function public._rt_span(text, date, int[]) from public, anon, authenticated;

create or replace function public.rt_generate(p_date date default null::date)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare d0 date := coalesce(p_date, public.vn_today()); t public.job_templates; r jsonb; dd date; tm jsonb; v_ti int; st record;
  v_due timestamptz; v_start timestamptz; v_lock timestamptz; v_ev timestamptz; v_eom date; v_hm text; v_slot int; v_ok boolean; v_gk text;
  v_keys text[] := '{}'; v_groups text[] := '{}'; n_new int := 0; n_del int := 0; v_detail text; v_stores text[]; v_who text; v_kind text;
  v_id bigint; v_isnew boolean; v_proof text; v_list text[]; v_pmin int; v_pen int; v_info boolean; v_ids text[];
  v_min_after int := coalesce(public.setting_num('RT_MIN_AFTER_START', 60), 0)::int; v_bs text; v_due0 timestamptz; v_pgend text; v_onhm text;
  -- D122 thẻ gộp
  v_cfrom date := coalesce((select (value #>> '{}')::date from public.settings where key = 'COMBO_FROM'), '2026-12-21'::date);
  v_combo jsonb; v_c jsonb; v_ck text; v_cm text; v_span jsonb; v_ih text; v_blk text; v_shared boolean; v_cdue timestamptz; v_cstart timestamptz;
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
      -- D122: cột "Gộp vào" (từ COMBO_FROM) → việc thành 1 dòng trong thẻ gộp của NV; "Bỏ" → không giao nữa
      v_combo := case when jsonb_typeof(r -> 'combo') = 'array' and jsonb_array_length(r -> 'combo') > 0 and dd >= v_cfrom then r -> 'combo' end;
      continue when v_combo is not null and v_combo @> '[{"k":"off"}]'::jsonb;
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
            -- D122 thẻ gộp: việc chia lượt thành dòng chung của cả ca (ai đang làm cũng thấy, 1 người tick là xong)
            when v_who = 'rotate' and v_combo is not null then public._rt_on(st.id, dd, st.slots, v_slot, v_onhm)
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
          -- ===== D122 thẻ gộp: hạn theo ca của NV (Đầu ca = vào ca + 30', Cuối ca = ra ca − 15' mở trước 60', Truyền thông = giữa ca) =====
          if v_combo is not null then
            v_span := public._rt_span(st.id, dd, st.slots);
            for v_c in select x from jsonb_array_elements(v_combo) x loop
              v_ck := v_c ->> 'k';
              continue when v_ck is null or v_ck not in ('dau', 'cuoi', 'tt', 'vs');
              continue when v_ck <> 'vs' and v_span is null;   -- không có ca hôm đó → không có thẻ ca
              v_cdue := case v_ck when 'dau' then public._vn_ts(dd, v_span ->> 's') + interval '30 minutes'
                                  when 'cuoi' then public._vn_ts(dd, v_span ->> 'e') - interval '15 minutes'
                                  when 'tt' then public._vn_ts(dd, v_span ->> 'm') else v_due end;
              v_cstart := case v_ck when 'cuoi' then v_cdue - interval '60 minutes'
                                    when 'vs' then coalesce(v_start, case when v_span is not null then public._vn_ts(dd, v_span ->> 's') end)
                                    else public._vn_ts(dd, v_span ->> 's') - interval '15 minutes' end;
              if v_cstart >= v_cdue then v_cstart := null; end if;
              v_cm := coalesce(nullif(v_c ->> 'm', ''), case v_ck when 'dau' then 'tick'
                        when 'tt' then case when v_kind = 'each' and v_who <> 'rotate' then 'att' else 'tick' end
                        else case v_proof when 'check' then 'check' when 'photo' then 'photo' else 'tick' end end);
              if v_cm = 'check' and cardinality(v_list) = 0 then v_cm := 'tick'; end if;
              v_shared := v_kind = 'group' or v_who = 'rotate';
              v_ih := coalesce(v_hm, to_char(v_due0 at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'));
              v_blk := case when v_ck in ('cuoi', 'vs') then case when public._hm_min(v_ih) < 15 * 60 then 'S' else 'T' end
                            else case when to_char(v_cdue at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') < '15:00' then 'S' else 'T' end end;
              v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_cdue);
              continue when v_cdue <= now();
              v_gk := case when v_shared then format('%s|%s|%s|%s|%s', t.id, dd, v_ck, v_blk, st.store) end;
              v_id := null; v_isnew := false;
              insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss, template_id, group_key,
                                      links_min, start_at, lock_at, info, event_at, pushed_at, created_by, combo)
              values (t.type_id, t.title, v_detail, st.id, v_cdue, case v_cm when 'photo' then 'photo' when 'check' then 'check' else 'none' end,
                      case when v_cm = 'photo' then greatest(1, v_pmin) else 0 end, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6), v_pmin)),
                      case when v_cm = 'check' then v_list else '{}' end, 0, 0, t.id, v_gk, 0, v_cstart, null, false, null, now(), 'lap-lai',
                      jsonb_build_object('k', v_ck, 'm', v_cm, 'sh', v_shared, 'b', v_blk, 'pen', v_pen))
              on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                      links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                      photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = 0, pen_miss = 0, lock_at = null, info = false, event_at = null, combo = excluded.combo
                where public.jobs.status = 'todo'
              returning id, (xmax = 0) into v_id, v_isnew;
              if v_id is not null and v_isnew then n_new := n_new + 1; end if;
              if v_gk is not null then v_groups := v_groups || v_gk; end if;
            end loop;
            continue;
          end if;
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
                  lock_at = excluded.lock_at, info = excluded.info, event_at = excluded.event_at, combo = null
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


-- ===== NV nộp thẻ gộp: tick nhiều dòng 1 lần =====
--   p_items = [{id, v: ok | none | has, photos: [...], links: [...], checks: [...], note}]
--   tick: v ok · check: tick đủ mục · photo: ≥ photo_min ảnh · yn: none (Không phát sinh) / has (Có → ≥ 1 ảnh) · att: ≥ 1 ảnh hoặc link
--   Dòng chung (group_key): xong cho cả ca, ghi người làm. Dòng đã xong (người khác vừa tick) → bỏ qua.
create or replace function public.combo_submit(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; it jsonb; j public.jobs; v text; ph jsonb; ln text[]; ck int[]; mo text; v_late int; v_name text;
  n_ok int := 0; n_skip int := 0; n_sib int := 0; v_s int; v_pen int; v_day date; v_lbl text; v_maxlate int := 0; v_pen_tot int := 0;
begin
  m := public._require_member();
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Chưa tick mục nào.'; end if;
  if jsonb_array_length(p_items) > 40 then raise exception 'Quá nhiều mục.'; end if;
  for it in select x from jsonb_array_elements(p_items) x loop
    select * into j from public.jobs where id = nullif(it ->> 'id', '')::bigint for update;
    if j.id is null or not public.can_see_staff(j.staff_id) then raise exception 'Không tìm thấy việc.'; end if;
    if m.role = 'employee' and m.staff_id is distinct from j.staff_id then raise exception 'Đây không phải việc của bạn.'; end if;
    if j.combo is null then raise exception 'Việc "%" không thuộc thẻ gộp.', left(j.title, 60); end if;
    if j.status <> 'todo' then n_skip := n_skip + 1; continue; end if;
    v_lbl := left(coalesce(nullif(j.checklist[1], ''), j.title), 60);
    if j.start_at is not null and now() < j.start_at then
      raise exception 'Mục "%": chưa tới giờ, mở lúc %.', v_lbl, to_char(j.start_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'); end if;
    mo := coalesce(j.combo ->> 'm', 'tick'); v := coalesce(nullif(it ->> 'v', ''), 'ok');
    ph := case when jsonb_typeof(it -> 'photos') = 'array' then it -> 'photos' else '[]'::jsonb end;
    ln := array(select btrim(x) from jsonb_array_elements_text(case when jsonb_typeof(it -> 'links') = 'array' then it -> 'links' else '[]'::jsonb end) x where btrim(x) ~* '^https?://\S+$');
    ck := array(select (x)::int from jsonb_array_elements_text(case when jsonb_typeof(it -> 'checks') = 'array' then it -> 'checks' else '[]'::jsonb end) x where x ~ '^\d+$');
    if jsonb_array_length(ph) > 10 then raise exception 'Tối đa 10 ảnh / mục.'; end if;
    if mo = 'yn' then
      if v not in ('none', 'has') then raise exception 'Mục "%": chọn Không phát sinh hoặc Có.', v_lbl; end if;
      if v = 'has' and jsonb_array_length(ph) = 0 then raise exception 'Mục "%": có phát sinh thì cần 1 ảnh.', v_lbl; end if;
    elsif mo = 'photo' then
      if jsonb_array_length(ph) < greatest(1, j.photo_min) then raise exception 'Mục "%": cần % ảnh.', v_lbl, greatest(1, j.photo_min); end if;
    elsif mo = 'att' then
      if jsonb_array_length(ph) + cardinality(ln) < 1 then raise exception 'Mục "%": cần 1 ảnh hoặc 1 link.', v_lbl; end if;
    elsif mo = 'check' then
      if (select count(distinct x) from unnest(ck) x where x between 0 and cardinality(j.checklist) - 1) < cardinality(j.checklist) then
        raise exception 'Tick đủ các mục: %.', array_to_string(j.checklist, ', '); end if;
    end if;
    if j.links_min > 0 and cardinality(ln) < j.links_min then raise exception 'Mục "%": cần % link.', v_lbl, j.links_min; end if;
    v_late := greatest(0, floor(extract(epoch from (now() - j.due_at)) / 60))::int;
    v_maxlate := greatest(v_maxlate, v_late);
    -- trễ cả thẻ → trừ sao 1 lần / thẻ (mẫu có "Trừ sao khi trễ")
    v_pen := 0; v_day := (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date;
    if v_late > 0 and coalesce((j.combo ->> 'pen')::int, 0) > 0 and not exists (
         select 1 from public.jobs x where x.staff_id = j.staff_id and x.combo ->> 'k' = j.combo ->> 'k' and x.penalty > 0
            and (x.due_at at time zone 'Asia/Ho_Chi_Minh')::date = v_day) then
      v_pen := (j.combo ->> 'pen')::int; v_pen_tot := v_pen_tot + v_pen;
      perform public._job_star(j.staff_id, -v_pen, format('Thẻ %s nộp trễ %s', public._combo_name(j.combo ->> 'k'), public._mins_txt(v_late)), j.id, 'he-thong');
    end if;
    update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, photos = ph, links = ln, checks = ck,
           note = left(case v when 'none' then 'Không phát sinh' when 'has' then 'Có phát sinh' else coalesce(it ->> 'note', '') end, 1000),
           late_min = v_late, penalty = v_pen, combo = j.combo || jsonb_build_object('v', v), updated_at = now()
     where id = j.id;
    if j.group_key is not null then
      select name into v_name from public.staff where id = j.staff_id;
      update public.jobs set status = 'done', done_at = now(), done_by = m.email, done_staff = j.staff_id, late_min = v_late,
             note = left(coalesce(v_name, j.staff_id) || ' đã làm cho cả ca' || case v when 'none' then ' · Không phát sinh' when 'has' then ' · Có phát sinh' else '' end, 1000),
             combo = combo || jsonb_build_object('v', v), updated_at = now()
       where group_key = j.group_key and id <> j.id and status = 'todo';
      get diagnostics v_s = row_count; n_sib := n_sib + v_s;
    end if;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('status', 'success', 'done', n_ok, 'skipped', n_skip, 'group_done', n_sib, 'late_min', v_maxlate, 'penalty', v_pen_tot,
    'message', case when n_ok = 0 then 'Các mục này đã có người làm rồi ✅'
                    else format('Đã lưu %s mục%s%s%s', n_ok, case when n_sib > 0 then ' · dòng chung xong cho cả ca' else '' end,
                                case when v_maxlate > 0 then ' · trễ ' || public._mins_txt(v_maxlate) else '' end,
                                case when v_pen_tot > 0 then format(' · −%s⭐', v_pen_tot) else '' end) end);
end $$;

create or replace function public._combo_name(p_k text) returns text language sql immutable set search_path = '' as $$
  select case p_k when 'dau' then '🌅 Đầu ca' when 'cuoi' then '🌙 Cuối ca' when 'tt' then '📣 Truyền thông' when 'td' then '🎯 Thi đua' when 'vs' then '🧹 Vệ sinh tuần' else p_k end
$$;
revoke execute on function public.combo_submit(jsonb) from public, anon;
grant execute on function public.combo_submit(jsonb) to authenticated;

-- ===== Hành động cam kết (🏃 Chạy RS / ⏰ Tăng ca / 🎬 Quay video…) → dòng của thẻ 🎯 Thi đua (1 thẻ / NV / ngày, 1 ảnh chung) =====
create or replace function public._commit_job(p_staff text, p_title text, p_detail text, p_due timestamptz, p_start timestamptz, p_kind text, p_src text, p_by text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_bao boolean := coalesce(p_kind, '') = 'bao';
  v_cfrom date := coalesce((select (value #>> '{}')::date from public.settings where key = 'COMBO_FROM'), '2026-12-21'::date);
begin
  insert into public.jobs(title, detail, staff_id, due_at, start_at, proof, photo_min, photo_max, links_min, created_by, src, combo)
  values (left(p_title, 200),
          left(coalesce(p_detail, '') || case when v_bao then E'\n📲 BẮT BUỘC: báo cáo kết quả cam kết trên LINE nhóm doanh thu → chụp màn hình đã báo cáo, nộp vào thẻ này để hoàn tất công việc.'
                                              else E'\n📲 BẮT BUỘC: báo cáo trên LINE nhóm siêu thị → chụp màn hình báo cáo nộp vào thẻ này (Agent Thi Đua kiểm tra).' end, 2000),
          p_staff, p_due, p_start, 'photo', 1, 6, case when p_kind = 'video' then 1 else 0 end, p_by, p_src,
          case when not v_bao and (p_due at time zone 'Asia/Ho_Chi_Minh')::date >= v_cfrom then jsonb_build_object('k', 'td', 'm', 'photo', 'sh', false, 'pen', 0) end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public._commit_job(text, text, text, timestamptz, timestamptz, text, text, text) from public, anon, authenticated;

-- hành động cam kết đang mở, hạn từ COMBO_FROM → vào thẻ Thi đua
update public.jobs j set combo = jsonb_build_object('k', 'td', 'm', 'photo', 'sh', false, 'pen', 0)
 where j.status = 'todo' and j.src is null and j.combo is null and j.template_id is null
   and (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date >= '2026-12-21'
   and exists (select 1 from public.commitments c where j.id = any(c.job_ids));

-- ===== Không "🔔 Lần 2" / biên bản tự động cho thẻ gộp (chủ quản: trễ thì báo QL ở 🔔 Nên nhắc ai) =====
create or replace function public._late_auto()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it public.agent_items; j public.jobs; n2 int := 0; nv int := 0; v_due timestamptz; v_hm text; v_g text;
        v_type text := 'Không thực hiện đúng cam kết lần 2'; v_pts numeric := public.setting_num('VIOLATION_POINTS', 2);
        v_hours numeric := greatest(1, least(24, public.setting_num('LATE2_HOURS', 2))); s text; v_first text;
begin
  if coalesce((select value from public.settings where key = 'LATE2_AUTO'), 'true'::jsonb) = 'false'::jsonb then return jsonb_build_object('off', true); end if;
  v_hm := to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI');
  if v_hm < '06:30' or v_hm > '22:00' then return jsonb_build_object('quiet', true); end if;
  for it in select * from public.agent_items where kind = 'late' and status = 'open' and job_id is not null order by id for update skip locked loop
    select * into j from public.jobs where id = it.job_id for update;
    if j.id is null or j.status = 'done' or j.excused then continue; end if;
    -- D122: dòng của thẻ gộp → không báo lần 2 / không biên bản; đóng mục, QL nhắc ở 🔔 Nên nhắc ai
    if j.combo is not null then
      update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tro-ly', note = 'Thẻ gộp: không báo lần 2 (QL nhắc ở 🔔 Nên nhắc ai)', updated_at = now() where id = it.id;
      continue;
    end if;
    -- NV đang xin miễn / dời việc này → chờ QL quyết
    if exists (select 1 from public.agent_items a where a.status = 'open' and a.kind in ('req_excuse', 'req_delay') and a.job_id = j.id) then continue; end if;
    if coalesce(j.src, '') like 'late2:%' then
      -- ===== Lần 2 vẫn không làm → biên bản =====
      v_first := (select to_char(o.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') from public.jobs o where o.id = nullif(split_part(j.src, ':', 2), '')::bigint);
      update public.jobs set status = 'missed', note = left('Không thực hiện lần 2 — đã lập biên bản', 1000), updated_at = now()
       where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
      for s in select distinct x.staff_id from public.jobs x where (j.group_key is not null and x.group_key = j.group_key) or x.id = j.id loop
        insert into public.violations(staff_id, v_date, v_time, type, note, points, created_by, photos)
        values (s, public.vn_today(), (now() at time zone 'Asia/Ho_Chi_Minh')::time(0), v_type,
                left(format('Việc "%s": quá hạn lần 1%s, Trợ lý đã báo lần 2 hạn %s — vẫn không nộp và không xin miễn / ghi lý do.',
                       regexp_replace(j.title, '^🔔 Lần 2: ', ''), coalesce(' (hạn ' || v_first || ')', ''), to_char(j.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')), 1000),
                v_pts, 'tro-ly', '{}');
        insert into public.score_log(actor, staff_id, kind, action, detail, reason)
        values ('tro-ly', s, 'violation', 'add', jsonb_build_object('date', public.vn_today(), 'type', v_type, 'points', v_pts, 'job', j.id), 'Tự động: không thực hiện lần 2');
        nv := nv + 1;
      end loop;
      update public.agent_items set status = 'done', decided_at = now(), decided_by = 'tro-ly', note = 'Lần 2 vẫn không làm → đã lập biên bản', updated_at = now() where id = it.id;
      insert into public.agent_items(key, kind, urgent, needs_decision, staff_id, job_id, title, detail, data)
      values ('vio2:' || j.id, 'vio2', true, false, it.staff_id, j.id, '📄 Đã lập biên bản: ' || regexp_replace(j.title, '^🔔 Lần 2: ', ''),
              coalesce(it.detail, '') || ' · ' || v_type || ' (−' || v_pts || ' điểm). Xem ở 📋 Giao việc → 🗂️ CV → 📄 Biên bản; xoá biên bản nếu NV có lý do chính đáng.',
              jsonb_build_object('staff', it.data -> 'staff'))
      on conflict (key) do nothing;
    else
      -- ===== Lần 1 quá hạn → báo lần 2 =====
      v_due := now() + make_interval(mins => (v_hours * 60)::int);
      if to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') > '21:30' or (v_due at time zone 'Asia/Ho_Chi_Minh')::date > public.vn_today() then
        v_due := ((public.vn_today() + 1)::timestamp + time '10:00') at time zone 'Asia/Ho_Chi_Minh';
      end if;
      v_g := case when j.group_key is null then null else j.group_key || ':L2' end;
      insert into public.jobs(batch, type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss,
                              created_by, group_key, group_staff, links_min, src)
      select gen_random_uuid(), x.type_id, left('🔔 Lần 2: ' || x.title, 300),
             left('⚠️ Báo lần 2 (lần 1 hạn ' || to_char(x.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || ' chưa nộp). '
                  || 'Không làm được thì bấm 🙋 Xin miễn và GHI RÕ LÝ DO trước hạn. Quá hạn lần 2 sẽ tự lập biên bản "' || v_type || '".'
                  || coalesce(E'\n\n' || nullif(x.detail, ''), ''), 4000),
             x.staff_id, v_due, x.proof, x.photo_min, x.photo_max, x.checklist, 0, 0, 'tro-ly', v_g, x.group_staff, x.links_min, 'late2:' || x.id
        from public.jobs x where (j.group_key is not null and x.group_key = j.group_key) or x.id = j.id;
      update public.jobs set status = 'missed', note = left('Quá hạn lần 1 — đã báo lần 2, hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), 1000), updated_at = now()
       where status = 'todo' and ((j.group_key is not null and group_key = j.group_key) or id = j.id);
      update public.agent_items set status = 'approved', decided_at = now(), decided_by = 'tro-ly',
             note = 'Tự động báo lần 2, hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'), updated_at = now() where id = it.id;
      n2 := n2 + 1;
    end if;
  end loop;
  return jsonb_build_object('round2', n2, 'violations', nv);
end $$;
revoke all on function public._late_auto() from public, anon, authenticated;
