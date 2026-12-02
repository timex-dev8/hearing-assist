import type { Answer, NoteItem, Notes, Session } from '../types';
import { MISSED } from '../capture/use-capture';
import type { Detail } from '../../shared/modes';

async function request<T>(path: string, session: Session, extra: { question?: string; detail?: Detail } = {}): Promise<T> {
  if (!session.allowAI) throw new Error('Allow AI for this session first.');
  try {
    const response = await fetch('/api/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(150_000),
      body: JSON.stringify({ mode: session.mode, transcript: session.captions.filter(c => c.text !== MISSED).map(c => c.text).join('\n'),
        ...extra }),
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

type Patience = { onWait?: (seconds: number) => void; sleep?: (ms: number) => Promise<unknown> };
/**
 * One request per tap: a failure is shown with its reason, and the student taps Try again if they want,
 * since every try costs AI credits. The one exception is a busy free tier (Google's per-minute limit): a refused
 * request isn't billed, so it is waited out, up to twice, with `onWait` telling the screen how many seconds.
 * A used-up daily allowance is reported straight away, since waiting wouldn't help.
 */
async function patiently<T>(send: () => Promise<T>, { onWait, sleep = ms => new Promise(r => setTimeout(r, ms)) }: Patience): Promise<T> {
  for (let waits = 0; ; waits++) {
    try { return await send(); }
    catch (error) {
      const { status, daily, retryAfter } = error as Failure;
      if (status !== 429 || daily || waits >= MAX_WAITS) throw error;
      const seconds = Math.min(Math.max(retryAfter ?? 30, 1), MAX_WAIT_S);
      onWait?.(seconds);
      await sleep((seconds + 1) * 1000);
    }
  }
}
export const makeNotes = (s: Session, { detail = 'medium', ...patience }: { detail?: Detail } & Patience = {}) =>
  patiently(() => request<Notes>('notes', s, { detail }), patience);
export const makeCards = (s: Session) => patiently(() => request<{ cards: NoteItem[] }>('cards', s), {}).then(r => r.cards);
export const ask = (s: Session, question: string) => request<Answer>('ask', s, { question });
