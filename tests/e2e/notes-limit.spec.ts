import { expect, test } from '@playwright/test';
import { recordSession, stubApi } from './helpers';

test('a busy free AI tier shows a countdown, then the notes arrive on their own', async ({ page }) => {
  await stubApi(page);
  let calls = 0;
  // Registered after stubApi, so it answers first: one busy reply, then the stub's notes.
  await page.route('**/api/notes', route => (calls++ === 0
    ? route.fulfill({ status: 429, json: { error: 'The AI is busy right now. Trying again in a moment.', daily: false, retryAfter: 2 } })
    : route.fallback()));
  await recordSession(page, { ai: true });
  const status = page.getByRole('status').filter({ hasText: /Trying again in \d+ s/ });
  await expect(status).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0); // a wait is not an error
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toContainText('Lab is on Thursday.', { timeout: 15_000 });
  expect(calls).toBe(2);
});

test('a used-up daily allowance says so, with no countdown', async ({ page }) => {
  await stubApi(page);
  await page.route('**/api/notes', route => route.fulfill({ status: 429,
    json: { error: 'Clarity has used today’s free AI allowance. Notes and answers will work again tomorrow.', daily: true } }));
  await recordSession(page, { ai: true });
  await expect(page.getByText('Clarity has used today’s free AI allowance.', { exact: false })).toBeVisible();
  await expect(page.getByText(/Trying again in \d+ s/)).toHaveCount(0);
});
