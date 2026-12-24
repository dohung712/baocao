-- D150 (24/12/2026, chủ quản) Báo cáo Đánh giá Google mỗi tối qua Telegram riêng của quản lý: nhân viên báo bao nhiêu, map thật bao nhiêu, ai viết gì.
--  greview_reviews: đánh giá thật đọc được từ trang quản lý Google (web) hoặc thư Google báo (mail). Nội dung công khai trên map, không phải số liệu nhân viên.
--  Ghi qua greview_put (chỉ máy chủ gọi), đọc qua greview_tg.
begin;
create table if not exists public.greview_reviews (
  id bigint generated always as identity primary key, author text not null check (length(author) between 1 and 120),
  stars int check (stars between 1 and 5), body text not null default '', posted date not null, src text not null check (src in ('web', 'mail')), seen_at timestamptz not null default now());
create index if not exists greview_reviews_seen on public.greview_reviews (seen_at);
create index if not exists greview_reviews_author on public.greview_reviews (lower(author), posted);
alter table public.greview_reviews enable row level security;
revoke all on public.greview_reviews from public, anon, authenticated;
grant all on public.greview_reviews to service_role;

-- Ghi số đọc được từ Google. p_total trống = lần này không đọc được số tổng. p_rows: [{author, stars, body, posted, src}], gửi lại nhiều lần không bị trùng:
-- cùng tên, ngày đăng lệch tối đa 3 ngày (Google ghi "2 ngày trước" nên ngày chỉ gần đúng) thì coi là 1 đánh giá, giữ nội dung dài hơn (thư Google cắt ngắn).
create or replace function public.greview_put(p_total int, p_rating numeric, p_rows jsonb default '[]'::jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t date := public.vn_today(); v int; e jsonb; v_name text; v_body text; v_star int; v_day date; v_src text; v_id bigint; n_new int := 0; n_old int := 0; n_bad int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('greview_put'));
  if p_total is not null then
    if p_total < 0 or p_rating is null or p_rating not between 1 and 5 then raise exception 'Số tổng hoặc số sao không hợp lệ.'; end if;
    select x.total into v from public.greview_days x where x.d < t order by x.d desc limit 1;
    if v is not null and abs(p_total - v) > 300 then raise exception 'Lệch % so với lần trước (%), không ghi.', abs(p_total - v), v; end if;
    insert into public.greview_days as g (d, total, rating, low, updated_by, updated_at) values (t, p_total, p_rating, 0, 'Google', now())
      on conflict (d) do update set total = excluded.total, rating = excluded.rating, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'Danh sách đánh giá không hợp lệ hoặc quá 200 dòng.'; end if;
  for e in select value from jsonb_array_elements(p_rows) loop
    v_name := left(btrim(regexp_replace(coalesce(e ->> 'author', ''), '\s+', ' ', 'g')), 120); v_body := left(btrim(coalesce(e ->> 'body', '')), 2000);
    v_star := case when e ->> 'stars' ~ '^[1-5]$' then (e ->> 'stars')::int end; v_src := case when e ->> 'src' = 'mail' then 'mail' else 'web' end;
    begin v_day := (e ->> 'posted')::date; exception when others then v_day := null; end;
    if v_name = '' or v_day is null or v_day > t then n_bad := n_bad + 1; continue; end if;
    select r.id into v_id from public.greview_reviews r where lower(r.author) = lower(v_name) and abs(r.posted - v_day) <= 3 order by abs(r.posted - v_day), r.id limit 1;
    if v_id is null then
      insert into public.greview_reviews(author, stars, body, posted, src) values (v_name, v_star, v_body, v_day, v_src); n_new := n_new + 1;
    else
      update public.greview_reviews r set stars = coalesce(v_star, r.stars), body = case when length(v_body) > length(r.body) then v_body else r.body end where r.id = v_id; n_old := n_old + 1;
    end if;
  end loop;
  return jsonb_build_object('total', p_total, 'new', n_new, 'old', n_old, 'bad', n_bad);
end $$;

-- Số liệu cho tin Telegram, tính từ lần tự gửi trước (chưa gửi lần nào: từ đầu ngày hôm qua) tới bây giờ, để khách ghi sau giờ gửi hôm trước không bị sót.
-- revs = đánh giá mới đọc được trong kỳ · recent = tên đánh giá 14 ngày gần nhất, để đối chiếu tên nhân viên báo
create or replace function public.greview_tg() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t date := public.vn_today(); f timestamptz; a public.greview_days; p public.greview_days;
begin
  select max(l.sent_at) into f from public.notify_log l where l.kind = 'greview' and l.ok;
  f := coalesce(f, public._vn_ts(t - 1, '00:00'));
  select * into a from public.greview_days x where x.d <= t order by x.d desc limit 1;
  select * into p from public.greview_days x where x.d < a.d order by x.d desc limit 1;
  return jsonb_build_object('on', coalesce((public._greview_cfg() ->> 'on')::boolean, false), 'date', t, 'from', f, 'stat', public._greview_stat(),
    'map', case when a.d is not null then jsonb_build_object('d', a.d, 'at', a.updated_at, 'total', a.total, 'rating', a.rating, 'prev', p.total, 'prevd', p.d) end,
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('staff', s.name, 'name', c.name, 'st', c.st, 'at', c.at) order by s.sort, s.id, c.id), '[]'::jsonb)
      from public.greview_claims c join public.staff s on s.id = c.staff_id where c.at > f),
    'wait', (select count(*) from public.greview_claims c where c.st = 'new'),
    'hits', (select count(*) from public.greview_hits h where h.at > f),
    'revs', (select coalesce(jsonb_agg(jsonb_build_object('author', r.author, 'stars', r.stars, 'body', r.body, 'posted', r.posted) order by r.stars nulls last, r.posted, r.id), '[]'::jsonb) from public.greview_reviews r where r.seen_at > f),
    'recent', (select coalesce(jsonb_agg(distinct r.author), '[]'::jsonb) from public.greview_reviews r where r.posted > t - 14));
end $$;

revoke execute on function public.greview_put(int, numeric, jsonb), public.greview_tg() from public, anon, authenticated;
grant execute on function public.greview_put(int, numeric, jsonb), public.greview_tg() to service_role;
commit;
