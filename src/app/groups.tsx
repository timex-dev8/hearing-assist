import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Page } from './shell';
import { ActionSheet, Banner, Button, formatDate, GlassIcon, Icon, type SheetAction } from '../components/ui';
import { modeInfo } from '../notes/modes';
import { docToHtml, docToText, notesToDoc } from '../notes/doc';
import { copyRich, downloadDocx } from '../notes/export';
import { MISSED } from '../capture/use-capture';
import type { DocNode, Group, Session } from '../types';

/** The group's sessions, oldest first: the order they happened in. */
export const groupSessions = (group: Group, sessions: Session[]) =>
  sessions.filter(s => group.sessionIds.includes(s.id)).sort((a, b) => a.startedAt - b.startedAt);

/** One document with every session's notes, each under its own title and date. */
export function combineDocs(list: Session[]): DocNode {
  const content: DocNode[] = [];
  list.forEach((s, i) => {
    if (i > 0) content.push({ type: 'horizontalRule' });
    content.push({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: s.title }] });
    content.push({ type: 'paragraph', content: [{ type: 'text', text: s.mode + ' · ' + formatDate(s.startedAt), marks: [{ type: 'italic' }] }] });
    const doc = s.doc && docToText(s.doc).trim() ? s.doc : s.notes ? notesToDoc(s.notes, s.captions) : null;
    if (doc) {
      // Each session's own headings sit one level under its title.
      const shift = (n: DocNode): DocNode => ({ ...n, ...(n.type === 'heading' ? { attrs: { ...n.attrs, level: Math.min(4, (n.attrs?.level ?? 2) + 1) } } : {}),
        ...(n.content ? { content: n.content.map(shift) } : {}) });
      content.push(...(doc.content ?? []).map(shift));
    } else {
      const said = s.captions.filter(c => c.text !== MISSED).map(c => c.text).join(' ').trim();
      content.push({ type: 'paragraph', content: [{ type: 'text', text: said ? 'No notes yet. Transcript: ' + said : 'No notes or transcript yet.', marks: [{ type: 'italic' }] }] });
    }
  });
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Notes: the list of groups, above the sessions. */
export function GroupList({ groups, sessions }: { groups: Group[]; sessions: Session[] }) {
  if (!groups.length) return null;
  return <section className="day groups" aria-label="Groups">
    <h2 className="day-title">Groups</h2>
    <ul className="session-list">{groups.map(g => {
      const count = groupSessions(g, sessions).length;
      return <li key={g.id}><Link href={'/app/group/' + g.id} className="session-row group-row" data-navigates>
        <span className="session-icon group-icon" aria-hidden="true"><Icon name="notes" size={22} /></span>
        <span className="session-main">
          <span className="session-title">{g.name}</span>
          <span className="session-meta">{count} {count === 1 ? 'session' : 'sessions'} · Combined notes</span>
        </span>
        <Icon name="chevron" size={16} />
      </Link></li>;
    })}</ul>
  </section>;
}

