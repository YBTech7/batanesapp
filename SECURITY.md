# Security Architecture & Configuration Review — Batanes SkyGuard AI 1.0

**Project Owner:** Y & B Technology

## Implemented Controls

1. **Server-Side Secret Isolation:** All sensitive credentials (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `ADMIN_BOOTSTRAP_PASSCODE`, airline keys, email/SMS keys) are read strictly from server-side `process.env` and never bundled into client assets.
2. **Production Environment Enforcement:** In `NODE_ENV=production`, startup aborts if `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or a strong 24+ character `SESSION_SECRET` is missing. Local JSON fallback is prohibited in production.
3. **Authentication & Session Hygiene:**
   - Passwords hashed with Node `crypto.scrypt` + per-user random salt and verified with `crypto.timingSafeEqual`.
   - Active Bearer tokens are stored strictly in browser runtime memory (never written to `localStorage` or `sessionStorage`).
   - Logout immediately revokes the presented token on the server.
   - Password recovery tokens are cryptographically random (32 bytes), stored as SHA-256 hashes with 30-minute expiry, and never return account existence leaks in production.
4. **Hardened Administrator Provisioning & RBAC:**
   - Public `/api/auth/admin-bootstrap` is permanently locked once the first administrator exists.
   - Production requires `ADMIN_BOOTSTRAP_PASSCODE` verified in constant time.
   - All `/api/admin/*` routes enforce `requireAdmin` and return HTTP `403` to standard users.
5. **Strict Per-User Isolation & PostgreSQL RLS:**
   - All user-owned resources (`saved_trips`, `alert_subscriptions`, `user_preferences`, `ai_analyses`, `notification_logs`) enforce `user_id = req.authUser.id` in Express AND Row-Level Security (`auth.uid() = user_id`) in Supabase migrations `001` and `002`.
6. **Input Validation & Outbound Request Protection:**
   - All request payloads validated via Zod schemas (`express.json({ limit: '256kb' })`).
   - Airline and aviation adapter URLs enforce HTTPS-only, reject loopback/private/metadata IP addresses, and validate against an explicit domain allowlist (`validateAdapterEndpointUrl`).
   - Sliding-window rate limiting guards `/api/auth/*` and `/api/ai/analyze`.
7. **HTTP Security Headers & Dependency Hygiene:**
   - Responses include `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: geolocation=(self)`.
   - `bun audit` verified **0 vulnerabilities** across 330 installed packages.
8. **Aviation & Notification Safety Policies:**
   - AI output guardrail (`containsProhibitedFlightDeclaration`) rejects unauthorized flight clearance/cancellation claims and falls back safely.
   - Outbound Email/SMS notifications remain disabled by default (`EXTERNAL_NOTIFICATIONS_ENABLED=false`) and destinations are masked in logs.
