import { test } from 'vitest';
import assert from 'node:assert/strict';
import { quotaOf, withQuotaRetry } from '../api/_lib/quota';
import { geminiLimit } from './gemini-errors';

test('reads which allowance ran out and how long Google says to wait', () => {
  assert.deepEqual(quotaOf(geminiLimit('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '37s')), { daily: false, retryAfter: 37 });
  assert.deepEqual(quotaOf(geminiLimit('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '3.5s')), { daily: true, retryAfter: 4 });
  assert.deepEqual(quotaOf(Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 })), { daily: false, retryAfter: undefined });
  assert.equal(quotaOf(new Error('boom')), null);
});

test('a short per-minute wait is taken on the server, once, so the student never sees it', async () => {
  const waits: number[] = [];
  let calls = 0;
  const result = await withQuotaRetry(async () => { if (calls++ === 0) throw geminiLimit('PerMinute', '12s'); return 'notes'; },
    { maxWaitS: 20, sleep: async ms => { waits.push(ms); } });
  assert.equal(result, 'notes');
  assert.deepEqual(waits, [12_000]);
});

test('a daily limit or a long wait is not retried on the server: it goes back to the browser', async () => {
  const sleep = async () => assert.fail('should not wait');
  await assert.rejects(withQuotaRetry(async () => { throw geminiLimit('PerDay', '5s'); }, { maxWaitS: 20, sleep }), { status: 429 });
  await assert.rejects(withQuotaRetry(async () => { throw geminiLimit('PerMinute', '45s'); }, { maxWaitS: 20, sleep }), { status: 429 });
});

test('Google being overloaded (503) is tried once more only where asked (a short caption clip), never for notes', async () => {
  const waits: number[] = [];
  let calls = 0;
  const overloaded = () => Object.assign(new Error('The model is overloaded. Please try again later.'), { status: 503 });
  const result = await withQuotaRetry(async () => { if (calls++ === 0) throw overloaded(); return 'words'; },
    { maxWaitS: 10, retryOverloaded: true, sleep: async ms => { waits.push(ms); } });
  assert.equal(result, 'words');
  assert.deepEqual(waits, [2_000]);
  // Notes: straight back to the browser, one call spent.
  calls = 0;
  await assert.rejects(withQuotaRetry(async () => { calls++; throw overloaded(); }, { maxWaitS: 20, sleep: async () => assert.fail('no wait') }), { status: 503 });
  assert.equal(calls, 1);
});
