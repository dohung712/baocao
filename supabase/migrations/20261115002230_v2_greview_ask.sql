-- D156 (25/12/2026, chủ quản) Duyệt khách đánh giá Google ngay trong Telegram. Chỉ máy chủ gọi: bot đã kiểm người bấm nằm trong TGBOT_ADMINS.
begin;
-- wait = khách chờ duyệt (kể cả cũ) · done = khách đã duyệt 14 ngày gần nhất, để không duyệt 2 lần cho cùng 1 đánh giá · revs = đánh giá đọc được từ Google 14 ngày gần nhất
create or replace function public.greview_ask() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'wait', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'staff', s.name, 'name', c.name, 'd', c.d) order by s.sort, s.id, c.id), '[]'::jsonb)
      from public.greview_claims c join public.staff s on s.id = c.staff_id where c.st = 'new'),
    'done', (select coalesce(jsonb_agg(c.name), '[]'::jsonb) from public.greview_claims c where c.st = 'ok' and c.d > public.vn_today() - 14),
    'revs', (select coalesce(jsonb_agg(jsonb_build_object('author', r.author, 'stars', r.stars, 'body', r.body, 'posted', r.posted) order by r.posted desc, r.id), '[]'::jsonb)
      from public.greview_reviews r where r.posted > public.vn_today() - 14));
$$;
-- Duyệt / không duyệt chỉ áp cho khách đang chờ; 'new' = hoàn tác. Trả về các khách đã đổi thật.
create or replace function public.greview_check_tg(p_ids bigint[], p_st text, p_email text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v text; r jsonb;
begin
  if p_st is null or p_st not in ('ok', 'no', 'new') then raise exception 'Không rõ kết quả.'; end if;
  select m.email into v from public.memberships m where lower(m.email) = lower(p_email) and m.active and m.role in ('owner', 'manager') limit 1;
  if v is null then raise exception 'Bot chưa gắn với tài khoản quản lý.'; end if;
  with u as (update public.greview_claims c set st = p_st, checked_by = case when p_st <> 'new' then v end, checked_at = case when p_st <> 'new' then now() end
      where c.id = any(p_ids) and (c.st = 'new') = (p_st <> 'new') returning c.id, c.name, c.staff_id)
    select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'staff', s.name) order by u.id), '[]'::jsonb) into r from u join public.staff s on s.id = u.staff_id;
  return r;
end $$;
revoke execute on function public.greview_ask(), public.greview_check_tg(bigint[], text, text) from public, anon, authenticated;
grant execute on function public.greview_ask(), public.greview_check_tg(bigint[], text, text) to service_role;
commit;
