import { expect, test } from '@playwright/test';

test.describe('Batanes SkyGuard AI 1.0 — End-to-End Browser Verification', () => {
  test('renders overview, navigates core views, checks public trip planning, and displays help/privacy', async ({
    page,
    viewport,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Batanes SkyGuard AI').first()).toBeVisible();
    await expect(page.getByText('Y & B Technology').first()).toBeVisible();

    const isMobile = (viewport?.width ?? 1440) < 768;

    const navigateTo = async (label: string) => {
      if (isMobile) {
        await page.getByLabel('Toggle navigation menu').click();
        await page.getByRole('button', { name: label, exact: true }).click();
      } else {
        await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('button', { name: label, exact: true }).click();
      }
    };

    // Forecasts view
    await navigateTo('Forecasts');
    await expect(page.getByText('Meteorological Forecasts (Asia/Manila PHT)')).toBeVisible();
    await page.getByRole('button', { name: '3-Day Outlook' }).click();
    await page.getByRole('button', { name: '7-Day Forecast' }).click();

    // Weather Map view
    await navigateTo('Weather Map');
    await expect(page.getByText('Interactive Batanes Radar, Satellite & Aviation Map')).toBeVisible();
    await expect(page.getByText('Satellite IR (NASA GIBS Himawari)')).toBeVisible();

    // AI Intelligence view
    await navigateTo('AI Intelligence');
    await expect(page.getByText('Ten AI Meteorological Intelligence Capabilities')).toBeVisible();
    await expect(page.getByText('AI-01', {exact:true})).toBeVisible();

    // Trips Planner view
    await navigateTo('Trips');
    await expect(page.getByText('Batanes trip planner')).toBeVisible();
    await page.getByRole('button', { name: 'Keep trip in this tab' }).click();
    await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible();
    await expect(page.getByText(/sign in/i)).toHaveCount(0);

    // Flights & Alerts view
    await navigateTo('Flights & Alerts');
    await expect(page.getByText('Official Airport METAR Observations')).toBeVisible();

    // Help Center & Privacy Policy via footer
    await page.getByRole('button', { name: 'Help Center' }).click();
    await expect(page.getByText('Operator & Traveler Help Center')).toBeVisible();

    await page.getByRole('button', { name: 'Privacy Policy', exact: true }).last().click();
    await expect(page.getByText('Privacy Policy & Data Isolation Notice')).toBeVisible();

    await expect(page.getByText(/sign in/i)).toHaveCount(0);
    await navigateTo('Trips');
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Sign In' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Close authentication modal').click();
  });
});

test('a visitor can generate station details and choose a travel briefing without a private API', async ({page}) => {
  const privateCalls: string[] = [];
  page.on('request', req => {
    if (/\/api\/(auth|subscriptions|preferences|trips|admin|ai\/history|notifications)\b/.test(req.url())) privateCalls.push(req.url());
  });
  await page.route('**/api/weather/station/**', async route => {
    await route.fulfill({status:503,json:{error:'Station unavailable'}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Plan trip',exact:true}).click();
  const dateKey = await page.getByLabel('Travel date').inputValue();
  await page.route('**/api/weather/station/**', route => route.fulfill({json:{
    station:{id:'basco_airport'}, daily7d:[{dateKey,conditionLabel:'Clear skies',precipitationProbabilityMaxPct:0}]
  }}));
  await page.getByRole('button',{name:'Refresh forecast'}).click();
  await expect(page.getByText('Clear skies')).toBeVisible();
  await expect(page.getByText('0 %',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Open AI travel briefing'}).click();
  await expect(page.getByRole('button',{name:'Run AI-09'})).toBeVisible();
  await expect(page.getByText(/sign in/i)).toHaveCount(0);
  expect(privateCalls).toEqual([]);
});
