import { test, vi, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { makeNotes } from '../src/ai/client';
import type { Session } from '../src/types';

const session: Session = { id: '1', title: 'T', mode: 'Lecture', startedAt: 1, durationMs: 1, allowAI: true, captions: [{ text: 'Hello class.', at: 0 }] };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

test('a passing hiccup (server busy, cold start) is retried once before the student sees an error', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply(503, { error: 'busy' })).mockResolvedValueOnce(reply(200, { summary: 'ok', sections: [] }));
  vi.stubGlobal('fetch', fetch);
  assert.equal((await makeNotes(session, { retryMs: 1 })).summary, 'ok');
  assert.equal(fetch.mock.calls.length, 2);
});

test('a rate limit is not retried: that would only spend more of it', async () => {
  const fetch = vi.fn().mockResolvedValue(reply(429, { error: 'The free AI limit was reached. Wait a minute and try again.' }));
  vi.stubGlobal('fetch', fetch);
  await assert.rejects(makeNotes(session, { retryMs: 1 }), /limit/);
  assert.equal(fetch.mock.calls.length, 1);
});
