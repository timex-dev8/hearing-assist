import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActionSheet, Banner, Button, Choice, formatTime, GlassIcon, Icon, RecordButton, spokenTime, Switch, Waveform } from '../components/ui';
import { Page, useImmersive } from './shell';
import { MISSED, useCapture } from '../capture/use-capture';
import { preloadLive } from '../capture/live';
import { cueFlags, flagged } from '../capture/cues';
import { usePreferences } from '../settings/use-preferences';
import { presetNames, type Preset } from '../settings/caption-style';
import { modeClasses, modeIcons, modeInfo, modes, type Mode } from '../notes/modes';
import type { Caption, Session } from '../types';
import { store } from '../storage';
import { holdDraft } from '../storage/drafts';
import { DetailChoice } from '../notes/detail-choice';

const quickStyles: Preset[] = ['default', 'large', 'contrast', 'classic'];
const MARK_SPAN = 12_000;

/** `onLeft`: the screen closed without Save or Discard (say, the Back button); what was captured is in a draft. */
export function Capture({ initialMode, onExit, onSave, onLeft }: {
  initialMode: Mode; onExit: () => void; onSave: (session: Session) => Promise<void>; onLeft: () => void;
}) {
  const cap = useCapture();
  const { prefs, update } = usePreferences();
  const [consent, setConsent] = useState(false);
  const [allowAI, setAllowAI] = useState(true);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [styling, setStyling] = useState(false);
  const [follow, setFollow] = useState(true);
  const [flash, setFlash] = useState(false);
  const [marks, setMarks] = useState<number[]>([]);
  const [said, setSaid] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const userStopped = useRef(false);
  const capturing = cap.startedAt.current !== 0 || cap.phase === 'listening';
  const stopped = cap.phase === 'paused';
  const busy = cap.phase === 'starting' || cap.phase === 'stopping';
  const live = cap.phase === 'listening';
  const captions = cap.captions;
  const spoken = captions.filter(c => c.text !== MISSED);
  // "This will be on the test": found in each finished line as it arrives. Notes are written once, after Save.
  const flags = useMemo(() => cueFlags(cap.transcript.final), [cap.transcript.final]);
  const flagCount = useRef(0);
  useEffect(() => {
    if (flags.length > flagCount.current) setSaid('Flagged as important: the speaker said this matters.');
    flagCount.current = flags.length;
  }, [flags.length]);
  useImmersive(capturing);

  // Follow the newest words, including the line still being spoken as it grows. An instant jump:
  // smooth scrolling lags behind live text and its in-between scroll events would switch following off.
  // Like synced lyrics, the lines then glide up into place instead of jumping: see glideLines.
  const partial = cap.transcript.partial?.text;
  const lines = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ i: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = list.current, box = lines.current;
    if (!el || !box) return;
    if (follow) el.scrollTo({ top: el.scrollHeight });
    // Where a line sits on screen, leaving out any glide still running.
    const at = (node: HTMLElement) => node.getBoundingClientRect().top - new DOMMatrixReadOnly(getComputedStyle(box).transform).m42;
    const prev = anchor.current;
    const node = prev && box.querySelector<HTMLElement>(`[data-i="${prev.i}"]`);
    if (follow && node) glideLines(box, prev.top - at(node));
    const last = box.querySelector<HTMLElement>(`[data-i="${captions.length - 1}"]`);
    anchor.current = last ? { i: captions.length - 1, top: at(last) } : null;
  }, [captions.length, partial, cap.pending, follow]);
  useEffect(() => {
    if (!capturing || saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [capturing, saving]);
  // The microphone stopping without the student asking is the one thing they must never miss.
  useEffect(() => {
    if (cap.phase !== 'paused') return;
    let timer = 0;
    if (!userStopped.current && cap.error && prefs.flash) { setFlash(true); timer = window.setTimeout(() => setFlash(false), 900); }
    userStopped.current = false;
    return () => clearTimeout(timer);
  }, [cap.phase]);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 2200); return () => clearTimeout(t); }, [said]);

  const build = (final: Caption[], durationMs: number): Session => {
    const date = cap.startedAt.current;
    return { id: String(date), startedAt: date, durationMs, mode, allowAI, captions: final, marks, flags: [...new Set(flags)].sort((a, b) => a - b),
      title: title.trim() || mode + ' · ' + new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
  };
  // Until it is saved or discarded, the recording is also kept in the browser's database every few seconds,
  // so a crash, a closed tab or the Back button doesn't lose the class.
  const finished = useRef(false);
  const written = useRef('');
  const keepDraft = useRef(async () => {});
  keepDraft.current = async () => {
    if (finished.current || !spoken.length) return;
    const state = captions.length + '|' + marks.length + '|' + captions.at(-1)?.text;
    if (state === written.current) return;
    written.current = state;
    try { await store.saveDraft(build(captions, cap.position())); } catch { written.current = ''; }
  };
  const left = useRef(onLeft);
  left.current = onLeft;
  useEffect(() => {
    if (!capturing) return;
    const release = holdDraft(String(cap.startedAt.current));
    const write = () => void keepDraft.current();
    const timer = setInterval(write, 2000);
    document.addEventListener('visibilitychange', write);
    window.addEventListener('pagehide', write);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', write);
      window.removeEventListener('pagehide', write);
      void keepDraft.current().then(() => { release(); if (!finished.current) left.current(); });
    };
  }, [capturing]);
  /** Saved or discarded: the draft isn't needed. One left behind by a failure here is dropped on the next open if the session was saved. */
  function endDraft() {
    finished.current = true;
    return store.dropDraft(String(cap.startedAt.current)).catch(() => {});
  }

  function stop() { userStopped.current = true; void cap.stop(); }
  function leave() {
    if (lock.current) return;
    if (!capturing) { onExit(); return; }
    if (live) stop();
    setLeaving(true);
  }
  function mark() {
    const at = cap.position();
    setMarks(m => [...m, at]);
    setSaid('Moment marked at ' + spokenTime(at) + '. Your notes will cover it.');
  }
  async function save() {
    if (!stopped || !(spoken.length || cap.pending) || lock.current) return;
    lock.current = true; setSaving(true); setSaveError('');
    try {
      // Captions still on their way get up to 5 s; then saving goes ahead with what arrived.
      const final = await cap.settle(5000);
      if (!final.some(c => c.text !== MISSED)) { setSaveError('No speech was captured, so there’s nothing to save.'); lock.current = false; setSaving(false); return; }
      finished.current = true; // before onSave, which closes this screen
      await onSave(build(final, cap.elapsed));
      await endDraft();
    } catch {
      finished.current = false;
      setSaveError('Couldn’t save in this browser. Your captions are still here. Try again.');
      lock.current = false; setSaving(false);
    }
  }

  if (!capturing) return <Page title="New session" className="setup" back={{ href: '/app', label: 'Home' }}>
    <form className="setup-grid" onSubmit={e => { e.preventDefault(); if (consent && !busy) void cap.start(consent); }}>
      <div className="setup-main">
        <div className="field-group">
          <label className="field-label" htmlFor="session-title">Session title</label>
          <input id="session-title" className="field" placeholder="Optional, like Cell Biology" maxLength={120} value={title}
            onChange={e => setTitle(e.target.value)} enterKeyHint="done" autoComplete="off" />
        </div>
        <fieldset className="field-group plain">
          <legend className="field-label" id="mode-h">What are you listening to?</legend>
          <Choice variant="cards" labelledBy="mode-h" values={modes} selected={mode} onChange={setMode} icons={modeIcons} classes={modeClasses}
            details={Object.fromEntries(modes.map(m => [m, modeInfo[m].when]))} extras={Object.fromEntries(modes.map(m => [m, modeInfo[m].gets]))} />
        </fieldset>
      </div>
      <section className="setup-panel" aria-labelledby="consent-h">
        <h2 className="block-title" id="consent-h">Before you start</h2>
        <div className="setup-switches">
          <Switch checked={consent} onChange={on => { setConsent(on); if (on) preloadLive(); }} title="Everyone agrees to transcription"
            detail="Check with the speaker and the room first." />
          <Switch checked={allowAI} onChange={setAllowAI} title="Write notes with AI after saving" detail={modeInfo[mode].gets + ', from the transcript.'} />
          {allowAI && <DetailChoice />}
        </div>
        {!!cap.error && <Banner>{cap.error}</Banner>}
        <div className="setup-bar">
          <Button type="submit" size="lg" icon="mic" disabled={!consent || busy}>{busy ? 'Connecting…' : 'Start live captions'}</Button>
          {consent ? <p className="field-hint">Captions start the moment you tap. Tap Mark whenever something matters.</p>
            : <p className="field-hint" aria-hidden="true">Turn on “Everyone agrees” to start.</p>}
        </div>
        <p className="setup-privacy"><GlassIcon name="lock" size={20} />Audio goes to Google Gemini to make captions and isn’t kept. Transcripts stay in this browser.</p>
      </section>
    </form>
  </Page>;

  const marked = (at: number) => marks.some(m => at <= m + 1500 && at >= m - MARK_SPAN);
  const status = cap.phase === 'starting' ? 'Connecting…' : live ? 'Listening' : cap.phase === 'stopping' ? 'Finishing…' : 'Microphone off';
  const fixedColors = prefs.preset === 'contrast' || prefs.preset === 'classic' || (prefs.preset === 'custom' && prefs.colors !== 'auto');
  return <div className={'live ' + modeInfo[mode].css + (flash ? ' flash' : '') + (fixedColors ? ' fixed-colors' : '')} role="region" aria-label="Live captions screen">
    <header className="live-head">
      <span className={'status ' + cap.phase}>
        <span className="dot" aria-hidden="true" /><span role="status">{status}</span>
        {live && cap.via !== 'connecting' && <span className="via" title={cap.via === 'live' ? 'Words stream as they are spoken' : 'Live captions are unavailable; captions arrive every few seconds'}>
          {cap.via === 'live' ? 'Live' : 'Backup'}</span>}
        <span className="elapsed tabular" aria-hidden="true">{formatTime(cap.elapsed)}</span>
        <span className="visually-hidden" role="timer">Elapsed {spokenTime(cap.elapsed)}</span>
      </span>
      <h1 className="live-title"><span>{title.trim() || 'Untitled session'}</span><span className="live-mode">{mode}</span></h1>
      <Button kind="secondary" size="sm" onClick={leave}>Done</Button>
    </header>
    {prefs.announce && <p className="visually-hidden" aria-live="polite">{cap.transcript.final.filter(c => c.text !== MISSED).at(-1)?.text}</p>}
    <p className="visually-hidden" aria-live="assertive">{said}</p>
    <div className="transcript-live" ref={list} tabIndex={0} role="log" aria-label="Live captions"
      onScroll={e => { const el = e.currentTarget; const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 48; if (atEnd !== follow) setFollow(atEnd); }}>
      <div className="live-clip"><div className="live-lines" ref={lines}>
      {!captions.length && !cap.pending && <p className="live-hint">{stopped ? 'No speech was captured.' : 'Captions appear as people speak.'}</p>}
      {captions.map((line, i) => line.text === MISSED
        ? <p key={i} data-i={i} className="missed"><Icon name="alert" size={18} />Missed audio</p>
        : <p key={i} data-i={i} className={'caption' + (i === captions.length - 1 ? ' newest settle' : i < captions.length - 2 ? ' settled' : ' recent') + (marked(line.at) ? ' marked' : '') + (flagged(line.at, flags) ? ' flagged' : '')}>
          {i < cap.transcript.final.length && flags.includes(line.at) && <span className="cue-chip">Important</span>}
          {marked(line.at) && <span className="cap-mark"><Icon name="mark" size={18} fill /><span className="visually-hidden">Marked: </span></span>}
          {prefs.timestamps && <span className="cap-time tabular">{formatTime(line.at)}</span>}{i === captions.length - 1 ? <Words text={line.text} /> : line.text}</p>)}
      {cap.pending > 0 && <p className="caption typing" aria-hidden="true"><i /><i /><i /></p>}
      </div></div>
    </div>
    {!follow && <button type="button" className="jump" onClick={() => setFollow(true)}><Icon name="down" size={18} bold />Jump to live</button>}
    <footer className="live-dock">
      {!!(saveError || (cap.error && stopped)) && <Banner>{saveError || cap.error}</Banner>}
      {said.startsWith('Moment marked') && <p className="toast" aria-hidden="true"><Icon name="mark" size={18} fill />Marked</p>}
      <Waveform level={cap.level} active={live} />
      <div className="live-controls">
        <button type="button" className="round-btn" onClick={() => setStyling(true)} aria-label="Caption style"><Icon name="textformat" size={24} /><span aria-hidden="true">Style</span></button>
        <RecordButton state={stopped ? 'record' : 'stop'} disabled={busy || saving}
          label={stopped ? 'Resume captions' : 'Stop microphone'} onClick={() => stopped ? void cap.start(consent) : stop()} />
        {stopped
          ? <Button size="lg" className="save" disabled={!(spoken.length || cap.pending) || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</Button>
          : <button type="button" className="round-btn" disabled={!live} onClick={mark} aria-label={'Mark this moment' + (marks.length ? ', ' + marks.length + ' marked' : '')}>
            <Icon name="mark" size={24} fill={marks.length > 0} /><span aria-hidden="true">Mark{marks.length ? ' ' + marks.length : ''}</span></button>}
      </div>
    </footer>
    <ActionSheet open={styling} onClose={() => setStyling(false)} title="Caption style"
      actions={quickStyles.map(p => ({ label: presetNames[p] + (prefs.preset === p ? ' (current)' : ''), onSelect: () => { update({ preset: p }); setStyling(false); } }))} />
    <ActionSheet open={leaving} onClose={() => setLeaving(false)}
      title={spoken.length || cap.pending ? 'Save this session before leaving?' : 'Leave without saving?'}
      actions={[
        ...(spoken.length || cap.pending ? [{ label: saving ? 'Saving…' : 'Save session', disabled: saving,
          detail: cap.pending ? 'Finishing ' + cap.pending + (cap.pending === 1 ? ' caption…' : ' captions…') : undefined,
          onSelect: () => { setLeaving(false); void save(); } }] : []),
        { label: 'Discard captions', destructive: true, onSelect: () => { setLeaving(false); void endDraft(); onExit(); } },
      ]} />
  </div>;
}

