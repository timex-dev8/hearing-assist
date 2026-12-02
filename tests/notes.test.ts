import { test } from 'vitest';
import assert from 'node:assert/strict';
import { notesPrompt, readNotes, writeNotes, writeCards } from '../api/_lib/notes';
import { templates } from '../shared/modes';

const transcript = 'Osmosis is water moving across a membrane. That will be on the exam. Bring your notebook on Thursday.';

test('the prompt is short: who it is for, the sections to use, and nothing else', () => {
  const prompt = notesPrompt('Lecture');
  for (const s of templates.Lecture) assert.match(prompt, new RegExp('## ' + s.heading));
  assert.match(prompt, /deaf or hard of hearing/);
  assert.match(prompt, /only what was said/i);
  assert.ok(prompt.length < 1200, 'prompt is ' + prompt.length + ' characters');
});

test('one call: the transcript goes in as it is, plain notes come back', async () => {
  const calls: { prompt: string; text: string }[] = [];
  const notes = await writeNotes({ mode: 'Lecture', transcript }, async (prompt, text) => {
    calls.push({ prompt, text });
    return '## Summary\nWhat osmosis is.\n\n## Key terms\n- **Osmosis**: water moving across a membrane';
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].text, transcript);
  assert.equal(notes.summary, 'What osmosis is.');
  assert.equal(notes.sections.length, 2);
});

test('Markdown becomes the app’s sections: terms and questions keep both halves for Study cards', () => {
  const notes = readNotes('Lecture', [
    '## Summary', 'The lecture covered osmosis.', 'It will be on the exam.', '',
    '## Key terms', '- **Osmosis**: water moving across a membrane', '* **Solute** — what is dissolved',
    '## Main ideas', '- Water moves toward more solute.', '1. Cells swell in pure water.',
    '## Check yourself', '- **Why does a cell swell in pure water?** Water flows in toward the solute.',
  ].join('\n'));
  assert.deepEqual(notes.sections.map(s => s.id), ['summary', 'terms', 'ideas', 'check']);
  assert.deepEqual(notes.sections[0].items, [{ text: 'The lecture covered osmosis. It will be on the exam.', quote: '' }]);
  assert.deepEqual(notes.sections[1].items, [
    { text: 'Osmosis', detail: 'water moving across a membrane', quote: '' },
    { text: 'Solute', detail: 'what is dissolved', quote: '' },
  ]);
  assert.deepEqual(notes.sections[2].items.map(i => i.text), ['Water moves toward more solute.', 'Cells swell in pure water.']);
  assert.deepEqual(notes.sections[3].items, [{ text: 'Why does a cell swell in pure water?', detail: 'Water flows in toward the solute.', quote: '' }]);
  assert.equal(notes.summary, 'The lecture covered osmosis. It will be on the exam.');
  assert.equal(notes.version, 2);
  assert.equal(notes.mode, 'Lecture');
});

test('meeting tasks keep who and when from the brackets; extra headings and stray bold still read well', () => {
  const notes = readNotes('Meeting', '# Notes\n## Action items:\n- Email the slides (Priya, by Friday)\n- Book a room\n## Other\n- **Remember** snacks');
  const actions = notes.sections.find(s => s.id === 'actions')!;
  assert.deepEqual(actions.items, [{ text: 'Email the slides', detail: 'Priya, by Friday', quote: '' }, { text: 'Book a room', quote: '' }]);
  const other = notes.sections.find(s => s.heading === 'Other')!;
  assert.equal(other.kind, 'bullet');
  assert.deepEqual(other.items, [{ text: 'Remember snacks', quote: '' }]);
});

test('a reply with no headings is still kept, as a summary', () => {
  const notes = readNotes('Seminar', 'They argued about free will.');
  assert.equal(notes.sections[0].heading, 'Topic');
  assert.equal(notes.summary, 'They argued about free will.');
});

test('bad input is refused before any call; an empty reply is a readable error', async () => {
  const never = async () => assert.fail('no call');
  await assert.rejects(writeNotes({ mode: 'Lecture', transcript: '  ' }, never), /transcript/i);
  await assert.rejects(writeNotes({ mode: 'Party', transcript }, never), /Lecture/);
  await assert.rejects(writeNotes({ mode: 'Lecture', transcript }, async () => '  '), /couldn’t write notes/i);
});

test('detail sets how much of the transcript the notes keep: low is the gist, high keeps every point with its explanation', () => {
  const low = notesPrompt('Lecture', 'low'), medium = notesPrompt('Lecture', 'medium'), high = notesPrompt('Lecture', 'high');
  assert.equal(notesPrompt('Lecture'), medium); // medium is the default
  assert.match(low, /only the most important/i);
  assert.match(high, /every/i);
  assert.match(high, /explain/i);
  assert.doesNotMatch(medium, /only the most important|every point/i);
  for (const prompt of [low, medium, high]) assert.ok(prompt.length < 1200, 'prompt is ' + prompt.length + ' characters');
});

test('the request’s detail reaches the prompt; no detail means medium, and an unknown one is refused before any call', async () => {
  const prompts: string[] = [];
  const write = async (prompt: string) => { prompts.push(prompt); return '## Summary\nOsmosis.'; };
  await writeNotes({ mode: 'Lecture', transcript, detail: 'high' }, write);
  await writeNotes({ mode: 'Lecture', transcript }, write);
  assert.deepEqual(prompts, [notesPrompt('Lecture', 'high'), notesPrompt('Lecture', 'medium')]);
  await assert.rejects(writeNotes({ mode: 'Lecture', transcript, detail: 'max' }, async () => assert.fail('no call')), /Low, Medium or High/);
});

test('terms and questions keep their answers however the model lays them out', () => {
  const pairs = (md: string) => readNotes('Lecture', md).sections.flatMap(x => x.items.map(i => [i.text, i.detail]));
  const q = [['Why do cells swell?', 'Water flows in.'], ['What is ATP?', 'Energy.']];
  assert.deepEqual(pairs('## Check yourself\n- **Why do cells swell?**\n  Water flows in.\n- **What is ATP?**\n  Energy.'), q);
  assert.deepEqual(pairs('## Check yourself\n- **Why do cells swell?**\n  - Water flows in.\n- **What is ATP?**\n  - Energy.'), q);
  assert.deepEqual(pairs('**Check yourself**\n1. **Why do cells swell?**\n\n   *Answer:* Water flows in.\n\n2. **What is ATP?**\n\n   **Answer:** Energy.'), q);
  assert.deepEqual(pairs('## Check yourself\n**Why do cells swell?**\nWater flows in.\n\n**What is ATP?**\nEnergy.'), q);
  const terms = [['Osmosis', 'water moves'], ['Diffusion', 'particles spread']];
  assert.deepEqual(pairs('**Key terms**\n- Osmosis - water moves\n- *Diffusion*: particles spread'), terms);
  assert.deepEqual(pairs('## Key terms\n  - Osmosis: water moves\n  - Diffusion: particles spread'), terms);
});

test('cards can be written straight from any transcript; a reply without cards is an error', async () => {
  const input = { transcript: 'The write-up is due Friday.', mode: 'Meeting' };
  const { cards } = await writeCards(input, async () => '## Flashcards\n- **When is it due?** Friday.');
  assert.deepEqual(cards, [{ text: 'When is it due?', detail: 'Friday.', quote: '' }]);
  await assert.rejects(writeCards(input, async () => 'Sorry.'), /couldn’t make cards/);
  await assert.rejects(writeCards({ ...input, transcript: ' ' }, async () => assert.fail()), /transcript/);
});
