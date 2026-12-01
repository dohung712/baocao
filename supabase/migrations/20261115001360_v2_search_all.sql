-- 01/12/2026 D45b 🔎 Tìm kiếm nâng cấp (chủ quản: "tìm được tất cả những gì đang có trong database"):
--   search_all(p_words, p_from, p_to, p_staff, p_src) tìm chữ KHÔNG DẤU trên mọi bảng có nội dung, phân quyền ở máy chủ:
--   • Ai cũng thấy: việc lặp lại (mẫu), thông báo chữ chạy (đúng đối tượng), môn thi đua, tuyến / đợt tờ rơi, khu vệ sinh,
--     lịch roadshow, đăng ký vệ sinh, lịch PG (trừ chủ sở hữu), số doanh thu siêu thị (BI)
--   • NV chỉ thấy của MÌNH: công việc, Việc QL giao (được giao / bộ phận / toàn NV), TikTok, báo cáo ngày, đề xuất sao, cam kết,
--     Trợ lý top 1, điều chỉnh sao, thưởng nóng, doanh thu NV (thẻ BI)
--   • Chỉ QL / chủ sở hữu: biên bản, quỹ, link + file QL, Cố vấn, mục chờ duyệt
--   Nguồn "danh sách" (roadshow, vệ sinh, TikTok, báo cáo ngày, lịch PG, BI) chỉ chạy khi được gọi đích danh trong p_src.
create extension if not exists unaccent with schema extensions;

create or replace function public._fold(p text) returns text
language sql stable set search_path = '' as $$ select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p, ''))) $$;
-- mọi từ khoá (đã bỏ dấu) đều có trong chữ
create or replace function public._sm(p text, p_words text[]) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(array_length(p_words, 1), 0) = 0 or not exists (select 1 from unnest(p_words) w where strpos(public._fold(p), w) = 0)
$$;
-- đoạn chữ quanh từ khoá đầu tiên (≤ 160 ký tự)
create or replace function public._snip(p text, p_words text[]) returns text
language sql stable set search_path = '' as $$
  select case when coalesce(p, '') = '' then '' else
    (select case when pos <= 1 then left(p, 160) else '…' || substr(p, greatest(1, pos - 50), 160) end
       from (select coalesce((select min(nullif(strpos(public._fold(p), w), 0)) from unnest(coalesce(p_words, '{}')) w), 0) pos) x) end
$$;
revoke execute on function public._fold(text), public._sm(text, text[]), public._snip(text, text[]) from public, anon;
grant execute on function public._fold(text), public._sm(text, text[]), public._snip(text, text[]) to authenticated, service_role;

