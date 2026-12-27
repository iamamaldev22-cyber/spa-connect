# SPA CONNECT

SPA CONNECT is a responsive React/Vite spa and salon workspace for appointments, customers, staff, services, recorded payments, booking reminders, and daily/monthly reports.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm ci` (or `npm install` the first time if there is no lockfile).
3. Run `npm run dev` and open the local URL.

Without Supabase credentials, local development uses a clearly labeled demo workspace stored in that browser only. It is not multi-user or suitable for real customer data. A production build without Supabase credentials displays a setup screen instead of silently presenting demo mode.

## Connect Supabase

1. In the Supabase dashboard, open **SQL Editor** and run [`schema.sql`](./schema.sql).
2. In **Project Settings → API**, copy the Project URL and the public anon/publishable key.
3. For local development, copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Restart Vite.
4. Use the app's **Create an account** form. Supabase may require email confirmation before sign-in.
5. In Supabase **Authentication → URL Configuration**, set the production site URL and add the production domain, `https://deploy-preview-*-spa-connect.netlify.app/**`, and `http://localhost:5173/**` to the redirect allow list. Sign-up confirmation redirects back to the origin where registration started.

Only a project's public anon/publishable key belongs in `VITE_SUPABASE_ANON_KEY`. Never put a Supabase service-role/secret key in a `VITE_*` variable, browser code, GitHub, or Netlify. Row Level Security is enabled on the business and operational tables; each workspace is restricted to its owner.

## Features and boundaries

- Public spa directory, service search, appointment requests, and spa-partner listing
- Owner sign-up/sign-in, business workspace, dashboard and daily schedule
- Private appointment creation/status management, public booking-request inbox, customer records, and therapist/staff records
- Service catalog and prices; manual payment records and revenue reports
- Reminder queue displayed in the dashboard for staff to send
- Responsive desktop/mobile layouts

Payment records are bookkeeping only; the app does not process payments or collect card details. Public booking requests can be created only for listed spas and active services; the customer name and phone are visible only to that spa's owner through RLS. Reminders are visible in the dashboard but are not sent automatically; automated email/SMS delivery needs a provider and a scheduled server-side job. Team records are managed by the business owner; staff invitations and separate staff logins are not implemented. This initial release is a single-owner workspace, not a complete multi-role enterprise platform.

## Netlify

The repository includes `netlify.toml` for Vite builds and SPA routing. Connect the repository in Netlify, set the production branch to `main`, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Site configuration → Environment variables**. Deploy only after `schema.sql` has been applied and those variables are set. The build settings are `npm run build` and `dist`.

## GitHub checks

The included GitHub Actions workflow runs `npm ci` and the production build on pushes and pull requests. It does not need application secrets because Vite can build the production setup screen without Supabase values.
