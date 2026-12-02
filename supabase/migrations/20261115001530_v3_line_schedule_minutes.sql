-- Giữ chu kỳ 5 phút và chạy vào các mốc :00, :05, …, :30.
do $$
begin
  if exists(select 1 from pg_extension where extname = 'pg_cron')
     and exists(select 1 from pg_extension where extname = 'pg_net') then
    perform cron.alter_job(jobid, '*/5 * * * *')
    from cron.job
    where jobname = 'super351-tick';
    if not found then raise exception 'Không tìm thấy lịch Super App 351'; end if;
  end if;
end $$;
