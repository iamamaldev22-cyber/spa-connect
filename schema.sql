-- Run once in the Supabase SQL Editor for a new project.
-- All operational records belong to the signed-in business owner.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null,
  area text,
  phone text,
  description text,
  is_listed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  phone text not null,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  unique (id, business_id)
);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  role text not null,
  phone text,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, business_id)
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  category text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  price numeric(10, 2) not null check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, business_id)
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid,
  service_id uuid,
  staff_id uuid,
  appointment_date date not null,
  appointment_time time not null,
  status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
  reminder_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  foreign key (customer_id, business_id) references public.customers(id, business_id) on delete set null (customer_id),
  foreign key (service_id, business_id) references public.services(id, business_id) on delete set null (service_id),
  foreign key (staff_id, business_id) references public.staff(id, business_id) on delete set null (staff_id)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  appointment_id uuid,
  customer_id uuid,
  amount numeric(10, 2) not null check (amount >= 0),
  method text not null,
  status text not null default 'Paid' check (status in ('Paid', 'Pending', 'Refunded')),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (appointment_id, business_id) references public.appointments(id, business_id) on delete set null (appointment_id),
  foreign key (customer_id, business_id) references public.customers(id, business_id) on delete set null (customer_id)
);

create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid not null,
  customer_name text not null check (length(trim(customer_name)) between 1 and 120),
  phone text not null check (length(trim(phone)) between 5 and 40),
  appointment_date date not null,
  appointment_time time not null,
  notes text check (notes is null or length(notes) <= 500),
  status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'Declined', 'Cancelled')),
  created_at timestamptz not null default now(),
  foreign key (service_id, business_id) references public.services(id, business_id)
);

create index if not exists customers_business_idx on public.customers (business_id);
create index if not exists staff_business_idx on public.staff (business_id);
create index if not exists services_business_idx on public.services (business_id);
create index if not exists appointments_business_date_idx on public.appointments (business_id, appointment_date);
create index if not exists appointments_customer_idx on public.appointments (customer_id);
create index if not exists payments_business_paid_at_idx on public.payments (business_id, paid_at);
create index if not exists booking_requests_business_date_idx on public.booking_requests (business_id, appointment_date);

alter table public.businesses enable row level security;
alter table public.customers enable row level security;
alter table public.staff enable row level security;
alter table public.services enable row level security;
alter table public.appointments enable row level security;
alter table public.payments enable row level security;
alter table public.booking_requests enable row level security;

-- Remove the starter schema's anonymous booking write access. Public spa listings
-- remain readable for the old directory, but customer booking data is never public.
do $$
begin
  if to_regclass('public.bookings') is not null then
    execute 'drop policy if exists "Public can submit booking requests" on public.bookings';
  end if;
end $$;

drop policy if exists "Owners can read their business" on public.businesses;
create policy "Owners can read their business" on public.businesses
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "Owners can create their business" on public.businesses;
create policy "Owners can create their business" on public.businesses
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists "Owners can update their business" on public.businesses;
create policy "Owners can update their business" on public.businesses
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists "Owners can delete their business" on public.businesses;
create policy "Owners can delete their business" on public.businesses
  for delete to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "Public can read listed businesses" on public.businesses;
create policy "Public can read listed businesses" on public.businesses
  for select to anon, authenticated using (is_listed);

do $$
declare
  table_name text;
begin
  foreach table_name in array array['customers', 'staff', 'services', 'appointments', 'payments'] loop
    execute format('drop policy if exists %I on public.%I', 'Business owners manage ' || table_name, table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid()))) with check (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid())))',
      'Business owners manage ' || table_name, table_name
    );
  end loop;
end $$;

drop policy if exists "Public can read listed services" on public.services;
create policy "Public can read listed services" on public.services
  for select to anon, authenticated using (
    active and exists (
      select 1 from public.businesses b
      where b.id = services.business_id and b.is_listed
    )
  );

drop policy if exists "Business owners manage booking_requests" on public.booking_requests;
create policy "Business owners manage booking_requests" on public.booking_requests
  for all to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid())));
drop policy if exists "Public can request a listed booking" on public.booking_requests;
create policy "Public can request a listed booking" on public.booking_requests
  for insert to anon, authenticated
  with check (
    status = 'Pending'
    and appointment_date >= current_date
    and exists (
      select 1 from public.businesses b
      join public.services s on s.business_id = b.id
      where b.id = booking_requests.business_id and b.is_listed
        and s.id = booking_requests.service_id and s.active
    )
  );

revoke all on public.businesses, public.customers, public.staff, public.services, public.appointments, public.payments, public.booking_requests from anon, public;
grant select on public.businesses, public.services to anon;
grant insert on public.booking_requests to anon;
grant select, insert, update, delete on public.businesses, public.customers, public.staff, public.services, public.appointments, public.payments, public.booking_requests to authenticated;
grant usage on schema public to authenticated;

-- Create a private workspace at registration. Keep a fixed search_path and fully
-- qualified table references because this function runs with elevated privileges.
create or replace function public.create_business_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.businesses (owner_id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'business_name'), ''), 'My Spa'))
  on conflict (owner_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_business_for_new_user() from public, anon, authenticated;
drop trigger if exists create_business_after_signup on auth.users;
create trigger create_business_after_signup
  after insert on auth.users
  for each row execute function public.create_business_for_new_user();
