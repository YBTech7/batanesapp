# Batanes SkyGuard AI 1.0

**Project Owner:** Y & B Technology  
**Official Repository:** `https://github.com/YBTech7/batanesapp`  
**Architecture:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Express (`server.ts`) + Leaflet + Recharts + Google Gemini (`@google/genai`) + Optional Supabase PostgreSQL/Auth + Railway

Batanes SkyGuard AI 1.0 is a **100% public, zero-login**, AI-powered flight weather, maritime intelligence, and travel briefing platform built for Batanes Province, Philippines (**Basco Airport RPUO, Itbayat Airport RPUY, Sabtang Port, Ivana Port, Mahatao Coast, and Uyugan Coast**) operating strictly in Philippine Standard Time (`Asia/Manila`).

> **Meteorological Advisory Only:** Batanes SkyGuard AI provides weather intelligence and never independently declares any flight or sea voyage safe, cleared, delayed, or cancelled. Always verify official flight and maritime status directly with your airline, CAAP, PAGASA, and the Philippine Coast Guard (PCG).

---

## Key Public Capabilities (Zero Login Required)

- **Immediate Public Access Across 10 Modules:** `Overview`, `Weather Forecast` (`TODAY`, `3 DAYS`, `7 DAYS`, `Revisions`), `Interactive Map`, `Flight Weather`, `Trip Planner`, `AI Assistant`, `Weather Alerts`, `Marine Weather`, `Travel Guide`, and `Help Center` — with zero Sign In, Sign Up, Login, Guest Mode, or Account links on any public page.
- **Live Multi-Station Atmospheric & Marine Telemetry:** Real Open-Meteo weather and marine wave/swell feeds across all 6 Batanes stations with strict null safety, forecast revision tracking, runway headwind/crosswind trigonometry (`RWY 06/24`, `RWY 02/20`), thunderstorm indicators, and Beaufort/Douglas sea-state classification.
- **Real Separate Airport Flight Weather (`MNL↔BSO`, `CRK↔BSO`, `BSO↔RPUY`):** Fetches actual airport coordinates and live NOAA Aviation Weather Center METAR observations (`RPLL`, `RPLC`, `RPUO`, `RPUY`) for side-by-side departure vs arrival weather comparison.
- **Interactive Radar, Satellite & Marine Map:** Fullscreen-capable Leaflet map featuring RainViewer precipitation radar playback, verified **NASA EOSDIS GIBS / JMA Himawari AHI Band 13 Clean Infrared** satellite imagery, station wind vectors, cloud coverage, rainfall intensity, marine wave heights, runways, flight corridors, honest PAGASA tropical cyclone link panel, and a click-anywhere coordinate probe.
- **Anonymous Session Trip Planner & 7-Day Date Comparison:** Browser-local (`sessionStorage`) multi-trip planner with travel weather briefings, packing checklists, clothing advice, reminders, and 7-day alternative date scoring.
- **Ten Public AI Capabilities (`AI-01` – `AI-10`):** Server-side Gemini integration in English, Filipino, and Bilingual with aviation safety guardrails, configurable hourly/daily public quotas, and explicitly labeled non-AI deterministic telemetry fallback.
- **Nine Downloadable Public Reports:** Pure client-side binary `PDF`, printable `HTML`, `TXT`, `CSV`, clipboard copy, and print layouts for weather, forecasts, flight comparisons, trip briefings, alerts, marine conditions, and AI summaries.
- **Public-Only Deployment Mode:** Boots cleanly in production without database credentials when `PUBLIC_MODE=true`, `PRIVATE_ACCOUNT_PORTAL_ENABLED=false`, and `ADMIN_ENABLED=false`, while preserving isolated `/admin` and `/account` routes when explicitly enabled.

---

## Local Development

1. Copy `.env.example` to `.env` and configure `GEMINI_API_KEY` (and optional Supabase credentials if enabling private/admin portals).
2. Install dependencies: `npm install`
3. Start development server on port 3000: `npm run dev`
4. Run automated checks:
   - Typecheck & Lint: `npm run typecheck && npm run lint`
   - Unit & API tests: `npm test`
   - Production build: `npm run build`
   - Browser E2E tests across 6 viewports (requires Chromium): `npx playwright install chromium && npm run test:e2e`

See `PUBLIC_ACCESS.md`, `DEPLOYMENT.md`, `SECURITY.md`, `PRODUCTION_READINESS.md`, and `BUILD_STATUS.md` for complete operational, security, and verification documentation.
