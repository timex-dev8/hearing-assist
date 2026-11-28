import { test } from 'vitest';
import assert from 'node:assert/strict';
import { importantCue, flagged } from '../src/capture/cues';

test('teachers saying something matters is caught', () => {
  for (const said of [
    'This will be on the test.',
    'This is going to be on the exam, so know it.',
    'Expect this on the midterm.',
    'You will see this on the quiz on Friday.',
    'This is really important.',
    'This is a key point.',
    'Make sure you know the three stages.',
    'Write this down.',
    'Don’t forget this formula.',
    'Pay attention to this part.',
    'Remember this for the final.',
    'This is very important for the final exam.',
  ]) assert.ok(importantCue(said), said);
});

test('ordinary sentences that share the words are not', () => {
  for (const said of [
    'The final answer is twelve.',
    'I tested the samples yesterday.',
    'It is important to note the date of the trip.',
    'We will remember the lab safety rules later.',
    'Did everyone pay for the field trip?',
  ]) assert.equal(importantCue(said), false, said);
});

test('a flag covers what was said just before and right after it', () => {
  assert.ok(flagged(60_000, [70_000]), '10 s before the cue');
  assert.ok(flagged(85_000, [70_000]), '15 s after the cue');
  assert.equal(flagged(40_000, [70_000]), false);
  assert.equal(flagged(95_000, [70_000]), false);
});
