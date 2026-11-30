import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';
import { chooseTopics, seed } from './fixtures';

test.beforeEach(async ({ page }) => { await stubApi(page); });

test('Start a session is a light block of four mode tiles with glass icons; picking one changes the Start button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app'); await ready(page);
  await expect(page.locator('.start-card, .on-graphite')).toHaveCount(0);
  const start = page.getByRole('region', { name: 'Start a session' });
  const tiles = start.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio');
  await expect(tiles).toHaveCount(4);
  for (const icon of ['graduation-cap', 'easel', 'conference-call', 'chat']) {
    await expect(start.locator(`img.glass-icon[src$="${icon}.png"]`)).toHaveCount(1);
  }
  await expect(start.getByRole('radio', { name: /Lecture/ })).toContainText('A class you’ll be tested on');
  // The selected tile's detail reads at the same strength as its neighbours'.
  const detailColor = (name: RegExp) => start.getByRole('radio', { name }).locator('.chip-detail').evaluate(el => getComputedStyle(el).color);
  expect(await detailColor(/Lecture/)).toBe(await detailColor(/Seminar/));
  await start.getByRole('radio', { name: /Meeting/ }).click();
  await expect(start.getByRole('radio', { name: /Meeting/ })).toHaveAttribute('aria-checked', 'true');
  await expect(start.getByRole('link', { name: 'Start meeting' })).toHaveCSS('background-color', 'rgb(20, 21, 24)');
  await expect(start).toContainText('Notes will pick out decisions, action items and open questions.');
  // Four tiles in one row on a desktop.
  const tops = await tiles.evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test('with sessions: Continue and Review sit side by side, and Recent rows carry the mode icon', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);
  await expect(page.getByRole('link', { name: /Review/ })).toContainText('Choose topics'); // no cards until topics are chosen
  await chooseTopics(page);
  await page.goto('/app');
  const cont = page.getByRole('link', { name: /Pick up where you left off/ });
  const review = page.getByRole('link', { name: /Review/ }).filter({ hasText: 'Start review' });
  await expect(cont).toContainText('Cell Biology');
  await expect(review).toContainText(/\d+ cards?/);
  await expect(review).toContainText(/ready from 1 session$|ready from 1 session[^s]/);
  await expect(review.locator('img.glass-icon[src$="cards.png"]')).toHaveCount(1);
  const [a, b] = [await cont.boundingBox(), await review.boundingBox()];
  expect(Math.round(a!.y)).toBe(Math.round(b!.y));
  expect(Math.abs(a!.width - b!.width)).toBeLessThan(2);
  // Screen-reader users can still jump between the cards by heading.
  await expect(page.getByRole('heading', { level: 2, name: 'Pick up where you left off' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Review' })).toBeVisible();
  const rows = page.getByRole('region', { name: 'Recent' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.first().locator('img.glass-icon[src$="graduation-cap.png"]')).toHaveCount(1);
});

test('on a phone the tiles go two per row and the cards stack', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  const tops = await page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio')
    .evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(2);
  const cont = await page.getByRole('link', { name: /Pick up where you left off/ }).boundingBox();
  const review = await page.getByRole('link', { name: /Review/ }).filter({ hasText: 'Choose topics' }).boundingBox();
  expect(review!.y).toBeGreaterThan(cont!.y + cont!.height - 1);
});
