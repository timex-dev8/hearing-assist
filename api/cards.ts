import { writeText } from './_lib/gemini.js';
import { handle } from './_lib/http.js';
import { writeCards } from './_lib/notes.js';

export const POST = handle(1_500_000, body => writeCards(body, writeText),
  'Study cards are unavailable right now. Your transcript is saved. Try again.');
