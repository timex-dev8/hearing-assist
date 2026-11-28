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
    if (!response.ok) throw Object.assign(new Error(data.error || 'The AI service could not finish. Try again.'), { status: response.status });
    return data;
  } catch (error) {
    if (error instanceof TypeError || (error as DOMException)?.name === 'TimeoutError') throw new Error('Could not reach the AI service. Check your connection and try again.');
    throw error;
  }
}
/** Notes get one quiet retry for a passing failure (busy model, cold start, dropped connection). */
export async function makeNotes(s: Session, { retryMs = 3000 } = {}): Promise<Notes> {
  try { return await request<Notes>('notes', s); }
  catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 400 || status === 413 || status === 429 || !s.allowAI) throw error;
    await new Promise(r => setTimeout(r, retryMs));
    return request<Notes>('notes', s);
  }
}
export const ask = (s: Session, question: string) => request<Answer>('ask', s, question);
