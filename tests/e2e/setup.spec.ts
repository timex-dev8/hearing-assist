import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';

test.beforeEach(async ({ page }) => { await stubApi(page); });

test('desktop setup: tiles on the left, a white Before you start panel on the right with the switches and Start', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app/new'); await ready(page);
  const panel = page.getByRole('region', { name: 'Before you start' });
  await expect(panel).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(panel).toContainText('Check with the speaker and the room first.');
  await expect(panel.locator('img.glass-icon[src$="lock.png"]')).toHaveCount(1);
  const start = panel.getByRole('button', { name: 'Start live captions' });
  await expect(start).toBeDisabled();
  const tiles = page.getByRole('radiogroup', { name: 'What are you listening to?' });
  const meeting = tiles.getByRole('radio', { name: /Meeting/ });
  await expect(meeting).toContainText('A team, project or group meeting');
  await expect(meeting).toContainText('Decisions, action items and open questions');
  const [left, right] = [await tiles.boundingBox(), await panel.boundingBox()];
  expect(right!.x).toBeGreaterThan(left!.x + left!.width);
  expect(Math.abs(right!.y - (await page.getByLabel('Session title').boundingBox())!.y)).toBeLessThan(40);
  await panel.getByRole('switch', { name: /Everyone agrees/ }).check();
  await expect(start).toBeEnabled();
  await expect(panel).toContainText('Captions start the moment you tap.');
});

test('phone setup: one column, and Start stays pinned above the tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app/new'); await ready(page);
  const start = page.getByRole('button', { name: 'Start live captions' });
  const box = await start.boundingBox();
  const bar = await page.locator('.bottom-nav').boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);
  expect(box!.y).toBeLessThan(844);
  const tops = await page.getByRole('radiogroup', { name: 'What are you listening to?' }).getByRole('radio')
    .evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(tops).size).toBe(1);
});
