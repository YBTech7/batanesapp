# Deployment Guide — Batanes SkyGuard AI 1.0 (Supabase + Railway)

**Project Owner:** Y & B Technology

## 1. Supabase Database & Auth Setup

1. Create a Supabase project in the Asia-Pacific region (e.g., Singapore `ap-southeast-1`) for low latency to the Philippines.
2. Execute both SQL migrations in order via the Supabase SQL Editor or CLI:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_hardening_and_trips.sql`
3. Verify Row-Level Security (RLS) is enabled on all tables (`profiles`, `alert_subscriptions`, `monitoring_rules`, `monitoring_runs`, `notification_logs`, `ai_analyses`, `audit_logs`, `user_preferences`, `saved_trips`, `weather_revisions`, `password_recovery_tokens`).
4. Copy your project values into Railway environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never expose to client bundles)

## 2. Railway Backend & Static Frontend Deployment

`railway.json` and `Dockerfile` are preconfigured for single-service Node.js 22 deployment serving both the Express `/api/*` backend and the Vite production `dist/` bundle on `PORT`.

1. Connect the repository to Railway.
2. Set required production environment variables in Railway Variables:
   - `NODE_ENV=production`
   - `PORT=3000`
   - `APP_URL=https://<your-railway-domain>`
   - `SESSION_SECRET=<generate a random 32+ character secret>`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_BOOTSTRAP_PASSCODE=<strong one-time passcode for initial admin>`
   - `GEMINI_API_KEY=<server-side Gemini API key>`
   - `GEMINI_MODEL=gemini-4-hydrogen`
   - `EXTERNAL_NOTIFICATIONS_ENABLED=false` (keep `false` until Email/SMS providers are verified)
3. **Production Startup Enforcement:** When `NODE_ENV=production`, `server.ts` invokes `validateProductionEnvironment()` and refuses to boot if Supabase credentials or a strong `SESSION_SECRET` are missing. Local JSON fallback is strictly disabled in production.
4. Railway health checks target `GET /api/health`.

## 3. Initial Administrator Provisioning

1. After first boot, open **Sign In → Claim Admin** and submit the initial administrator account along with `ADMIN_BOOTSTRAP_PASSCODE`.
2. Immediately after the first administrator is created, `/api/auth/admin-bootstrap` permanently locks and returns HTTP `403` to all subsequent public requests.

## 4. Optional Authorized Airline & Notification Credentials

Partner feeds remain honestly unavailable (zero fabricated schedules) until credentials are configured:
- Airlines & Official Feeds: `PAL_API_BASE_URL` / `PAL_API_KEY` / `PAL_PARTNER_ID`, `SKYJET_API_BASE_URL` / `SKYJET_API_KEY`, `SUNLIGHT_AIR_API_BASE_URL` / `SUNLIGHT_AIR_API_KEY`, `CAAP_NOTAM_API_URL` / `CAAP_API_KEY`, `PAGASA_API_URL` / `PAGASA_API_KEY`.
- Outbound Notifications: `EXTERNAL_NOTIFICATIONS_ENABLED=true`, `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`, `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME`.
