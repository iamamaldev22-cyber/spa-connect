# SPA CONNECT

SPA CONNECT is a responsive React/Vite spa and salon workspace for appointments, customers, staff, services, recorded payments, booking reminders, and daily/monthly reports.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm ci` (or `npm install` the first time if there is no lockfile).
3. Run `npm run dev` and open the local URL.

Without Supabase credentials, local development uses a clearly labeled demo workspace stored in that browser only. It is not multi-user or suitable for real customer data. A production build without Supabase credentials displays a setup screen instead of silently presenting demo mode.

## Connect Supabase

1. For a new database, run [`schema.sql`](./schema.sql) in Supabase **SQL Editor**, then run [`supabase/migrations/20261227105000_security_foundations.sql`](./supabase/migrations/20261227105000_security_foundations.sql). If the base schema is already installed, run only the migration. Apply the migration after the base schema; rerunning `schema.sql` afterward restores the original owner-only policies.
2. In **Project Settings → API**, copy the Project URL and the public anon/publishable key.
3. Create a Cloudflare Turnstile widget for your website. For local development, copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and the public `VITE_TURNSTILE_SITE_KEY`. Restart Vite.
4. Use the app's **Create an account** form. Supabase may require email confirmation before sign-in.
5. In Supabase **Authentication → URL Configuration**, set the production site URL and add the production domain, the deploy-preview URL (for PR #2: `https://deploy-preview-2--spa-connect.netlify.app/**`), and `http://localhost:5173/**` to the redirect allow list. Sign-up confirmation redirects back to the origin where registration started.

Only public keys belong in `VITE_*` variables. Never put a Supabase service-role/secret key in browser code, GitHub, or Netlify. The migration adds role-based RLS, server-only rate limiting, and reminder-claim support. The anonymous booking insert policy intentionally remains enabled until the Edge Function is deployed and verified.

## Public booking protection (Edge Function)

1. Install and authenticate the Supabase CLI, then deploy with `supabase functions deploy public-booking-request --project-ref YOUR_PROJECT_REF`. The checked-in `supabase/config.toml` disables JWT verification for this public function; CORS origin allowlisting and Turnstile verification are enforced in the function instead.
2. In **Cloudflare Turnstile**, copy the widget's **site key** to Netlify as `VITE_TURNSTILE_SITE_KEY` (public) and its **secret key** to Supabase Function Secrets.
3. Set these Supabase Function Secrets: `TURNSTILE_SECRET_KEY` (Cloudflare secret), `RATE_LIMIT_HMAC_SECRET` (random secret with at least 32 random bytes), and `ALLOWED_ORIGINS` (comma-separated exact origins, with no paths; include the PR deploy preview, production origin, and local origin if used). For example: `supabase secrets set TURNSTILE_SECRET_KEY=YOUR_TURNSTILE_SECRET RATE_LIMIT_HMAC_SECRET=YOUR_RANDOM_SECRET ALLOWED_ORIGINS=https://deploy-preview-2--spa-connect.netlify.app,https://YOUR_PRODUCTION_HOST --project-ref YOUR_PROJECT_REF`. Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions; never copy the service-role key to Netlify or the browser.
4. Add `VITE_TURNSTILE_SITE_KEY` alongside `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Netlify, then redeploy the preview. The app sends booking requests to the function, which checks the CAPTCHA, listed spa, active service, and one-request-per-phone 10-minute HMAC bucket.
5. Test a booking on the preview before disabling the old insert path. Only after successful live tests, run the commented `DROP POLICY` and `REVOKE INSERT` statements at the bottom of the migration in Supabase SQL Editor. Do not remove the direct route before the function is deployed and configured.

## Features and boundaries

- Public spa directory, service search, appointment requests, and spa-partner listing
- Owner sign-up/sign-in, business workspace, dashboard and daily schedule
- Private appointment creation/status management, public booking-request inbox, customer records, and therapist/staff records
- Service catalog and prices; manual payment records and revenue reports
- Reminder queue displayed in the dashboard for staff to send
- Responsive desktop/mobile layouts

Payment records are bookkeeping only; the app does not process payments or collect card details. Public booking requests can be created only for listed spas and active services; the customer name and phone are visible only to authorized business members through RLS. Reminder delivery is not automated; the migration provides atomic reminder claims for a future scheduled Edge Function. The database supports owner, manager, receptionist, and therapist roles (including therapist appointment assignment restrictions), but this app currently exposes the owner workspace only; staff invitations and separate staff views are not implemented.

## Netlify

The repository includes `netlify.toml` for Vite builds and SPA routing. Connect the repository in Netlify, set the production branch to `main`, and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_TURNSTILE_SITE_KEY` under **Site configuration → Environment variables**. Deploy only after the base schema and migration have been applied and the Edge Function secrets are configured. The build settings are `npm run build` and `dist`.

## GitHub checks

The included GitHub Actions workflow runs `npm ci` and the production build on pushes and pull requests. It does not need application secrets because Vite can build the production setup screen without Supabase values.
