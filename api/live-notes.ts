import { livePoints } from './_lib/assistant.js';
import { generate } from './_lib/gemini.js';
import { handle } from './_lib/http.js';

// A few new key points from the last minutes of a session that is still going.
export const POST = handle(100_000, body => livePoints(body, generate), 'Live notes are unavailable right now.');
