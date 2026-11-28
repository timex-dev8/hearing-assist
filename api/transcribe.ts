import { InputError } from './_lib/assistant.js';
import { transcribe } from './_lib/gemini.js';
import { handle } from './_lib/http.js';

// A fallback clip (5–8 s, at most 10 s) of mono 16 kHz WAV is up to about 320 KB; base64 adds a third.
export const POST = handle(1_500_000, async body => {
  const audio = body?.audio;
  const context = typeof body?.context === 'string' ? body.context.slice(-400) : '';
  if (typeof audio !== 'string' || !audio || audio.length > 1_400_000) throw new InputError('Send one short audio clip.');
  return { text: await transcribe(audio, context) };
}, 'Transcription is unavailable right now.');
