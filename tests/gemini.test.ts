import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';

// The Google SDK is replaced by a stub that records each request and returns `reply`.
const sent: any[] = [];
const made: any[] = []; // the options each client was built with
let reply: { text?: string } = { text: '{"items":[]}' };
let refuse: (model: string, key: string) => Error | null = () => null; // a Google error for this model and key, or none
vi.mock('@google/genai', async importOriginal => {
  const real = await importOriginal<typeof import('@google/genai')>();
  class GoogleGenAI {
    constructor(public options: any) { made.push(options); }
    models = { generateContent: async (request: any) => {
      sent.push({ ...request, key: this.options.apiKey });
      const error = refuse(request.model, this.options.apiKey);
      if (error) throw error;
      return reply;
    } };
  }
  return { ...real, GoogleGenAI };
});
const { geminiLimit } = await import('./gemini-errors');
const { generate, transcribe, writeText } = await import('../api/_lib/gemini');
const { ModelError } = await import('../api/_lib/assistant');

beforeEach(() => { sent.length = 0; vi.restoreAllMocks(); reply = { text: '{"items":[]}' }; refuse = () => null; vi.stubEnv('GEMINI_API_KEY', 'test-key'); });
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

test('if every model’s free day is used up, the daily limit is reported; other errors don’t switch models', async () => {
  refuse = () => geminiLimit('GenerateRequestsPerDayPerProjectPerModel-FreeTier');
  await assert.rejects(generate('rules', {}, {}), { status: 429 });
  assert.equal(sent.length, 3);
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

const failure = (status: number) => Object.assign(new Error('{"error":{"code":' + status + '}}'), { status });

test('Google’s own retry advice: up to 3 tries on 5xx, backing off from 1 s with jitter; 4xx is never retried by the SDK', async () => {
  await writeText('p', 't');
  assert.deepEqual(made.at(-1).httpOptions.retryOptions,
    { attempts: 3, initialDelay: 1, maxDelay: 8, expBase: 2, jitter: 1, httpStatusCodes: [500, 502, 503, 504] });
});

test('still overloaded after those tries: the same request moves to 3.6 Flash, then 3.5 Flash-Lite', async () => {
  reply = { text: 'Notes.' };
  refuse = model => model === 'gemini-3.8-flash' ? failure(503) : null;
  assert.equal(await writeText('p', 't'), 'Notes.');
  assert.deepEqual(sent.map(r => r.model), ['gemini-3.8-flash', 'gemini-3.6-flash']);
  sent.length = 0;
  refuse = model => model === 'gemini-3.5-flash-lite' ? null : failure(503);
  assert.equal(await writeText('p', 't'), 'Notes.');
  assert.deepEqual(sent.map(r => r.model), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  sent.length = 0;
  refuse = () => failure(503);
  await assert.rejects(writeText('p', 't'), { status: 503 });
  assert.equal(sent.length, 3);
});

test('Ask AI follows the same model order when overloaded', async () => {
  refuse = model => model === 'gemini-3.8-flash' ? failure(500) : null;
  assert.deepEqual(await generate('rules', {}, {}), { items: [] });
  assert.deepEqual(sent.map(r => r.model), ['gemini-3.8-flash', 'gemini-3.6-flash']);
});

test('no new model is started once 80 s have gone by, so the reply beats Vercel’s 120 s limit', async () => {
  let now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  refuse = () => { now += 81_000; return failure(503); };
  await assert.rejects(writeText('p', 't'), { status: 503 });
  assert.equal(sent.length, 1);
});

test('a refused main key (401/403) is tried once with GEMINI_API_KEY_BACKUP; overload and limits never use it', async () => {
  vi.stubEnv('GEMINI_API_KEY_BACKUP', 'backup-key');
  reply = { text: 'Notes.' };
  refuse = (_model, key) => key === 'test-key' ? failure(403) : null;
  assert.equal(await writeText('p', 't'), 'Notes.');
  assert.deepEqual(sent.map(r => r.key), ['test-key', 'backup-key']);
  sent.length = 0;
  refuse = (model, key) => key === 'test-key' && model === 'gemini-3.8-flash' ? failure(503) : null;
  await writeText('p', 't');
  assert.deepEqual(sent.map(r => r.key), ['test-key', 'test-key']);
  sent.length = 0;
  refuse = () => failure(403);
  await assert.rejects(writeText('p', 't'), { status: 403 });
  assert.deepEqual(sent.map(r => [r.model, r.key]), [['gemini-3.8-flash', 'test-key'], ['gemini-3.8-flash', 'backup-key']]);
});

test('without a backup key, a refused key is reported as it is', async () => {
  refuse = () => failure(401);
  await assert.rejects(writeText('p', 't'), { status: 401 });
  assert.equal(sent.length, 1);
});
