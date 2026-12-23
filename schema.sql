-- SPA CONNECT starter database schema.
-- Run this in Supabase SQL Editor. Review and tighten policies before public launch.
create table if not exists public.spas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text not null,
  service text not null,
  starting_price numeric not null default 0,
  phone text,
  description text,
  created_at timestamptz not null default now()
);
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  spa_id uuid references public.spas(id) on delete set null,
  spa_name text not null,
  customer_name text not null,
  phone text not null,
  booking_date date not null,
  booking_time time not null,
  service text not null,
  notes text,
  status text not null default 'Pending' check (status in ('Pending','Confirmed','Completed','Cancelled')),
  amount numeric not null default 0,
  created_at timestamptz not null default now()
);
alter table public.spas enable row level security;
alter table public.bookings enable row level security;
-- Initial demo policies: public can read spas and submit booking requests.
-- Do NOT expose customer booking data publicly. Replace these policies with authenticated,
-- role-based policies before production. The starter UI uses local demo storage by default.
create policy "Public can read spa listings" on public.spas for select using (true);
create policy "Public can submit booking requests" on public.bookings for insert with check (true);
