import { test } from 'vitest';
import assert from 'node:assert/strict';
import { LiveNotes, type LivePoint } from '../src/ai/live-notes';
import type { Caption } from '../src/types';

const min = 60_000;
const lines = (fromMin: number, toMin: number): Caption[] =>
  Array.from({ length: (toMin - fromMin) * 6 }, (_, i) => ({ text: `Line at ${fromMin * 6 + i}.`, at: fromMin * min + i * 10_000 }));

test('asks only after 2.5 minutes of new speech, sends the new part plus a little overlap, one request at a time', async () => {
  const sent: any[] = [];
  let answer!: (p: LivePoint[]) => void;
  const notes = new LiveNotes(req => { sent.push(req); return new Promise(r => { answer = r; }); }, () => {});
  notes.update(lines(0, 2));
  assert.equal(sent.length, 0, 'two minutes is not enough yet');
  notes.update(lines(0, 3));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].captions[0].at, 0);
  notes.update(lines(0, 6));
  assert.equal(sent.length, 1, 'still waiting for the first answer');
  answer([{ text: 'First point.', quote: 'Line at 3.', important: false }]);
  await new Promise(r => setTimeout(r, 0));
  notes.update(lines(0, 6));
  assert.equal(sent.length, 2);
  assert.ok(sent[1].captions[0].at < 3 * min && sent[1].captions[0].at >= 3 * min - 40_000, 'from where the last one ended, minus ~30 s');
  assert.deepEqual(sent[1].known, ['First point.']);
});

test('points carry the time they were said; a rate limit pauses asking for a while', async () => {
  const got: LivePoint[][] = [];
  let calls = 0;
  const notes = new LiveNotes(async () => {
    calls++;
    if (calls === 1) return [{ text: 'P', quote: 'Line at 4.', important: true }];
    throw Object.assign(new Error('limit'), { status: 429 });
  }, points => got.push(points), { coolMs: 60 * min });
  notes.update(lines(0, 3));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(got.at(-1)![0].at, 40_000);
  notes.update(lines(0, 6));
  await new Promise(r => setTimeout(r, 0));
  notes.update(lines(0, 9));
  assert.equal(calls, 2, 'no new request during the cool-down');
});

test('when the mic stops, the last stretch is summarised even if shorter than 2.5 minutes', () => {
  const sent: any[] = [];
  const notes = new LiveNotes(async req => { sent.push(req); return []; }, () => {});
  notes.update(lines(0, 1));
  notes.flush(lines(0, 1));
  assert.equal(sent.length, 1);
});

test('a very short session (one line) still gets its live notes when the mic stops', () => {
  const sent: any[] = [];
  const notes = new LiveNotes(async req => { sent.push(req); return []; }, () => {});
  const one = [{ text: 'The lab meets Thursday.', at: 0 }];
  notes.update(one);
  notes.flush(one);
  assert.equal(sent.length, 1);
});

test('a point that comes back twice is shown once', async () => {
  let shown: LivePoint[] = [];
  const notes = new LiveNotes(async () => [{ text: 'Lab is on Thursday.', quote: 'Line at 1.', important: false }], p => { shown = p; });
  notes.flush(lines(0, 1));
  await new Promise(r => setTimeout(r, 0));
  notes.flush(lines(0, 2));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(shown.length, 1);
});
