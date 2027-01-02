-- D181 (02/01/2027, chủ quản): chỉ ghi khi có thay đổi. Trước đây rt_generate (5 phút / lần) và _rt_save_templates (30 phút / lần) ghi lại mọi dòng dù giống hệt,
--   mỗi lần ghi là realtime báo cho mọi điện thoại đang mở tải lại danh sách việc (hơn 1 triệu lượt ghi cho khoảng 5.000 việc).
--   Hai hàm giữ nguyên bản D170 và bản 30/11, chỉ thêm điều kiện "is distinct from". excluded đã qua trigger jobs_star_pen nên so đúng với dòng đang lưu.
begin;
create or replace function public.rt_generate(p_date date default null::date)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare d0 date := coalesce(p_date, public.vn_today()); t public.job_templates; r jsonb; dd date; tm jsonb; v_ti int; st record;
  v_due timestamptz; v_start timestamptz; v_lock timestamptz; v_ev timestamptz; v_eom date; v_hm text; v_slot int; v_ok boolean; v_gk text;
  v_keys text[] := '{}'; v_groups text[] := '{}'; n_new int := 0; n_del int := 0; v_detail text; v_stores text[]; v_who text; v_kind text;
  v_id bigint; v_isnew boolean; v_proof text; v_list text[]; v_pmin int; v_pen int; v_info boolean; v_ids text[]; v_step int;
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
    v_step := greatest(0, coalesce((r ->> 'pen_step')::int, 0));   -- D123: mỗi lần trễ sau trong tháng trừ thêm
    v_info := coalesce((r ->> 'info')::boolean, false);
    for dd in select generate_series(d0, d0 + greatest(coalesce((r ->> 'early_days')::int, 0), case when v_who = 'cleaning' and public._wl_day(d0) then 14 else 0 end), interval '1 day')::date loop
      v_eom := (date_trunc('month', dd) + interval '1 month - 1 day')::date;
      if jsonb_typeof(r -> 'days') = 'array' and not ((r -> 'days') @> to_jsonb(extract(dow from dd)::int)) then continue; end if;
      if jsonb_typeof(r -> 'dom') = 'array' and not ((r -> 'dom') @> to_jsonb(extract(day from dd)::int) or ((r -> 'dom') @> '-1'::jsonb and dd = v_eom)) then continue; end if;
      if coalesce(r ->> 'once', '') <> '' and dd <> (r ->> 'once')::date then continue; end if;
      if jsonb_typeof(r -> 'skip') = 'array' and ((r -> 'skip') ? to_char(dd, 'MM-DD') or (r -> 'skip') ? to_char(dd, 'YYYY-MM-DD')) then continue; end if;
      -- D122: cột "Gộp vào" (từ COMBO_FROM) → việc thành 1 dòng trong thẻ gộp của NV; "Bỏ" → không giao nữa
      v_combo := case when jsonb_typeof(r -> 'combo') = 'array' and jsonb_array_length(r -> 'combo') > 0 and dd >= v_cfrom and not (v_who = 'cleaning' and public._wl_day(dd)) then r -> 'combo' end;   -- D169: trực vệ sinh là thẻ riêng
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
            when v_who = 'staff' then st.id = any(v_ids) and (not coalesce((r ->> 'need_shift')::boolean, false)   -- D170: chỉ định người + có ca hôm đó mới giao
              or (cardinality(coalesce(st.slots, '{}')) > 0 or (not st.has_row and not st.has_any)) and not exists (select 1 from public.busy b where b.staff_id = st.id and b.busy_date = dd and b.type = 'OFF'))
            when v_who = 'cleaning' then exists (select 1 from public.cleaning c where c.staff_id = st.id and c.clean_date = dd)
              and not (public._wl_day(dd) and exists (select 1 from public.jobs x where x.template_id = t.id and x.staff_id = st.id and (x.status <> 'todo' or x.rejects > 0) and (x.due_at at time zone 'Asia/Ho_Chi_Minh')::date = dd))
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
          if v_min_after > 0 and v_hm is not null and not (v_who = 'staff' and coalesce((r ->> 'need_shift')::boolean, false)) then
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
          if v_who = 'cleaning' and public._wl_day(dd) then v_start := public._vn_ts(dd, '00:00'); end if;   -- D169: thấy thẻ từ lúc đăng ký, tới ngày trực mới nộp
          if v_start >= v_due then v_start := null; end if;
          continue when exists (select 1 from public.jobs x where x.template_id = t.id and x.staff_id = st.id and (x.moved ->> 'from')::timestamptz = v_due);   -- D169: đã dời hạn thì không giao lại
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
              continue when v_ck is null or v_ck not in ('dau', 'cuoi', 'tt', 'vs', 'vscn');
              continue when v_ck not in ('vs', 'vscn') and v_span is null;   -- không có ca hôm đó → không có thẻ ca
              v_cdue := case v_ck when 'dau' then public._vn_ts(dd, v_span ->> 's') + interval '30 minutes'
                                  when 'cuoi' then public._vn_ts(dd, v_span ->> 'e') - case when public._wl_day(dd) then interval '0' else interval '15 minutes' end   -- D169: hạn = giờ tan ca
                                  when 'tt' then public._vn_ts(dd, v_span ->> 'm') else v_due end;
              v_cstart := case v_ck when 'cuoi' then public._vn_ts(dd, v_span ->> 'e') - interval '75 minutes'
                                    when 'vscn' then coalesce(v_start, v_cdue - interval '60 minutes')   -- D123 🧽 Vệ sinh cuối ngày: hạn giờ trong sheet (22:00)
                                    when 'vs' then coalesce(v_start, case when v_span is not null then public._vn_ts(dd, v_span ->> 's') end)
                                    else public._vn_ts(dd, v_span ->> 's') - interval '15 minutes' end;
              if v_cstart >= v_cdue then v_cstart := null; end if;
              v_cm := coalesce(nullif(v_c ->> 'm', ''), case v_ck when 'dau' then 'tick'
                        when 'tt' then case when v_kind = 'each' and v_who <> 'rotate' then 'att' else 'tick' end
                        else case v_proof when 'check' then 'check' when 'photo' then 'photo' else 'tick' end end);
              if v_cm = 'check' and cardinality(v_list) = 0 then v_cm := 'tick'; end if;
              v_shared := v_kind = 'group' or v_who = 'rotate';
              v_ih := coalesce(v_hm, to_char(v_due0 at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'));
              v_blk := case when v_ck in ('cuoi', 'vs', 'vscn') then case when public._hm_min(v_ih) < 15 * 60 then 'S' else 'T' end
                            else case when to_char(v_cdue at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') < '15:00' then 'S' else 'T' end end;
              v_keys := v_keys || format('%s|%s|%s', t.id, st.id, v_cdue);
              continue when v_cdue <= now();
              v_gk := case when v_shared then format('%s|%s|%s|%s|%s', t.id, dd, v_ck, v_blk, st.store) end;
              v_id := null; v_isnew := false;
              insert into public.jobs(type_id, title, detail, staff_id, due_at, proof, photo_min, photo_max, checklist, pen_late, pen_miss, template_id, group_key,
                                      links_min, start_at, lock_at, info, event_at, pushed_at, created_by, combo)
              values (t.type_id, t.title, v_detail, st.id, v_cdue, case v_cm when 'photo' then 'photo' when 'check' then 'check' else 'none' end,
                      case when v_cm = 'photo' then greatest(1, v_pmin) when v_cm = 'check' and v_ck = 'vscn' then v_pmin else 0 end, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6), v_pmin)),
                      case when v_cm = 'check' then v_list else '{}' end, 0, 0, t.id, v_gk, 0, v_cstart, case when v_ck = 'vscn' then v_lock end, false, null, now(), 'lap-lai',
                      jsonb_build_object('k', v_ck, 'm', v_cm, 'sh', v_shared, 'b', v_blk, 'pen', v_pen) || case when v_step > 0 then jsonb_build_object('step', v_step) else '{}'::jsonb end)
              on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                      links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                      photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = 0, pen_miss = 0, lock_at = excluded.lock_at, info = false, event_at = null, combo = excluded.combo
                where public.jobs.status = 'todo'   -- D181: giống hệt thì không ghi
                  and (public.jobs.title, public.jobs.detail, public.jobs.group_key, public.jobs.links_min, public.jobs.start_at, public.jobs.type_id, public.jobs.proof, public.jobs.photo_min, public.jobs.photo_max, public.jobs.checklist, public.jobs.pen_late, public.jobs.pen_miss, public.jobs.lock_at, public.jobs.info, public.jobs.event_at, public.jobs.combo)
                    is distinct from (excluded.title, excluded.detail, excluded.group_key, excluded.links_min, excluded.start_at, excluded.type_id, excluded.proof, excluded.photo_min, excluded.photo_max, excluded.checklist, 0, 0, excluded.lock_at, false, null::timestamptz, excluded.combo)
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
          values (t.type_id, case when v_who = 'cleaning' and public._wl_day(dd) then 'Trực vệ sinh theo lịch đăng ký' else t.title end, v_detail, st.id, v_due, v_proof, v_pmin, least(10, greatest(1, coalesce((r ->> 'photo_max')::int, 6))),
                  case when v_proof = 'check' then v_list else '{}' end, v_pen, case when v_lock is not null then v_pen else 0 end, t.id, v_gk,
                  greatest(0, coalesce((r ->> 'links_min')::int, 0)), v_start, v_lock, v_info, v_ev, now(), 'lap-lai')
          on conflict (template_id, staff_id, due_at) where template_id is not null do update set title = excluded.title, detail = excluded.detail, group_key = excluded.group_key,
                  links_min = excluded.links_min, start_at = excluded.start_at, type_id = excluded.type_id, proof = excluded.proof, photo_min = excluded.photo_min,
                  photo_max = excluded.photo_max, checklist = excluded.checklist, pen_late = excluded.pen_late, pen_miss = excluded.pen_miss,
                  lock_at = excluded.lock_at, info = excluded.info, event_at = excluded.event_at, combo = null
            where public.jobs.status = 'todo'   -- D181: giống hệt thì không ghi
              and (public.jobs.title, public.jobs.detail, public.jobs.group_key, public.jobs.links_min, public.jobs.start_at, public.jobs.type_id, public.jobs.proof, public.jobs.photo_min, public.jobs.photo_max, public.jobs.checklist, public.jobs.pen_late, public.jobs.pen_miss, public.jobs.lock_at, public.jobs.info, public.jobs.event_at, public.jobs.combo)
                is distinct from (excluded.title, excluded.detail, excluded.group_key, excluded.links_min, excluded.start_at, excluded.type_id, excluded.proof, excluded.photo_min, excluded.photo_max, excluded.checklist, excluded.pen_late, excluded.pen_miss, excluded.lock_at, excluded.info, excluded.event_at, null::jsonb)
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
     and (j.due_at at time zone 'Asia/Ho_Chi_Minh')::date between d0 and d0 + 14
     and not (format('%s|%s|%s', j.template_id, j.staff_id, j.due_at) = any(v_keys));
  get diagnostics n_del = row_count;
  update public.jobs j set group_staff = g.ids
    from (select group_key, array_agg(staff_id order by staff_id) ids from public.jobs where group_key = any(v_groups) group by group_key) g
   where j.group_key = g.group_key and j.group_staff is distinct from g.ids;
  return jsonb_build_object('status', 'success', 'new', n_new, 'removed', n_del, 'date', d0);
