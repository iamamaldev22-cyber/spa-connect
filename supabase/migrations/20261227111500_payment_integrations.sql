-- Razorpay order metadata is server-written only. Manual payment fields and
-- manual payment entry remain unchanged.
alter table public.payments
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text;

create unique index if not exists payments_razorpay_order_unique
  on public.payments (razorpay_order_id)
  where razorpay_order_id is not null;

create unique index if not exists payments_razorpay_payment_unique
  on public.payments (razorpay_payment_id)
  where razorpay_payment_id is not null;

create index if not exists booking_request_rate_limits_bucket_idx
  on public.booking_request_rate_limits (bucket_start);

revoke update on public.payments from authenticated;
grant select, insert, update on public.payments to service_role;

create or replace function public.claim_due_reminders(
  p_limit integer default 50,
  p_lease_seconds integer default 300
)
returns setof public.appointments
language sql
security definer
set search_path = ''
as $$
  with candidates as (
    select a.id
    from public.appointments a
    where a.reminder_at <= now()
      and a.reminder_sent_at is null
      and a.reminder_attempts < 5
      and a.status in ('Pending', 'Confirmed')
      and (a.reminder_claimed_until is null or a.reminder_claimed_until <= now())
    order by a.reminder_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  ),
  claimed as (
    update public.appointments a
    set reminder_claimed_until = now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds, 300), 1800))),
        reminder_attempts = a.reminder_attempts + 1
    from candidates c
    where a.id = c.id
    returning a.*
  )
  select * from claimed;
$$;
revoke all on function public.claim_due_reminders(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer, integer) to service_role;
