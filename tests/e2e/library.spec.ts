import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';
import { seed } from './fixtures';

test.beforeEach(async ({ page }) => { await stubApi(page); });

test('Notes: the count sits above the title, search and filters share a row, rows carry the mode icon and length', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await page.goto('/app/notes'); await ready(page);
  const count = page.getByRole('status').filter({ hasText: /^3 sessions$/ });
  const h1 = page.getByRole('heading', { level: 1, name: 'Notes' });
  expect((await count.boundingBox())!.y).toBeLessThan((await h1.boundingBox())!.y);
  const search = await page.getByRole('searchbox', { name: 'Search notes and transcripts' }).boundingBox();
  const filters = await page.getByRole('radiogroup', { name: 'Filter by mode' }).boundingBox();
  expect(Math.abs((search!.y + search!.height / 2) - (filters!.y + filters!.height / 2))).toBeLessThan(12);
  await expect(page.getByRole('radio', { name: /Meeting/ })).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const row = page.getByRole('link', { name: /Cell Biology/ });
  await expect(row.locator('img.glass-icon[src$="graduation-cap.png"]')).toHaveCount(1);
  await expect(row.locator('.session-len')).toHaveText('48:00');
  await page.getByRole('radio', { name: /Meeting/ }).click();
  await expect(count).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: '1 of 3 sessions' })).toBeVisible();
});

test('on a phone the length joins the meta line so the title column keeps its width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto('/app/notes'); await ready(page);
  const row = page.getByRole('link', { name: /Cell Biology/ });
  await expect(row.locator('.session-len')).toBeHidden();
  const meta = row.locator('.session-meta > span[aria-hidden]');
  await expect(meta).toContainText('48:00');
  const box = await meta.boundingBox();
  expect(box!.height).toBeLessThan(24); // one line
  expect((await row.locator('.session-main').boundingBox())!.width).toBeGreaterThan(220);
});
