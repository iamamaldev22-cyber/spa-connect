# SPA CONNECT

SPA CONNECT is a responsive React/Vite spa and salon workspace for appointments, customers, staff, services, recorded payments, booking reminders, and daily/monthly reports.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm ci` (or `npm install` the first time if there is no lockfile).
3. Run `npm run dev` and open the local URL.

Without Supabase credentials, local development uses a clearly labeled demo workspace stored in that browser only. It is not multi-user or suitable for real customer data. A production build without Supabase credentials displays a setup screen instead of silently presenting demo mode.

## Connect Supabase

1. For a new database, run [`schema.sql`](./schema.sql) in Supabase **SQL Editor**, then run the migrations in filename order: [`20261227105000_security_foundations.sql`](./supabase/migrations/20261227105000_security_foundations.sql) followed by [`20261227111500_payment_integrations.sql`](./supabase/migrations/20261227111500_payment_integrations.sql). If the base schema is already installed, run only the migrations. Apply them after the base schema; rerunning `schema.sql` afterward restores the original owner-only policies.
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

## Staff invitations and role access

Deploy `invite-staff` with `supabase functions deploy invite-staff --project-ref YOUR_PROJECT_REF`. It verifies the signed-in caller and their `owner`/`manager` membership server-side before sending a Supabase Auth invitation and assigning a workspace role. The UI's role selector is not trusted by itself; RLS remains the access control. Add the therapist's existing staff record before inviting them as a therapist so the invite can link that record to their login. Receptionists see appointments/customers, therapists see their assigned appointments, and owners/managers retain full workspace navigation.

## Automated email reminders

Deploy the remaining functions with `supabase functions deploy --project-ref YOUR_PROJECT_REF` (deploys every function in `supabase/functions`). Each function is configured with `verify_jwt = false` because it applies its own caller JWT, cron-token, or Razorpay signature validation. The reminder function claims up to 10 due reminders through the database's atomic `claim_due_reminders` function, sends via Resend, and marks successful deliveries. Failures are retried after the lease (up to five attempts). Set `RESEND_API_KEY`, `REMINDER_FROM_EMAIL` (a verified sender), and a randomly generated `REMINDER_CRON_SECRET` as Function Secrets.

Schedule the endpoint every five minutes using Supabase **Database → Extensions** to enable `pg_cron`, `pg_net`, and Vault, then store the endpoint and same random cron token in Vault (replace placeholders in SQL Editor):

```sql
select vault.create_secret('https://YOUR_PROJECT_REF.supabase.co/functions/v1/send-reminders', 'reminder_function_url');
select vault.create_secret('YOUR_REMINDER_CRON_SECRET', 'reminder_cron_secret');

select cron.schedule(
  'spa-connect-send-reminders',
  '*/5 * * * *',
  $$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_function_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret')
      ),
      body := '{}'::jsonb
    );
  $$
);
```

Keep the Vault token identical to `REMINDER_CRON_SECRET`; do not commit it or put it in Netlify.

## Razorpay online payments

Use Razorpay **test mode** first. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` as Supabase Function Secrets. Deploy `create-razorpay-order` and `razorpay-webhook` with the Supabase CLI. In Razorpay Dashboard → Webhooks, register `https://YOUR_PROJECT_REF.supabase.co/functions/v1/razorpay-webhook`, set the webhook secret to the same `RAZORPAY_WEBHOOK_SECRET`, and subscribe to `payment.captured`. The server prices orders from the appointment's service record and reuses an existing pending Razorpay order; only a valid, amount-matched webhook marks a record Paid. The appointment page shows Checkout only to owners/managers. Existing manual payment records are unchanged.

### Environment variable checklist

- **Supabase Function Secrets:** `TURNSTILE_SECRET_KEY`, `RATE_LIMIT_HMAC_SECRET`, `ALLOWED_ORIGINS`, `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`, `REMINDER_CRON_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. The Edge Runtime provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; never copy the service-role key elsewhere.
- **Netlify public build variables:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`, and `VITE_RAZORPAY_KEY_ID`. Only the Razorpay key ID (including `rzp_test_...`) is public; do not add its key secret or webhook secret to Netlify.

## Features and boundaries

- Public spa directory, service search, appointment requests, and spa-partner listing
- Owner sign-up/sign-in, business workspace, dashboard and daily schedule
- Private appointment creation/status management, public booking-request inbox, customer records, and therapist/staff records
- Service catalog and prices; manual payment records and revenue reports
- Scheduled email reminders (after provider secrets and the Supabase cron job are configured)
- Optional Razorpay Checkout alongside manual payment records (after test/live credentials and webhook setup)
- Responsive desktop/mobile layouts

Public booking requests can be created only for listed spas and active services; customer contact details are visible only to authorized workspace members through RLS. Online payments and reminders require the external provider credentials and configuration above; manual payment recording remains available. The app supports owner, manager, receptionist, and therapist navigation, with database RLS as the authoritative access control.

## Netlify

The repository includes `netlify.toml` for Vite builds and SPA routing. Connect the repository in Netlify, set the production branch to `main`, and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`, and `VITE_RAZORPAY_KEY_ID` under **Site configuration → Environment variables**. Deploy only after the base schema and migrations have been applied. The build settings are `npm run build` and `dist`.

## GitHub checks

The included GitHub Actions workflow runs `npm ci` and the production build on pushes and pull requests. It does not need application secrets because Vite can build the production setup screen without Supabase values.
