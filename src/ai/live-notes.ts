import type { Caption, Mode } from '../types';
import { findTime } from '../notes/doc';

export type LivePoint = { text: string; quote: string; important: boolean; at?: number };
type Ask = (request: { captions: Caption[]; known: string[] }) => Promise<LivePoint[]>;
type Options = { everyMs?: number; overlapMs?: number; coolMs?: number; retryMs?: number };

/**
 * Running notes while the lecture goes on. Every ~2.5 minutes of new speech it asks for a few new
 * key points from that stretch (plus a little overlap, so a thought cut in half isn't lost).
 * One request at a time, and a long pause after a rate limit: the free tier is counted per request.
 */
export class LiveNotes {
  private points: LivePoint[] = [];
  private doneTo: number | null = null; // time of the last caption already summarised, ms
  private busy = false;
  private pausedUntil = 0;
  private everyMs: number; private overlapMs: number; private coolMs: number; private retryMs: number;

  constructor(private ask: Ask, private onPoints: (points: LivePoint[]) => void, options: Options = {}) {
    this.everyMs = options.everyMs ?? 150_000;
    this.overlapMs = options.overlapMs ?? 30_000;
    this.coolMs = options.coolMs ?? 300_000;
    this.retryMs = options.retryMs ?? 30_000;
  }

  /** Call with the finished captions whenever a new one arrives. */
  update(captions: Caption[]) {
    const last = captions.at(-1);
    if (!last) return;
    if (last.at - (this.doneTo ?? captions[0].at) >= this.everyMs) this.send(captions);
  }
  /** The microphone stopped: summarise what's left, however short. */
  flush(captions: Caption[]) {
    const last = captions.at(-1);
    if (last && (this.doneTo === null || last.at > this.doneTo)) this.send(captions);
  }

  private send(captions: Caption[]) {
    if (this.busy || Date.now() < this.pausedUntil) return;
    const done = this.doneTo;
    const stretch = done === null ? captions : captions.filter(c => c.at >= done - this.overlapMs);
    if (!stretch.length) return;
    const to = captions.at(-1)!.at;
    this.busy = true;
    this.ask({ captions: stretch, known: this.points.map(p => p.text) }).then(points => {
      this.doneTo = to;
      const known = new Set(this.points.map(p => p.text.trim().toLowerCase()));
      const fresh = points.filter(p => { const key = p.text.trim().toLowerCase(); return !known.has(key) && known.add(key); });
      if (!fresh.length) return;
      this.points = [...this.points, ...fresh.map(p => ({ ...p, at: findTime(p.quote, stretch) ?? undefined }))];
      this.onPoints(this.points);
    }, (error: { status?: number }) => {
      this.pausedUntil = Date.now() + (error?.status === 429 ? this.coolMs : this.retryMs);
    }).finally(() => { this.busy = false; });
  }
}

/** The request the app makes for live notes. */
export async function askLiveNotes(mode: Mode, { captions, known }: { captions: Caption[]; known: string[] }): Promise<LivePoint[]> {
  const response = await fetch('/api/live-notes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({ mode, known, transcript: captions.map(c => c.text).join('\n') }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(data.points)) throw Object.assign(new Error(data.error || 'No live notes.'), { status: response.status });
  return data.points;
}
