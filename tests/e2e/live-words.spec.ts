import { expect, test, type Page } from '@playwright/test';
import { ready, stubApi } from './helpers';

async function startCaptions(page: Page) {
  await stubApi(page);
  await page.goto('/app/new');
  await ready(page);
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  const log = page.getByRole('log', { name: 'Live captions' });
  await expect(log.getByText('The lab meets Thursday.')).toBeVisible({ timeout: 20_000 });
  return log;
}

test('like lyrics: the newest line is made of words that light up as they arrive; older lines are plain', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const log = await startCaptions(page);
  const newest = log.locator('.caption.newest');
  const words = newest.locator('.w');
  await expect(words.first()).toBeAttached();
  expect((await words.allTextContents()).join(' ')).toBe(((await newest.textContent()) ?? '').trim().split(/\s+/).join(' '));
  // A word that has just arrived is fading in from grey to full brightness.
  await expect(log.getByText('Bring your notebook.')).toBeVisible({ timeout: 20_000 });
  // Each word fades in from grey when it arrives (read from its style: the fade itself is over in 360ms).
  expect(await log.locator('.caption.newest .w').first().evaluate(el => getComputedStyle(el).animationName)).toBe('word-in');
  await expect(log.locator('.caption:not(.newest) .w')).toHaveCount(0);
  // Screen readers get the same text as before: no extra punctuation or labels.
  await expect(newest).toHaveText('Bring your notebook.');
});

test('under Reduce Motion the newest words appear at full brightness, with no fade', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const log = await startCaptions(page);
  await expect(log.locator('.caption.newest .w').first()).toBeAttached();
  const names = await log.locator('.caption.newest .w').evaluateAll(els => els.flatMap(el => el.getAnimations()).length);
  expect(names).toBe(0);
});

test('like lyrics: when a new line arrives the lines glide up into place instead of jumping (transform only)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    // Record every glide the caption lines make.
    const original = Element.prototype.animate;
    (window as any).__glides = [];
    Element.prototype.animate = function (frames: any, options: any) {
      if ((this as Element).classList?.contains('live-lines')) (window as any).__glides.push({ frames, options });
      return original.call(this, frames, options);
    };
  });
  const log = await startCaptions(page);
  await expect(log.getByText('Bring your notebook.')).toBeVisible({ timeout: 20_000 });
  const glides = await page.evaluate(() => (window as any).__glides);
  expect(glides.length).toBeGreaterThan(0);
  const [from, to] = glides.at(-1).frames;
  expect(from.transform).toMatch(/^translateY\(\d+(\.\d+)?px\)$/); // starts where the lines were, lower down
  expect(to.transform).toBe('none');
  expect(Object.keys(from)).toEqual(['transform']);
  expect(glides.at(-1).options.duration).toBeLessThanOrEqual(450);
});

test('under Reduce Motion the lines move up instantly, with no glide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const log = await startCaptions(page);
  await expect(log.getByText('Bring your notebook.')).toBeVisible({ timeout: 20_000 });
  expect(await log.locator('.live-lines').evaluate(el => el.getAnimations().length)).toBe(0);
});

test('a long live line reads like lyrics: earlier sentences dim, the one being spoken stays bright, and captions use the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // read final colours, not mid-fade
  await stubApi(page);
  await page.route('**/api/live-token', route => route.fulfill({ json: { token: 'auth_tokens/test', model: 'gemini-3.5-transcribe-live' } }));
  let sent = false;
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, ws => {
    ws.onMessage(raw => {
      const message = JSON.parse(String(raw));
      if (message.setup) { ws.send(JSON.stringify({ setupComplete: {} })); return; }
      if (!message.realtimeInput?.audio || sent) return;
      sent = true;
      ws.send(JSON.stringify({ serverContent: { interimInputTranscription: { text: 'So right now I am testing the captions and how they work. The last line is still going' } } }));
    });
  });
  await page.goto('/app/new?mode=Lecture');
  await ready(page);
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  const newest = page.getByRole('log', { name: 'Live captions' }).locator('.caption.newest');
  await expect(newest).toContainText('still going', { timeout: 15_000 });
  const color = (word: string) => newest.locator('.w', { hasText: new RegExp('^' + word + '$') }).first().evaluate(el => getComputedStyle(el).color);
  await expect(newest.locator('.w.past', { hasText: /^testing$/ })).toHaveCount(1);
  await expect(newest.locator('.w.past', { hasText: /^going$/ })).toHaveCount(0);
  expect(await color('testing')).not.toBe(await color('going'));
  // Wider than the old 38-character column, and larger than the chosen size on a big screen.
  const size = await newest.evaluate(el => ({ width: el.getBoundingClientRect().width, font: parseFloat(getComputedStyle(el).fontSize),
    root: parseFloat(getComputedStyle(document.documentElement).fontSize) }));
  expect(size.width).toBeGreaterThan(900);
  expect(size.font).toBeGreaterThan(1.5 * size.root * 1.4);
});
