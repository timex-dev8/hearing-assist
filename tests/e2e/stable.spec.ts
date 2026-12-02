import { expect, test, type Page } from '@playwright/test';
import { ready, stubApi } from './helpers';
import { lecture, seed } from './fixtures';

async function record(page: Page) {
  await stubApi(page);
  await page.goto('/app');
  await ready(page);
  await page.getByRole('link', { name: /^Start / }).click();
  await page.getByLabel('Session title').fill('Lost class');
  await page.getByRole('switch', { name: /Everyone agrees/ }).check();
  await page.getByRole('button', { name: 'Start live captions' }).click();
  await expect(page.getByRole('log', { name: 'Live captions' }).getByText('The lab meets Thursday.').first()).toBeVisible({ timeout: 20_000 });
}

test('a tab closed while recording: the class is in Notes next time; another open tab leaves a running one alone', async ({ page, context }) => {
  await record(page);
  await page.waitForTimeout(2500);
  const other = await context.newPage();
  await other.goto('/app/notes');
  await ready(other);
  await other.waitForTimeout(2500);
  await expect(other.getByText('Lost class')).toHaveCount(0);
  await page.close({ runBeforeUnload: false });
  await other.reload();
  await other.getByText('Lost class').click();
  await other.getByRole('tab', { name: /Transcript/ }).click();
  await expect(other.locator('.transcript')).toContainText('The lab meets Thursday.');
});

test('the Back button while recording keeps the class; Discard does not', async ({ page }) => {
  await record(page);
  await page.goBack();
  await expect(page.getByText('Lost class').first()).toBeVisible();
  await page.evaluate(() => new Promise<void>(ok => { const r = indexedDB.open('hearing-assist'); r.onsuccess = () => { const tx = r.result.transaction('sessions', 'readwrite'); tx.objectStore('sessions').clear(); tx.oncomplete = () => ok(); }; }));
  await record(page);
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Discard captions' }).click();
  await ready(page);
  await page.reload();
  await ready(page);
  await page.waitForTimeout(500);
  await expect(page.getByText('Lost class')).toHaveCount(0);
});

test('two tabs: an old tab’s rename keeps the notes typed in the other, and shows them when you return', async ({ page, context }) => {
  await stubApi(page);
  await seed(page, [{ ...lecture, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First line.' }] }] } }]);
  await page.goto('/app/session/1');
  const notes = (p: Page) => p.getByRole('textbox', { name: /Notes for/ });
  await expect(notes(page)).toContainText('First line.');
  const other = await context.newPage();
  await other.goto('/app/session/1');
  await notes(other).click();
  await other.keyboard.press('ControlOrMeta+End');
  await other.keyboard.type(' Typed in the other tab.');
  await other.close(); // straight away, inside the half second before a normal save
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.locator('dialog[open] input').fill('Renamed');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Renamed');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(notes(page)).toContainText('Typed in the other tab.');
  await page.reload();
  await expect(notes(page)).toContainText('Typed in the other tab.');
});
