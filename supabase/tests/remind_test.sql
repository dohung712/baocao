-- D115 "🔔 Nên nhắc ai": _remind_rank (Edge, tin tóm tắt QL) + remind_suggest (QL xem trên tool)
\set ON_ERROR_STOP 1
insert into staff(id, name, dept) values ('rm1', 'NV Nhac Mot', 'Topzone'), ('rm2', 'NV Nhac Hai', 'Topzone') on conflict do nothing;
insert into memberships(email, role, staff_id, stores) values ('rm1@x.vn', 'employee', 'rm1', '{Topzone}') on conflict do nothing;
delete from jobs where staff_id in ('rm1', 'rm2');
-- rm1: 2 lần "Chụp kệ" quá hạn chưa nộp (×3 mỗi lần, lý do ghi tên 1 lần) · "Kiểm kê" bỏ lỡ hôm qua + "🔔 Lần 2: Kiểm kê" cũng bỏ lỡ → tính 1 việc (×2)
--      "Vệ sinh" bỏ lỡ nhưng Lần 2 đã nộp → không tính · 1 việc nộp trễ hôm nay (×1)
insert into jobs(id, title, staff_id, due_at, status, late_min) overriding system value values
  (990001, 'Chụp kệ', 'rm1', now() - interval '20 minutes', 'todo', 0),
  (990008, 'Chụp kệ', 'rm1', now() - interval '10 minutes', 'todo', 0),
  (990002, 'Kiểm kê', 'rm1', public._vn_ts(public.vn_today() - 1, '10:00'), 'missed', 0),
  (990003, '🔔 Lần 2: Kiểm kê', 'rm1', public._vn_ts(public.vn_today() - 1, '15:00'), 'missed', 0),
  (990004, 'Vệ sinh', 'rm1', public._vn_ts(public.vn_today() - 1, '09:00'), 'missed', 0),
  (990006, 'Nộp trễ', 'rm1', least(now() - interval '1 minute', public._vn_ts(public.vn_today(), '00:30')), 'done', 12),
  (990007, 'Việc xong', 'rm2', now() - interval '1 hour', 'done', 0);
insert into jobs(id, title, staff_id, due_at, status, src) overriding system value values (990005, '🔔 Lần 2: Vệ sinh', 'rm1', public._vn_ts(public.vn_today() - 1, '14:00'), 'done', 'late2:990004');
-- D149: rm3 nợ 1 việc quá hạn từ 5 ngày trước (vẫn phải nhắc) · việc bỏ lỡ 5 ngày trước thì không tính · việc nợ nhưng được miễn thì không tính
insert into staff(id, name, dept) values ('rm3', 'NV Nhac Ba', 'TGDĐ') on conflict do nothing;
insert into jobs(id, title, staff_id, due_at, status, excused) overriding system value values
  (990011, 'Chạy RS cũ', 'rm3', public._vn_ts(public.vn_today() - 5, '09:00'), 'todo', false),
  (990012, 'Bỏ lỡ cũ', 'rm3', public._vn_ts(public.vn_today() - 5, '09:00'), 'missed', false),
  (990013, 'Được miễn', 'rm3', public._vn_ts(public.vn_today() - 5, '09:00'), 'todo', true);
-- vòng cam kết đang chạy: rm1 chưa cam kết môn Sim (×2) · rm2 cam kết Laptop 100% mà mới 10% tới ngày 1 → 🔴 còn xa (×2)
delete from commit_rounds where created_by = 'remind-test';
insert into commit_rounds(round_date, next_date, deadline, report_at, items, created_by)
values (public.vn_today(), public.vn_today() + 3, now() + interval '1 hour', now() + interval '5 days', '{Sim,Laptop}', 'remind-test');
insert into commitments(round_id, staff_id, item, pct_now, status, target_pct, cur_pct, cur_through)
select id, 'rm1', 'Sim', 10, 'pending', null, null, null from commit_rounds where created_by = 'remind-test'
union all select id, 'rm2', 'Laptop', 10, 'committed', 100, 10, public.vn_today() from commit_rounds where created_by = 'remind-test';

do $$ declare a record; b record; begin
  select * into a from public._remind_rank() where staff_id = 'rm1';
  if a.score <> 3 * 2 + 2 + 1 + 2 then raise exception 'rm1 điểm sai: % (%)', a.score, a.reasons; end if;
  if a.job_ids <> array[990001, 990008]::bigint[] then raise exception 'rm1 job_ids sai: %', a.job_ids; end if;
  if not (a.reasons[1] = '⚠️ 2 việc quá hạn: Chụp kệ' and a.reasons[2] like '❌ 1 việc bỏ lỡ: Kiểm kê%' and a.reasons[3] like '🎯 chưa cam kết 1 môn: Sim%') then raise exception 'rm1 lý do sai: %', a.reasons; end if;
  select * into b from public._remind_rank() where staff_id = 'rm2';
  if b.score <> 2 or b.reasons[1] not like '🔴 cam kết còn xa 1 môn: Laptop%' then raise exception 'rm2 sai: % %', b.score, b.reasons; end if;
  select * into b from public._remind_rank() where staff_id = 'rm3';
  if b.score is distinct from 3 or b.job_ids <> array[990011]::bigint[] or b.reasons <> array['⚠️ 1 việc quá hạn: Chạy RS cũ'] then raise exception 'rm3 (việc nợ 5 ngày) sai: % % %', b.score, b.job_ids, b.reasons; end if;
  -- QL / chủ quản không bị xếp
  if exists (select 1 from public._remind_rank() r join public.memberships m on m.staff_id = r.staff_id and m.role in ('owner', 'manager') and m.active) then raise exception 'không xếp QL'; end if;
end $$;

-- chủ quản xem được, NV không gọi được
set role authenticated;
select set_config('request.jwt.claims', '{"email":"dohung712@gmail.com","role":"authenticated"}', false) \g /dev/null
do $$ begin
  if not exists (select 1 from public.remind_suggest() where staff_id = 'rm1') then raise exception 'chủ quản phải thấy rm1'; end if;
end $$;
select set_config('request.jwt.claims', '{"email":"rm1@x.vn","role":"authenticated"}', false) \g /dev/null
do $$ begin
  begin perform public.remind_suggest(); raise exception 'NV không được gọi remind_suggest';
  exception when others then if sqlerrm like 'NV không được%' then raise; end if; end;
  begin perform public._remind_rank(); raise exception 'NV không được gọi _remind_rank';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

delete from commit_rounds where created_by = 'remind-test';
delete from jobs where staff_id in ('rm1', 'rm2', 'rm3');
delete from memberships where email = 'rm1@x.vn';
delete from staff where id in ('rm1', 'rm2', 'rm3');
select 'remind_test OK';
