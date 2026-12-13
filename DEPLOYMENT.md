# Deployment Guide — Batanes SkyGuard AI 1.0 (Railway + Optional Supabase)

**Project Owner:** Y & B Technology  
**Official Repository:** `https://github.com/YBTech7/batanesapp`

Batanes SkyGuard AI 1.0 supports two production deployment profiles on Railway:

1. **Public-Only Deployment Mode (Recommended Default):** Zero database required. Runs the entire 10-module public weather, map, flight comparison, trip planner, marine, reports, and Gemini AI platform with `/admin` and `/account` disabled (`HTTP 404`).
2. **Public + Private/Admin Operational Mode:** Adds Supabase PostgreSQL & Auth exclusively for isolated `/account` and `/admin` routes while keeping all public routes 100% open and login-free.

---

## 1. Option A — Public-Only Deployment on Railway (No Database Needed)

`railway.json` and `Dockerfile` are preconfigured for single-service Node.js 22 deployment serving both the Express `/api/*` backend and the Vite production `dist/` bundle on `PORT`.

1. Connect the GitHub repository to Railway.
2. Configure Railway Variables:
   ```env
   NODE_ENV=production
   PORT=3000
   APP_URL=https://<your-railway-domain>
   PUBLIC_MODE=true
   PUBLIC_LOGIN_REQUIRED=false
   PUBLIC_AI_ENABLED=true
   PUBLIC_AI_MAX_REQUESTS_PER_HOUR=60
   PUBLIC_AI_DAILY_LIMIT=500
   PUBLIC_REPORTS_ENABLED=true
   PRIVATE_ACCOUNT_PORTAL_ENABLED=false
   ADMIN_ENABLED=false
   EXTERNAL_NOTIFICATIONS_ENABLED=false
   GEMINI_API_KEY=<server-side Gemini API key>
   GEMINI_MODEL=gemini-4-hydrogen
   ```
3. In Public-Only Mode, `server.ts` boots cleanly without `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or `SESSION_SECRET`, and automatically disables all `/api/auth/*` and `/api/admin/*` routes (`HTTP 404`).
4. Railway health checks target `GET /api/health`.

---

## 2. Option B — Enabling Optional Private Account & Admin Portals (Supabase)

Only required if you want isolated `/account` or `/admin` operational portals:

1. Create a Supabase project in `ap-southeast-1` (Singapore).
2. Execute both SQL migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_hardening_and_trips.sql`
3. Verify Row-Level Security (RLS) is enabled across all 11 tables.
4. Set Railway Variables:
   - `PRIVATE_ACCOUNT_PORTAL_ENABLED=true` and/or `ADMIN_ENABLED=true`
   - `SESSION_SECRET=<random 32+ character secret>`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_BOOTSTRAP_PASSCODE=<strong one-time passcode>`
5. **Production Startup Enforcement:** Whenever private or admin portals are enabled in `NODE_ENV=production`, `server.ts` invokes `validateProductionEnvironment()` and refuses to boot if Supabase credentials or a strong `SESSION_SECRET` are missing.
6. After first boot, navigate directly to `/admin` (never linked publicly) to claim the initial administrator account with `ADMIN_BOOTSTRAP_PASSCODE`. Once created, `/api/auth/admin-bootstrap` permanently locks (`HTTP 403`).

---

## 3. Optional Authorized Airline & Notification Credentials

Partner feeds remain honestly unavailable (zero fabricated schedules) until authorized credentials are supplied:
- Airlines & Official Feeds: `PAL_API_BASE_URL` / `PAL_API_KEY` / `PAL_PARTNER_ID`, `SKYJET_API_BASE_URL` / `SKYJET_API_KEY`, `SUNLIGHT_AIR_API_BASE_URL` / `SUNLIGHT_AIR_API_KEY`, `CAAP_NOTAM_API_URL` / `CAAP_API_KEY`, `PAGASA_API_URL` / `PAGASA_API_KEY`.
- Outbound Notifications: `EXTERNAL_NOTIFICATIONS_ENABLED=true`, `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`, `SEMAPHORE_API_KEY`, `SEMAPHORE_SENDER_NAME`.

## GitHub Pages

Select GitHub Actions in Settings → Pages. Pushes to main run both builds and publish only dist after verification.
For local testing run `npm ci`, `npm run build -- --mode pages`, then `npm run preview -- --mode pages` and open /batanesapp/.
The static client contacts public weather providers directly. Provider availability and browser CORS rules apply.
Revision history lasts for the current tab. Summaries use the labeled non-AI digest.
Use the Express deployment for Gemini, persistent storage and private features. Never embed server credentials in Vite.
API tests use deterministic weather responses. Run LIVE_WEATHER_TESTS=1 npm test to exercise external providers.