/**
 * The captions moved up by `shift` px (a new line arrived, or the newest one wrapped). Draw them where they were and
 * glide them into place, transform only. A glide already running is picked up from where it is, so fast speech
 * reads as one continuous drift rather than a series of restarts. Reduce Motion keeps the instant move.
 */
const GLIDE = { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }; // var(--ease)
function glideLines(box: HTMLElement, shift: number) {
  if (Math.abs(shift) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let from = shift;
  for (const running of box.getAnimations()) {
    from += new DOMMatrixReadOnly(getComputedStyle(box).transform).m42;
    running.cancel();
  }
  // Never glide farther than the screen: a long pause then a burst of text just appears.
  from = Math.max(-window.innerHeight, Math.min(window.innerHeight, from));
  box.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], GLIDE);
}

/**
 * The newest line, word by word, like lyrics: each word fades from grey to full brightness when it arrives, and once
 * a sentence is finished it steps back to grey too, so only the sentence being spoken is bright.
 * A word keeps its key while it stays the same, so only new or revised words animate.
 */
function Words({ text }: { text: string }) {
  // Everything before the last finished sentence is 'past': it dims, and only the sentence being spoken stays bright.
  const ends = [...text.matchAll(/[.!?…]["”’)\]]*\s+(?=\S)/g)];
  const current = ends.length ? ends.at(-1)!.index! + ends.at(-1)![0].length : 0;
  let at = 0;
  return <>{text.split(/(\s+)/).map((part, i) => {
    const start = at;
    at += part.length;
    return /^\s*$/.test(part) ? part : <span key={i + ':' + part} className={start < current ? 'w past' : 'w'}>{part}</span>;
  })}</>;
}
