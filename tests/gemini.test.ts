import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';

// The Google SDK is replaced by a stub that records each request and returns `reply`.
const sent: any[] = [];
let reply: { text?: string } = { text: '{"items":[]}' };
let refuse: (model: string) => Error | null = () => null; // a Google error for this model, or none
vi.mock('@google/genai', async importOriginal => {
  const real = await importOriginal<typeof import('@google/genai')>();
  class GoogleGenAI { models = { generateContent: async (request: any) => {
    sent.push(request);
    const error = refuse(request.model);
    if (error) throw error;
    return reply;
  } }; }
  return { ...real, GoogleGenAI };
});
const { geminiLimit } = await import('./gemini-errors');
const { generate, transcribe, writeText } = await import('../api/_lib/gemini');
const { ModelError } = await import('../api/_lib/assistant');

beforeEach(() => { sent.length = 0; reply = { text: '{"items":[]}' }; refuse = () => null; vi.stubEnv('GEMINI_API_KEY', 'test-key'); });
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

test('backup captions use Flash-Lite, so plain transcription doesn’t use up the notes model’s free day', async () => {
  reply = { text: '{"text":"Hello class."}' };
  assert.equal(await transcribe('AAAA', ''), 'Hello class.');
  assert.equal(sent[0].model, 'gemini-3.5-flash-lite');
  assert.equal('temperature' in sent[0].config, false);
});

test('when 3.8 Flash’s free day is used up, notes come from 3.6 Flash (its own free allowance) in the same request', async () => {
  refuse = model => model === 'gemini-3.8-flash' ? geminiLimit('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : null;
  assert.deepEqual(await generate('rules', {}, {}), { items: [] });
  assert.deepEqual(sent.map(r => r.model), ['gemini-3.8-flash', 'gemini-3.6-flash']);
});

test('if both free days are used up, the daily limit is reported; other errors don’t switch models', async () => {
  refuse = () => geminiLimit('GenerateRequestsPerDayPerProjectPerModel-FreeTier');
  await assert.rejects(generate('rules', {}, {}), { status: 429 });
  assert.equal(sent.length, 2);
  sent.length = 0;
  refuse = () => Object.assign(new Error('bad request'), { status: 400 });
  await assert.rejects(generate('rules', {}, {}), { status: 400 });
  assert.equal(sent.length, 1);
});

test('notes are one plain-text request: the short prompt as the instruction, the transcript as the message, no JSON mode', async () => {
  reply = { text: '## Summary\nOsmosis.' };
  assert.equal(await writeText('Write study notes…', 'Osmosis is water moving.'), '## Summary\nOsmosis.');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].model, 'gemini-3.8-flash');
  assert.equal(sent[0].config.systemInstruction, 'Write study notes…');
  assert.deepEqual(sent[0].contents, [{ role: 'user', parts: [{ text: 'Osmosis is water moving.' }] }]);
  assert.equal(sent[0].config.responseMimeType, undefined);
  assert.equal(sent[0].config.responseJsonSchema, undefined);
});

test('plain-text notes also move to 3.6 Flash when 3.8 Flash’s free day is used up', async () => {
  reply = { text: 'Notes.' };
  refuse = model => model === 'gemini-3.8-flash' ? geminiLimit('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : null;
  assert.equal(await writeText('p', 't'), 'Notes.');
  assert.deepEqual(sent.map(r => r.model), ['gemini-3.8-flash', 'gemini-3.6-flash']);
});
