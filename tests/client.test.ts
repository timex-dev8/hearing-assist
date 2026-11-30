import { test, vi, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { makeNotes } from '../src/ai/client';
import type { Session } from '../src/types';

const session: Session = { id: '1', title: 'T', mode: 'Lecture', startedAt: 1, durationMs: 1, allowAI: true, captions: [{ text: 'Hello class.', at: 0 }] };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

test('a failure is shown, not retried behind the student’s back: each try costs AI credits', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply(503, { error: 'AI notes are unavailable right now (Google error 500).' }))
    .mockResolvedValueOnce(reply(200, { summary: 'ok', sections: [] }));
  vi.stubGlobal('fetch', fetch);
  await assert.rejects(makeNotes(session, { sleep: async () => assert.fail('no retry') }), /Google error 500/);
  assert.equal(fetch.mock.calls.length, 1);
});

test('a busy free tier is waited out: the student sees a countdown, then the notes', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(reply(429, { error: 'The AI is busy right now.', daily: false, retryAfter: 37 }))
    .mockResolvedValueOnce(reply(200, { summary: 'ok', sections: [] }));
  vi.stubGlobal('fetch', fetch);
  const waits: number[] = [], slept: number[] = [];
  const notes = await makeNotes(session, { onWait: s => waits.push(s), sleep: async ms => { slept.push(ms); } });
  assert.equal(notes.summary, 'ok');
  assert.deepEqual(waits, [37]);
  assert.deepEqual(slept, [38_000]); // a second of margin past Google's wait
});

test('a used-up daily allowance is not retried: waiting a minute would not help', async () => {
  const fetch = vi.fn().mockResolvedValue(reply(429, { error: 'Clarity has used today’s free AI allowance.', daily: true }));
  vi.stubGlobal('fetch', fetch);
  await assert.rejects(makeNotes(session, { sleep: async () => assert.fail('no wait') }), /today/);
  assert.equal(fetch.mock.calls.length, 1);
});

test('a limit that stays busy gives up after two waits, with the message', async () => {
  const fetch = vi.fn(async () => reply(429, { error: 'The AI is busy right now.', daily: false, retryAfter: 5 }));
  vi.stubGlobal('fetch', fetch);
  await assert.rejects(makeNotes(session, { sleep: async () => {} }), /busy/);
  assert.equal(fetch.mock.calls.length, 3);
});

test('the chosen detail level is sent with the notes request', async () => {
  const fetch = vi.fn().mockResolvedValue(reply(200, { summary: 'ok', sections: [] }));
  vi.stubGlobal('fetch', fetch);
  await makeNotes(session, { detail: 'high' });
  assert.equal(JSON.parse(fetch.mock.calls[0][1].body).detail, 'high');
  await makeNotes(session);
  assert.equal(JSON.parse(fetch.mock.calls[1][1].body).detail, 'medium');
});
