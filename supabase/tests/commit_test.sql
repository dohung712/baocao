-- D114 cam kết: không còn thẻ "🎯 Báo cáo kết quả cam kết"; tool tự chấm theo BI (_commit_autograde)
\set ON_ERROR_STOP 1
insert into staff(id, name, dept) values ('ck1', 'NV Cam Ket', 'Topzone') on conflict do nothing;
insert into memberships(email, role, staff_id, stores) values ('ck1@x.vn', 'employee', 'ck1', '{Topzone}') on conflict do nothing;
delete from commit_rounds where round_date = public.vn_today() + 30;
insert into commit_rounds(round_date, next_date, deadline, report_at, items, created_by)
values (public.vn_today() + 30, public.vn_today() + 34, now() + interval '1 hour', now() + interval '40 days', '{Sim,Laptop}', 'test');
insert into commitments(round_id, staff_id, item, pct_now, status)
select id, 'ck1', x, 10, 'pending' from commit_rounds, unnest(array['Sim', 'Laptop']) x where round_date = public.vn_today() + 30;

-- NV cam kết 2 môn: chỉ có thẻ hành động, không có thẻ 🎯
set role authenticated;
select set_config('request.jwt.claims', '{"email":"ck1@x.vn","role":"authenticated"}', false) \g /dev/null
do $$ declare c record; begin
  for c in select m.id from public.commitments m join public.commit_rounds r on r.id = m.round_id where r.round_date = public.vn_today() + 30 loop
    perform public.commit_save(c.id, 100, '', jsonb_build_array(jsonb_build_object('type', 'rs', 'due', now() + interval '1 day')));
  end loop;
end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.jobs where staff_id = 'ck1' and (src like 'commit:r%' or title like '🎯 Báo cáo%');
  if n <> 0 then raise exception 'không được tạo thẻ 🎯 Báo cáo kết quả nữa (có % thẻ)', n; end if;
  if exists (select 1 from public.commitments m join public.commit_rounds r on r.id = m.round_id
             where r.round_date = public.vn_today() + 30 and (m.status <> 'committed' or coalesce(array_length(m.job_ids, 1), 0) <> 1)) then
    raise exception 'mỗi môn phải có đúng 1 thẻ hành động'; end if;
end $$;

-- Tool chấm: Sim 50% < 100% → Chưa đạt, hành động còn dở → bỏ lỡ không trừ sao, mục "Việc trễ" đóng; Laptop 120% → Đạt
do $$ declare s public.commitments; l public.commitments; j public.jobs; x jsonb; v_star numeric; begin
  select m.* into s from public.commitments m join public.commit_rounds r on r.id = m.round_id where r.round_date = public.vn_today() + 30 and m.item = 'Sim';
  select m.* into l from public.commitments m join public.commit_rounds r on r.id = m.round_id where r.round_date = public.vn_today() + 30 and m.item = 'Laptop';
  insert into public.agent_items(key, kind, staff_id, job_id, title) values ('late:ck-test', 'late', 'ck1', s.job_ids[1], 'thử');
  x := public._commit_autograde(s.id, 50, public.vn_today());
  if x ->> 'verdict' <> 'chua' or (x ->> 'closed')::int <> 1 then raise exception 'chấm Sim sai: %', x; end if;
  select * into s from public.commitments where id = s.id;
  if s.status <> 'reported' or s.verdict <> 'chua' or s.pct_new <> 50 or s.report_text not like '🤖 Tool tự chấm theo BI%' then raise exception 'dòng Sim sai: % % % %', s.status, s.verdict, s.pct_new, s.report_text; end if;
  select * into j from public.jobs where id = s.job_ids[1];
  if j.status <> 'missed' or j.penalty <> 0 then raise exception 'hành động còn dở phải bỏ lỡ, không trừ sao: % %', j.status, j.penalty; end if;
  if (select status from public.agent_items where key = 'late:ck-test') <> 'done' then raise exception 'mục Việc trễ phải đóng theo'; end if;
  x := public._commit_autograde(l.id, 120, public.vn_today());
  if x ->> 'verdict' <> 'dat' then raise exception 'chấm Laptop sai: %', x; end if;
  -- chấm lại môn đã đạt (đã có achieved_at) thì bỏ qua
  update public.commitments set achieved_at = now() where id = l.id;
  if (public._commit_autograde(l.id, 10, public.vn_today()) ->> 'done')::boolean then raise exception 'môn đã hoàn tất không chấm lại'; end if;
  select coalesce(sum(delta), 0) into v_star from public.star_adjustments where staff_id = 'ck1';
  if v_star <> 0 then raise exception 'tự chấm không được trừ sao (đang %)', v_star; end if;
end $$;
-- NV không gọi được hàm chấm
set role authenticated;
do $$ begin
  begin perform public._commit_autograde(0, 1, null); raise exception 'NV không được gọi _commit_autograde';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

delete from agent_items where key = 'late:ck-test';
delete from commit_rounds where round_date = public.vn_today() + 30;
delete from jobs where staff_id = 'ck1';
delete from star_adjustments where staff_id = 'ck1';
delete from memberships where email = 'ck1@x.vn';
delete from staff where id = 'ck1';
select 'commit_test OK';
