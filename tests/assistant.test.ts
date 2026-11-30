import { test } from 'vitest';
import assert from 'node:assert/strict';
import { assist, splitText } from '../api/_lib/assistant';
import { modes, templates } from '../shared/modes';

// Synthetic development fixture. Never bundled in the app or shown as a real session.
const transcript = 'The lab meets on Thursday. Bring your notebook. Osmosis is water moving across a membrane. Priya will email the slides by Friday.';

test('rejects an invented source quote and abstains when the transcript cannot answer', async () => {
  const answer = await assist('ask', { transcript, mode: 'Lecture', question: 'Who leads?' },
    async () => ({ answer: 'Alex.', quote: 'Alex leads the lab.' }));
  assert.equal(answer.quote, null);
  assert.match(answer.answer, /transcript/i);
});
test('returns a grounded answer with its exact source', async () => {
  const answer = await assist('ask', { transcript, mode: 'Meeting', question: 'When?' },
    async () => ({ answer: 'Thursday.', quote: 'The lab meets on Thursday.' }));
  assert.equal(answer.quote, 'The lab meets on Thursday.');
});

test('every mode has its own template, ending in something to act on or study', () => {
  assert.deepEqual([...modes], ['Lecture', 'Presentation', 'Meeting', 'Seminar']);
  assert.deepEqual(templates.Lecture.map(s => s.heading), ['Summary', 'Key terms', 'Main ideas', 'Examples', 'Check yourself']);
  assert.deepEqual(templates.Presentation.map(s => s.heading), ['Main message', 'Outline', 'Key takeaways', 'Check yourself', 'Questions to ask']);
  assert.deepEqual(templates.Meeting.map(s => s.heading), ['Summary', 'Decisions', 'Action items', 'Open questions']);
  assert.deepEqual(templates.Seminar.map(s => s.heading), ['Topic', 'Arguments raised', 'Agreements', 'Disagreements', 'Ideas to follow up']);
  for (const mode of modes) assert.equal(new Set(templates[mode].map(s => s.id)).size, templates[mode].length);
});

test('chunks keep the end of long input and split very long utterances', () => {
  const source = 'A'.repeat(17000) + ' LAST';
  const parts = splitText(source, 6000);
  assert.ok(parts.length > 1);
  assert.ok(parts.every(part => part.length <= 6000));
  assert.match(parts.at(-1)!, /LAST/);
});
test('a later correction is considered before answering across chunks', async () => {
  const old = 'Our first plan was Tuesday.';
  const change = 'Correction, the meeting is Friday.';
  const long = old + '\n' + 'Background. '.repeat(9000) + '\n' + change;
  const result = await assist('ask', { transcript: long, mode: 'Meeting', question: 'When is the meeting?' },
    async (_rules: string, data: any) => {
      if (data.evidence) {
        assert.deepEqual(data.evidence.map((e: any) => e.quote), [old, change]);
        return { answer: 'Friday.', quote: change };
      }
      return data.transcript.includes(change) ? { answer: 'Friday.', quote: change } : { answer: 'Tuesday.', quote: old };
    });
  assert.equal(result.quote, change);
});
test('Ask refuses an unknown mode, an empty transcript or no question before contacting the model', async () => {
  const never = async () => assert.fail();
  await assert.rejects(assist('ask', { transcript, mode: 'Party', question: 'When?' }, never), /Lecture/);
  await assert.rejects(assist('ask', { transcript: ' ', mode: 'Lecture', question: 'When?' }, never), /transcript/i);
  await assert.rejects(assist('ask', { transcript, mode: 'Lecture', question: ' ' }, never), /question/i);
});

test('a quote that differs only in case, punctuation or apostrophes still counts, stored in the transcript’s own words', async () => {
  const said = 'So don’t forget: osmosis is passive, it needs no energy. Next, diffusion.';
  const answer: any = await assist('ask', { transcript: said, mode: 'Lecture', question: 'Does osmosis need energy?' }, async () =>
    ({ answer: 'No, it is passive.', quote: "don't forget osmosis is passive it needs no energy" }));
  assert.equal(answer.quote, 'don’t forget: osmosis is passive, it needs no energy');
});
