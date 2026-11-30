import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';

// The Google SDK is replaced by a stub that records each request and returns `reply`.
const sent: any[] = [];
let reply: { text?: string } = { text: '{"items":[]}' };
vi.mock('@google/genai', async importOriginal => {
  const real = await importOriginal<typeof import('@google/genai')>();
  class GoogleGenAI { models = { generateContent: async (request: unknown) => { sent.push(request); return reply; } }; }
  return { ...real, GoogleGenAI };
});
const { generate, transcribe } = await import('../api/_lib/gemini');
const { ModelError } = await import('../api/_lib/assistant');

beforeEach(() => { sent.length = 0; reply = { text: '{"items":[]}' }; vi.stubEnv('GEMINI_API_KEY', 'test-key'); });
afterEach(() => vi.unstubAllEnvs());

test('notes use the full free Flash model in one plain request: no temperature (deprecated on Gemini 3), default thinking', async () => {
  await generate('rules', { transcript: 'x' }, { type: 'object' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].model, 'gemini-3.8-flash');
  assert.equal('temperature' in sent[0].config, false);
  assert.equal(sent[0].config.thinkingConfig, undefined); // the model's own default, not turned down
  assert.equal(sent[0].config.responseMimeType, 'application/json');
});

test('an empty or non-JSON reply is a clear model error, not a crash', async () => {
  reply = { text: '' };
  await assert.rejects(generate('rules', {}, {}), (e: unknown) => e instanceof ModelError);
  reply = { text: 'Sorry, I can’t help with that.' };
  await assert.rejects(generate('rules', {}, {}), (e: unknown) => e instanceof ModelError);
});

test('transcribe sends no temperature either', async () => {
  reply = { text: '{"text":"Hello class."}' };
  assert.equal(await transcribe('AAAA', ''), 'Hello class.');
  assert.equal('temperature' in sent[0].config, false);
});
