-- D98 ⏰ Việc trễ chưa nộp: Trợ lý TỰ báo NV lần 2 → lần 2 vẫn không làm thì TỰ lập biên bản
--   Lần 1 quá hạn (mục "late" trong 📥 Duyệt) → tạo việc "🔔 Lần 2: …" hạn +LATE2_HOURS giờ (mặc định 2; quá 21:30 thì 10:00 sáng hôm sau),
--     việc cũ ghi bỏ lỡ "Quá hạn lần 1 — đã báo lần 2". NV nhận thông báo như việc mới. Không làm được → 🙋 Xin miễn, ghi rõ lý do.
--   Việc "Lần 2" quá hạn mà không có đơn xin miễn / dời đang chờ → ghi bỏ lỡ "Không thực hiện lần 2" + biên bản
--     "Không thực hiện đúng cam kết lần 2" (trừ VIOLATION_POINTS như biên bản thường) + mục 🔵 Cần biết cho QL.
--   Tắt: settings LATE2_AUTO = false (QL vẫn tự bấm ↩️ Cho nộp bù / 📝 Ghi trễ / 🆓 Miễn như cũ).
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

-- thêm loại lỗi vào danh sách biên bản
update public.settings set value = value || to_jsonb('Không thực hiện đúng cam kết lần 2'::text)
 where key = 'VIOLATION_TYPES' and jsonb_typeof(value) = 'array' and not value ? 'Không thực hiện đúng cam kết lần 2';

-- chạy mỗi 5 phút (lệch 1 phút sau lượt Trợ lý)
select cron.unschedule('thidua-late2') where exists (select 1 from cron.job where jobname = 'thidua-late2');
select cron.schedule('thidua-late2', '1-59/5 * * * *', 'select public._late_auto()');
