import type { Answer, Notes, Session } from '../types';
import { MISSED } from '../capture/use-capture';
import { flagged, flagsOf } from '../capture/cues';

const MARK_WINDOW = 12_000; // a mark covers what was said in the 12 seconds before the tap

/** The captions around each moment the student marked. */
function markedPassages(session: Session) {
  const spoken = session.captions.filter(c => c.text !== MISSED);
  const flags = flagsOf(session);
  return [...new Set([
    ...(session.marks ?? []).flatMap(at => spoken.filter(c => c.at <= at + 1500 && c.at >= at - MARK_WINDOW).map(c => c.text)),
    ...spoken.filter(c => flagged(c.at, flags)).map(c => c.text), // the teacher said it matters
  ])].slice(0, 100);
}

async function request<T>(path: string, session: Session, question?: string): Promise<T> {
  if (!session.allowAI) throw new Error('Allow AI for this session first.');
  try {
    const response = await fetch('/api/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90000),
      body: JSON.stringify({ mode: session.mode, transcript: session.captions.filter(c => c.text !== MISSED).map(c => c.text).join('\n'),
        question, ...(path === 'notes' ? { marks: markedPassages(session) } : {}) }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || 'The AI service could not finish. Try again.'), { status: response.status, daily: data.daily === true, retryAfter: data.retryAfter });
    return data;
  } catch (error) {
    if (error instanceof TypeError || (error as DOMException)?.name === 'TimeoutError') throw new Error('Could not reach the AI service. Check your connection and try again.');
    throw error;
  }
}
type Failure = { status?: number; daily?: boolean; retryAfter?: number };
const MAX_WAITS = 2;        // a free tier that stays busy longer than this is reported
const MAX_WAIT_S = 120;

/**
 * Notes get one quiet retry for a passing failure (busy model, cold start, dropped connection).
 * A busy free tier (Google's per-minute limit) is waited out, up to twice, with `onWait` telling the screen
 * how many seconds; a used-up daily allowance is reported straight away, since waiting wouldn't help.
 */
export async function makeNotes(s: Session, { retryMs = 3000, onWait, sleep = (ms: number) => new Promise(r => setTimeout(r, ms)) }:
  { retryMs?: number; onWait?: (seconds: number) => void; sleep?: (ms: number) => Promise<unknown> } = {}): Promise<Notes> {
  let waits = 0, retried = false;
  for (;;) {
    try { return await request<Notes>('notes', s); }
    catch (error) {
      const { status, daily, retryAfter } = error as Failure;
      if (status === 429 && !daily && waits < MAX_WAITS) {
        const seconds = Math.min(Math.max(retryAfter ?? 30, 1), MAX_WAIT_S);
        waits++;
        onWait?.(seconds);
        await sleep((seconds + 1) * 1000);
        continue;
      }
      if (retried || status === 400 || status === 413 || status === 429 || !s.allowAI) throw error;
      retried = true;
      await sleep(retryMs);
    }
  }
}
export const ask = (s: Session, question: string) => request<Answer>('ask', s, question);
