import { useEffect, useRef, useState } from 'react';
import { empty, finish, type Transcript } from './transcript';
import type { Caption } from '../types';
import { MicError, Recorder, type Clip } from './recorder';
import { LiveTranscriber, liveUpdate, type LiveMessage } from './live';

export type Route = 'connecting' | 'live' | 'clips';
export type Phase = 'ready' | 'starting' | 'listening' | 'stopping' | 'paused';
export const MISSED = '[missed audio]';
const QUIET = 0.004; // clips that never get louder than this are skipped as silence

async function upload(clip: Clip, context: string, signal: AbortSignal): Promise<string> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 800 * attempt));
    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: clip.audio, context }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.text === 'string') return data.text;
      // Bad input won't get better, and retrying a rate limit at once only spends more of it.
      if (response.status === 400 || response.status === 413 || response.status === 429)
        throw Object.assign(new Error(data.error || 'Bad audio clip.'), { final: true });
      last = new Error(data.error || 'Transcription failed.');
    } catch (error) {
      if (signal.aborted || (error as { final?: boolean }).final) throw error;
      last = error;
    }
  }
  throw last;
}

/** At most `limit` tasks at once; the rest wait in arrival order for the next free slot. */
function limiter(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running >= limit) await new Promise<void>(r => waiting.push(r));
    running++;
    try { return await task(); }
    finally { running--; waiting.shift()?.(); }
  };
}

const HELD_CLIPS = 6; // while Live works, the last ~20–30 s of clips are kept in case Live drops

