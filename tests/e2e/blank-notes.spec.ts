import { expect, test } from '@playwright/test';
import { stubApi } from './helpers';
import { seed, talk } from './fixtures';

// A session with no AI notes yet. `talk` has AI switched off; `withAI` has it on.
const withAI = { ...talk, id: '9', title: 'Seminar without notes', allowAI: true };

test.use({ viewport: { width: 1280, height: 860 } });

test('after starting a blank page, an untouched page can go back to the AI offer', async ({ page }) => {
  await stubApi(page);
  await seed(page, [talk]);
  await page.goto('/app/session/3');
  await page.getByRole('button', { name: 'Or start a blank page' }).click();
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toBeVisible();

  await page.getByRole('button', { name: 'Write notes with AI' }).click();
  // Back on the offer, which still says the transcript goes to Gemini before anything is sent.
  await expect(page.getByRole('heading', { name: 'Get notes for this session' })).toBeVisible();
  await expect(page.locator('.notes-offer').getByText('The transcript is sent to Google Gemini.')).toBeVisible();
});

test('typed notes are only replaced by AI notes after a confirm', async ({ page }) => {
  const { noteRequests } = await stubApi(page);
  await seed(page, [withAI]);
  await page.goto('/app/session/9');
  await page.getByRole('button', { name: 'Or start a blank page' }).click();
  const editor = page.getByRole('textbox', { name: /Notes for/ });
  await editor.click();
  await page.keyboard.type('My own line'); // and straight to the button, inside the editor's save debounce

  await page.getByRole('button', { name: 'Write notes with AI' }).click();
  const sheet = page.getByRole('dialog', { name: 'Replace your notes?' });
  await expect(sheet).toBeVisible();
  expect(noteRequests).toHaveLength(0);
  await sheet.getByRole('button', { name: 'Replace with new notes' }).click();
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toContainText('Lab is on Thursday.', { timeout: 10_000 });
  await expect(page.getByRole('textbox', { name: /Notes for/ })).not.toContainText('My own line');
});

test('an untouched blank page with AI on goes straight to writing notes', async ({ page }) => {
  await stubApi(page);
  await seed(page, [withAI]);
  await page.goto('/app/session/9');
  await page.getByRole('button', { name: 'Or start a blank page' }).click();
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toBeVisible();
  await page.getByRole('button', { name: 'Write notes with AI' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: /Notes for/ })).toContainText('Lab is on Thursday.', { timeout: 10_000 });
});

test('the editor’s focus frame lines up with the toolbar above it', async ({ page }) => {
  await stubApi(page);
  await seed(page, [talk]);
  await page.goto('/app/session/3');
  await page.getByRole('button', { name: 'Or start a blank page' }).click();
  const editor = page.getByRole('textbox', { name: /Notes for/ });
  await editor.click();
  const frame = await editor.evaluate(el => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const ring = style.outlineStyle === 'none' ? 0 : parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    return { left: box.left - ring, right: box.right + ring };
  });
  const bar = (await page.getByRole('toolbar').boundingBox())!;
  expect(frame.left).toBeGreaterThanOrEqual(bar.x - 0.5);
  expect(frame.right).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
});
