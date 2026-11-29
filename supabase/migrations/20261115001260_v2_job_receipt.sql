-- D39 Biết chắc việc đã tới tay NV (29/11/2026, chủ quản chốt: "giao việc xong mà bị lỗi thì không ai làm"):
--   • 📬 Báo nhận: giao việc (app hoặc bot Telegram) → RECEIPT_AFTER_MIN (20) phút sau gửi NGƯỜI GIAO bảng từng NV:
--     đã làm / 👍 đã nhận / 👀 đã xem / 📲 thông báo tới máy / 🔕 chưa bật thông báo / chưa thấy  (Edge Function notify, _shared/receipt.ts)
--   • 👍 Đã nhận việc bắt buộc (jobs.ack_req): NV phải bấm "Đã nhận việc" ngoài việc nộp báo cáo; QL thấy ai đã xác nhận
--   • Báo ngay dòng việc lặp lại bị lỗi / việc tới giờ mà không giao được cho ai (receipt.ts, không cần bảng)
alter table public.jobs add column if not exists ack_req boolean not null default false;
alter table public.jobs add column if not exists ack_at timestamptz;

create table if not exists public.job_receipts (
  batch uuid primary key,
  created_by text not null default '',
  via text not null default 'app',          -- app · tg (bot Telegram)
  title text not null default '',
  created_at timestamptz not null default now(),
  report_at timestamptz not null,
  reported_at timestamptz,
  result jsonb
);
create index if not exists job_receipts_due_idx on public.job_receipts (report_at) where reported_at is null;
alter table public.job_receipts enable row level security;
revoke all on public.job_receipts from anon, authenticated;

-- Việc giao tay (có batch, không phải việc lặp lại / Roadshow / tờ rơi) → hẹn báo nhận
create or replace function public._job_receipt_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.job_receipts(batch, created_by, title, report_at)
  values (new.batch, coalesce(new.created_by, ''), left(coalesce(new.title, ''), 200),
          now() + make_interval(mins => greatest(5, least(240, public.setting_num('RECEIPT_AFTER_MIN', 20)::int))))
  on conflict (batch) do nothing;
  return null;
end $$;
drop trigger if exists jobs_receipt_new on public.jobs;
create trigger jobs_receipt_new after insert on public.jobs for each row
  when (new.batch is not null and new.template_id is null and new.src is null) execute function public._job_receipt_new();

-- QL bật "bắt buộc bấm Đã nhận" cho đợt việc vừa giao (gọi ngay sau job_assign)
create or replace function public.job_ack_require(p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; n int;
begin
  m := public._job_mgr();
  update public.jobs set ack_req = true where batch = p_batch and (created_by = m.email or m.role = 'owner');
  get diagnostics n = row_count;
  return jsonb_build_object('status', 'success', 'n', n);
end $$;

-- NV bấm 👍 Đã nhận việc (việc của mình, hoặc việc cả ca có tên mình)
create or replace function public.job_receive(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.memberships; n int;
begin
  m := public._require_member();
  if m.staff_id is null then raise exception 'Tài khoản chưa gắn mã nhân viên.'; end if;
  update public.jobs set ack_at = now(), seen_at = coalesce(seen_at, now())
   where id = p_id and ack_req and ack_at is null and (staff_id = m.staff_id or m.staff_id = any(group_staff));
  get diagnostics n = row_count;
  return jsonb_build_object('status', 'success', 'n', n, 'message', case when n > 0 then '👍 Đã báo quản lý: bạn đã nhận việc' else 'Việc này đã xác nhận trước đó' end);
end $$;

-- Bot Telegram: giao + (mặc định) bắt buộc Đã nhận + đánh dấu báo nhận gửi về Telegram
create or replace function public._bot_job_assign2(p jsonb, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public._bot_as(p_email);
  r := public.job_assign(p);
  if coalesce((p ->> 'ack')::boolean, false) and not coalesce((p ->> 'info')::boolean, false) then
    update public.jobs set ack_req = true where batch = (r ->> 'batch')::uuid;
  end if;
  update public.job_receipts set via = 'tg' where batch = (r ->> 'batch')::uuid;
  return r;
end $$;

insert into public.settings(key, value) values ('RECEIPT_AFTER_MIN', '20'::jsonb) on conflict (key) do nothing;

revoke execute on function public._job_receipt_new(), public._bot_job_assign2(jsonb, text) from public, anon, authenticated;
grant execute on function public._bot_job_assign2(jsonb, text) to service_role;
revoke execute on function public.job_ack_require(uuid), public.job_receive(bigint) from public, anon;
grant execute on function public.job_ack_require(uuid), public.job_receive(bigint) to authenticated;
