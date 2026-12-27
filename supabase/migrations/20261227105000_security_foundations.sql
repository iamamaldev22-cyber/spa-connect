-- Apply after the root schema.sql. This migration adds workspace roles,
-- server-only booking throttling, and an atomic reminder-claim primitive.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create table if not exists public.business_memberships (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'receptionist', 'therapist')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index if not exists business_memberships_user_idx
  on public.business_memberships (user_id, business_id);

alter table public.staff
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create unique index if not exists staff_business_user_unique
  on public.staff (business_id, user_id)
  where user_id is not null;

alter table public.appointments
  add column if not exists reminder_sent_at timestamptz,
  add column if not exists reminder_attempts integer not null default 0,
  add column if not exists reminder_claimed_until timestamptz;

create index if not exists appointments_due_reminders_idx
  on public.appointments (reminder_at)
  where reminder_at is not null and reminder_sent_at is null;

-- No client role gets access to this table. The Edge Function uses service_role.
create table if not exists public.booking_request_rate_limits (
  phone_hash text not null,
  bucket_start timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (phone_hash, bucket_start)
);
alter table public.booking_request_rate_limits enable row level security;
revoke all on public.booking_request_rate_limits from public, anon, authenticated;
grant insert, delete on public.booking_request_rate_limits to service_role;

-- Security-definer role lookup is in the non-exposed `private` schema. Pin the
-- search path and qualify every relation to avoid search_path substitution.
create or replace function private.has_business_role(
  p_business_id uuid,
  p_allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_allowed_roles)
  );
$$;
revoke all on function private.has_business_role(uuid, text[]) from public, anon;
grant execute on function private.has_business_role(uuid, text[]) to authenticated;

alter table public.business_memberships enable row level security;
drop policy if exists "Users can read their memberships" on public.business_memberships;
create policy "Users can read their memberships" on public.business_memberships
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_business_role(business_id, array['owner', 'manager'])
  );

-- Existing owners retain access. New owners are added by the business insert
-- trigger below, including workspaces created by the app's first-login fallback.
insert into public.business_memberships (business_id, user_id, role)
select b.id, b.owner_id, 'owner'
from public.businesses b
on conflict (business_id, user_id) do nothing;

create or replace function public.add_business_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.business_memberships (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (business_id, user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.add_business_owner_membership() from public, anon, authenticated;
drop trigger if exists add_business_owner_membership on public.businesses;
create trigger add_business_owner_membership
  after insert on public.businesses
  for each row execute function public.add_business_owner_membership();

-- Keep the existing email-confirmation signup flow and ensure that an owner
-- membership exists when the business is created by the auth.users trigger.
create or replace function public.create_business_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_business_id uuid;
begin
  insert into public.businesses (owner_id, name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'business_name'), ''), 'My Spa')
  )
  on conflict (owner_id) do nothing
  returning id into new_business_id;

  if new_business_id is null then
    select b.id into new_business_id
    from public.businesses b
    where b.owner_id = new.id;
  end if;

  insert into public.business_memberships (business_id, user_id, role)
  values (new_business_id, new.id, 'owner')
  on conflict (business_id, user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.create_business_for_new_user() from public, anon, authenticated;
drop trigger if exists create_business_after_signup on auth.users;
create trigger create_business_after_signup
  after insert on auth.users
  for each row execute function public.create_business_for_new_user();

-- Businesses: listed rows are public; unlisted rows are visible to members only.
drop policy if exists "Owners can read their business" on public.businesses;
drop policy if exists "Owners can create their business" on public.businesses;
drop policy if exists "Owners can update their business" on public.businesses;
drop policy if exists "Owners can delete their business" on public.businesses;
drop policy if exists "Public can read listed businesses" on public.businesses;
drop policy if exists "Members can read their business" on public.businesses;
create policy "Members can read their business" on public.businesses
  for select to authenticated
  using (private.has_business_role(id, array['owner', 'manager', 'receptionist', 'therapist']));
create policy "Public can read listed businesses" on public.businesses
  for select to anon, authenticated using (is_listed);
create policy "Owners can create their business" on public.businesses
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owners and managers can update their business" on public.businesses
  for update to authenticated
  using (private.has_business_role(id, array['owner', 'manager']))
  with check (private.has_business_role(id, array['owner', 'manager']));
create policy "Owners can delete their business" on public.businesses
  for delete to authenticated
  using (private.has_business_role(id, array['owner']));

-- Replace the original owner-only policies with role-specific access.
drop policy if exists "Business owners manage customers" on public.customers;
create policy "Workspace managers and receptionists manage customers" on public.customers
  for all to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager', 'receptionist']))
  with check (private.has_business_role(business_id, array['owner', 'manager', 'receptionist']));

drop policy if exists "Business owners manage staff" on public.staff;
create policy "Workspace managers manage staff" on public.staff
  for all to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager']))
  with check (private.has_business_role(business_id, array['owner', 'manager']));
create policy "Receptionists can read staff" on public.staff
  for select to authenticated
  using (private.has_business_role(business_id, array['receptionist']));
create policy "Therapists can read their own staff record" on public.staff
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and private.has_business_role(business_id, array['therapist'])
  );

