<div align="center">

![Batanes SkyGuard AI — animated visual header](docs/visual/hero.svg)

# BATANES SKYGUARD AI 1.0

### Intelligent Weather · Aviation Conditions · Marine Intelligence · Travel Planning

**Developed by Pio Orly Languisan**  
**Y & B Technology — AI, Automation & Intelligent Systems**

[![Open Web Application](https://img.shields.io/badge/OPEN%20WEB%20APPLICATION-006E70?style=for-the-badge&logo=googlechrome&logoColor=white)](https://ybtech7.github.io/batanesapp/)
[![Railway App](https://img.shields.io/badge/RAILWAY%20WEB%20%2B%20API-0B2942?style=for-the-badge&logo=railway&logoColor=white)](https://skyguard-web-api-production.up.railway.app/)
[![Repository](https://img.shields.io/badge/GITHUB-SOURCE%20CODE-1F2937?style=for-the-badge&logo=github&logoColor=white)](https://github.com/YBTech7/batanesapp)

![React](https://img.shields.io/badge/React-19-0B2942?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-7-0B2942?logo=typescript)
![Node](https://img.shields.io/badge/Node.js-22-0B2942?logo=nodedotjs)
![Express](https://img.shields.io/badge/Backend-Express-0B2942?logo=express)
![Railway](https://img.shields.io/badge/Hosting-Railway-0B2942?logo=railway)
![Public](https://img.shields.io/badge/Public%20Access-No%20Login-006E70)
![PHT](https://img.shields.io/badge/Timezone-Asia%2FManila-006E70)

**[Launch the GitHub Pages Application](https://ybtech7.github.io/batanesapp/) · [Open the Railway-Hosted Application](https://skyguard-web-api-production.up.railway.app/) · [View Source Code](https://github.com/YBTech7/batanesapp)**

</div>

> [!IMPORTANT]
> **Meteorological advisory, not operational clearance.** SkyGuard provides weather intelligence and planning information. It does **not** independently clear, cancel, or certify flights or sea voyages. Verify operational decisions with the airline, CAAP, PAGASA, and the Philippine Coast Guard.

---

## ✦ Project at a glance

**Batanes SkyGuard AI 1.0** is a public-first weather, flight-conditions, maritime and travel intelligence platform designed for **Batanes Province, Philippines**. It combines atmospheric forecasting, airport observations, marine telemetry, interactive weather mapping, travel briefings, and optional AI assistance in an accessible, responsive interface.

| Project attribute | Description |
|:--|:--|
| **Application** | Batanes SkyGuard AI 1.0 |
| **Developer** | **Pio Orly Languisan** |
| **Organization** | **Y & B Technology** |
| **Public website** | **https://ybtech7.github.io/batanesapp/** |
| **Railway application + backend** | https://skyguard-web-api-production.up.railway.app/ |
| **Source of truth** | [YBTech7/batanesapp](https://github.com/YBTech7/batanesapp) — `main` |
| **Primary audience** | Residents, travelers, flight passengers, marine users, and weather observers |
| **Access model** | Zero-login public interface; optional isolated private/admin capabilities |
| **Timezone** | Philippine Standard Time, `Asia/Manila` |
| **Monitoring coverage** | Basco Airport, Itbayat Airport, Sabtang Port, Ivana Port, Mahatao Coast, Uyugan Coast |

> **Deployment distinction:** GitHub Pages hosts a **static client build** with browser-side provider access and documented non-AI fallbacks. Railway hosts the **Express API together with the React frontend**. A successful deployment does not by itself prove that every external provider or AI function is available.

## Explore the documentation

[**01 · Public capabilities**](#01--the-10-public-modules) · [**02 · Architecture**](#02--application-architecture) · [**03 · Weather data**](#03--data-sources-and-intelligence) · [**04 · Backend APIs**](#04--backend-and-api-reference) · [**05 · Security**](#05--security-and-privacy) · [**06 · Deployment**](#06--deployment-model) · [**07 · Development**](#07--development-lifecycle) · [**08 · Testing**](#08--quality-assurance-and-readiness) · [**09 · Roadmap**](#09--integration-roadmap) · [**10 · Contact**](#10--developer-and-contact)

---

## 01 · The 10 public modules

All ten modules are designed for **immediate access without registration**.

| Module | What the user can do | Main implementation |
|:--|:--|:--|
| **01 — Overview** | Inspect six-station weather summaries, airport winds, maritime previews and quick reporting options. | `OverviewView.tsx`, weather APIs |
| **02 — Weather Forecast** | Explore today's weather, hourly charts, 3-day and 7-day outlooks, and forecast revisions. | `ForecastsView.tsx`, Open-Meteo |
| **03 — Interactive Map** | Examine station positions, aviation corridors, rain radar, satellite imagery, marine conditions and point-weather probes. | `WeatherMapView.tsx`, Leaflet |
| **04 — Flight Weather** | Compare separate departure and arrival airport weather for routes such as MNL–BSO and CRK–BSO. | `FlightWeatherView.tsx`, NOAA METAR |
| **05 — Trip Planner** | Build anonymous trips, compare dates, request briefings, plan clothing and packing, and export summaries. | `TripsPlannerView.tsx`, session storage |
| **06 — AI Assistant** | Request up to ten defined AI analysis capabilities in English, Filipino or bilingual output, subject to configuration and quotas. | `AIIntelligenceView.tsx`, Gemini server adapter |
| **07 — Weather Alerts** | View weather and marine advisories, source classifications, revision information and opt-in browser alerts. | `WeatherAlertsView.tsx`, monitoring |
| **08 — Marine Weather** | Examine waves, swell, sea-surface temperature, winds and 48-hour marine conditions. | `MarineWeatherView.tsx`, Open-Meteo Marine |
| **09 — Travel Guide** | Read guidance about Batanes airports, municipalities, seasonal conditions and official resources. | `TravelGuideView.tsx` |
| **10 — Help Center** | Understand telemetry, privacy and report formats; generate or download supported reports. | `HelpReportsView.tsx`, report exporter |

<details>
<summary><b>Module architecture · more detail</b></summary>

- **Forecast intelligence:** `TODAY`, `3 DAYS`, `7 DAYS`, hourly tables and model revision tracking.
- **Aviation:** separate airport coordinates, actual METAR observations, model forecasts and runway-relative wind calculations. These **do not equal verified flight operation status**.
- **Geospatial intelligence:** RainViewer precipitation radar, NASA GIBS/JMA Himawari infrared layers, station overlays, marine layers, flight corridors and coordinate probes.
- **Travel preparation:** session-backed multi-trip planning, briefings, alternate-day weather comparisons, packing lists and report exports.
- **AI assistance:** defined AI-01 to AI-10 workflows, quota protection, safety guardrails and clearly labeled non-AI fallback.
- **Reporting:** nine report categories, with browser exports such as PDF, HTML, TXT and CSV, depending on the build and workflow.

For the detailed public-access specification, see **[PUBLIC_ACCESS.md](PUBLIC_ACCESS.md)**.

</details>

---

## 02 · Application architecture

![SkyGuard architecture diagram](docs/visual/architecture.svg)

**The public client and the Railway backend are complementary deployment paths, not interchangeable runtime environments.**

| Layer | Technology | Responsibility |
|:--|:--|:--|
| **Presentation** | React 19, TypeScript, Tailwind CSS 4, Vite | Navigation, responsive views, theming, accessible displays |
| **Visualization** | Leaflet, Recharts | Interactive maps, weather charts, comparisons |
| **Application API** | Node.js 22, Express, Zod | Weather aggregation, AI requests, reports, business rules and validation |
| **Weather adapters** | Open-Meteo, NOAA AWC, RainViewer, NASA GIBS | Weather, METAR, radar and satellite data |
| **AI provider** | Google Gemini (`@google/genai`) | AI assistance when server credentials are available |
| **Optional persistence** | Supabase PostgreSQL / Auth | Isolated accounts, saved trips, subscriptions and operational records |
| **Deployment** | GitHub Pages + Railway | Static delivery and server-backed runtime, respectively |
| **Quality pipeline** | GitHub Actions, Vitest, Playwright | Type safety, unit/API testing, browser validation and builds |

### Source-code layout

```text
batanesapp/
├── src/
│   ├── App.tsx                 # Public navigation and app shell
│   ├── components/             # Public modules and isolated admin/account UI
│   ├── lib/api.ts              # Frontend API client
│   ├── lib/reportExport.ts     # Client report generation
│   └── shared/                 # Shared types and weather mathematics
├── server.ts                   # Express/Vite application bootstrap
├── server/
│   ├── app.ts                  # HTTP endpoints and validation
│   └── services/               # Weather, marine, AI, database and monitoring
├── supabase/migrations/        # Optional private data schema
├── tests/                      # Unit and API tests
├── e2e/                        # Playwright scenarios
├── .github/workflows/ci.yml   # Verification and GitHub Pages delivery
├── Dockerfile                  # Railway container build
├── railway.json                # Railway runtime configuration
└── docs/visual/                # README illustrations and animated banner
```

---

## 03 · Data sources and intelligence

### Observation-to-advisory workflow

```text
Open-Meteo / NOAA / RainViewer / NASA GIBS
                │
                ▼
       Fetch + normalize data
                │
                ▼
     Validate station and timing
                │
                ▼
    Weather + aviation calculations
                │
        ┌───────┴─────────┐
        ▼                 ▼
  Public dashboards    Optional Gemini
        │                 │
        └───────┬─────────┘
                ▼
     Advisory / trip briefing
                │
                ▼
   User evaluates official sources
```

| Provider or domain | Source role | Important boundary |
|:--|:--|:--|
| **Open-Meteo Weather** | Atmospheric and forecast telemetry | Numerical forecast, not airport authorization |
| **Open-Meteo Marine** | Waves, swell, marine forecasts | Does not constitute vessel clearance |
| **NOAA Aviation Weather Center** | Airport METAR observations | Observation availability and freshness may vary |
| **RainViewer** | Radar precipitation visualization | Historical or available radar frames, not a guaranteed future forecast |
| **NASA EOSDIS GIBS / Himawari** | Satellite imagery layers | Tile freshness and availability are provider-dependent |
| **PAGASA / CAAP / PCG** | Official information and external reference resources | Consult agencies directly for authoritative advisories |
| **Google Gemini** | Optional AI-supported weather explanation | Enabled only with valid server configuration; deterministic fallback is not AI |

**Batanes monitoring stations:** Basco Airport (RPUO), Itbayat Airport (RPUY), Sabtang Port, Ivana Port, Mahatao Coast and Uyugan Coast.

---

## 04 · Backend and API reference

The full REST API is defined in [`server/app.ts`](server/app.ts). The API is hosted by the Railway Express deployment; **these server endpoints are not served by the static GitHub Pages deployment**.

| Method | Endpoint | Function |
|:--|:--|:--|
| `GET` | `/api/health` | Application health and public-mode configuration |
| `GET` | `/api/public/config` | Public feature flags and runtime options |
| `GET` | `/api/stations` | Station catalog |
| `GET` | `/api/weather/summary` | Multi-station weather summary |
| `GET` | `/api/weather/station/:stationId` | Detailed station forecast |
| `GET` | `/api/weather/revisions/:stationId` | Recorded model revisions |
| `GET` | `/api/weather/metars` | Airport observations |
| `GET` | `/api/weather/point` | Coordinate weather probe |
| `GET` | `/api/weather/map-layers` | Map layer catalog |
| `POST` | `/api/public/airport-comparison` | Departure/arrival weather comparison |
| `POST` | `/api/public/travel-briefing` | Anonymous travel briefing |
| `POST` | `/api/public/compare-dates` | Weather-based travel date alternatives |
| `GET` | `/api/public/weather-alerts` | Public alerts |
| `GET` | `/api/public/marine-weather` | Marine telemetry |
| `POST` | `/api/public/reports` | Structured report payload |
| `GET` | `/api/ai/capabilities` | AI capability catalog |
| `POST` | `/api/ai/analyze` | AI or labeled deterministic fallback |
| `GET` | `/api/integrations/status` | Integration configuration/status |
| `GET` | `/api/airlines/status` | Partner adapter availability |

**Private endpoints** also exist for authentication, profiles, preferences, saved trips, subscriptions, notifications and administrator monitoring, but are disabled in public-only mode.

**[Open Railway API health endpoint](https://skyguard-web-api-production.up.railway.app/api/health)** · **[Review API implementation](server/app.ts)**

---

## 05 · Security and privacy

Public-first access is intentional: visitors do not need to register to use the ten public modules.

- **Secret handling:** Gemini keys, Supabase service-role credentials and partner API keys belong exclusively in server environment variables, never in client bundles.
- **Validation:** Zod request schemas, request-size limits and rate limiting protect public and private endpoints.
- **Aviation guardrails:** outputs must not pretend to issue flight clearance, cancellation orders or maritime authorization.
- **Optional authentication:** private account and administrative interfaces are separated from the public navigation; role-based restrictions apply when enabled.
- **Public data minimization:** anonymous trips are browser-session-based. Weather data and user preferences have their respective documented storage boundaries.
- **Notifications:** browser notifications require user opt-in; third-party email and SMS delivery is disabled by default.

Read the full **[Security Architecture](SECURITY.md)** and **[Public Access Policy](PUBLIC_ACCESS.md)**.

> [!CAUTION]
> Never commit `.env` files, provider API credentials, passwords, Supabase service-role tokens or personal user data. Do not enable private/admin features without the required authentication, database migrations and production secrets.

---

## 06 · Deployment model

### Public frontend — GitHub Pages

**[https://ybtech7.github.io/batanesapp/](https://ybtech7.github.io/batanesapp/)**

A Vite static build is generated in **`pages`** mode and published through the GitHub Actions workflow. This client uses browser-side public provider integrations and documented fallback behavior; it is not equivalent to the Railway-hosted API runtime.

### Full-stack web application — Railway

**[https://skyguard-web-api-production.up.railway.app/](https://skyguard-web-api-production.up.railway.app/)**

Railway runs the Express server and serves the production React build. The service is linked to this repository's `main` branch. The public-only deployment profile avoids a required database dependency.

| Configuration | Public-only | Optional private/admin |
|:--|:--:|:--:|
| `PUBLIC_MODE` | `true` | Per operational policy |
| `PUBLIC_LOGIN_REQUIRED` | `false` | Public area remains open |
| `PRIVATE_ACCOUNT_PORTAL_ENABLED` | `false` | `true` if provisioned |
| `ADMIN_ENABLED` | `false` | `true` if provisioned |
| Supabase credentials | Not required for public-only mode | Required |
| `GEMINI_API_KEY` | Needed for live Gemini calls | Needed for live Gemini calls |
| External notifications | Disabled by default | Requires explicit enablement and provider setup |

Detailed instructions: **[DEPLOYMENT.md](DEPLOYMENT.md)** · **[Railway and Supabase Notes](docs/DEPLOYMENT_SUPABASE_RAILWAY.md)**.

---

## 07 · Development lifecycle

![SkyGuard development and release lifecycle](docs/visual/lifecycle.svg)

### Run locally

**Prerequisites:** Node.js 22, npm, and credentials only for integrations you choose to activate.

```bash
git clone https://github.com/YBTech7/batanesapp.git
cd batanesapp
npm ci
cp .env.example .env
npm run dev
```

The development server defaults to **http://localhost:3000**. Fill in real credentials locally where applicable; do not publish the completed `.env` file.

### Build and validation commands

```bash
npm run typecheck       # TypeScript static check
npm run lint            # Repository's lint command (tsc --noEmit)
npm test                # Vitest unit and API tests
npm run build           # Production frontend bundle
npm run test:e2e        # Playwright browser tests; requires Chromium
```

**GitHub Pages build:**

```bash
npm run build -- --mode pages
```

**Release sequence:** update feature or documentation → run checks → review changes → merge to `main` → GitHub Actions validation → deploy the Pages build / linked Railway service → inspect actual runtime health.

---

## 08 · Quality assurance and readiness

The repository maintains [**BUILD_STATUS.md**](BUILD_STATUS.md) and [**PRODUCTION_READINESS.md**](PRODUCTION_READINESS.md) as the reference documents for requirements, verification, limitations and outstanding integrations.

| Check | Repository evidence / current interpretation |
|:--|:--|
| **Type checking** | CI runs `npm run typecheck` |
| **Lint task** | CI runs `npm run lint` (currently a TypeScript check) |
| **Unit and API tests** | CI runs Vitest; recorded 26 passing tests in the repository's readiness snapshot |
| **Production bundle** | CI builds the Vite frontend |
| **Browser E2E** | Playwright configured; latest actual workflow run must be inspected |
| **GitHub Pages** | CI builds in `pages` mode and deploys after verification |
| **Railway** | Express backend uses a container build and `/api/health` route |
| **Partner feeds / Gemini** | Operational availability depends on credentials and upstream access |

> [!NOTE]
> Historical pass counts in the requirement documents describe the **recorded assessment**, not a new independent verification performed for this README. Check the [latest GitHub Actions runs](https://github.com/YBTech7/batanesapp/actions) for current CI results.

---

## 09 · Integration roadmap

| Capability | Code architecture | Activation or verification requirement |
|:--|:--|:--|
| Public weather, marine and mapping | Implemented provider adapters | Monitor upstream reliability and live API responses |
| Public Gemini intelligence | Gemini adapter + deterministic fallback | Set a valid `GEMINI_API_KEY` on Railway and verify response |
| Airline, CAAP and PAGASA partner endpoints | Protected integration adapters | Authorized provider APIs and issued credentials |
| Optional private accounts | Auth API + Supabase integration | Supabase configuration, migrations, production secrets |
| Optional admin monitoring | Admin APIs + monitoring scheduler | Explicitly enable admin portal and validate access control |
| Email / SMS notifications | Provider adapter support | Approved providers, credentials, privacy controls and testing |
| Production release assurance | CI, unit/API tests and Playwright | Confirm current pipeline, responsive tests and external health |

This roadmap distinguishes *available code paths* from *confirmed operational integrations*.

---

## Documentation library

| Document | Focus |
|:--|:--|
| [**README.md**](README.md) | Visual project overview, navigation and developer information |
| [**PUBLIC_ACCESS.md**](PUBLIC_ACCESS.md) | Zero-login public architecture, module behavior and session data |
| [**DEPLOYMENT.md**](DEPLOYMENT.md) | Railway, GitHub Pages, environment configuration |
| [**docs/DEPLOYMENT_SUPABASE_RAILWAY.md**](docs/DEPLOYMENT_SUPABASE_RAILWAY.md) | Supplementary deployment and database setup |
| [**SECURITY.md**](SECURITY.md) | Request protection, data boundaries, secrets and access controls |
| [**PRODUCTION_READINESS.md**](PRODUCTION_READINESS.md) | Release conditions, verification snapshot and blockers |
| [**BUILD_STATUS.md**](BUILD_STATUS.md) | Traceable requirements and implementation status |
| [**.github/workflows/ci.yml**](.github/workflows/ci.yml) | GitHub Actions automated verification and Pages deployment |
| [**server/app.ts**](server/app.ts) | Implemented backend routes |
| [**src/lib/api.ts**](src/lib/api.ts) | Browser API client and static Pages behavior |

---

## 10 · Developer and contact

<div align="center">

### PIO ORLY LANGUISAN

**Developer — Y & B Technology**  
*AI · Automation · Intelligent Systems · Full-Stack Software Engineering*

**Phone:** [+63 929 439 1755](tel:+639294391755)  
**Email:** [pioorly.languisan@gmail.com](mailto:pioorly.languisan@gmail.com)  
**GitHub:** [YBTech7](https://github.com/YBTech7)

[![Web App](https://img.shields.io/badge/LAUNCH%20SKYGUARD-006E70?style=for-the-badge&logo=googlechrome&logoColor=white)](https://ybtech7.github.io/batanesapp/)
[![Email Developer](https://img.shields.io/badge/CONTACT%20DEVELOPER-0B2942?style=for-the-badge&logo=gmail&logoColor=white)](mailto:pioorly.languisan@gmail.com)

**Built by Y & B Technology for clearer weather awareness and better-informed travel decisions.**

</div>
