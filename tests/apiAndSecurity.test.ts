import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { createApiApp } from '../server/app.ts';
import { validateAdapterEndpointUrl } from '../server/services/airlineAdapters.ts';
import { validateProductionEnvironment } from '../server/services/databaseService.ts';
import { containsProhibitedFlightDeclaration } from '../server/services/geminiService.ts';

import { weatherFixture } from './weatherFixture.ts';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  if (process.env.LIVE_WEATHER_TESTS !== '1') {
    const nativeFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (['api.open-meteo.com', 'marine-api.open-meteo.com'].includes(url.hostname)) {
        return Response.json(weatherFixture(url));
      }
      if (url.hostname === 'aviationweather.gov') return Response.json([]);
      if (url.hostname === 'api.rainviewer.com') return Response.json({ radar: { past: [] } });
      if (url.hostname === 'gibs.earthdata.nasa.gov') return new Response(null, { status: 503 });
      return nativeFetch(input, init);
    });
  }
  const app = createApiApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Security Controls, Guardrails & Production Env Validation', () => {
  it('blocks insecure http, localhost, metadata IP, and unapproved hosts on airline adapters', () => {
    expect(() =>
      validateAdapterEndpointUrl('http://api.philippineairlines.com/v1', [
        'api.philippineairlines.com',
      ])
    ).toThrow(/HTTPS/i);
    expect(() =>
      validateAdapterEndpointUrl('https://127.0.0.1/secret', ['api.philippineairlines.com'])
    ).toThrow(/private or loopback/i);
    expect(() =>
      validateAdapterEndpointUrl('https://169.254.169.254/latest/meta-data', [])
    ).toThrow(/private or loopback/i);
    expect(() =>
      validateAdapterEndpointUrl('https://evil.example.com/flights', [
        'api.philippineairlines.com',
      ])
    ).toThrow(/allowlist/i);

    const ok = validateAdapterEndpointUrl('https://api.philippineairlines.com/v1/flights', [
      'api.philippineairlines.com',
    ]);
    expect(ok.hostname).toBe('api.philippineairlines.com');
  });

  it('flags prohibited AI flight clearance or cancellation declarations', () => {
    expect(
      containsProhibitedFlightDeclaration('Flight PR 2932 is cancelled due to crosswinds.')
    ).toBe(true);
    expect(
      containsProhibitedFlightDeclaration('Your flight is cleared for takeoff from Basco.')
    ).toBe(true);
    expect(
      containsProhibitedFlightDeclaration('It is completely safe to fly to Basco today.')
    ).toBe(true);
    expect(
      containsProhibitedFlightDeclaration(
        'Meteorological advisory: elevated crosswinds observed; confirm status directly with your airline.'
      )
    ).toBe(false);
  });

  it('rejects production startup when Supabase or strong SESSION_SECRET are missing', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSupaUrl = process.env.SUPABASE_URL;
    const prevSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevSecret = process.env.SESSION_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.SUPABASE_URL;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      delete process.env.SESSION_SECRET;
      const check = validateProductionEnvironment();
      expect(check.ok).toBe(false);
      expect(check.errors.length).toBeGreaterThanOrEqual(2);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSupaUrl !== undefined) process.env.SUPABASE_URL = prevSupaUrl;
      if (prevSupaKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaKey;
      if (prevSecret !== undefined) process.env.SESSION_SECRET = prevSecret;
    }
  });
});

