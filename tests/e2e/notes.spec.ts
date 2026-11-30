import { expect, test } from '@playwright/test';
import { recordSession, stubApi } from './helpers';

// The notes editor is a separate download. On a phone it can fail (weak signal, or an app left open
// across a new deploy). That used to blank the whole screen until the app was restarted.
test('if the notes editor can’t load, the notes still show, and Try again opens the editor', async ({ page }) => {
  await stubApi(page);
  let offline = true; // every try fails (the app retries once by itself) until the connection is back
  await page.route(/doc-editor/, route => (offline ? route.abort('internetdisconnected') : route.continue()));
  await recordSession(page);

  await expect(page.getByText('Couldn’t open the notes editor')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Lab is on Thursday.')).toBeVisible(); // readable while the editor is missing
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // the app around it is still there

  offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toContainText('Lab is on Thursday.');
});

test('“this will be on the test” flags the moment: an Important tag live and in the transcript, and the notes get the whole transcript', async ({ page }) => {
  const { noteRequests } = await stubApi(page);
  await page.route('**/api/transcribe', route => route.fulfill({ json: { text: 'Osmosis moves water. This will be on the test.' } }));
  await page.goto('/app/new?mode=Lecture');
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  const log = page.getByRole('log', { name: 'Live captions' });
  await expect(log.getByText('Important').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Stop microphone' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/session\//);
  await expect.poll(() => noteRequests.length).toBeGreaterThan(0);
  // Notes are one simple request: the mode, the transcript and the detail level (Medium unless changed), nothing else.
  expect(Object.keys(noteRequests[0]).sort()).toEqual(['detail', 'mode', 'transcript']);
  expect(noteRequests[0].detail).toBe('medium');
  expect(noteRequests[0].transcript).toContain('Osmosis moves water. This will be on the test.');
  await page.getByRole('tab', { name: /Transcript/ }).click();
  await expect(page.locator('.transcript').getByText('Important').first()).toBeVisible();
});

test('no notes while the session runs: the live screen is captions only, and notes are asked for once, after Save', async ({ page }) => {
  const { noteRequests } = await stubApi(page);
  const live: unknown[] = [];
  await page.route('**/api/live-notes', route => { live.push(route.request().postDataJSON()); return route.fulfill({ json: { points: [] } }); });
  await page.goto('/app/new?mode=Lecture');
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  const log = page.getByRole('log', { name: 'Live captions' });
  await expect(log.getByText('The lab meets Thursday.').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('tab', { name: /Notes/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop microphone' }).click(); // stopping used to ask for the last stretch
  await page.waitForTimeout(1000);
  expect(live).toHaveLength(0);
  expect(noteRequests).toHaveLength(0);

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/session\//);
  await expect.poll(() => noteRequests.length).toBe(1);
  expect(live).toHaveLength(0);
});
