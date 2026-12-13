# Security Architecture & Configuration Review — Batanes SkyGuard AI 1.0

**Project Owner:** Y & B Technology  
**Review Pass:** Master Public Access Conversion 5.0

## Implemented Controls

1. **Public Access Surface & Private Route Isolation:**
   - All 10 public UI views contain **zero** Sign In, Sign Up, Login, Register, Password Recovery, Claim Admin, or Guest Mode components (verified with 0 grep matches).
   - Private `/account` and `/admin` views are strictly isolated behind direct path routing and are never linked from public navigation, headers, or footers.
   - In **Public-Only Deployment Mode** (`PRIVATE_ACCOUNT_PORTAL_ENABLED=false`, `ADMIN_ENABLED=false`), all `/api/auth/*`, `/api/trips/*`, `/api/subscriptions/*`, `/api/notifications/*`, `/api/preferences`, `/api/account/*`, and `/api/admin/*` endpoints return HTTP `404`.
2. **Public AI Abuse & Quota Protection:**
   - `POST /api/ai/analyze` and public AI briefing endpoints enforce server-side sliding-window rate limits plus configurable `PUBLIC_AI_MAX_REQUESTS_PER_HOUR` and `PUBLIC_AI_DAILY_LIMIT` budgets.
   - Exceeding quota or operating without `GEMINI_API_KEY` returns a clearly labeled non-AI deterministic telemetry fallback rather than exposing stack traces or failing silently.
   - Aviation safety guardrail (`containsProhibitedFlightDeclaration`) rejects unauthorized flight clearance/cancellation declarations.
3. **Server-Side Secret Isolation:**
   - All secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `ADMIN_BOOTSTRAP_PASSCODE`, airline keys, email/SMS keys) are read strictly from server-side `process.env` and never bundled into client assets.
4. **Zero-Account Visitor Privacy:**
   - Public visitors never submit passwords, email addresses, or phone numbers.
   - Anonymous trips and AI session outputs stay solely in the visitor's browser `sessionStorage`.
   - Browser weather alert notifications are strictly opt-in (`Notification.requestPermission()` is called only on explicit user click).
5. **Production Environment Enforcement (When Private/Admin Portals Enabled):**
   - When `NODE_ENV=production` and either `PRIVATE_ACCOUNT_PORTAL_ENABLED=true` or `ADMIN_ENABLED=true`, startup aborts if `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, or a strong 24+ character `SESSION_SECRET` is missing.
   - When both private/admin portals are disabled (`PUBLIC_MODE=true`), production runs cleanly with zero database surface.
6. **Hardened Optional Auth, RBAC & PostgreSQL RLS:**
   - Scrypt password hashing with constant-time verification (`crypto.timingSafeEqual`), memory-only Bearer tokens, immediate server-side revocation on logout, SHA-256 hashed 30-minute recovery tokens, one-time locked admin bootstrap, HTTP `403` RBAC enforcement, and Supabase Row-Level Security across all 11 tables.
7. **Input Validation & Outbound Request Protection:**
   - Strict Zod payload validation (`express.json({ limit: '256kb' })`).
   - Airline and aviation adapter URLs enforce HTTPS-only, reject loopback/private/metadata IP addresses, and validate against an explicit domain allowlist (`validateAdapterEndpointUrl`).
8. **HTTP Security Headers & Dependency Hygiene:**
   - Responses include `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: geolocation=(self)`.
   - `bun audit` verified **0 vulnerabilities** across 330 installed packages.
   - Outbound Email/SMS notifications remain disabled by default (`EXTERNAL_NOTIFICATIONS_ENABLED=false`).
