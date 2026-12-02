import { expect, test } from '@playwright/test';
import { ready } from './helpers';

test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test('the app logo leads back to the landing page, and the sidebar has no filler note', async ({ page }) => {
    await page.goto('/app');
    await ready(page);
    await expect(page.locator('.sidebar').getByText(/saved in this browser/i)).toHaveCount(0);
    await page.locator('.sidebar').getByRole('link', { name: /Clarity/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Every word/ })).toBeVisible();
  });

  test('landing: a full-width frosted bar sits at the top and stays on screen while scrolling', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.l-hero')).toBeVisible();
    const top = await page.locator('.l-nav').boundingBox();
    expect(top!.y).toBe(0);
    expect(top!.width).toBe(1440);
    expect((await page.getByRole('banner').boundingBox())!.y).toBe(0);
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(400);
    const bar = await page.getByRole('banner').boundingBox();
    expect(bar!.y).toBe(0);
  });
});

test('as a Home Screen app, Settings → About still opens the landing page', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  await page.goto('/');
  await expect(page).toHaveURL(/\/app$/); // opening the icon goes straight to the app
  await page.goto('/app/settings');
  await ready(page);
  await page.getByRole('link', { name: 'About Clarity' }).click();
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

test('the brand is Clarity everywhere a person sees it: tab title, install name, logo', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Clarity/);
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest.name).toBe('Clarity');
  expect(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content')).toBe('Clarity');
  const logo = page.locator('img[src="/logo.png"]').first();
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('the tab and home-screen icons are the Clarity logo, at URLs no browser has cached the old icon under', async ({ page, request }) => {
  await page.goto('/'); await ready(page);
  const icons = await page.locator('link[rel="icon"]').evaluateAll(els => els.map(el => el.getAttribute('href')!));
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect(icons).toEqual(['/favicon.ico?v=robot', '/robot-icon-48.png', '/robot-icon-192.png']); // 192 px for Google Search, which wants 48+
  expect(touch).toBe('/robot-touch-icon.png');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.icons.map((i: { src: string }) => i.src)).toEqual(['/robot-icon-192.png', '/robot-icon-512.png']);
  expect(manifest.id).toBe('/app');
  // Chrome, bookmarks and Google ask for /favicon.ico on their own: it is the logo, not the app's HTML page.
  const ico = await request.get('/favicon.ico');
  expect(ico.headers()['content-type']).toMatch(/icon/);
  expect((await ico.body()).subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]));
  for (const src of [...icons, touch!, ...manifest.icons.map((i: { src: string }) => i.src)]) {
    const res = await request.get(src);
    expect(res.status(), src).toBe(200);
    expect(res.headers()['content-type'], src).toMatch(/^image\/(png|x-icon|vnd\.microsoft\.icon)/);
  }
});
