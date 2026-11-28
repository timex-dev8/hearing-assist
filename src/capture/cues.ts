import type { Caption } from '../types';

// What teachers say when something matters. Checked on each finished caption, on the phone: free and instant.
const CUES = [
  /\b(on|for) (the |your |our |this |next |a |an )?(test|exam|quiz|midterm|final)s?\b/,
  /\bbe(ing)? tested on\b/,
  /\b(this|that)( i|')s( going to be| gonna be)?( a)?( really| very| super| so| extremely)? (important|crucial|essential|key)\b/,
  /\b(really|very|super|extremely) important\b/,
  /\bkey (point|idea|concept|takeaway|term)s?\b/,
  /\bmake sure (you|to) (know|understand|remember|study|review|learn)\b/,
  /\bwrite (this|that|these) down\b/,
  /\bdon'?t forget (this|that|these)\b/,
  /\bpay (close |special |careful )?attention (to|here)\b/,
  /\bremember (this|that|these)\b/,
];

/** True when a sentence says the topic is important or will be tested. */
export function importantCue(text: string) {
  const said = text.toLowerCase().replace(/[’‘]/g, "'");
  return CUES.some(cue => cue.test(said));
}

// A cue can point back ("…and that will be on the test") or ahead ("this is important: …").
export const FLAG_BEFORE = 15_000;
export const FLAG_AFTER = 20_000;
/** Whether a caption at `at` falls inside any flagged moment. */
export const flagged = (at: number, flags: readonly number[] = []) => flags.some(f => at >= f - FLAG_BEFORE && at <= f + FLAG_AFTER);

/** The moments in a transcript where someone said a topic matters. */
export const cueFlags = (captions: readonly Caption[]) => captions.filter(c => importantCue(c.text)).map(c => c.at);
/** Flags saved with a session, or, for sessions saved before flags existed, found in its captions. */
export const flagsOf = (session: { flags?: number[]; captions: readonly Caption[] }) => session.flags ?? cueFlags(session.captions);