create or replace function public.search_all(p_words text[] default '{}', p_from date default null, p_to date default null, p_staff text[] default null, p_src text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.memberships; mgr boolean; owners text[]; v_dept text; v_w text[]; v_f timestamptz; v_t timestamptz; v_out jsonb := '[]'; v_text boolean;
  v_lim int := 30;
begin
  m := public._require_member();
  mgr := m.role in ('owner', 'manager');
  owners := array(select mm.staff_id from public.memberships mm where mm.role = 'owner' and mm.active and mm.staff_id is not null);
  v_dept := (select s.dept from public.staff s where s.id = m.staff_id);
  v_w := array(select public._fold(btrim(x)) from unnest(coalesce(p_words, '{}')) x where length(btrim(x)) >= 2);
  v_text := coalesce(array_length(v_w, 1), 0) > 0;
  v_f := case when p_from is null then null else public._vn_ts(p_from, '00:00') end;
  v_t := case when coalesce(p_to, p_from) is null then null else public._vn_ts(coalesce(p_to, p_from) + 1, '00:00') end;
  if not v_text and p_src is null then return '[]'::jsonb; end if;   -- không có chữ cũng không chọn nguồn → không quét bừa

  -- 📋 Công việc (NV: của mình)
  if (p_src is null and v_text) or 'jobs' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'jobs', 'id', j.id, 't', j.title, 'staff', j.staff_id, 'type', j.type_id,
        'd', to_char(j.due_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI'), 'st', j.status, 'late', j.late_min, 'exc', j.excused, 'note', j.note, 'rej', j.rejects, 'info', j.info,
        'nph', coalesce(jsonb_array_length(j.photos), 0), 'snip', public._snip(concat_ws(' · ', j.detail, j.note), v_w)) r
      from public.jobs j
     where (mgr or j.staff_id = m.staff_id) and (p_staff is null or j.staff_id = any(p_staff))
       and (v_f is null or j.due_at >= v_f) and (v_t is null or j.due_at < v_t) and public._sm(concat_ws(' ', j.title, j.detail, j.note), v_w)
     order by j.due_at desc limit 200) x), '[]');
  end if;
  -- 🔁 Việc lặp lại (mẫu)
  if (p_src is null and v_text) or 'tpl' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'tpl', 'id', t.id, 't', t.title, 'type', t.type_id, 'active', t.active, 'days', t.rule -> 'days', 'times', t.rule -> 'times', 'who', t.rule ->> 'who', 'stores', t.rule -> 'stores') r
      from public.job_templates t where public._sm(t.title, v_w) order by t.active desc, t.row_no limit 60) x), '[]');
  end if;
  -- 📌 Việc QL giao / triển khai (tasks)
  if p_src is null and v_text or 'tasks' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'tasks', 'id', k.id, 't', k.title, 'kind', k.kind, 'd', to_char(coalesce(k.deadline::timestamp, k.created_at at time zone 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD'),
        'st', k.status, 'snip', public._snip(concat_ws(' · ', k.summary, k.content, k.notes), v_w)) r
      from public.tasks k
     where (mgr or (m.staff_id = any(coalesce(k.assignees, '{}'))) or (v_dept = any(coalesce(k.depts, '{}'))) or (cardinality(coalesce(k.assignees, '{}')) = 0 and cardinality(coalesce(k.depts, '{}')) = 0))
       and (p_from is null or k.deadline between p_from and coalesce(p_to, p_from) or (k.created_at >= v_f and k.created_at < v_t)) and public._sm(concat_ws(' ', k.title, k.summary, k.content, k.notes, k.link_url), v_w)
     order by k.created_at desc limit v_lim) x), '[]');
  end if;
  -- 📢 Thông báo chữ chạy
  if (p_src is null and v_text) or 'ticker' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'ticker', 'id', c.id, 't', c.text, 'd', to_char(c.from_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 'to', to_char(c.to_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 'link', c.link) r
      from public.tickers c
     where (mgr or coalesce(c.audience, '["*"]'::jsonb) ? '*' or coalesce(c.audience, '[]'::jsonb) ? coalesce(v_dept, '-') or coalesce(c.audience, '[]'::jsonb) ? coalesce(m.staff_id, '-'))
       and public._sm(c.text, v_w) order by c.from_at desc limit v_lim) x), '[]');
  end if;
  -- 🏁 Môn thi đua (môn của tool + bảng thi đua siêu thị)
  if (p_src is null and v_text) or 'item' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'item', 'id', i.id, 't', i.name, 'store', i.store, 'target', i.target, 'bonus', i.bonus_star, 'pen', i.penalty_star, 'active', i.active, 'focus', i.focus) r
      from public.items i where public._sm(i.name, v_w) order by i.active desc, i.sort limit v_lim) x), '[]');
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'contest', 'id', c.id, 't', c.name, 'branch', c.branch, 'actual', c.actual, 'target', c.target, 'rate', c.rate_month, 'fc', c.forecast, 'rank', c.rank) r
      from public.store_contest c where public._sm(c.name, v_w) order by c.sort limit v_lim) x), '[]');
  end if;
  -- 📄 Tờ rơi: đợt, tuyến được phân, tuyến
  if (p_src is null and v_text) or 'flyer' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'flyer', 'id', ft.id, 't', ft.route_name, 'camp', fc.name, 'd', ft.due_date, 'hm', ft.due_hm, 'qty', ft.qty,
        'staff', (select array_agg(fa.staff_id) from public.flyer_assign fa where fa.task_id = ft.id), 'done', (select count(*) from public.flyer_assign fa where fa.task_id = ft.id and fa.done_at is not null)) r
      from public.flyer_tasks ft left join public.flyer_campaigns fc on fc.id = ft.campaign_id
     where (p_from is null or ft.due_date between p_from and coalesce(p_to, p_from)) and public._sm(concat_ws(' ', ft.route_name, fc.name), v_w)
       and (p_staff is null or exists (select 1 from public.flyer_assign fa where fa.task_id = ft.id and fa.staff_id = any(p_staff)))
     order by ft.due_date desc limit v_lim) x), '[]');
    if v_text then
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'route', 'id', fr.id, 't', fr.name, 'qty', fr.qty, 'people', fr.people, 'note', fr.note, 'map', fr.map_url, 'active', fr.active) r
        from public.flyer_routes fr where public._sm(concat_ws(' ', fr.name, fr.note), v_w) order by fr.active desc, fr.sort limit v_lim) x), '[]');
    end if;
  end if;
  -- 🧹 Khu vệ sinh (+ đăng ký vệ sinh theo ngày khi gọi đích danh)
  if (p_src is null and v_text) or 'zone' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'zone', 'id', z.id, 't', z.name, 'dept', z.dept, 'kind', z.kind, 'detail', z.detail, 'who', z.staff_text) r
      from public.clean_zones z where public._sm(concat_ws(' ', z.name, z.detail, z.staff_text, z.dept, z.kind), v_w) order by z.sort limit v_lim) x), '[]');
  end if;
  if 'clean' = any(coalesce(p_src, '{}')) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'clean', 'id', c.id, 'staff', c.staff_id, 'd', c.clean_date, 'reg', c.reg_time, 'rep', c.report_time, 'nph', cardinality(coalesce(c.photos, '{}'))) r
      from public.cleaning c where (mgr or c.staff_id = m.staff_id or not c.staff_id = any(owners)) and (p_staff is null or c.staff_id = any(p_staff))
       and (p_from is null or c.clean_date between p_from and coalesce(p_to, p_from)) order by c.clean_date desc limit 200) x), '[]');
  end if;
  -- 🏃 Roadshow (lịch chạy — như lịch ca, ai cũng xem được trừ chủ sở hữu)
  if 'rs' = any(coalesce(p_src, '{}')) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'rs', 'id', x.id, 'staff', x.staff_id, 'd', x.rs_date, 'hm', x.rs_time, 'km', x.km, 'min', x.minutes, 'rep', x.report_date, 'nph', cardinality(coalesce(x.photos, '{}')), 'moved', x.moved_from) r
      from public.roadshow x where (mgr or x.staff_id = m.staff_id or not x.staff_id = any(owners)) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or x.rs_date between p_from and coalesce(p_to, p_from)) order by x.rs_date, x.rs_time limit 200) x), '[]');
  end if;
  -- 🗓️ Lịch PG (giờ làm PG theo tuần)
  if 'pg' = any(coalesce(p_src, '{}')) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'pg', 'staff', g.staff_id, 'd', g.d, 'off', g.off, 'ranges', g.ranges, 'late', g.late) r
      from public.pg_schedule g where (mgr or g.staff_id = m.staff_id or not g.staff_id = any(owners)) and (p_staff is null or g.staff_id = any(p_staff))
       and (p_from is null or g.d between p_from and coalesce(p_to, p_from)) order by g.d limit 200) x), '[]');
  end if;
  -- 🎬 TikTok (NV: của mình)
  if 'tiktok' = any(coalesce(p_src, '{}')) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'tiktok', 'id', x.id, 'staff', x.staff_id, 'd', x.due, 'sub', x.submit_date, 'st', x.status, 'reward', x.reward, 'n', cardinality(coalesce(x.tiktok_links, '{}'))) r
      from public.tiktok_submissions x where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or x.due between p_from and coalesce(p_to, p_from)) order by x.due desc limit 200) x), '[]');
  end if;
  -- 📝 Báo cáo ngày (từng môn) — NV: của mình
  if (p_src is null and v_text) or 'daily' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'daily', 'id', x.id, 'staff', x.staff_id, 'd', x.report_date, 't', x.item_name, 'actual', x.actual, 'rate', x.rate_pct, 'star', x.star_change, 'st', x.status) r
      from public.daily_results x where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or x.report_date between p_from and coalesce(p_to, p_from)) and public._sm(x.item_name, v_w) order by x.report_date desc, x.staff_id limit 300) x), '[]');
  end if;
  -- ⭐ Đề xuất sao · thưởng nóng · điều chỉnh sao — NV: của mình
  if (p_src is null and v_text) or 'star' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'extra', 'id', x.id, 'staff', x.staff_id, 'd', x.report_date, 't', x.content, 'stars', x.stars, 'st', x.status) r
      from public.extra_proposals x where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or x.report_date between p_from and coalesce(p_to, p_from)) and public._sm(x.content, v_w) order by x.report_date desc limit v_lim) x), '[]');
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'hot', 'id', x.id, 'staff', x.staff_id, 'd', x.report_date, 't', x.item_name, 'reason', x.reason, 'stars', x.stars, 'st', x.status) r
      from public.hot_bonuses x where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or x.report_date between p_from and coalesce(p_to, p_from)) and public._sm(concat_ws(' ', x.item_name, x.reason), v_w) order by x.report_date desc limit v_lim) x), '[]');
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'stadj', 'id', x.id, 'staff', x.staff_id, 'd', to_char(x.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 't', x.reason, 'stars', x.delta, 'kind', x.kind) r
      from public.star_adjustments x where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (v_f is null or x.created_at >= v_f) and (v_t is null or x.created_at < v_t) and public._sm(x.reason, v_w) order by x.created_at desc limit v_lim) x), '[]');
  end if;
  -- 🎯 Cam kết — NV: của mình
  if (p_src is null and v_text) or 'commit' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'commit', 'id', x.id, 'staff', x.staff_id, 't', x.item, 'd', cr.round_date, 'st', x.status, 'now', x.pct_now, 'target', x.target_pct, 'new', x.pct_new, 'verdict', x.verdict,
        'snip', public._snip(concat_ws(' · ', x.report_text, x.qty, x.actions::text), v_w)) r
      from public.commitments x join public.commit_rounds cr on cr.id = x.round_id
     where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or cr.round_date between p_from and coalesce(p_to, p_from)) and public._sm(concat_ws(' ', x.item, x.report_text, x.qty, x.actions::text), v_w)
     order by cr.round_date desc limit 100) x), '[]');
  end if;
  -- 🏆 Trợ lý top 1 — NV: của mình
  if (p_src is null and v_text) or 'top1' = any(p_src) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'top1', 'id', x.id, 'staff', x.staff_id, 'd', x.d, 'snip', public._snip(coalesce(x.summary, x.text), v_w)) r
      from public.top1_reports x where (mgr or x.staff_id = m.staff_id) and (p_staff is null or x.staff_id = any(p_staff))
       and (p_from is null or x.d between p_from and coalesce(p_to, p_from)) and public._sm(concat_ws(' ', x.summary, x.text), v_w) order by x.d desc limit v_lim) x), '[]');
  end if;
  -- 💰 Doanh thu (thẻ BI NV mới nhất — NV: của mình · số siêu thị mọi người)
  if 'bi' = any(coalesce(p_src, '{}')) then
    v_out := v_out || coalesce((select jsonb_agg(r) from (select distinct on (b.staff_id) jsonb_build_object('src', 'bi', 'staff', b.staff_id, 'd', b.data_through, 'rev', b.data -> 'staff' -> 'revenue_qd',
        'target', b.data -> 'staff' -> 'revenue_target', 'pct', b.data -> 'staff' -> 'pct_target', 'rank', b.data -> 'staff' -> 'group_rank', 'size', b.data -> 'staff' -> 'group_size',
        'contest', b.data -> 'staff' -> 'contest_pct', 'passed', b.data -> 'staff' -> 'contest_passed', 'total', b.data -> 'staff' -> 'contest_total') r
      from public.bi_files b where b.kind = 'staff_card' and b.status = 'ok' and b.staff_id is not null and not coalesce((b.data -> '_check' ->> 'hold')::boolean, false)
       and (mgr or b.staff_id = m.staff_id) and (p_staff is null or b.staff_id = any(p_staff)) and (p_to is null or b.data_through <= coalesce(p_to, p_from))
     order by b.staff_id, b.data_through desc nulls last, b.processed_at desc) x), '[]');
    v_out := v_out || coalesce((select jsonb_agg(r) from (select distinct on (b.channel) jsonb_build_object('src', 'bistore', 'ch', b.channel, 'd', b.data_through, 'rev', b.data -> 'revenue' -> 'dt_qd',
        'target', b.data -> 'revenue' -> 'target', 'pct', b.data -> 'revenue' -> 'pct_target', 'fc', b.data -> 'revenue' -> 'forecast', 'el', b.data -> 'days_elapsed', 'tot', b.data -> 'days_total') r
      from public.bi_files b where b.kind = 'store_revenue' and b.status = 'ok' and b.channel is not null and not coalesce((b.data -> '_check' ->> 'hold')::boolean, false)
       and (p_to is null or b.data_through <= coalesce(p_to, p_from))
     order by b.channel, b.data_through desc nulls last, b.processed_at desc) x), '[]');
  end if;

  -- ===== Chỉ QL / chủ sở hữu =====
  if mgr then
    if (p_src is null and v_text) or 'viol' = any(p_src) then
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'viol', 'id', v.id, 'staff', v.staff_id, 'd', v.v_date, 'hm', to_char(v.v_time, 'HH24:MI'), 't', v.type, 'note', v.note, 'points', v.points) r
        from public.violations v where (p_staff is null or v.staff_id = any(p_staff)) and (p_from is null or v.v_date between p_from and coalesce(p_to, p_from))
         and public._sm(concat_ws(' ', v.type, v.note), v_w) order by v.v_date desc limit 100) x), '[]');
    end if;
    if (p_src is null and v_text) or 'fund' = any(p_src) then
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'fund', 'id', f.id, 't', f.title, 'd', f.tx_date, 'kind', f.kind, 'amount', f.amount, 'cat', f.category, 'person', f.person, 'note', f.note) r
        from public.fund_tx f where (p_from is null or f.tx_date between p_from and coalesce(p_to, p_from)) and public._sm(concat_ws(' ', f.title, f.category, f.person, f.note), v_w)
         order by f.tx_date desc limit 100) x), '[]');
    end if;
    if (p_src is null and v_text) or 'qlwork' = any(p_src) then
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'link', 'id', l.id, 't', l.title, 'url', l.url, 'grp', l.grp, 'note', l.note) r
        from public.ql_links l where public._sm(concat_ws(' ', l.title, l.url, l.grp, l.note), v_w) order by l.grp, l.sort limit v_lim) x), '[]');
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'file', 'id', q.id, 't', q.name, 'url', q.url, 'mime', q.mime, 'note', q.note, 'd', to_char(q.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')) r
        from public.ql_files q where public._sm(concat_ws(' ', q.name, q.note), v_w) order by q.created_at desc limit v_lim) x), '[]');
    end if;
    if p_src is null and v_text or 'advisor' = any(p_src) then
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'advisor', 'id', a.id, 'kind', a.kind, 'd', to_char(a.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 'snip', public._snip(a.text, v_w)) r
        from public.advisor_reports a where (v_f is null or a.created_at >= v_f) and (v_t is null or a.created_at < v_t) and public._sm(a.text, v_w) order by a.created_at desc limit 10) x), '[]');
    end if;
    if p_src is null and v_text or 'agent' = any(p_src) then
      v_out := v_out || coalesce((select jsonb_agg(r) from (select jsonb_build_object('src', 'agent', 'id', a.id, 'kind', a.kind, 't', a.title, 'staff', a.staff_id, 'st', a.status, 'd', to_char(a.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 'snip', public._snip(a.detail, v_w)) r
        from public.agent_items a where (p_staff is null or a.staff_id = any(p_staff)) and (v_f is null or a.created_at >= v_f) and (v_t is null or a.created_at < v_t)
         and public._sm(concat_ws(' ', a.title, a.detail, a.note), v_w) order by a.created_at desc limit v_lim) x), '[]');
    end if;
  end if;
  return v_out;
end $$;
revoke execute on function public.search_all(text[], date, date, text[], text[]) from public, anon;
grant execute on function public.search_all(text[], date, date, text[], text[]) to authenticated;
