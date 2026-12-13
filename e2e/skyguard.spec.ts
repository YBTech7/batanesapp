import { expect, test } from '@playwright/test';

test.describe('Batanes SkyGuard AI 1.0 — End-to-End Browser Verification', () => {
  test('renders overview, navigates core views, opens auth modal, and displays help/privacy', async ({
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
    await expect(page.getByText('NASA GIBS Himawari')).toBeVisible();

    // AI Intelligence view
    await navigateTo('AI Intelligence');
    await expect(page.getByText('Ten AI Meteorological Intelligence Capabilities')).toBeVisible();
    await expect(page.getByText('AI-01')).toBeVisible();

    // Trips Planner view
    await navigateTo('Trips');
    await expect(page.getByText('Saved Trips & Batanes Flight Weather Planner')).toBeVisible();

    // Flights & Alerts view
    await navigateTo('Flights & Alerts');
    await expect(page.getByText('Official Airport METAR Observations')).toBeVisible();

    // Help Center & Privacy Policy via footer
    await page.getByRole('button', { name: 'Help Center' }).click();
    await expect(page.getByText('Operator & Traveler Help Center')).toBeVisible();

    await page.getByRole('button', { name: 'Privacy Policy' }).click();
    await expect(page.getByText('Privacy Policy & Data Isolation Notice')).toBeVisible();

    // Auth Modal opens cleanly
    await page.getByRole('button', { name: 'Sign In' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Close authentication modal').click();
  });
});
