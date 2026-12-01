import { expect, test } from '@playwright/test';
import { ready } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('the hero names who it is for', async ({ page }) => {
  await page.goto('/'); await ready(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every word in class, captioned and noted.');
  for (const who of ['Deaf', 'Hard of hearing', 'ADHD']) {
    await expect(page.getByRole('heading', { level: 3, name: who, exact: true })).toBeVisible();
  }
});

test('the hero says who it is for and what it does', async ({ page }) => {
  await page.goto('/'); await ready(page);
  const who = page.getByRole('list', { name: 'Made for people who are' });
  await expect(who.getByRole('listitem')).toHaveText(['Deaf', 'Hard of hearing', 'ADHD']);
  // Deaf is the slashed ear, not an eye, in the hero chip and the "Made for" card.
  await expect(who.getByRole('listitem').first().locator('img[src$="/deaf.png"]')).toHaveCount(1);
  await expect(page.locator('#who img[src$="/deaf.png"]')).toHaveCount(1);
  await expect(page.locator('img[src$="/visible.png"]')).toHaveCount(0);
  const does = page.getByRole('list', { name: 'What it does' });
  for (const name of ['Record', 'Mark', 'Notes']) await expect(does.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText('Live captions in the room, then notes linked to the moment each point was said.')).toBeVisible();
  await expect(page.getByText('Safari and Chrome. No account, no meeting bot.')).toBeVisible();
});

test('the demo’s note times are moments from this lecture: in order, just before the card’s clock', async ({ page }) => {
  await page.goto('/'); await ready(page);
  const seconds = (t: string) => t.split(':').reduce((m, n) => m * 60 + Number(n), 0);
  const clock = seconds((await page.locator('.l-tt').textContent())!);
  const times = (await page.locator('.l-note .l-time').allTextContents()).map(seconds);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  for (const t of times) { expect(t).toBeLessThan(clock); expect(clock - t).toBeLessThan(60); }
});

test('four questions, including accuracy', async ({ page }) => {
  await page.goto('/'); await ready(page);
  await expect(page.locator('.l-faq-list summary')).toHaveCount(4);
  await expect(page.locator('.l-faq-list summary', { hasText: 'How accurate are the captions?' })).toHaveCount(1);
});

test('with Reduce Motion the demo shows its last frame, with no controls, and every section is visible', async ({ page }) => {
  await page.goto('/'); await ready(page);
  await expect(page.getByRole('button', { name: /demo$/ })).toBeHidden();
  await expect(page.locator('.l-note')).toHaveCSS('opacity', '1');
  const opacities = await page.locator('section[data-reveal]').evaluateAll(els => els.map(el => getComputedStyle(el).opacity));
  expect(opacities.length).toBeGreaterThanOrEqual(5);
  expect(opacities.every(o => o === '1')).toBe(true);
  // The last caption line is shown whole, every word at full ink.
  const words = page.locator('.l-caps p.now .w');
  await expect(words).toHaveCount(7);
  expect(new Set(await words.evaluateAll(els => els.map(el => getComputedStyle(el).color)))).toEqual(new Set(['rgb(20, 21, 24)']));
});

test('like lyrics: the demo’s last line fills word by word, and Replay restarts the fill', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/'); await ready(page);
  const words = page.locator('.l-caps p.now .w');
  await expect(words).toHaveText(['So', 'in', 'pure', 'water,', 'the', 'cell', 'swells.']);
  const timing = await words.evaluateAll(els => els.map(el => el.getAnimations().map(a => ({ name: (a as CSSAnimation).animationName, delay: a.effect!.getTiming().delay as number }))[0]));
  expect(timing.every(t => t?.name === 'wordA')).toBe(true);
  const delays = timing.map(t => t.delay);
  expect(delays).toEqual([...delays].sort((a, b) => a - b));
  expect(delays[0]).toBeGreaterThan(4300); // after the line itself appears
});

