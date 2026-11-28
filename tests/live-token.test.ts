import { test, vi, beforeEach } from 'vitest';
import assert from 'node:assert/strict';

// The real SDK is replaced: we check what the server asks Google for, and what it hands the browser.
const created: any[] = [];
const options: any[] = [];
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    constructor(o: any) { options.push(o); }
    authTokens = { create: vi.fn(async (params: any) => { created.push(params); return { name: 'auth_tokens/one-session' }; }) };
  },
  Modality: { TEXT: 'TEXT' },
}));

beforeEach(() => { process.env.GEMINI_API_KEY = 'server-secret-key'; created.length = 0; });

const { POST } = await import('../api/live-token');
const post = (headers: Record<string, string> = {}) => new Request('https://hearing.example/api/live-token', {
  method: 'POST', headers: { 'Content-Type': 'application/json', host: 'hearing.example', ...headers }, body: '{}' });

test('mints a one-session token locked to the transcription model, and never returns the API key', async () => {
  const response = await POST(post({ origin: 'https://hearing.example' }));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /server-secret-key/);
  assert.deepEqual(JSON.parse(text), { token: 'auth_tokens/one-session', model: 'gemini-3.5-transcribe-live' });

  const { config } = created[0];
  assert.equal(config.uses, 1);
  assert.ok(Date.parse(config.expireTime) > Date.now() + 10 * 60_000);
  assert.ok(Date.parse(config.expireTime) <= Date.now() + 12 * 60_000, 'one session, not half an hour of free use');
  assert.ok(Date.parse(config.newSessionExpireTime) <= Date.now() + 2 * 60_000);
  assert.equal(config.liveConnectConstraints.model, 'gemini-3.5-transcribe-live');
  assert.deepEqual(config.liveConnectConstraints.config.responseModalities, ['TEXT']);
  assert.ok(config.liveConnectConstraints.config.inputAudioTranscription);
  assert.ok(config.liveConnectConstraints.config.sessionResumption);
  assert.equal(options.at(-1).httpOptions.apiVersion, 'v1alpha', 'the SDK supports ephemeral tokens on v1alpha only');
});

test('refuses other sites, and scripts that send no Origin at all', async () => {
  assert.equal((await POST(post({ origin: 'https://unrelated.example' }))).status, 403);
  assert.equal((await POST(post())).status, 403, 'curl and bots send no Origin; a browser on this site always does');
  assert.equal(created.length, 0);
});

test('the model can be changed without a code change', async () => {
  process.env.GEMINI_LIVE_MODEL = 'gemini-next-transcribe-live';
  const body = await (await POST(post({ origin: 'https://hearing.example' }))).json();
  assert.equal(body.model, 'gemini-next-transcribe-live');
  assert.equal(created[0].config.liveConnectConstraints.model, 'gemini-next-transcribe-live');
  delete process.env.GEMINI_LIVE_MODEL;
});
