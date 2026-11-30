import { Link } from 'wouter';
import { GlassIcon, Icon } from '../components/ui';
import { modeInfo } from '../notes/modes';
import { MISSED } from '../capture/use-capture';
import { formatTime, shortWhen, spokenTime } from '../util/time';
import type { Session } from '../types';

/** A caption counts as marked when a Mark tap landed while it was being said or just after (people tap late). */
export const isMarked = (session: Session, at: number) => (session.marks ?? []).some(m => at <= m + 1500 && at >= m - 12_000);
/** The last caption someone marked: the line they cared about most recently. */
export const lastMarked = (s: Session) => [...s.captions].reverse().find(c => c.text !== MISSED && isMarked(s, c.at))?.text;

/** The last thing said is the best reminder of what a session was about. */
export const excerpt = (s: Session) => s.notes?.summary || [...s.captions].reverse().find(c => c.text !== MISSED)?.text || '';

/** `compact` (Home): title and meta only. The length always sits on the right. */
export function SessionRow({ session, writing, compact }: { session: Session; writing?: boolean; compact?: boolean }) {
  const info = modeInfo[session.mode];
  const quote = excerpt(session);
  return <Link href={'/app/session/' + session.id} className={'session-row ' + info.css + (compact ? ' compact' : '')} data-navigates>
    <span className="session-icon"><GlassIcon name={info.icon} size={32} /></span>
    <span className="session-main">
      <span className="session-title">{session.title}</span>
      <span className="session-meta">
        <span aria-hidden="true">
          {[session.mode, shortWhen(session.startedAt), session.marks?.length ? session.marks.length + ' marked' : ''].filter(Boolean)
            .map((part, i) => <span key={i} className="meta-part">{i > 0 && ' · '}{part}</span>)}
          <span className="meta-part session-len-inline"> · {formatTime(session.durationMs)}</span>
        </span>
        <span className="visually-hidden">{session.mode}, {shortWhen(session.startedAt)}, {spokenTime(session.durationMs)}</span>
        {writing ? <span className="tag blue">Writing notes…</span> : session.doc ? <span className="tag blue">Notes</span> : null}
      </span>
      {quote && !compact && <span className="session-quote">{quote}</span>}
    </span>
    <span className="session-len tabular" aria-hidden="true">{formatTime(session.durationMs)}</span>
    <Icon name="chevron" size={16} />
  </Link>;
}