drop policy if exists "Business owners manage services" on public.services;
create policy "Workspace managers manage services" on public.services
  for all to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager']))
  with check (private.has_business_role(business_id, array['owner', 'manager']));
create policy "Workspace members can read services" on public.services
  for select to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager', 'receptionist', 'therapist']));
drop policy if exists "Public can read listed services" on public.services;
create policy "Public can read listed services" on public.services
  for select to anon, authenticated
  using (
    active and exists (
      select 1 from public.businesses b
      where b.id = services.business_id and b.is_listed
    )
  );

drop policy if exists "Business owners manage appointments" on public.appointments;
create policy "Workspace managers and receptionists manage appointments" on public.appointments
  for all to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager', 'receptionist']))
  with check (private.has_business_role(business_id, array['owner', 'manager', 'receptionist']));
create policy "Therapists can read assigned appointments" on public.appointments
  for select to authenticated
  using (
    private.has_business_role(business_id, array['therapist'])
    and exists (
      select 1 from public.staff s
      where s.id = appointments.staff_id
        and s.business_id = appointments.business_id
        and s.user_id = (select auth.uid())
    )
  );
create policy "Therapists can update assigned appointments" on public.appointments
  for update to authenticated
  using (
    private.has_business_role(business_id, array['therapist'])
    and exists (
      select 1 from public.staff s
      where s.id = appointments.staff_id
        and s.business_id = appointments.business_id
        and s.user_id = (select auth.uid())
    )
  )
  with check (
    private.has_business_role(business_id, array['therapist'])
    and exists (
      select 1 from public.staff s
      where s.id = appointments.staff_id
        and s.business_id = appointments.business_id
        and s.user_id = (select auth.uid())
    )
  );

drop policy if exists "Business owners manage payments" on public.payments;
create policy "Workspace owners and managers manage payments" on public.payments
  for all to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager']))
  with check (private.has_business_role(business_id, array['owner', 'manager']));

drop policy if exists "Business owners manage booking_requests" on public.booking_requests;
create policy "Workspace owners and managers manage booking requests" on public.booking_requests
  for all to authenticated
  using (private.has_business_role(business_id, array['owner', 'manager']))
  with check (private.has_business_role(business_id, array['owner', 'manager']));
create policy "Receptionists read booking requests" on public.booking_requests
  for select to authenticated
  using (private.has_business_role(business_id, array['receptionist']));
create policy "Receptionists update booking request status" on public.booking_requests
  for update to authenticated
  using (private.has_business_role(business_id, array['receptionist']))
  with check (private.has_business_role(business_id, array['receptionist']));

-- A therapist may update appointment status/notes through the app, but cannot
-- create/delete appointments. Receptionists can manage booking requests only
-- through their RLS policy; status is the only client-updatable request column.
revoke update on public.booking_requests from authenticated;
grant update (status) on public.booking_requests to authenticated;

grant select on public.business_memberships to authenticated;
revoke insert, update, delete on public.business_memberships from public, anon, authenticated;
grant select, insert, update, delete on public.business_memberships to service_role;
grant select, insert, update, delete on public.booking_requests to service_role;
grant select on public.businesses, public.services to anon, service_role;

-- Managers can edit workspace details, but must not transfer ownership.
revoke update on public.businesses from authenticated;
grant update (name, area, phone, description, is_listed) on public.businesses to authenticated;

-- Edge Function only: atomically reserve due reminders so overlapping scheduled
-- invocations do not send the same reminder concurrently. Send, then set
-- reminder_sent_at and clear reminder_claimed_until; on failure, set a retry lease.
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

-- Keep this direct insert route until the Edge Function is deployed and tested.
-- Then disable client inserts so every public request must pass Turnstile and
-- server-side rate limiting:
-- drop policy if exists "Public can request a listed booking" on public.booking_requests;
-- revoke insert on public.booking_requests from anon, authenticated;
