-- D106: ảnh dự phòng Supabase ("sb:") tự chuyển về Google Drive khi Drive chạy lại + báo chủ quản khi kho dự phòng ≥ 500 MB.
-- 2 hàm chỉ cho Edge Function (service_role) gọi.
create or replace function public.sb_photo_jobs(p_limit int default 20)
returns table(id bigint) language sql stable security definer set search_path = public as $$
  select j.id from public.jobs j
  where j.photos_purged_at is null and jsonb_typeof(j.photos) = 'array' and j.photos::text like '%"sb:%'
  order by j.id limit greatest(1, least(coalesce(p_limit, 20), 200));
$$;
create or replace function public.sb_bucket_bytes()
returns bigint language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((metadata->>'size')::bigint), 0)::bigint from storage.objects where bucket_id = 'thidua-v2';
$$;
revoke all on function public.sb_photo_jobs(int) from public, anon, authenticated;
revoke all on function public.sb_bucket_bytes() from public, anon, authenticated;
grant execute on function public.sb_photo_jobs(int) to service_role;
grant execute on function public.sb_bucket_bytes() to service_role;
