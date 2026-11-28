import { onWords, type Transcript } from './transcript';
import { encodePcm16, rms, toBase64 } from './wav';

/** The parts of a Gemini Live server message that captions use. */
export type LiveMessage = {
  serverContent?: { inputTranscription?: { text?: string }; interimInputTranscription?: { text?: string } };
  sessionResumptionUpdate?: { resumable?: boolean; newHandle?: string };
  goAway?: unknown;
  [key: string]: unknown;
};
export type LiveSession = { sendRealtimeInput: (input: object) => void; close: () => void };
export type LiveDeps = {
  getToken: () => Promise<{ token: string; model: string }>;
  connect: (o: { token: string; model: string; handle?: string; onMessage: (m: LiveMessage) => void; onClose: () => void }) => Promise<LiveSession>;
};
type Events = { onMessage: (m: LiveMessage) => void; onFail: () => void; onBreak?: () => void };

/**
 * Interim text is Gemini's running guess while someone is still talking: it replaces the live line.
 * Final text arrives at a pause and fixes that line, keeping the time it started.
 */
export function liveUpdate(state: Transcript, message: LiveMessage, at: number): Transcript {
  const content = message.serverContent;
  const final = content?.inputTranscription?.text;
  if (final?.trim()) return onWords(state, final, true, at);
  const interim = content?.interimInputTranscription?.text;
  if (interim?.trim()) return onWords(state, interim, false, at);
  return state;
}

// Below this a 100 ms frame counts as quiet. Kept low so a soft, distant lecturer is still sent.
const SILENCE = 0.006;
const PAUSE_FRAMES = 11;   // more than 1 s of quiet ends the spoken stretch
const LEAD_FRAMES = 3;     // quiet kept before speech resumes, so first sounds aren't clipped
const GAP_FRAMES = 150;    // up to 15 s of audio held while reconnecting
const ROTATE_SOFT_MS = 8.5 * 60_000; // sessions end at 10 minutes: switch at the next pause after this…
const ROTATE_HARD_MS = 9.5 * 60_000; // …or here, even mid-sentence
type Options = { connectTimeoutMs?: number; backoffMs?: number };
const MAX_DROPS = 3;          // this many reconnects within a minute means Live isn't working: use clips

/** Streams microphone frames to Gemini Live and passes its messages on. Survives the 10-minute session limit. */
export class LiveTranscriber {
  private session: LiveSession | null = null;
  private generation = 0;
  private handle?: string;
  private gap: string[] = [];
  private lead: string[] = [];
  private quietFrames = 0;
  private paused = true;   // nothing spoken since the last end-of-speech signal
  private reconnecting = false;
  private stopping = false;
  private rotateDue = false;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private finalSeen?: () => void;
  private connectTimeoutMs: number;
  private backoffMs: number;
  private drops: number[] = [];

  constructor(private events: Events, private deps: LiveDeps = browserDeps, options: Options = {}) {
    this.connectTimeoutMs = options.connectTimeoutMs ?? 8000;
    this.backoffMs = options.backoffMs ?? 1000;
  }

  /** Connects, trying twice. Throws if Gemini can't be reached, so the caller can use clips instead. */
  async start() {
    await this.connectWithRetry();
  }

  push(frame: Float32Array) {
    if (this.stopping) return;
    const data = toBase64(encodePcm16(frame));
    if (rms(frame) >= SILENCE) {
      this.quietFrames = 0;
      if (this.paused) { this.paused = false; for (const d of this.lead.splice(0)) this.send(d); }
      this.send(data);
      return;
    }
    this.quietFrames++;
    if (this.paused) { this.lead.push(data); if (this.lead.length > LEAD_FRAMES) this.lead.shift(); return; }
    this.send(data);
    if (this.quietFrames === PAUSE_FRAMES) {
      this.end();
      this.paused = true;
      if (this.rotateDue) void this.reconnect(); // a pause is the safe moment to change sessions
    }
  }

  /**
   * Flush the last words, wait up to `maxMs` for their final text, then close.
   * Resolves false if some audio never reached Gemini (stopped mid-reconnect), so the caller can upload it another way.
   */
  async stop(maxMs = 1500): Promise<boolean> {
    this.stopping = true;
    this.clearTimers();
    const session = this.session;
    const delivered = !this.gap.length;
    this.gap = [];
    if (!session) return delivered && !this.reconnecting;
    if (!this.paused) {
      const final = new Promise<void>(r => { this.finalSeen = r; });
      this.end();
      await Promise.race([final, new Promise(r => setTimeout(r, maxMs))]);
    }
    this.generation++;
    this.session = null;
    session.close();
    return delivered;
  }

