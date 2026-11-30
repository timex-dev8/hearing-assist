import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';

test.beforeEach(async ({ page }) => { await stubApi(page); });

test('desktop Settings: a label column on the left, controls and cards on the right, glass icons on Privacy and Install', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app/settings'); await ready(page);
  const label = await page.getByRole('heading', { name: 'Appearance' }).boundingBox();
  const control = await page.getByRole('radiogroup', { name: 'Appearance' }).boundingBox();
  expect(control!.x).toBeGreaterThan(label!.x + 200);
  expect(Math.abs(control!.y - label!.y)).toBeLessThan(16);
  const privacy = page.getByRole('region', { name: 'Privacy' });
  await expect(privacy.locator('img.glass-icon[src$="lock.png"]')).toHaveCount(1);
  const install = page.getByRole('region', { name: 'Open it like an app' });
  await expect(install).toContainText('In Chrome, choose Install. On iPhone, tap Share, then Add to Home Screen.');
  await expect(install.locator('img.glass-icon[src$="home.png"]')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Caption style/ })).toContainText('Aa');
});

test('phone Settings: the label sits above its card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/settings'); await ready(page);
  const label = await page.getByRole('heading', { name: 'Captions' }).boundingBox();
  const row = await page.getByRole('link', { name: /Caption style/ }).boundingBox();
  expect(row!.y).toBeGreaterThan(label!.y + label!.height - 1);
});
