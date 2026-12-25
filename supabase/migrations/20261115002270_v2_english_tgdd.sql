-- D161 (25/12/2026, chủ quản): nhân viên TGDĐ học Tiếng Anh tự nguyện, không bắt buộc.
-- Dùng lại chế độ tự học của D146 (_en_free): không cần ca, không hạn, không nhắc, không đếm quên, không khoá đăng ký bận. Topzone giữ nguyên quy định cũ.
begin;
create or replace function public._en_rule() returns jsonb language sql stable security definer set search_path = '' as $$
  select '{"on": true, "from": "2026-12-24", "hm": "23:00", "warn": "20:30", "dept": "Topzone", "free": ["Quản Lý", "TGDĐ"], "days": 30, "pass": 80, "review": 5, "per": 3, "tests": [15, 30]}'::jsonb || coalesce((select value from public.settings where key = 'EN_RULE'), '{}'::jsonb);
$$;
revoke execute on function public._en_rule() from public, anon, authenticated;
commit;
