import { useState } from 'react';
import { Link } from 'wouter';
import { Page } from './shell';
import { Button, Choice, GlassIcon, Icon } from '../components/ui';
import { modeClasses, modeIcons, modeInfo, modeShort, modes, type Mode } from '../notes/modes';
import { SessionRow, excerpt, lastMarked } from './session-row';
import { formatTime, shortWhen } from '../util/time';
import type { Session } from '../types';

const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many);

export function Home({ sessions, due, dueFrom, cards, topics = 0 }: { sessions: Session[]; due: number; dueFrom: number; cards: number; topics?: number }) {
  const [mode, setMode] = useState<Mode>(sessions[0]?.mode ?? 'Lecture');
  const latest = sessions[0];
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const marked = latest && lastMarked(latest);
  const quote = latest && (marked || excerpt(latest));
  return <Page title="Home" className="home" eyebrow={<p>{today}</p>}>
    <section className="home-start" aria-labelledby="start-h">
      <div className="block-head">
        <h2 id="start-h" className="block-title">Start a session</h2>
        <p className="meta">Pick what you’re listening to</p>
      </div>
      <Choice variant="cards" values={modes} selected={mode} onChange={setMode} label="Mode" icons={modeIcons} details={modeShort} classes={modeClasses} />
      <div className="home-go">
        <Button href={'/app/new?mode=' + mode} icon="mic">Start {mode.toLowerCase()}</Button>
        <p className="meta">Notes will pick out {modeInfo[mode].gets.toLowerCase()}.</p>
      </div>
    </section>

    {latest && <div className="home-cards">
      <Link href={'/app/session/' + latest.id} className="card home-card" data-navigates>
        <h2 className="home-card-label">Pick up where you left off</h2>
        <span className="home-card-meta"><GlassIcon name={modeInfo[latest.mode].icon} size={20} />{latest.mode} · {shortWhen(latest.startedAt)} · <span className="tabular">{formatTime(latest.durationMs)}</span></span>
        <span className="home-card-title">{latest.title}</span>
        {quote && <span className="home-card-quote">“{marked ? <mark>{marked}</mark> : quote}”</span>}
        <span className="home-card-go">{latest.doc || latest.notes ? 'Open notes' : 'Open transcript'}<Icon name="chevron" size={16} /></span>
      </Link>

      {cards > 0 ? <Link href="/app/study" className="card home-card" data-navigates>
        <h2 className="home-card-label">Review</h2>
        <span className="home-review">
          <GlassIcon name="cards" size={48} />
          <span className="home-review-text">
            <span className="home-review-count tabular">{due ? plural(due, 'card') : 'All caught up'}</span>
            <span className="home-card-sub">{due ? 'ready from ' + plural(dueFrom, 'session') : plural(cards, 'card') + ' in your deck'}</span>
          </span>
        </span>
        <span className="home-card-sub">{due ? 'Key terms and questions from your notes.' : 'Come back tomorrow for the next ones.'}</span>
        <span className="home-card-go">{due ? 'Start review' : 'See all cards'}<Icon name="chevron" size={16} /></span>
      </Link> : topics > 0 ? <Link href="/app/study" className="card home-card" data-navigates>
        <h2 className="home-card-label">Review</h2>
        <span className="home-review"><GlassIcon name="cards" size={48} /><span className="home-card-sub">Choose which sessions to turn into flashcards.</span></span>
        <span className="home-card-go">Choose topics<Icon name="chevron" size={16} /></span>
      </Link> : <div className="card home-card">
        <h2 className="home-card-label">Review</h2>
        <span className="home-review"><GlassIcon name="cards" size={48} /><span className="home-card-sub">Key terms and questions from your notes turn into cards here.</span></span>
      </div>}
    </div>}

    {sessions.length ? <section className="home-recent" aria-labelledby="recent-h">
      <div className="block-head"><h2 id="recent-h" className="block-title">Recent</h2>
        {sessions.length > 4 && <Link href="/app/notes" className="text-link" data-navigates>See all {sessions.length}</Link>}</div>
      <ul className="session-list">{sessions.slice(0, 4).map(s => <li key={s.id}><SessionRow session={s} compact /></li>)}</ul>
    </section> : <section className="home-recent" aria-labelledby="how-h">
      <h2 id="how-h" className="block-title">How it works</h2>
      <ol className="card steps">
        <li><GlassIcon name="graduation-cap" size={32} /><span><strong>Pick a mode and start.</strong> Check that everyone agrees to being transcribed.</span></li>
        <li><GlassIcon name="microphone" size={32} /><span><strong>Read along.</strong> Captions appear as people speak. Tap Mark when something matters.</span></li>
        <li><GlassIcon name="note" size={32} /><span><strong>Get your notes.</strong> A document you can edit, export to Google Docs or Word, and study from.</span></li>
      </ol>
      <p className="meta with-icon"><GlassIcon name="lock" size={20} />Everything is saved in this browser. No account needed.</p>
    </section>}
  </Page>;
}
