# Batanes SkyGuard AI 1.0

**Project Owner:** Y & B Technology  
**Architecture:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Express (`server.ts`) + Supabase PostgreSQL/Auth + Leaflet + Recharts + Google Gemini (`@google/genai`) + Railway

Batanes SkyGuard AI 1.0 is an operational meteorological, aviation advisory, and maritime crossing intelligence platform built specifically for Batanes Province, Philippines (**Basco Airport RPUO, Itbayat Airport RPUY, Sabtang Port, Ivana Port, Mahatao Coast, and Uyugan Coast**) operating strictly in Philippine Standard Time (`Asia/Manila`).

> **Meteorological Advisory Only:** Batanes SkyGuard AI provides weather intelligence and never independently declares any flight safe, cleared, delayed, or cancelled. Always verify official flight and sea voyage status directly with your airline, CAAP, PAGASA, and the Philippine Coast Guard (PCG).

---

## Key Capabilities

- **Live Multi-Station Weather & Marine Telemetry:** Open-Meteo atmospheric & marine wave feeds across all 6 Batanes stations with strict null safety (missing telemetry is never coerced to `0`), forecast revision history, change delta detection, runway headwind/crosswind trigonometry (`RWY 06/24`, `RWY 02/20`), thunderstorm indicators, and Beaufort/Douglas sea-state classification.
- **Official Airport METAR Observations:** Live NOAA Aviation Weather Center METAR polling (`RPUO`, `RPUY`, `RPLL`, `RPLC`, `RPLI`) clearly distinguished from numerical model forecasts.
- **Interactive Radar, Satellite & Aviation Map:** 8 independent toggleable layers — RainViewer precipitation radar (past verified frames with timeline playback), verified **NASA EOSDIS GIBS / JMA Himawari AHI Band 13 Clean Infrared** satellite imagery, station wind vectors, per-station cloud coverage, per-station rainfall intensity, airport runways, flight corridors (`MNL↔BSO`, `CRK↔BSO`, `BSO↔RPUY`), honest PAGASA tropical cyclone link panel, and a click-anywhere coordinate probe.
- **Ten AI Meteorological Capabilities (`AI-01` – `AI-10`):** Server-side Gemini integration supporting English, Filipino, and Bilingual output, Zod schema validation, 25s timeout, aviation safety guardrails, 45s duplicate-request cache, usage counters, and an explicitly labeled non-AI deterministic telemetry fallback if Gemini is unavailable.
- **Saved Trips, Alerts & Automated Monitoring:** User-isolated trip planner (7-day, 3-day, same-day, and weather-change reminders), personal threshold alerts (`in_app`, `browser_push`, `email` dry-run, `sms` dry-run), `Asia/Manila` quiet hours, unsubscribe token workflow, restart-safe alert deduplication, and an Administrator Governance Console.

---

## Local Development

1. Copy `.env.example` to `.env` and configure server secrets (`GEMINI_API_KEY`, and optionally Supabase credentials).
2. Install dependencies: `npm install`
3. Start development server on port 3000: `npm run dev`
4. Run automated checks:
   - Typecheck / Lint: `npm run typecheck` and `npm run lint`
   - Unit & API tests: `npm test`
   - Production build: `npm run build`
   - Browser E2E tests (requires Chromium): `npx playwright install chromium && npm run test:e2e`

See `DEPLOYMENT.md`, `SECURITY.md`, `PRODUCTION_READINESS.md`, and `BUILD_STATUS.md` for full Supabase migration, Railway deployment, and verification details.