/** Make a group, or change one: a name and the sessions in it. */
export function GroupEditor({ group, sessions, onSave, onCancel }: {
  group?: Group; sessions: Session[]; onSave: (name: string, ids: string[]) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const [picked, setPicked] = useState(() => new Set(group?.sessionIds ?? []));
  const nameId = useId();
  const toggle = (id: string) => setPicked(p => { const next = new Set(p); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const ready = name.trim() && picked.size;
  return <Page title={group ? 'Edit group' : 'New group'} className="study group-editor" back={{ href: group ? '/app/group/' + group.id : '/app/notes', label: group ? group.name : 'Notes' }}
    sub={<p>Name the group and choose its sessions. Their notes read as one document.</p>}>
    <form className="group-form" onSubmit={e => { e.preventDefault(); if (ready) onSave(name.trim(), sessions.filter(s => picked.has(s.id)).map(s => s.id)); }}>
      <div className="field-group">
        <label className="field-label" htmlFor={nameId}>Group name</label>
        <input id={nameId} className="field" value={name} onChange={e => setName(e.target.value)} placeholder="Biology 101" autoComplete="off" maxLength={80} />
      </div>
      <fieldset className="topics">
        <legend className="field-label">Sessions · {picked.size} chosen</legend>
        <div className="card list">
          {sessions.map(s => <label key={s.id} className="list-row pressable topic-row">
            <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
            <GlassIcon name={modeInfo[s.mode].icon} size={24} />
            <span className="row-text"><span className="row-title">{s.title}</span><span className="row-detail">{s.mode} · {formatDate(s.startedAt)}</span></span>
            {s.doc || s.notes ? <span className="tag blue">Notes</span> : null}
          </label>)}
        </div>
      </fieldset>
      <div className="topics-bar">
        <Button kind="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" icon="check" disabled={!ready}>{!name.trim() ? 'Name the group' : !picked.size ? 'Choose a session' : group ? 'Save group' : 'Create group'}</Button>
      </div>
    </form>
  </Page>;
}

/** All the group's notes together, oldest session first, ready to read, copy, download or print. */
export function GroupScreen({ group, sessions, onDelete }: { group: Group; sessions: Session[]; onDelete: () => void }) {
  const list = groupSessions(group, sessions);
  const doc = combineDocs(list);
  const [sheet, setSheet] = useState<'' | 'export' | 'more' | 'delete'>('');
  const [, navigate] = useLocation();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 3000); return () => clearTimeout(t); }, [notice]);
  async function attempt(work: () => Promise<unknown>, done: string, failed: string) {
    setSheet(''); setError('');
    try { await work(); setNotice(done); } catch (e) { if ((e as Error)?.name !== 'AbortError') setError(failed); }
  }
  async function print() {
    setSheet('');
    await new Promise(r => setTimeout(r, 60));
    window.print();
  }
  const exportActions: SheetAction[] = [
    { label: 'Copy for Google Docs', detail: 'Paste keeps headings, lists and bold', icon: 'copy',
      onSelect: () => void attempt(() => copyRich(doc, group.name), 'Notes copied. Paste into Google Docs.', 'Couldn’t copy from this browser.') },
    { label: 'Download Word file (.docx)', detail: 'Opens in Word, Pages and Google Docs', icon: 'docx',
      onSelect: () => void attempt(() => downloadDocx(doc, group.name), 'Word file downloaded.', 'Couldn’t make the Word file. Try again.') },
    { label: 'Print or save as PDF', icon: 'print', onSelect: () => void print() },
  ];
  return <Page title={group.name} className="group-page" back={{ href: '/app/notes', label: 'Notes' }}
    eyebrow={<p>{list.length} {list.length === 1 ? 'session' : 'sessions'} · Combined notes</p>}
    actions={<>
      <Button kind="secondary" size="sm" icon="export" onClick={() => setSheet('export')} disabled={!list.length}>Export</Button>
      <Button kind="secondary" size="sm" icon="more" label="More actions" onClick={() => setSheet('more')} />
    </>}>
    {error && <Banner>{error}</Banner>}
    {list.length ? <>
      <nav className="group-contents" aria-label="Sessions in this group">
        {list.map((s, i) => <Link key={s.id} href={'/app/session/' + s.id} className="group-chip" data-navigates>
          <span className="tabular">{i + 1}</span>{s.title}</Link>)}
      </nav>
      <article className="doc-body group-doc" dangerouslySetInnerHTML={{ __html: docToHtml(doc) }} />
    </> : <div className="empty small">
      <p className="empty-title">No sessions in this group</p>
      <p className="empty-detail">The sessions it had were deleted. Add others to read them together.</p>
      <Button href={'/app/group/' + group.id + '/edit'} kind="secondary" size="sm">Choose sessions</Button>
    </div>}
    {!!notice && <p className="toast" aria-hidden="true"><Icon name="check" size={18} bold />{notice}</p>}
    <p className="visually-hidden" role="status">{notice}</p>
    <ActionSheet open={sheet === 'export'} onClose={() => setSheet('')} title="Export combined notes" actions={exportActions} />
    <ActionSheet open={sheet === 'more'} onClose={() => setSheet('')} title={group.name} actions={[
      { label: 'Edit group', detail: 'Rename it or change its sessions', icon: 'notes', onSelect: () => { setSheet(''); navigate('/app/group/' + group.id + '/edit'); } },
      { label: 'Delete group', icon: 'trash', destructive: true, onSelect: () => setSheet('delete') },
    ]} />
    <ActionSheet open={sheet === 'delete'} onClose={() => setSheet('')} title="Delete this group?"
      message="The sessions and their notes stay in Notes. Only the group goes."
      actions={[{ label: 'Delete group', icon: 'trash', destructive: true, onSelect: () => { setSheet(''); onDelete(); } }]} />
  </Page>;
}
