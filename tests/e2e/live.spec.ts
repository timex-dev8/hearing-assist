import { expect, test } from '@playwright/test';
import { ready, stubApi } from './helpers';

// The real live path, with Gemini's WebSocket played by the test: interim words show while "speaking",
// then the finished line replaces them. No clip uploads happen while Live works.
test('live captions: words appear while someone is still talking, then settle into a finished line', async ({ page }) => {
  const { uploads } = await stubApi(page);
  await page.route('**/api/live-token', route => route.fulfill({ json: { token: 'auth_tokens/test', model: 'gemini-3.5-transcribe-live' } }));
  let setup: any;
  let audioFrames = 0;
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, ws => {
    ws.onMessage(raw => {
      const message = JSON.parse(String(raw));
      if (message.setup) { setup = message.setup; ws.send(JSON.stringify({ setupComplete: {} })); return; }
      if (message.realtimeInput?.audio) {
        audioFrames++;
        if (audioFrames === 5) ws.send(JSON.stringify({ serverContent: { interimInputTranscription: { text: 'So in pure' } } }));
        if (audioFrames === 25) ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: 'So in pure water, the cell swells.' } } }));
      }
    });
  });

  await page.goto('/app/new?mode=Lecture');
  await ready(page);
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('switch', { name: /Write notes with AI/ }).uncheck();
  await page.getByRole('button', { name: 'Start live captions' }).click();

  const log = page.getByRole('log', { name: 'Live captions' });
  await expect(log.getByText('So in pure', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(log.getByText('So in pure water, the cell swells.')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Live', { exact: true })).toBeVisible(); // the student can see which caption mode runs
  await expect(log.getByText('So in pure', { exact: true })).toHaveCount(0); // replaced, not duplicated
  expect(setup.model).toContain('gemini-3.5-transcribe-live');
  expect(uploads.length).toBe(0);

  await page.getByRole('button', { name: 'Stop microphone' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/session\//, { timeout: 7_000 });
  await page.getByRole('tab', { name: /Transcript/ }).click();
  await expect(page.getByText('So in pure water, the cell swells.')).toBeVisible();
});

test('stopping while Live is still connecting: the audio goes up as clips, and no live socket opens afterwards', async ({ page }) => {
  await stubApi(page);
  let sockets = 0;
  await page.route('**/api/live-token', async route => {
    await new Promise(r => setTimeout(r, 2500)); // a slow token
    await route.fulfill({ json: { token: 'auth_tokens/test', model: 'gemini-3.5-transcribe-live' } });
  });
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, ws => { sockets++; ws.onMessage(() => {}); });

  await page.goto('/app/new?mode=Lecture');
  await ready(page);
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  await expect(page.getByRole('button', { name: 'Stop microphone' })).toBeEnabled();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Stop microphone' }).click();

  await expect(page.getByRole('log', { name: 'Live captions' }).getByText('The lab meets Thursday.')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(3000); // past the slow token
  expect(sockets).toBe(0);
});

test('Live dropping mid-session: the words it never captioned are uploaded as clips instead', async ({ page }) => {
  const { uploads } = await stubApi(page);
  let tokens = 0;
  await page.route('**/api/live-token', route => (++tokens === 1
    ? route.fulfill({ json: { token: 'auth_tokens/test', model: 'gemini-3.5-transcribe-live' } })
    : route.fulfill({ status: 503, json: { error: 'down' } })));
  let frames = 0;
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, ws => {
    ws.onMessage(raw => {
      const message = JSON.parse(String(raw));
      if (message.setup) { ws.send(JSON.stringify({ setupComplete: {} })); return; }
      if (message.realtimeInput?.audio && ++frames === 80) ws.close(); // drops after ~8 s, no words returned
    });
  });

  await page.goto('/app/new?mode=Lecture');
  await ready(page);
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  await expect(page.getByRole('log', { name: 'Live captions' }).getByText('The lab meets Thursday.')).toBeVisible({ timeout: 25_000 });
  expect(uploads.length).toBeGreaterThan(0);
  await expect(page.getByText('Backup', { exact: true })).toBeVisible();
});

test('the line being spoken stays in view as it grows, even when no new line is added', async ({ page }) => {
  await stubApi(page);
  await page.route('**/api/live-token', route => route.fulfill({ json: { token: 'auth_tokens/test', model: 'gemini-3.5-transcribe-live' } }));
  let frames = 0;
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, ws => {
    ws.onMessage(raw => {
      const message = JSON.parse(String(raw));
      if (message.setup) { ws.send(JSON.stringify({ setupComplete: {} })); return; }
      if (!message.realtimeInput?.audio) return;
      frames++;
      // Enough finished lines to fill the screen, then one long sentence growing word by word.
      if (frames <= 24) ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: `Line ${frames} of the lecture so far.` } } }));
      else if (frames <= 60) ws.send(JSON.stringify({ serverContent: { interimInputTranscription: { text: 'And now a long thought '.repeat(frames - 24) } } }));
    });
  });
  await page.goto('/app/new?mode=Lecture');
  await ready(page);
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  const log = page.getByRole('log', { name: 'Live captions' });
  await expect(log.getByText(/And now a long thought/)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(5000); // the line keeps growing past the bottom
  const gap = await log.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight);
  expect(gap).toBeLessThan(48);
  await expect(page.getByRole('button', { name: 'Jump to live' })).toHaveCount(0);
});
