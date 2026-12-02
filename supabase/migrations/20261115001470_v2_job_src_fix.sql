-- 02/12/2026 D53: job_submit trước đây chặn MỌI việc có src ("nộp ở trang Tờ rơi") → việc dời lịch (moved:) / nộp bù (late:) không nộp được.
-- Nay chỉ chặn việc thật sự nộp ở trang khác (Roadshow, Tờ rơi) và việc tool tự hoàn thành (ảnh BI, đăng ký vệ sinh, cam kết, môn trọng tâm).
do $mig$
declare d text := pg_get_functiondef('public.job_submit(bigint,jsonb,integer[],text,text[])'::regprocedure); a text := $q$if j.src is not null and j.status <> 'done' then$q$;
begin
  if position(a in d) = 0 then raise exception 'job_submit: không thấy đoạn cần sửa'; end if;
  d := replace(d, a, $q$if j.src ~ '^(race|bi):' and j.status <> 'done' then raise exception 'Việc này tự xong khi tool đọc được ảnh BI — bấm 📊 Cập nhật số hôm nay để tải ảnh.'; end if;
  if j.src ~ '^(clreg|clmake):' and j.status <> 'done' then raise exception 'Việc này tự xong khi bạn đăng ký lịch — mở 🧹 Đăng ký vệ sinh.'; end if;
  if j.src ~ '^(commit|focus):' and j.status <> 'done' then raise exception 'Việc này làm ở trang 🎯 Cam kết.'; end if;
  if j.src ~ '^(rs|fl):' and j.status <> 'done' then$q$);
  execute d;
end $mig$;
