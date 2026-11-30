import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';
import { seed } from './fixtures';

test.beforeEach(async ({ page }) => { await stubApi(page); });

test('notes and the transcript each open full screen in larger type, and Escape or the button brings them back', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await seed(page);
  await page.goto('/app/session/1');
  await ready(page);
  const pageSize = await page.locator('.split-main .doc-body').evaluate(el => parseFloat(getComputedStyle(el).fontSize));

  await page.getByRole('button', { name: 'Full screen notes' }).click();
  const full = page.getByRole('dialog', { name: /^Notes · / });
  await expect(full).toBeVisible();
  await expect(full.locator('.doc-body')).toBeVisible();
  expect(await full.locator('.doc-body').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(pageSize * 1.15);
  await expect(page.locator('.doc-editor')).toHaveCount(1); // the editor exists once, in full screen
  await expect(full.getByRole('button', { name: /Full screen/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(full).toBeHidden();
  await expect(page.locator('.split-main .doc-editor')).toBeVisible();

  await page.getByRole('button', { name: 'Full screen transcript' }).click();
  const transcript = page.getByRole('dialog', { name: /^Transcript · / });
  await expect(transcript.locator('.transcript li').first()).toBeVisible();
  expect(await transcript.locator('.transcript li').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(22);
  await transcript.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(transcript).toBeHidden();
});