  private send(data: string) {
    if (this.session) this.session.sendRealtimeInput({ audio: { data, mimeType: 'audio/pcm;rate=16000' } });
    else { this.gap.push(data); if (this.gap.length > GAP_FRAMES) this.gap.shift(); }
  }
  private end() { this.session?.sendRealtimeInput({ audioStreamEnd: true }); }
  private clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; this.rotateDue = false; }

  private async connectOnce() {
    const { token, model } = await this.deps.getToken();
    if (this.stopping) throw new Error('Stopped.');
    const generation = ++this.generation;
    let established = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const opening = this.deps.connect({
      token, model, handle: this.handle,
      onMessage: m => { if (generation === this.generation) this.receive(m); },
      // Only a session that was up can drop; errors while opening are handled by the retry below.
      onClose: () => { if (established && generation === this.generation && !this.stopping) void this.reconnect(); },
    });
    const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error('Live connection timed out.')), this.connectTimeoutMs); });
    let session: LiveSession;
    try { session = await Promise.race([opening, late]); }
    catch (error) { opening.then(s => s.close(), () => {}); throw error; }
    finally { clearTimeout(timer); }
    if (generation !== this.generation || this.stopping) { session.close(); return; }
    this.session?.close();
    this.session = session;
    established = true;
    for (const d of this.gap.splice(0)) session.sendRealtimeInput({ audio: { data: d, mimeType: 'audio/pcm;rate=16000' } });
    this.clearTimers();
    this.timers.push(setTimeout(() => { this.rotateDue = true; if (this.paused) void this.reconnect(); }, ROTATE_SOFT_MS));
    this.timers.push(setTimeout(() => void this.reconnect(), ROTATE_HARD_MS));
  }
  private async connectWithRetry() {
    try { await this.connectOnce(); }
    catch {
      if (this.stopping) return;
      await new Promise(r => setTimeout(r, this.backoffMs));
      if (this.stopping) return;
      await this.connectOnce();
    }
  }

  private receive(m: LiveMessage) {
    const update = m.sessionResumptionUpdate;
    if (update?.newHandle && update.resumable !== false) this.handle = update.newHandle;
    if (m.goAway) { void this.reconnect(); return; }
    if (m.serverContent?.inputTranscription?.text) this.finalSeen?.();
    this.events.onMessage(m);
  }

  private async reconnect() {
    if (this.reconnecting || this.stopping) return;
    this.reconnecting = true;
    this.clearTimers();
    this.events.onBreak?.(); // the new session never heard the line in progress: keep it as it stands
    const old = this.session;
    this.generation++;
    this.session = null;
    old?.close();
    // A server that accepts and then drops (quota, too many sessions) must not be hammered with new tokens.
    const now = Date.now();
    this.drops = [...this.drops.filter(t => now - t < 60_000), now];
    try {
      if (this.drops.length >= MAX_DROPS) throw new Error('Live keeps dropping.');
      if (this.drops.length > 1) await new Promise(r => setTimeout(r, this.backoffMs * 2 ** (this.drops.length - 2)));
      if (this.stopping) return;
      await this.connectWithRetry();
    }
    catch { if (!this.stopping) this.events.onFail(); }
    finally { this.reconnecting = false; }
  }
}

/** Fetch the Live SDK ahead of time (when the student is about to start), so the first caption isn't waiting on it. */
export const preloadLive = () => { void import('@google/genai').catch(() => {}); };

const browserDeps: LiveDeps = {
  async getToken() {
    const response = await fetch('/api/live-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.token !== 'string') throw new Error(data.error || 'No live token.');
    return data;
  },
  async connect({ token, model, handle, onMessage, onClose }) {
    // Loaded only when captions are about to start, so the landing page stays small. Ephemeral tokens work on v1alpha only.
    const { GoogleGenAI, Modality } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
    return ai.live.connect({
      model,
      config: { responseModalities: [Modality.TEXT], inputAudioTranscription: { languageCodes: ['en-US'] }, sessionResumption: handle ? { handle } : {} } as never,
      callbacks: { onmessage: m => onMessage(m as unknown as LiveMessage), onclose: () => onClose(), onerror: () => onClose() },
    });
  },
};
