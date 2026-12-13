import { weatherFixture } from '../tests/weatherFixture.ts';
import { expect, test } from '@playwright/test';

const FORBIDDEN_AUTH_LABELS = [
  /sign\s*in/i,
  /sign\s*up/i,
  /create\s+account/i,
  /forgot\s+password/i,
  /claim\s+admin/i,
  /guest\s+mode/i,
  /login\s+required/i,
];

test.describe('Batanes SkyGuard AI 1.0 — Public Access Conversion 5.0 E2E', () => {
  test('homepage loads publicly with zero sign-in elements and zero horizontal overflow', async ({
    page,
  }) => {
    await page.goto('.',{waitUntil: 'domcontentloaded'});
    await expect(page.getByRole('heading', { name: /BATANES SKYGUARD AI/i })).toBeVisible();
    await expect(
      page.getByText(/AI-Powered Weather and Travel Intelligence for Batanes, Philippines/i)
    ).toBeVisible();

    // Verify all 4 primary hero CTAs exist
    await expect(page.getByRole('button', { name: /Check Flight Weather/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Explore Weather Map/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Plan My Trip/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Generate AI Briefing/i })).toBeVisible();

    // Verify ZERO sign-in / login / guest mode / admin claim text on public view
    const bodyText = await page.locator('body').innerText();
    for (const pattern of FORBIDDEN_AUTH_LABELS) {
      expect(bodyText).not.toMatch(pattern);
    }

    // Verify no horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow).toBe(false);
  });

  test('navigates all 10 public sections and exercises core public workflows without login', async ({
    page,
  }) => {
    await page.goto('.',{waitUntil: 'domcontentloaded'});

    const openNav = async (label: string) => {
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      const mobileMenuBtn = page.getByRole('button', { name: /Open navigation menu/i });
      if (await mobileMenuBtn.isVisible()) {
        await mobileMenuBtn.click();
      }
      await page.getByRole("navigation", { name: /Public Navigation/ }).getByRole("button", { name: new RegExp(label, "i") }).click();
    };

    // Weather Forecast (Today / 3 Days / 7 Days)
    await openNav('Forecast');
    await expect(page.getByRole('heading', { name: /Public Weather Forecasts/i })).toBeVisible();
    await page.getByRole('button', { name: '3 DAYS' }).click();
    await page.getByRole('button', { name: '7 DAYS' }).click();

    // Interactive Map
    await openNav('Map');
    await expect(page.getByRole('heading', { name: /Interactive Batanes Weather/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Fullscreen Map/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Reset Map/i })).toBeVisible();

    // Flight Weather (MNL <-> BSO)
    await openNav('Flight');
    await expect(page.getByRole('heading', { name: /Public Flight Route/i })).toBeVisible();
    await expect(page.getByLabel("Departure Airport", {exact: true})).toHaveValue("MNL");
    await expect(page.getByLabel("Arrival Airport", {exact: true})).toHaveValue("BSO");

    // Trip Planner (Zero Login + Session Storage)
    await openNav('Trip Planner');
    await expect(page.getByRole('heading', { name: /Public Batanes Trip Planner/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Generate Travel Briefing/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Compare Travel Dates/i })).toBeVisible();

    // AI Assistant (All 10 public capabilities)
    await openNav('AI Assistant');
    await expect(page.getByRole('heading', { name: /Public AI Weather/i })).toBeVisible();
    await expect(page.getByText('AI-01').first()).toBeVisible();
    await expect(page.getByText('AI-10').first()).toBeVisible();

    // Weather Alerts
    await openNav('Alerts');
    await expect(page.getByRole('heading', { name: /Public Weather Alert/i })).toBeVisible();

    // Marine Weather
    await openNav('Marine');
    await expect(page.getByRole('heading', { name: /Batanes Marine/i })).toBeVisible();

    // Travel Guide
    await openNav('Guide');
    await expect(page.getByRole('heading', { name: /Public Batanes Travel/i })).toBeVisible();

    // Help Center & 9 Report Downloads
    await openNav('Help');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await expect(page.getByRole('heading', { name: /Help Center/i })).toBeVisible();
    await expect(page.getByText(/1\. Current Weather Report/i)).toBeVisible();
    await expect(page.getByText(/9\. AI Travel/i)).toBeVisible();
  });
});

if (process.env.PLAYWRIGHT_BASE_URL?.endsWith('/batanesapp/')) {
  test('Pages renders browser weather and resolves the project image without Express', async ({ page }) => {
    const apiCalls: string[] = [];
    page.on('request', req => {
      if (new URL(req.url()).pathname.startsWith('/api/') && new URL(req.url()).origin === new URL(page.url()).origin) apiCalls.push(req.url());
    });
    await page.route('https://*.open-meteo.com/**', route =>
      route.fulfill({ json: weatherFixture(new URL(route.request().url())) }));
    await page.route('https://aviationweather.gov/**', route => route.fulfill({ json: [] }));
    await page.goto('.', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Updated /).first()).toBeAttached();
    await expect.poll(() => page.locator('img[src*="basco_hero"]').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(apiCalls).toEqual([]);
  });
}