end $function$;

create or replace function public._rt_save_templates(p_rows jsonb, p_actor text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_type bigint; n int := 0; v_off int; v_name text;
begin
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu không hợp lệ.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_type := null; v_name := left(btrim(coalesce(r ->> 'type', '')), 60);
    if v_name <> '' then
      select id into v_type from public.job_types where lower(btrim(name)) = lower(v_name) order by id limit 1;
      if v_type is null then
        insert into public.job_types(name, icon, sort, tg) values (v_name, coalesce(nullif(r ->> 'icon', ''), '🔁'), 20, coalesce((r -> 'rule' ->> 'tg')::boolean, true))
        on conflict (name) do update set active = true returning id into v_type;
      else
        update public.job_types set tg = coalesce((r -> 'rule' ->> 'tg')::boolean, tg), active = true
         where id = v_type and (tg, active) is distinct from (coalesce((r -> 'rule' ->> 'tg')::boolean, tg), true);   -- D181: giống hệt thì không ghi
      end if;
    end if;
    insert into public.job_templates(key, row_no, title, rule, raw, type_id, active, updated_at)
    values (r ->> 'key', coalesce((r ->> 'row')::int, 0), left(r ->> 'title', 200), coalesce(r -> 'rule', '{}'::jsonb), coalesce(r -> 'raw', '{}'::jsonb), v_type, true, now())
    on conflict (key) do update set row_no = excluded.row_no, title = excluded.title, rule = excluded.rule, raw = excluded.raw, type_id = excluded.type_id, active = true, updated_at = now()
      where (public.job_templates.row_no, public.job_templates.title, public.job_templates.rule, public.job_templates.raw, public.job_templates.type_id, public.job_templates.active)
        is distinct from (excluded.row_no, excluded.title, excluded.rule, excluded.raw, excluded.type_id, true);
    n := n + 1;
  end loop;
  update public.job_templates set active = false, updated_at = now()
   where active and key not in (select x ->> 'key' from jsonb_array_elements(p_rows) x);
  get diagnostics v_off = row_count;
  insert into public.settings(key, value, updated_by) values ('RT_LAST', jsonb_build_object('at', now(), 'by', p_actor, 'n', n, 'off', v_off), p_actor)
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('status', 'success', 'n', n, 'off', v_off);
end $$;
commit;
