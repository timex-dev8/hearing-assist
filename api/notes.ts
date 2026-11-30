import { writeText } from './_lib/gemini.js';
import { handle } from './_lib/http.js';
import { writeNotes } from './_lib/notes.js';

// One request: the transcript and a short prompt go in, plain notes come back.
export const POST = handle(1_500_000, body => writeNotes(body, writeText),
  'AI notes are unavailable right now. Your transcript is saved. Try again.');
