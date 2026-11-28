import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';

// Done must never trap the student: even when an upload hangs, Save works within a few seconds.
test('Done → Save session works while a caption upload hangs', async ({ page }) => {
  await stubApi(page);
  let clips = 0;
  // The first clip transcribes; every later clip hangs forever, like a dead connection.
  await page.route('**/api/transcribe', async route => {
    if (clips++ === 0) return route.fulfill({ json: { text: 'The lab meets Thursday.' } });
    await new Promise(() => {});
  });

  await page.goto('/app/new?mode=Meeting');
  await ready(page);
  await page.getByLabel('Session title').fill('Stuck upload');
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('switch', { name: /Write notes with AI/ }).uncheck();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  await expect(page.getByRole('log', { name: 'Live captions' }).getByText('The lab meets Thursday.')).toBeVisible({ timeout: 20_000 });

  await page.waitForTimeout(2_000); // more audio after the first clip, so a second clip is uploading when Done is tapped
  await page.getByRole('button', { name: 'Done' }).click();
  const sheet = page.getByRole('dialog', { name: 'Save this session before leaving?' });
  const save = sheet.getByRole('button', { name: /^Save session/ });
  await expect(save).toBeEnabled({ timeout: 2_000 });
  await save.click();

  await expect(page).toHaveURL(/\/app\/session\//, { timeout: 7_000 });
  await page.getByRole('tab', { name: /Transcript/ }).click();
  await expect(page.getByText('The lab meets Thursday.')).toBeVisible();
  await expect(page.getByText('Missed audio')).toBeVisible();
});
