# SPA CONNECT — starter source code

A responsive React/Vite web MVP for a Bengaluru spa-booking marketplace.

## Included
- Spa discovery and search
- Appointment request form
- Booking list
- Spa partner listing form
- Basic admin booking-status screen
- Local browser storage demo mode
- Optional Supabase client and starter SQL schema

## Run locally
1. Install Node.js (LTS).
2. Extract this ZIP and open the folder in a terminal.
3. Run `npm install`
4. Run `npm run dev`
5. Open the local URL shown by Vite.

## Optional Supabase connection
1. Create a free project at https://supabase.com/
2. Open SQL Editor and run `supabase/schema.sql`.
3. Copy `.env.example` to `.env` and add the project URL and anon key.
4. Restart the development server.

## Important limitations before public launch
This is a starter MVP, not a production-ready marketplace. The admin screen has no secure login; booking data is stored in the visitor's browser in demo mode. The optional Supabase insert path needs proper authentication, role-based Row Level Security, secure admin access, validation, spam protection, privacy terms, and payment-provider integration before handling real customer data or payments. No card/payment details are collected by this app.

## Free hosting
Build with `npm run build`. The generated `dist/` folder can be deployed to a static host such as GitHub Pages, Netlify, or Cloudflare Pages. For Vite hosting, configure the correct base path for the chosen host.
