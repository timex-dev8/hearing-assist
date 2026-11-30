import { expect, test } from '@playwright/test';
import { ready } from './helpers';

test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test('the app logo leads back to the landing page, and the sidebar has no filler note', async ({ page }) => {
    await page.goto('/app');
    await ready(page);
    await expect(page.locator('.sidebar').getByText(/saved in this browser/i)).toHaveCount(0);
    await page.locator('.sidebar').getByRole('link', { name: /Hearing Assist/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Every word/ })).toBeVisible();
  });

  test('landing: the dark hero starts at the very top, and the nav stays on screen while scrolling', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.l-hero')).toBeVisible();
    expect(await page.locator('.l-hero').evaluate(el => el.getBoundingClientRect().top)).toBe(0);
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(400);
    const bar = await page.getByRole('banner').boundingBox();
    expect(bar!.y).toBeGreaterThanOrEqual(0);
    expect(bar!.y).toBeLessThan(40);
  });
});

test('as a Home Screen app, Settings → About still opens the landing page', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  await page.goto('/');
  await expect(page).toHaveURL(/\/app$/); // opening the icon goes straight to the app
  await page.goto('/app/settings');
  await ready(page);
  await page.getByRole('link', { name: 'About Hearing Assist' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Every word/ })).toBeVisible();
});

test('on a phone, the end of Home is above the bottom bar, not under it', async ({ page }) => {
  await page.goto('/app');
  await ready(page);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const last = page.locator('.app-main > * > :last-child').last();
  const lastBox = await last.boundingBox();
  const navBox = await page.locator('.bottom-nav').boundingBox();
  expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(navBox!.y);
});