describe('SkyGuard Express API, Hardening 3.0 Workflows & User Isolation', () => {
  it('exposes health, 6 stations, 10 AI capabilities, and honest airline/aviation adapter statuses', { timeout: 15000 }, async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { status: string; owner: string };
    expect(health.status).toBe('ok');
    expect(health.owner).toBe('Y & B Technology');

    const capRes = await fetch(`${baseUrl}/api/ai/capabilities`);
    const capBody = (await capRes.json()) as { capabilities: { code: string }[] };
    expect(capBody.capabilities).toHaveLength(10);
    expect(capBody.capabilities[0].code).toBe('AI-01');

    const airRes = await fetch(`${baseUrl}/api/airlines/status`);
    const airBody = (await airRes.json()) as {
      adapters: { id: string; status: string; flights: unknown[] }[];
    };
    // 1 NOAA METAR adapter + 5 carrier/agency adapters
    expect(airBody.adapters.length).toBe(6);
    const partnerAdapters = airBody.adapters.filter((a) => a.id !== 'aviation_metar');
    expect(partnerAdapters).toHaveLength(5);
    for (const adapter of partnerAdapters) {
      expect(adapter.status).toBe('UNAVAILABLE_CREDENTIALS_REQUIRED');
      expect(adapter.flights).toHaveLength(0);
    }
  });

  it('serves verified map layers catalog (no discontinued RainViewer IR satellite)', { timeout: 15000 }, async () => {
    const res = await fetch(`${baseUrl}/api/weather/map-layers`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      precipitationRadar: { provider: string };
      satelliteImagery: { provider: string; product: string };
      tropicalCyclone: { status: string };
      flightCorridors: unknown[];
    };
    expect(body.precipitationRadar.provider).toContain('RainViewer');
    expect(body.satelliteImagery.provider).toContain('NASA');
    expect(body.satelliteImagery.product).toContain('Himawari');
    expect(body.tropicalCyclone.status).toBe('UNAVAILABLE_REQUIRES_PAGASA_FEED');
    expect(body.flightCorridors).toHaveLength(3);
  });

  it('enforces auth lifecycle, password recovery, user isolation (trips/subs/prefs), unsubscribe, and RBAC', async () => {
    const suffix = Date.now();
    const emailA = `usera-${suffix}@test.batanes.ph`;
    const emailB = `userb-${suffix}@test.batanes.ph`;

    // Unauthenticated access to protected routes must return 401
    expect((await fetch(`${baseUrl}/api/subscriptions`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/trips`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/preferences`)).status).toBe(401);

    // Register User A & User B
    const regA = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailA,
        fullName: 'Operator Alpha',
        password: 'StrongPassword123!',
      }),
    });
    expect(regA.status).toBe(201);
    const { token: tokenA } = (await regA.json()) as { token: string };

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailB,
        fullName: 'Operator Beta',
        password: 'StrongPassword123!',
      }),
    });
    expect(regB.status).toBe(201);
    const { token: tokenB } = (await regB.json()) as { token: string };

    // Profile Update & Preferences Persistence for User A
    const profPatch = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ fullName: 'Operator Alpha Updated' }),
    });
    expect(profPatch.status).toBe(200);
    expect(((await profPatch.json()) as { user: { fullName: string } }).user.fullName).toBe(
      'Operator Alpha Updated'
    );

    const prefPut = await fetch(`${baseUrl}/api/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        defaultStationId: 'itbayat_airport',
        preferredLanguage: 'bilingual',
        windUnit: 'kmh',
        quietHoursEnabled: true,
        quietStartHourManila: 22,
        quietEndHourManila: 6,
      }),
    });
    expect(prefPut.status).toBe(200);

    const prefB = await fetch(`${baseUrl}/api/preferences`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const prefBJson = (await prefB.json()) as {
      preferences: { defaultStationId: string; windUnit: string };
    };
    expect(prefBJson.preferences.defaultStationId).toBe('basco_airport');
    expect(prefBJson.preferences.windUnit).toBe('kt');

    // Saved Trips CRUD + Cross-User Isolation
    const createTrip = await fetch(`${baseUrl}/api/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        title: 'Basco Audit Flight',
        route: 'Manila (MNL) → Basco (BSO)',
        stationId: 'basco_airport',
        travelDate: '2026-12-20',
        flightNumberOptional: 'PR 2932',
        remind7d: true,
        remind3d: true,
        remindSameDay: true,
        notifyWeatherChange: true,
        notes: 'Check RWY 06/24 crosswinds.',
      }),
    });
    expect(createTrip.status).toBe(201);
    const { trip } = (await createTrip.json()) as { trip: { id: string } };

    // User B cannot see or delete User A's trip
    const tripsB = await fetch(`${baseUrl}/api/trips`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const tripsBBody = (await tripsB.json()) as { trips: { id: string }[] };
    expect(tripsBBody.trips.find((t) => t.id === trip.id)).toBeUndefined();
    expect(
      (
        await fetch(`${baseUrl}/api/trips/${trip.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${tokenB}` },
        })
      ).status
    ).toBe(404);

    // User A deletes own trip
    expect(
      (
        await fetch(`${baseUrl}/api/trips/${trip.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${tokenA}` },
        })
      ).status
    ).toBe(200);

    // Subscription + Unsubscribe Token + Cross-User Isolation
    const createSub = await fetch(`${baseUrl}/api/subscriptions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        stationId: 'basco_airport',
        label: 'Alpha Basco Watch',
        channel: 'in_app',
        destination: '',
        minWindKt: 18,
        minGustKt: 24,
        minRainMm: 4,
        minWaveM: 2.0,
        enabled: true,
      }),
    });
    expect(createSub.status).toBe(201);
    const { subscription } = (await createSub.json()) as {
      subscription: { id: string; unsubscribeToken: string };
    };
    expect(subscription.unsubscribeToken).toBeTruthy();

    const unsubRes = await fetch(`${baseUrl}/api/subscriptions/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: subscription.unsubscribeToken }),
    });
    expect(unsubRes.status).toBe(200);

    // User B cannot delete User A's subscription
    expect(
      (
        await fetch(`${baseUrl}/api/subscriptions/${subscription.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${tokenB}` },
        })
      ).status
    ).toBe(404);

    // Standard user gets 403 on Admin Overview
    expect(
      (
        await fetch(`${baseUrl}/api/admin/overview`, {
          headers: { Authorization: `Bearer ${tokenA}` },
        })
      ).status
    ).toBe(403);

    // Password Recovery End-to-End Flow
    const recReq = await fetch(`${baseUrl}/api/auth/recover/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA }),
    });
    expect(recReq.status).toBe(200);
    const recBody = (await recReq.json()) as { localCaptureToken?: string };
    expect(recBody.localCaptureToken).toBeTruthy();

    const recConfirm = await fetch(`${baseUrl}/api/auth/recover/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: recBody.localCaptureToken,
        newPassword: 'UpdatedPassword456!',
      }),
    });
    expect(recConfirm.status).toBe(200);

    // Login with new password works; old password fails
    const loginOld = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'StrongPassword123!' }),
    });
    expect(loginOld.status).toBe(401);

    const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'UpdatedPassword456!' }),
    });
    expect(loginNew.status).toBe(200);
    const { token: freshToken } = (await loginNew.json()) as { token: string };

    // Logout revokes token immediately
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freshToken}` },
    });
    expect(logoutRes.status).toBe(200);
    expect(
      (
        await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${freshToken}` },
        })
      ).status
    ).toBe(401);
  });

  it('permanently locks public admin-bootstrap once initial administrator is created', async () => {
    const suffix = Date.now();
    const first = await fetch(`${baseUrl}/api/auth/admin-bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `admin1-${suffix}@ybtechnology.ph`,
        fullName: 'Initial Admin',
        password: 'AdminPassword1234!',
      }),
    });
    // Either 201 (first run) or 403 (already initialized in earlier run)
    expect([201, 403]).toContain(first.status);

    // A second claim must always be 403
    const second = await fetch(`${baseUrl}/api/auth/admin-bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `admin2-${suffix}@ybtechnology.ph`,
        fullName: 'Rogue Admin',
        password: 'AdminPassword1234!',
      }),
    });
    expect(second.status).toBe(403);
  });

  it('enforces sliding-window rate limiting on auth endpoints when active', async () => {
    let saw429 = false;
    for (let i = 0; i < 27; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-enforce-ratelimit': 'true',
        },
        body: JSON.stringify({ email: 'nobody@test.ph', password: 'wrong' }),
      });
      if (res.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });

  it('executes AI-01 analysis with explicit compliance disclaimer and non-AI fallback labeling when key absent', async () => {
    const res = await fetch(`${baseUrl}/api/ai/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        capabilityId: 'weather_interpretation',
        stationId: 'basco_airport',
        language: 'en',
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      capabilityCode: string;
      complianceDisclaimer: string;
      fallbackUsed: boolean;
      model: string;
      sections: unknown[];
    };
    expect(body.capabilityCode).toBe('AI-01');
    expect(body.sections.length).toBeGreaterThanOrEqual(2);
    expect(body.complianceDisclaimer).toContain('Meteorological Advisory Only');
    if (body.fallbackUsed) {
      expect(body.model).toBe('deterministic-telemetry-fallback');
    }
  }, 25000);

  it('rejects out-of-sector coordinates on /api/weather/point', async () => {
    const res = await fetch(`${baseUrl}/api/weather/point?lat=51.5&lon=-0.12`);
    expect(res.status).toBe(400);
  });
});

describe('Public Access Conversion 5.0 — Zero-Login Endpoints & Public-Only Isolation', () => {
  it('exposes /api/public/config with publicMode=true and publicLoginRequired=false', async () => {
    const res = await fetch(`${baseUrl}/api/public/config`);
    expect(res.status).toBe(200);
    const cfg = (await res.json()) as {
      publicMode: boolean;
      publicLoginRequired: boolean;
      publicAiEnabled: boolean;
      publicReportsEnabled: boolean;
      owner: string;
      timezone: string;
    };
    expect(cfg.publicMode).toBe(true);
    expect(cfg.publicLoginRequired).toBe(false);
    expect(cfg.publicAiEnabled).toBe(true);
    expect(cfg.publicReportsEnabled).toBe(true);
    expect(cfg.owner).toBe('Y & B Technology');
    expect(cfg.timezone).toBe('Asia/Manila');
  });

  it('compares actual separate MNL and BSO airport weather on /api/public/airport-comparison without login', async () => {
    const res = await fetch(`${baseUrl}/api/public/airport-comparison`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        departureCode: 'MNL',
        arrivalCode: 'BSO',
        travelDate: '2026-12-13',
        departureTime: '06:00',
        arrivalTime: '08:00',
        includeAi: false,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      departure: { airport: { code: string; icao: string; lat: number } };
      arrival: { airport: { code: string; icao: string; lat: number } };
      officialFlightStatusNote: string;
    };
    expect(body.departure.airport.code).toBe('MNL');
    expect(body.departure.airport.icao).toBe('RPLL');
    expect(body.arrival.airport.code).toBe('BSO');
    expect(body.arrival.airport.icao).toBe('RPUO');
    // Verify coordinates are genuinely distinct (never Basco substituted for Manila)
    expect(Math.abs(body.departure.airport.lat - body.arrival.airport.lat)).toBeGreaterThan(5);
    expect(body.officialFlightStatusNote).toContain('NOT supplied by weather models');
  }, 20000);

  it('generates public travel briefing and compares 7 travel dates without authentication', async () => {
    const briefRes = await fetch(`${baseUrl}/api/public/travel-briefing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trip: {
          id: 'session-test-1',
          title: 'Public Batanes Trip',
          departureCode: 'CRK',
          destinationCode: 'BSO',
          departureDate: '2026-12-13',
          returnDate: '2026-12-16',
          departureTime: '07:00',
          arrivalTime: '08:30',
          flightNumberOptional: '',
          preferences: {
            includeMarine: true,
            lightPacking: true,
            outdoorPhotography: true,
            familyTravel: false,
          },
        },
        includeAi: false,
      }),
    });
    expect(briefRes.status).toBe(200);
    const brief = (await briefRes.json()) as {
      recommendedClothing: string[];
      packingChecklist: string[];
      alternativeDates: unknown[];
    };
    expect(brief.recommendedClothing.length).toBeGreaterThanOrEqual(2);
    expect(brief.packingChecklist.length).toBeGreaterThanOrEqual(4);
    expect(brief.alternativeDates).toHaveLength(7);

    const cmpRes = await fetch(`${baseUrl}/api/public/compare-dates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ departureCode: 'MNL', destinationCode: 'BSO' }),
    });
    expect(cmpRes.status).toBe(200);
    const cmp = (await cmpRes.json()) as { dates: unknown[] };
    expect(cmp.dates).toHaveLength(7);
  }, 20000);

  it('serves /api/public/weather-alerts and /api/public/marine-weather anonymously for all 6 stations', async () => {
    const [alertsRes, marineRes] = await Promise.all([
      fetch(`${baseUrl}/api/public/weather-alerts`),
      fetch(`${baseUrl}/api/public/marine-weather`),
    ]);
    expect(alertsRes.status).toBe(200);
    expect(marineRes.status).toBe(200);

    const alerts = (await alertsRes.json()) as { alerts: { kind: string }[]; officialNotice: string };
    expect(alerts.alerts.length).toBeGreaterThanOrEqual(2);
    expect(alerts.alerts.some((a) => a.kind === 'official_source')).toBe(true);
    expect(alerts.officialNotice).toContain('PAGASA');

    const marine = (await marineRes.json()) as {
      stations: { station: { id: string } }[];
      maritimeComplianceNotice: string;
    };
    expect(marine.stations).toHaveLength(6);
    expect(marine.maritimeComplianceNotice).toContain('Philippine Coast Guard');
  }, 25000);

  it('generates downloadable public report payloads across report types without login', async () => {
    for (const reportType of ['current_weather', 'three_day_forecast', 'marine_weather', 'public_advisories'] as const) {
      const res = await fetch(`${baseUrl}/api/public/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportType, stationId: 'basco_airport' }),
      });
      expect(res.status).toBe(200);
      const report = (await res.json()) as {
        reportType: string;
        title: string;
        disclaimer: string;
        dataSources: string[];
      };
      expect(report.reportType).toBe(reportType);
      expect(report.title.length).toBeGreaterThan(5);
      expect(report.dataSources.length).toBeGreaterThanOrEqual(1);
      expect(report.disclaimer).toContain('Meteorological Advisory Only');
    }
  }, 25000);

  it('disables private auth and admin endpoints cleanly in Public-Only Deployment Mode', async () => {
    const prevPriv = process.env.PRIVATE_ACCOUNT_PORTAL_ENABLED;
    const prevAdmin = process.env.ADMIN_ENABLED;
    try {
      process.env.PRIVATE_ACCOUNT_PORTAL_ENABLED = 'false';
      process.env.ADMIN_ENABLED = 'false';

      const cfgRes = await fetch(`${baseUrl}/api/public/config`);
      const cfg = (await cfgRes.json()) as {
        privateAccountPortalEnabled: boolean;
        adminEnabled: boolean;
      };
      expect(cfg.privateAccountPortalEnabled).toBe(false);
      expect(cfg.adminEnabled).toBe(false);

      expect(
        (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'a@b.ph', password: 'password123' }),
          })
        ).status
      ).toBe(404);
      expect((await fetch(`${baseUrl}/api/admin/overview`)).status).toBe(404);
      // Public endpoints remain 200
      expect((await fetch(`${baseUrl}/api/health`)).status).toBe(200);
    } finally {
      if (prevPriv === undefined) delete process.env.PRIVATE_ACCOUNT_PORTAL_ENABLED;
      else process.env.PRIVATE_ACCOUNT_PORTAL_ENABLED = prevPriv;
      if (prevAdmin === undefined) delete process.env.ADMIN_ENABLED;
      else process.env.ADMIN_ENABLED = prevAdmin;
    }
  });
});

