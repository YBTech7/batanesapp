# Batanes SkyGuard AI 1.0 — Supabase + Railway Production Deployment Guide

Project Owner: **Y & B Technology**

## 1. Supabase Database & Auth Provisioning
1. Create a Supabase project in the `ap-southeast-1` (Singapore) region for lowest latency to the Philippines.
2. Open the Supabase **SQL Editor** and run the full migration script:
   - `supabase/migrations/001_initial_schema.sql`
3. This creates all 7 relational tables (`profiles`, `alert_subscriptions`, `monitoring_rules`, `monitoring_runs`, `notification_logs`, `ai_analyses`, `audit_logs`) with foreign keys, indexes, and strict Row Level Security (RLS) policies.
4. Collect from **Supabase Project Settings → API**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

## 2. Railway Backend Deployment
The repository includes `railway.json`, `nixpacks.toml`, and `Dockerfile` pre-configured for Railway:
1. Connect the repository to a Railway service.
2. Configure the following Railway **Variables** (never commit secrets):
   - `NODE_ENV=production`
   - `PORT` (automatically injected by Railway; defaults to `3000`)
   - `GEMINI_API_KEY` (required for the 10 AI Intelligence Capabilities)
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `SESSION_SECRET` (random 32+ byte hex secret for persistent sessions across restarts)
   - `ADMIN_BOOTSTRAP_PASSCODE` (recommended before public rollout to guard initial admin creation)
   - Optional partner credentials when authorized:
     - `PAL_API_BASE_URL`, `PAL_API_KEY`, `PAL_PARTNER_ID`
     - `SKYJET_API_BASE_URL`, `SKYJET_API_KEY`
     - `SUNLIGHT_AIR_API_BASE_URL`, `SUNLIGHT_AIR_API_KEY`
     - `CAAP_NOTAM_API_URL`, `CAAP_API_KEY`
     - `PAGASA_API_URL`, `PAGASA_API_KEY`
   - Optional external notifications (kept `false` until explicitly authorized):
     - `EXTERNAL_NOTIFICATIONS_ENABLED=false`
     - `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`, `SEMAPHORE_API_KEY`
3. Railway executes `npm install && npm run build`, starts with `npm run start` (`tsx server.ts`), and probes `/api/health`.
