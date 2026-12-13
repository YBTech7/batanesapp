# Public Access Architecture — Batanes SkyGuard AI 1.0

**Project Owner:** Y & B Technology  
**Directive:** Master Public Access Conversion 5.0  
**Official Repository:** `https://github.com/YBTech7/batanesapp`  
**Reference Commit:** `2b2b335ff03a4ab12a25a02653b84b8f9b4ff615`

---

## 1. Zero-Login Public Access Policy

Batanes SkyGuard AI 1.0 operates as a **100% public, immediately accessible** flight weather, maritime telemetry, interactive map, trip planning, and AI travel intelligence platform.

- **Zero Sign-In Content on Public Pages:** Every public route and navigation module excludes Sign In, Sign Up, Login, Register, Create Account, Forgot Password, Reset Password, Auth Modals, Account Menus, Profile Icons, Avatars, Claim Admin, and Guest Mode banners.
- **Immediate Anonymous Access:** Visitors immediately access all 10 public modules without creating an account:
  1. `Overview` — Hero summary, Basco Airport default, 6-station selector, runway wind vectors, live METAR vs model telemetry, maritime preview, quick reports.
  2. `Weather Forecast` — `TODAY` (Morning/Afternoon/Evening + 24h/48h charts & tables), `3 DAYS` (expandable hourly + AI-03 summary), `7 DAYS` (trend chart + AI-04 summary), and Forecast Revisions.
  3. `Interactive Map` — Leaflet map with Fullscreen, Reset, Fit All 6 Stations, View Flight Corridors, RainViewer radar playback/opacity, NASA GIBS Himawari Band 13 IR satellite, Marine Wave overlay, Layer Metadata & Attribution, honest PAGASA cyclone panel, and Coordinate Weather Probe.
  4. `Flight Weather` — Real separate airport comparison for `MNL↔BSO`, `CRK↔BSO`, and `BSO↔RPUY` using each airport's actual coordinates and official NOAA METARs (never substituting Basco weather for Manila or Clark), plus optional AI briefing and official airline/CAAP status separation notice.
  5. `Trip Planner` — Anonymous session-backed planner (`sessionStorage`) with all 9 interactive controls (`Generate Travel Briefing`, `Compare Travel Dates`, `Refresh Weather`, `Add Another Trip`, `Remove Trip`, `Clear Trips`, `Print Briefing`, `Download PDF`, `Copy Summary`), packing checklist, clothing guidance, reminders, and 7-day alternative date comparison.
  6. `AI Assistant` — All 10 AI capabilities (`AI-01` – `AI-10`) publicly accessible in English, Filipino, or Bilingual with explicit aviation safety guardrails, configurable hourly/daily quota protection, and labeled non-AI telemetry fallback.
  7. `Weather Alerts` — 7 category filters, official authority vs numerical model vs forecast revision badges, live METARs, and strictly opt-in browser notifications (`Notification.requestPermission()` only upon explicit user click).
  8. `Marine Weather` — Wave height/period, swell height/direction, sea surface temperature, surface winds, Beaufort/Douglas sea-state scales, and 48-hour marine forecasts for all 6 Batanes stations with PCG/PAGASA official clearance disclaimer.
  9. `Travel Guide` — Batanes airports, seasonal wind regimes (Amihan, Dry Transition, Habagat), all 6 municipalities, packing checklist, FAQ, and verified official links (PAGASA, CAAP, Philippine Airlines, PCG, DOT) without fabricated schedules or phone numbers.
  10. `Help Center` — Downloadable Public Reports center (all 9 report types in `PDF`, `HTML`, `TXT`, `CSV`, and `Print`), telemetry interpretation guide, and zero-account privacy policy.

---

## 2. Public REST API Endpoints (`/api/public/*`)

All public endpoints require **no authentication** and return JSON in Philippine Standard Time (`Asia/Manila`):

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/public/config` | Returns runtime public access & isolation flags (`publicMode`, `publicLoginRequired`, AI limits, private/admin portal status). |
| `POST` | `/api/public/airport-comparison` | Compares real departure & arrival airport weather (`MNL`, `CRK`, `BSO`, `RPUY`), runway wind, NOAA METARs, and optional AI briefing. |
| `POST` | `/api/public/travel-briefing` | Generates an anonymous trip weather briefing, clothing advice, packing checklist, reminders, and optional AI summary. |
| `POST` | `/api/public/compare-dates` | Evaluates 7 candidate travel dates (`±3` days around target date) with weather advisories and scores. |
| `GET` | `/api/public/weather-alerts` | Aggregates station advisories, METAR indicators, marine wave indicators, and forecast revisions across 7 filterable categories. |
| `GET` | `/api/public/marine-weather` | Fetches Open-Meteo Marine + surface wind telemetry and 48-hour wave/swell forecasts for all 6 Batanes stations. |
| `POST` | `/api/public/reports` | Generates structured printable/downloadable report payloads for all 9 public report types (`current_station`, `hourly_48h`, `three_day`, `seven_day`, `flight_comparison`, `trip_briefing`, `weather_alerts`, `marine_weather`, `ai_summary`). |

---

## 3. Session Privacy & Zero-Account Storage Model

- Anonymous trip plans, session AI output history, theme preference, and browser notification preferences remain **strictly local to the visitor's browser** (`sessionStorage` for trips/AI session history; `localStorage` only for light/dark theme preference).
- No visitor account, email address, phone number, or personal identifier is required or collected on any public page.
- Client-side PDF (`%PDF-1.4` binary Blob), HTML, TXT, and RFC-4180 CSV exports run locally without popups (`window.open` is never used).

---

## 4. Public-Only Deployment Mode & Private Route Isolation

To run the platform in strict **Public-Only Deployment Mode** (zero database dependency required for public production deployment):

```env
NODE_ENV=production
PUBLIC_MODE=true
PUBLIC_LOGIN_REQUIRED=false
PUBLIC_AI_ENABLED=true
PUBLIC_AI_MAX_REQUESTS_PER_HOUR=60
PUBLIC_AI_DAILY_LIMIT=500
PUBLIC_REPORTS_ENABLED=true
PRIVATE_ACCOUNT_PORTAL_ENABLED=false
ADMIN_ENABLED=false
EXTERNAL_NOTIFICATIONS_ENABLED=false
```

- When `PRIVATE_ACCOUNT_PORTAL_ENABLED=false`, all `/api/auth/*`, `/api/trips/*`, `/api/subscriptions/*`, `/api/notifications/*`, `/api/preferences`, and `/api/account/*` endpoints return HTTP `404`, and direct visits to `/account` display a disabled-portal notice.
- When `ADMIN_ENABLED=false`, all `/api/admin/*` endpoints return HTTP `404`, and direct visits to `/admin` display a disabled-portal notice.
- Neither `/admin` nor `/account` is ever linked from the public header, navigation bar, mobile menu, or footer.
