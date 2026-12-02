import { useState } from 'react';
import { Link } from 'wouter';
import { Page } from './shell';
import { Banner, Button, Choice, GlassIcon, Icon, Spinner } from '../components/ui';
import { dueCards, type Card, type Progress, type Topic } from '../study/cards';
import { modeInfo } from '../notes/modes';
import { formatTime } from '../util/time';

type Which = 'Due' | 'All';

/**
 * Study starts with a choice: which sessions to make cards from. Nothing is made until the student picks; the choice
 * is kept, and Topics changes it.
 */
export function Study({ cards, topics, chosen, onChoose, progress, onGrade }: {
  cards: Card[]; topics: Topic[]; chosen: string[]; onChoose: (ids: string[]) => Promise<void>;
  progress: Progress; onGrade: (id: string, gotIt: boolean) => void;
}) {
  const [picking, setPicking] = useState(false);
  if (!topics.length) return <Page title="Study">
    <div className="empty">
      <GlassIcon name="cards" size={56} />
      <p className="empty-title">Cards come from your sessions</p>
      <p className="empty-detail">Record a class or meeting, then choose it here to turn it into flashcards.</p>
      <Button href="/app/notes" kind="secondary">Go to Notes</Button>
    </div>
  </Page>;
  if (picking || !cards.length) return <TopicPicker topics={topics} chosen={chosen}
    onCancel={cards.length ? () => setPicking(false) : undefined}
    onDone={async ids => { await onChoose(ids); setPicking(false); }} />;
  return <Deck cards={cards} progress={progress} onGrade={onGrade} onTopics={() => setPicking(true)} />;
}

