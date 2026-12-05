-- D11c Tờ rơi: không ghép nhiều người chung 1 tuyến đường, trừ tuyến Chợ (05/12/2026, chủ quản chốt):
--  • Vẫn chia đều tuyệt đối theo người: tổng tờ ÷ số người (lệch tối đa 1 tờ).
--  • Mỗi tuyến đường chỉ 1 người. Phần của 1 người lớn hơn số tờ 1 tuyến → người đó nhận thêm tuyến kế tiếp (2, 3 tuyến liền nhau).
--  • Số tờ trong danh mục là mức tối đa của tuyến: người nhận tuyến cuối chỉ phát đủ phần của mình, phần thừa của tuyến bỏ trống (không chia cho người khác).
--  • Chỉ tuyến có tên bắt đầu bằng "Chợ" mới chia cho nhiều người (theo cột Số người 1–4 trong danh mục) → đề xuất đi chung.
--  • Nếu giữ đúng số tờ danh mục mà không đủ tuyến cho mọi người: cho tuyến phát vượt 10 / 20 / 30% (trả over_pct, xem trước báo rõ).
--  • Chọn tuyến lâu chưa phát trước; lấy thêm tuyến tới khi đủ cho mọi người, rồi xếp theo thứ tự danh mục cho các tuyến của 1 người gần nhau.
create or replace function public.flyer_generate(p_qty int, p_start date default null, p_days int default null, p_deadline_hm text default null,
  p_exclude text[] default '{}', p_name text default null, p_together boolean default true, p_preview boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare m public.memberships; v_start date := coalesce(p_start, public.vn_today() + 1);
  v_hm text := coalesce(nullif(btrim(p_deadline_hm), ''), public.setting_text('FLYER_DEADLINE_HM', '20:00'));
  v_days int := coalesce(p_days, 3); v_end date; v_pool text[]; v_np int;
  a_id bigint[]; a_name text[]; a_map text[]; a_qty int[]; a_sort int[]; a_k int[]; v_nall int; v_cap int;
  c_ord int[]; s_r int[]; s_cap int[]; k_r int[]; k_s text[]; k_q int[];
  v_n int; v_i int; v_j int; v_k int; v_seg int; v_need int; v_x int; v_first int; v_sum int; v_rem int; v_tol int := 0; v_ok boolean := false;
  v_tasks jsonb := '[]'::jsonb; v_people jsonb; v_camp bigint; v_task bigint; t record; a record; v_name text; v_min int; v_max int; v_npl int;
begin
  m := public._flyer_mgr();
  if coalesce(p_qty, 0) < 1 then raise exception 'Nhập số lượng tờ rơi cần phát.'; end if;
  if v_hm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Giờ hạn không đúng (vd 20:00).'; end if;
  if v_start < public.vn_today() then raise exception 'Ngày bắt đầu không được ở quá khứ.'; end if;
  if v_days not between 1 and 7 then raise exception 'Số ngày của đợt từ 1 đến 7.'; end if;
  v_end := v_start + v_days - 1;
  -- người tham gia: ai lâu chưa phát xếp trước
  select array_agg(x.id order by x.last nulls first, x.sort, x.name) into v_pool from (
    select s.id, s.sort, s.name, (select max(ft.due_date) from public.flyer_assign fa join public.flyer_tasks ft on ft.id = fa.task_id where fa.staff_id = s.id) as last
    from public.staff s where not s.hidden and not (s.id = any(coalesce(p_exclude, '{}')))) x;
  v_np := coalesce(array_length(v_pool, 1), 0);
  if v_np = 0 then raise exception 'Chưa có nhân sự để chia.'; end if;
  -- tuyến đang bật, lâu chưa phát trước; chỉ Chợ mới được nhiều người
  select array_agg(r.id order by coalesce(r.last_used, date '1900-01-01'), r.sort, r.id), array_agg(r.name order by coalesce(r.last_used, date '1900-01-01'), r.sort, r.id),
      array_agg(r.map_url order by coalesce(r.last_used, date '1900-01-01'), r.sort, r.id), array_agg(r.qty order by coalesce(r.last_used, date '1900-01-01'), r.sort, r.id),
      array_agg(r.sort order by coalesce(r.last_used, date '1900-01-01'), r.sort, r.id),
      array_agg(case when btrim(r.name) ~* '^ch(ợ|Ợ|o)\s' then greatest(1, least(4, coalesce(r.people, 1))) else 1 end order by coalesce(r.last_used, date '1900-01-01'), r.sort, r.id)
    into a_id, a_name, a_map, a_qty, a_sort, a_k from public.flyer_routes r where r.active and r.qty > 0;
  v_nall := coalesce(array_length(a_id, 1), 0);
  v_cap := coalesce((select sum(x) from unnest(a_qty) x), 0);
  if v_cap < p_qty then raise exception 'Các tuyến đang bật chỉ có % tờ, thiếu % tờ so với % tờ cần phát. Thêm tuyến hoặc tăng số lượng tuyến.', v_cap, p_qty - v_cap, p_qty; end if;
  -- lấy dần n tuyến lâu chưa phát nhất cho tới khi mỗi người đủ phần mà không phải chung tuyến.
  -- Không đủ tuyến khi giữ đúng số tờ danh mục → thử cho tuyến phát vượt danh mục 10 / 20 / 30% (xem trước báo rõ)
  <<tol>> foreach v_tol in array array[0, 10, 20, 30] loop
    for v_n in 1 .. v_nall loop
      continue when (select sum(x) from unnest(a_qty[1:v_n]) x) * (100 + v_tol) < p_qty * 100;
      select array_agg(i order by a_sort[i], a_id[i]) into c_ord from generate_series(1, v_n) i;
      -- mỗi tuyến đường = 1 suất; chợ k người = k suất chia đều số tờ
      s_r := '{}'; s_cap := '{}';
      foreach v_i in array c_ord loop
        v_k := least(a_k[v_i], a_qty[v_i]);
        for v_j in 1 .. v_k loop
          s_r := s_r || v_i; s_cap := s_cap || (a_qty[v_i] / v_k + case when v_j <= a_qty[v_i] % v_k then 1 else 0 end);
        end loop;
      end loop;
      -- người thứ i nhận các suất liền nhau tới khi đủ phần (người sau sang suất mới, không chung tuyến);
      -- phần của người đó rải theo tỷ lệ số tờ các tuyến mình nhận (vd 59 tờ / 2 tuyến 50 → 30 + 29, không phải 50 + 9)
      k_r := '{}'; k_s := '{}'; k_q := '{}'; v_seg := 1; v_ok := true;
      <<ppl>> for v_i in 1 .. v_np loop
        v_need := p_qty / v_np + case when v_i <= p_qty % v_np then 1 else 0 end;
        continue when v_need = 0;
        v_first := v_seg; v_sum := 0;
        while v_sum * (100 + v_tol) < v_need * 100 loop
          if v_seg > coalesce(array_length(s_r, 1), 0) then v_ok := false; exit ppl; end if;
          v_sum := v_sum + s_cap[v_seg]; v_seg := v_seg + 1;
        end loop;
        v_rem := v_need - (select coalesce(sum(v_need * s_cap[j] / v_sum), 0)::int from generate_series(v_first, v_seg - 1) j);
        for v_j in v_first .. v_seg - 1 loop
          v_x := v_need * s_cap[v_j] / v_sum;
          if v_rem > 0 and v_need * s_cap[v_j] % v_sum > 0 then v_x := v_x + 1; v_rem := v_rem - 1; end if;
          if v_x > 0 then k_r := k_r || s_r[v_j]; k_s := k_s || v_pool[v_i]; k_q := k_q || v_x; end if;
        end loop;
      end loop;
      exit tol when v_ok;
    end loop;
  end loop;
  if not v_ok then
    raise exception 'Không đủ tuyến để mỗi người có tuyến riêng (đang bật % tuyến · % tờ, % người, mỗi người ~% tờ). Thêm tuyến, bớt người hoặc giảm số tờ.',
      v_nall, v_cap, v_np, ceil(p_qty::numeric / v_np)::int;
  end if;
  -- kế hoạch: tuyến (theo thứ tự danh mục) → người
  foreach v_i in array c_ord loop
    continue when not (v_i = any(k_r));
    v_tasks := v_tasks || jsonb_build_object('route_id', a_id[v_i], 'route_name', a_name[v_i], 'map_url', a_map[v_i],
      'qty', (select sum(u.q)::int from unnest(k_r, k_q) u(ri, q) where u.ri = v_i),
      'assigns', (select coalesce(jsonb_agg(jsonb_build_object('staff_id', x.sid, 'name', s.name, 'qty', x.q) order by x.ord), '[]'::jsonb)
        from (select u.sid, sum(u.q)::int q, min(p.ord) ord from unnest(k_r, k_s, k_q) u(ri, sid, q)
              join unnest(v_pool) with ordinality p(pid, ord) on p.pid = u.sid where u.ri = v_i group by u.sid) x join public.staff s on s.id = x.sid));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('staff_id', p.pid, 'name', s.name, 'qty', x.q, 'routes', x.n) order by p.ord), '[]'::jsonb), min(x.q), max(x.q), count(*)
    into v_people, v_min, v_max, v_npl
    from unnest(v_pool) with ordinality p(pid, ord) join public.staff s on s.id = p.pid
    cross join lateral (select sum(u.q)::int q, count(distinct u.ri)::int n from unnest(k_r, k_s, k_q) u(ri, sid, q) where u.sid = p.pid) x where x.q > 0;
  v_name := coalesce(nullif(btrim(p_name), ''), 'Đợt phát tờ rơi ' || to_char(v_start, 'DD/MM'));
  if p_preview then
    return jsonb_build_object('status', 'preview', 'name', v_name, 'total_qty', p_qty, 'start_date', v_start, 'end_date', v_end, 'deadline_hm', v_hm,
      'go_together', coalesce(p_together, true), 'tasks', v_tasks, 'people', v_people, 'min', v_min, 'max', v_max, 'over_pct', v_tol);
  end if;
  -- ghi đợt: mọi tuyến cùng hạn = ngày cuối đợt + giờ hạn
  insert into public.flyer_campaigns(name, total_qty, start_date, end_date, deadline_hm, created_by, go_together)
    values (v_name, p_qty, v_start, v_end, v_hm, m.email, coalesce(p_together, true)) returning id into v_camp;
  for t in select x.value as j from jsonb_array_elements(v_tasks) x loop
    insert into public.flyer_tasks(campaign_id, route_id, route_name, map_url, qty, due_date, due_hm)
      values (v_camp, (t.j ->> 'route_id')::bigint, t.j ->> 'route_name', t.j ->> 'map_url', (t.j ->> 'qty')::int, v_end, v_hm) returning id into v_task;
    insert into public.flyer_assign(task_id, staff_id, qty)
      select v_task, e.value ->> 'staff_id', (e.value ->> 'qty')::int from jsonb_array_elements(t.j -> 'assigns') e;
    update public.flyer_routes set last_used = v_start where id = (t.j ->> 'route_id')::bigint;
  end loop;
  for a in select fa.id from public.flyer_assign fa join public.flyer_tasks ft on ft.id = fa.task_id where ft.campaign_id = v_camp loop perform public._fl_job_sync_one(a.id); end loop;
  insert into public.audit_log(actor, action, target, details) values (m.email, 'FLYER_GENERATE', v_camp::text,
    jsonb_build_object('qty', p_qty, 'tasks', jsonb_array_length(v_tasks), 'people', v_npl, 'days', v_days, 'together', coalesce(p_together, true)));
  return jsonb_build_object('status', 'success', 'campaign_id', v_camp,
    'message', format('Đã tạo đợt %s tờ: %s người, mỗi người %s tờ, %s tuyến · phát %s → hạn chung %s %s',
      p_qty, v_npl, case when v_min = v_max then v_min::text else v_min || '–' || v_max end, jsonb_array_length(v_tasks), to_char(v_start, 'DD/MM'), to_char(v_end, 'DD/MM'), v_hm));
end $$;

revoke execute on function public.flyer_generate(int, date, int, text, text[], text, boolean, boolean) from public, anon;
grant execute on function public.flyer_generate(int, date, int, text, text[], text, boolean, boolean) to authenticated;