export function useCapture() {
  const [phase, setPhase] = useState<Phase>('ready');
  const status = useRef<Phase>('ready');
  const [error, setError] = useState('');
  const words = useRef<Transcript>(empty());
  const [transcript, setTranscript] = useState(words.current);
  const [pending, setPending] = useState(0);
  const level = useRef(0); // read by the waveform each frame; as state it would re-render every caption ~25 times a second
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);  // wall clock of the first start; the session id
  const recorded = useRef(0);   // ms recorded before the current run
  const runStart = useRef(0);
  const recorder = useRef<Recorder | undefined>(undefined);
  const order = useRef<Promise<void>>(Promise.resolve()); // clip captions are added in recording order
  const slot = useRef(limiter(2));                         // at most two uploads at once
  const giveUp = useRef(false);
  const abort = useRef(new AbortController());
  const mounted = useRef(true);
  const wakeLock = useRef<WakeLockSentinel | undefined>(undefined);
  // Live streaming first; short clips if Gemini Live can't be reached.
  const route = useRef<Route>('connecting');
  const [via, setVia] = useState<Route>('connecting'); // shown on screen: Live or Backup
  function setRoute(next: Route) { route.current = next; if (mounted.current) setVia(next); }
  const early = useRef<Clip[]>([]);   // clips made while Live is still connecting
  const held = useRef<Clip[]>([]);    // recent clips while Live works, for a mid-session fallback
  const heardTo = useRef(0);          // recording position Live had captioned up to
  const live = useRef<LiveTranscriber | undefined>(undefined);
  const draining = useRef<LiveTranscriber | undefined>(undefined); // a stopped stream finishing its last words
  const flushing = useRef<Promise<void>>(Promise.resolve());

  function change(next: Phase) {
    status.current = next;
    if (mounted.current) setPhase(next);
  }
  function show() { if (mounted.current) setTranscript(words.current); }
  /** A finished line from a clip upload. It never touches the live line in progress. */
  function addCaption(text: string, at: number) {
    words.current = { ...words.current, final: [...words.current.final, { text, at }] };
    show();
  }
  /** The live line in progress becomes a finished line, as it stands. */
  function keepPartial() {
    const partial = words.current.partial;
    if (!partial) return;
    words.current = { final: [...words.current.final, partial], partial: null };
    show();
  }
  function onClip(clip: Clip) {
    if (route.current === 'clips') enqueue(clip);
    else if (route.current === 'connecting') early.current.push(clip);
    else { held.current.push(clip); if (held.current.length > HELD_CLIPS) held.current.shift(); }
  }
  function liveMessages(stream: LiveTranscriber) {
    return (m: LiveMessage) => {
      if (live.current !== stream && draining.current !== stream) return; // an old stream's late words
      // Interim text comes a moment after the words start; date the line a little earlier.
      const before = words.current.final.length;
      words.current = liveUpdate(words.current, m, Math.max(0, position() - 800));
      if (words.current.final.length > before) heardTo.current = position();
      show();
    };
  }
  /** Upload the held clips Live never captioned, so a dropped connection doesn't lose words. */
  function uploadUnheard() {
    for (const clip of held.current.splice(0)) if (clip.offsetMs + clip.durationMs > heardTo.current) enqueue(clip);
  }
  function fallBackToClips(why: string) {
    // Visible in Safari's Web Inspector, so a phone that never gets Live can be diagnosed.
    console.warn('Live captions unavailable, using clips:', why);
    keepPartial();
    setRoute('clips');
    void live.current?.stop(0); // a session that opens late mustn't hold one of the few free live slots
    live.current = undefined;
    for (const clip of early.current.splice(0)) enqueue(clip);
    uploadUnheard();
  }
  function enqueue(clip: Clip) {
    if (clip.loudest < QUIET) return;
    setPending(n => n + 1);
    const signal = abort.current.signal;
    const context = words.current.final.filter(c => c.text !== MISSED).map(c => c.text).join(' ').slice(-300);
    const result = slot.current(() => upload(clip, context, signal)).then(
      text => ({ text, why: '' }), (e: Error) => ({ text: undefined as string | undefined, why: (e as { final?: boolean }).final ? e.message : '' }));
    order.current = order.current.then(async () => {
      const { text, why } = await result;
      if (text) addCaption(text, clip.offsetMs);
      else if (text === undefined && (!signal.aborted || giveUp.current)) {
        addCaption(MISSED, clip.offsetMs);
        if (!signal.aborted && mounted.current) setError(why || 'Some audio could not be transcribed. Check your internet connection.');
      }
      if (mounted.current) setPending(n => n - 1);
    });
  }
  /**
   * Wait for captions still on their way, but never longer than `maxMs`. Anything still missing is
   * marked as missed audio, so saving can't hang on a dead connection. Returns the captions.
   */
  async function settle(maxMs: number): Promise<Caption[]> {
    let timer = 0;
    const late = new Promise<'late'>(r => { timer = window.setTimeout(() => r('late'), maxMs); });
    const work = flushing.current.then(() => order.current).then(() => 'done' as const);
    if (await Promise.race([work, late]) === 'late') {
      giveUp.current = true;
      abort.current.abort();
      await order.current;
      abort.current = new AbortController();
      giveUp.current = false;
    }
    clearTimeout(timer);
    keepPartial();
    return finish(words.current);
  }
  function releaseWakeLock() {
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = undefined;
  }
  async function stop() {
    if (status.current !== 'listening' && status.current !== 'starting') return;
    if (status.current === 'listening') recorded.current += Date.now() - runStart.current;
    change('stopping');
    setElapsed(recorded.current);
    recorder.current?.stop(); // hands out the last partial clip
    recorder.current = undefined;
    const stream = live.current;
    if (route.current === 'connecting') {
      // Stopped before Live answered: close it, and send the audio so far as clips, so nothing is lost.
      void stream?.stop(0);
      fallBackToClips('stopped before Live connected');
    } else if (stream && route.current === 'live') {
      live.current = undefined;
      draining.current = stream;
      // The last words get up to 1.5 s to come back; the screen doesn't wait for them.
      setPending(n => n + 1);
      flushing.current = stream.stop(1500)
        .then(delivered => { if (!delivered) uploadUnheard(); }, () => uploadUnheard())
        .finally(() => {
          if (draining.current === stream) { keepPartial(); draining.current = undefined; }
          held.current = [];
          if (mounted.current) setPending(n => n - 1);
        });
    }
    early.current = [];
    releaseWakeLock();
    level.current = 0;
    // Captions still uploading keep arriving in the background; the screen doesn't wait for them.
    change('paused');
  }

  /** Must be called directly from a tap. */
  async function start(consent: boolean) {
    if (!consent || (status.current !== 'ready' && status.current !== 'paused')) return;
    setError('');
    change('starting');
    // A resume: whatever the last stream was still finishing stays as it is; its late words are ignored.
    keepPartial();
    draining.current = undefined;
    held.current = [];
    heardTo.current = recorded.current;
    const stream: LiveTranscriber = new LiveTranscriber({
      onMessage: m => handle(m),
      onFail: () => { if (live.current === stream) fallBackToClips('the live connection kept dropping'); },
      onBreak: () => { if (live.current === stream) keepPartial(); },
    });
    const handle = liveMessages(stream);
    live.current = stream;
    setRoute('connecting');
    const rec = new Recorder({
      onClip,
      onFrame: frame => { if (live.current === stream) stream.push(frame); },
      onLevel: value => { level.current = value; },
      onInterrupted: () => {
        if (status.current !== 'listening') return;
        // iOS cuts the microphone when the page is hidden; say so rather than blame a call.
        setError(document.visibilityState === 'hidden'
          ? 'Captions stopped because Clarity left the screen. Tap the record button to resume.'
          : 'The microphone was interrupted, for example by a call or another app.');
        void stop();
      },
    }, recorded.current);
    recorder.current = rec;
    // The token and socket connect while the microphone starts; frames wait in the stream's buffer.
    void stream.start().then(
      () => { if (live.current === stream && route.current === 'connecting') { setRoute('live'); early.current = []; } },
      (e: unknown) => { if (live.current === stream && route.current === 'connecting') fallBackToClips(e instanceof Error ? e.message : String(e)); });
    try {
      await rec.start();
      if (recorder.current !== rec) return; // stopped while asking for permission
      if (!startedAt.current) startedAt.current = Date.now();
      runStart.current = Date.now();
      change('listening');
      wakeLock.current = await navigator.wakeLock?.request('screen').catch(() => undefined);
    } catch (cause) {
      recorder.current = undefined;
      void live.current?.stop(0);
      live.current = undefined;
      if (!mounted.current) return;
      setError(cause instanceof MicError ? cause.message : 'The microphone could not start. Try again.');
      change(startedAt.current ? 'paused' : 'ready');
    }
  }

  useEffect(() => {
    mounted.current = true;
    abort.current = new AbortController();
    // Desktop browsers keep the microphone running in a background tab, so a hidden page keeps
    // recording; iOS cuts the mic itself, which the recorder reports through onInterrupted.
    const onPageHide = () => {
      if (status.current === 'listening') setError('Captions stopped because Clarity left the screen. Tap the record button to resume.');
      void stop();
    };
    // The browser drops the screen wake lock while the page is hidden; take it again on return.
    const onVisible = async () => {
      if (document.visibilityState !== 'visible' || status.current !== 'listening') return;
      const lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
      if (status.current !== 'listening') { void lock?.release().catch(() => {}); return; }
      void wakeLock.current?.release().catch(() => {});
      wakeLock.current = lock;
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onPageHide);
      recorder.current?.stop();
      void live.current?.stop(0);
      abort.current.abort();
      releaseWakeLock();
    };
  }, []);
  useEffect(() => {
    if (phase !== 'listening') return;
    const id = setInterval(() => setElapsed(recorded.current + Date.now() - runStart.current), 1000);
    return () => clearInterval(id);
  }, [phase]);

  /** Where in the recording we are right now, in ms. */
  const position = () => recorded.current + (status.current === 'listening' ? Date.now() - runStart.current : 0);
  return { phase, via, error, transcript, captions: finish(transcript), pending, level, elapsed, startedAt, start, stop, position, settle };
}