function TopicPicker({ topics, chosen, onDone, onCancel }: {
  topics: Topic[]; chosen: string[]; onDone: (ids: string[]) => Promise<void>; onCancel?: () => void;
}) {
  const [picked, setPicked] = useState(() => new Set(chosen.filter(id => topics.some(t => t.id === id && !t.off))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = topics.filter(t => !t.off);
  const chosenNow = open.filter(t => picked.has(t.id));
  const count = chosenNow.reduce((n, t) => n + t.count, 0);
  const toMake = chosenNow.some(t => !t.count);
  async function done() {
    setBusy(true); setError('');
    try { await onDone(chosenNow.map(t => t.id)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Couldn’t make the cards. Try again.'); }
    finally { setBusy(false); }
  }
  const toggle = (id: string) => setPicked(p => { const next = new Set(p); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const all = !!open.length && chosenNow.length === open.length;
  return <Page title="Study" className="study" sub={<p>Choose the sessions to make flashcards from.</p>}
    actions={<Button kind="quiet" size="sm" disabled={busy || !open.length} onClick={() => setPicked(all ? new Set() : new Set(open.map(t => t.id)))}>{all ? 'Clear all' : 'Select all'}</Button>}>
    {!!error && <Banner>{error}</Banner>}
    <fieldset className="topics" disabled={busy}>
      <legend className="visually-hidden">Sessions to study</legend>
      <div className="card list">
        {topics.map(t => <label key={t.id} className="list-row pressable topic-row">
          <input type="checkbox" checked={picked.has(t.id)} disabled={t.off} onChange={() => toggle(t.id)} />
          <GlassIcon name={modeInfo[t.mode].icon} size={24} />
          <span className="row-text"><span className="row-title">{t.title}</span><span className="row-detail">{t.off ? <>AI is off. <Link href={'/app/session/' + t.id} className="text-link" data-navigates>Open the session</Link> to allow it.</> : t.mode}</span></span>
          <span className="meta tabular">{t.count ? t.count + (t.count === 1 ? ' card' : ' cards') : t.off ? '' : 'Not made yet'}</span>
        </label>)}
      </div>
    </fieldset>
    {busy && toMake && <p className="working" role="status"><Spinner />Making your cards. This can take a minute…</p>}
    {toMake && !busy && <p className="field-hint">Cards that aren’t made yet are written by Google Gemini from the transcript.</p>}
    <div className="topics-bar">
      {onCancel && <Button kind="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>}
      <Button icon="study" disabled={!chosenNow.length || busy} onClick={() => void done()}>
        {busy && toMake ? 'Making cards…' : toMake ? 'Create cards' : chosenNow.length ? `Study ${count} ${count === 1 ? 'card' : 'cards'}` : 'Choose a session'}</Button>
    </div>
  </Page>;
}

function Deck({ cards, progress, onGrade, onTopics }: { cards: Card[]; progress: Progress; onGrade: (id: string, gotIt: boolean) => void; onTopics: () => void }) {
  const pick = (d: Which) => (d === 'Due' ? dueCards(cards, progress) : cards).map(c => c.id);
  const [deck, setDeck] = useState<Which>('Due');
  // The round is fixed when it starts: "Got it" removes the card, "Again" moves it to the end.
  const [queue, setQueue] = useState<string[]>(() => pick('Due'));
  const [total, setTotal] = useState(queue.length);
  const [cleared, setCleared] = useState(0);
  const [shown, setShown] = useState(false);
  const card = cards.find(c => c.id === queue[0]);
  const due = dueCards(cards, progress).length;

  function start(next: Which) {
    const q = pick(next);
    setDeck(next); setQueue(q); setTotal(q.length); setCleared(0); setShown(false);
  }
  function grade(gotIt: boolean) {
    if (!card) return;
    onGrade(card.id, gotIt);
    setQueue(q => gotIt ? q.slice(1) : [...q.slice(1), q[0]]);
    if (gotIt) setCleared(n => n + 1);
    setShown(false);
  }

  return <Page title="Study" className="study" eyebrow={<p>{cards.length} {cards.length === 1 ? 'card' : 'cards'} · {due} due now</p>}
    actions={<div className="study-actions"><Choice label="Which cards" variant="segmented" values={['Due', 'All'] as Which[]} selected={deck} onChange={start}
      names={{ Due: 'Due now', All: 'All cards' }} /><Button kind="secondary" size="sm" onClick={onTopics}>Topics</Button></div>}>
    {card ? <StudyCard key={card.id + ':' + queue.length} card={card} shown={shown} onShow={() => setShown(true)}
      position={cleared + 1} total={total} onGrade={grade} />
      : <div className="empty">
        <Icon name="check" size={40} bold />
        <p className="empty-title">{deck === 'Due' ? 'All caught up' : 'Round finished'}</p>
        <p className="empty-detail">Cards you get right come back tomorrow, then in a few days, then a week, so they stick.</p>
        <Button kind="secondary" onClick={() => start('All')}>Study all cards</Button>
      </div>}
  </Page>;
}

function StudyCard({ card, shown, onShow, onGrade, position, total }: {
  card: Card; shown: boolean; onShow: () => void; onGrade: (gotIt: boolean) => void; position: number; total: number;
}) {
  const done = Math.min(position - 1, total);
  return <section className={'flashcard ' + modeInfo[card.mode].css} aria-labelledby="card-front">
    <div className="card-progress">
      <p className="meta card-pos"><span>Card {Math.min(position, total)} of {total}</span><span>{card.kind === 'term' ? 'Key term' : 'Question'}</span></p>
      <div className="bar" role="progressbar" aria-label="Cards reviewed" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <i style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
    </div>
    <div className="flashcard-face">
      <Link href={'/app/session/' + card.sessionId} className="card-source" aria-label={'From ' + card.sessionTitle} data-navigates>
        <GlassIcon name={modeInfo[card.mode].icon} size={20} />{card.sessionTitle}</Link>
      <h2 id="card-front" className="card-front">{card.front}</h2>
      {shown ? <div className="card-back settle" aria-live="polite">
        <p className="card-answer">{card.back}</p>
        {card.quote.trim() && <blockquote className="quote-chip"><span><span className="visually-hidden">From the transcript: </span>“{card.quote}”</span>
          {card.at != null && <Link href={'/app/session/' + card.sessionId + '?at=' + card.at} className="chip-time tabular" data-navigates>
            <span className="visually-hidden">Open the transcript at </span>{formatTime(card.at)}</Link>}</blockquote>}
      </div> : null}
    </div>
    <div className="card-actions">
      {shown ? <>
        <Button kind="secondary" size="lg" onClick={() => onGrade(false)}>Again</Button>
        <Button size="lg" icon="check" onClick={() => onGrade(true)}>Got it</Button>
      </> : <Button size="lg" onClick={onShow}>{card.kind === 'term' ? 'Show definition' : 'Show answer'}</Button>}
    </div>
    <p className="meta card-why">Cards you get right come back tomorrow, then in a few days, then a week, so they stick.</p>
  </section>;
}