test.describe('with motion', () => {
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'no-preference' }); });

  test('the demo pauses, plays to the end, then replays from the start', async ({ page }) => {
    await page.goto('/'); await ready(page);
    await page.getByRole('button', { name: 'Pause demo' }).click();
    await expect(page.getByRole('button', { name: 'Play demo' })).toBeVisible();
    const states = await page.locator('.l-demo-run .an').evaluateAll(els => els.map(el => el.getAnimations()[0]?.playState));
    expect(states.every(s => s === 'paused')).toBe(true);
    await page.getByRole('button', { name: 'Play demo' }).click();
    await expect(page.getByRole('button', { name: 'Replay demo' })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Replay demo' }).click();
    await expect(page.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    const time = await page.locator('.l-demo-run .an').first().evaluate(el => Number(el.getAnimations()[0]?.currentTime ?? 9999));
    expect(time).toBeLessThan(500);
  });

  test('pausing midway and playing again still reaches the end', async ({ page }) => {
    await page.goto('/'); await ready(page);
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Pause demo' }).click();
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Play demo' }).click();
    await expect(page.getByRole('button', { name: 'Replay demo' })).toBeVisible({ timeout: 10_000 });
  });

  test('a section below the fold arrives as one wave when it scrolls into view: label, heading, then content', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/'); await ready(page);
    const faq = page.locator('section[data-reveal="faq"]');
    const parts = faq.locator('.l-wrap > *');
    await expect(faq).toHaveCSS('opacity', '1'); // the section itself never moves
    await expect(parts.first()).toHaveCSS('opacity', '0');
    await faq.scrollIntoViewIfNeeded();
    await expect(parts.first()).toHaveCSS('opacity', '1');
    await expect(parts.last()).toHaveCSS('opacity', '1');
    const delays = await parts.evaluateAll(els => els.map(el => parseFloat(getComputedStyle(el).transitionDelay)));
    expect(delays[0]).toBe(0);
    expect(delays[1]).toBeGreaterThan(0); // the next part follows a beat later
  });

  test('menu links glide to their section on this page only', async ({ page }) => {
    await page.goto('/'); await ready(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('smooth');
    await page.goto('/app'); await ready(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  });
});

test('the footer credits Icons8', async ({ page }) => {
  await page.goto('/'); await ready(page);
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Icons8' })).toHaveAttribute('href', 'https://icons8.com');
});

test('caption style buttons switch the example', async ({ page }) => {
  await page.goto('/'); await ready(page);
  const group = page.getByRole('group', { name: 'Caption style' });
  await expect(group.getByRole('button', { name: 'Default' })).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: 'Classic' }).click();
  await expect(group.getByRole('button', { name: 'Classic' })).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: 'Default' })).toHaveAttribute('aria-pressed', 'false');
  // The chosen style is unmistakable: an ink fill with white text, like the app's filter chips.
  await expect(group.getByRole('button', { name: 'Classic' })).toHaveCSS('background-color', 'rgb(20, 21, 24)');
  await expect(group.getByRole('button', { name: 'Classic' })).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test.describe('phone navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('section links live behind a Menu button', async ({ page }) => {
    await page.goto('/'); await ready(page);
    const menu = page.getByRole('button', { name: 'Menu' });
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('navigation', { name: 'Sections' })).toBeHidden();

    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByRole('navigation', { name: 'Menu' });
    await expect(panel.getByRole('link', { name: 'Accessibility' })).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Open the app' })).toBeVisible();
  });

  test('Escape closes the menu and returns focus to the button', async ({ page }) => {
    await page.goto('/'); await ready(page);
    const menu = page.getByRole('button', { name: 'Menu' });
    await menu.click();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('navigation', { name: 'Menu' })).toHaveCount(0);
    await expect(menu).toBeFocused();
  });

  test('choosing a section closes the menu', async ({ page }) => {
    await page.goto('/'); await ready(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Privacy' }).click();
    await expect(page.getByRole('navigation', { name: 'Menu' })).toHaveCount(0);
    await expect(page).toHaveURL(/#privacy$/);
  });

  test('the bar stays on one line at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/'); await ready(page);
    const bar = await page.getByRole('banner').boundingBox();
    expect(bar!.height).toBeLessThanOrEqual(60);
  });
});

test.describe('wide navigation', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('section links show and there is no Menu button', async ({ page }) => {
    await page.goto('/'); await ready(page);
    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Privacy' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
  });
});

test('how it works is four step cards, each with a number, a glass icon and a line', async ({ page }) => {
  await page.goto('/'); await ready(page);
  const steps = page.getByRole('region', { name: 'From the lecture hall to your notes' }).getByRole('listitem');
  await expect(steps).toHaveCount(4);
  await expect(steps.nth(0)).toContainText('Start a session');
  await expect(steps.nth(3)).toContainText('Study it later');
  for (const icon of ['graduation-cap', 'microphone', 'note', 'cards']) {
    await expect(page.locator(`#how img[src$="${icon}.png"]`)).toHaveCount(1);
  }
  await expect(page.locator('.l-phone, .l-iphone')).toHaveCount(0);
});

test('the page is white, and the hero demo sits on a liquid-glass card with a yellow corner light', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/'); await ready(page);
  await expect(page.locator('.l-hero')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const card = page.locator('.l-demo');
  await expect(card).toHaveCSS('backdrop-filter', /blur\(28px\)/);
  await expect(card).toHaveCSS('background-image', /linear-gradient/);
  await expect(page.locator('.l-demo-light')).toHaveCount(1);
  await expect(page.locator('.l-live')).toHaveCSS('color', 'rgb(31, 122, 74)');
  await expect(page.locator('.glass-d')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Before your first class' })).toBeVisible();
  await expect(page.locator('.l-end').getByRole('link', { name: 'Open the app' })).toHaveCSS('background-color', 'rgb(20, 21, 24)');
});

test('with More Contrast the glass card turns solid white', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' });
  await page.goto('/'); await ready(page);
  await expect(page.locator('.l-demo')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.l-demo')).toHaveCSS('background-image', 'none');
});
