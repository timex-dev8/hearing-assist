import { useEffect, useMemo, useState } from 'react';
import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter';
import { Shell, Page } from './shell';
import { Button, Icon, Spinner } from '../components/ui';
import { Home } from './home';
import { Library } from './library';
import { Capture } from './capture';
import { SessionScreen } from './session';
import { Study } from './study';
import { GroupEditor, GroupScreen } from './groups';
import { CaptionSettings, Settings } from './settings';
import { store } from '../storage';
import { useNotes } from '../ai/use-notes';
import { makeCards } from '../ai/client';
import { cardsFrom, dueCards, review, topicsFrom, type Progress } from '../study/cards';
import { asMode } from '../notes/modes';
import type { Group, Session } from '../types';

export default function AppRoot() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [progress, setProgress] = useState<Progress>({});
  const [decks, setDecks] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [auto, setAuto] = useState('');
  const replace = (s: Session) => setSessions(prev => [s, ...prev.filter(x => x.id !== s.id)].sort((a, b) => b.startedAt - a.startedAt));
  const { jobs, generate } = useNotes(store, replace);

  async function load() {
    setStatus('loading');
    try {
      const [list, saved, chosen, kept] = await Promise.all([store.list(), store.loadProgress(), store.loadDecks().catch(() => []),
        store.loadGroups().catch(() => [] as Group[])]);
      setDecks(chosen);
      setGroups(kept);
      setSessions(list.map(s => ({ ...s, mode: asMode(s.mode) })));
      setProgress(saved);
      setStatus('ready');
      // Asked on every open, not only after a save: browsers often say no at first and yes once the app is used more.
      if (list.length) void store.keep();
    } catch { setStatus('error'); }
  }
  useEffect(() => { void load(); }, []);
  const [location] = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [location]);

  // Cards are made only from the sessions chosen in Study, never in the background.
  const cards = useMemo(() => cardsFrom(sessions, decks), [sessions, decks]);
  const topics = useMemo(() => topicsFrom(sessions), [sessions]);
  /** Makes cards for the picked sessions that have none, one at a time, keeping each as it arrives, then saves the choice. */
  async function chooseDecks(ids: string[]) {
    for (const { id } of topics.filter(t => ids.includes(t.id) && !t.count)) {
      const made = await makeCards(sessions.find(s => s.id === id)!);
      const now = (await store.list()).find(s => s.id === id); // it may have been edited or deleted meanwhile
      if (now?.allowAI) await persist({ ...now, cards: made });
    }
    setDecks(ids);
    void store.saveDecks(ids).catch(() => {});
  }
  function saveGroups(next: Group[]) {
    setGroups(next);
    void store.saveGroups(next).catch(() => {});
  }
  const dueList = dueCards(cards, progress);
  const due = dueList.length;
  const dueFrom = new Set(dueList.map(c => c.sessionId)).size;

  async function persist(session: Session) {
    await store.save(session);
    void store.keep();
    replace(session);
  }
  async function remove(id: string) {
    await store.remove(id);
    setSessions(prev => prev.filter(s => s.id !== id));
    navigate('/app/notes', { replace: true });
  }
  function grade(id: string, gotIt: boolean) {
    setProgress(prev => {
      const next = review(prev, id, gotIt);
      void store.saveProgress(next).catch(() => {});
      return next;
    });
  }

  if (status !== 'ready') return <Shell due={0}>
    <Page title={status === 'loading' ? 'Opening' : 'Notes unavailable'}>
      {status === 'loading' ? <p className="working" role="status"><Spinner />Opening your notes…</p>
        : <div className="empty">
          <Icon name="alert" size={40} />
          <p className="empty-title">This browser blocked saving</p>
          <p className="empty-detail">Private Browsing can do this. Open Clarity in a normal window to keep sessions.</p>
          <Button onClick={() => void load()}>Try again</Button>
        </div>}
    </Page>
  </Shell>;

  return <Shell due={due}>
    <Switch>
      <Route path="/app"><Home sessions={sessions} due={due} dueFrom={dueFrom} cards={cards.length} topics={topics.length} /></Route>
      <Route path="/app/notes"><Library sessions={sessions} jobs={jobs} groups={groups} /></Route>
      <Route path="/app/group/new"><GroupEditor sessions={sessions} onCancel={() => navigate('/app/notes')}
        onSave={(name, ids) => {
          const group: Group = { id: crypto.randomUUID(), name, sessionIds: ids, createdAt: Date.now() };
          saveGroups([group, ...groups]);
          navigate('/app/group/' + group.id, { replace: true });
        }} /></Route>
      <Route path="/app/group/:id/edit">{({ id }) => {
        const group = groups.find(g => g.id === id);
        if (!group) return <Redirect to="/app/notes" replace />;
        return <GroupEditor key={id} group={group} sessions={sessions} onCancel={() => navigate('/app/group/' + id)}
          onSave={(name, ids) => { saveGroups(groups.map(g => g.id === id ? { ...g, name, sessionIds: ids } : g)); navigate('/app/group/' + id, { replace: true }); }} />;
      }}</Route>
      <Route path="/app/group/:id">{({ id }) => {
        const group = groups.find(g => g.id === id);
        if (!group) return <Redirect to="/app/notes" replace />;
        return <GroupScreen key={id} group={group} sessions={sessions}
          onDelete={() => { saveGroups(groups.filter(g => g.id !== id)); navigate('/app/notes', { replace: true }); }} />;
      }}</Route>
      <Route path="/app/new"><Capture initialMode={asMode(new URLSearchParams(search).get('mode') ?? 'Lecture')}
        onExit={() => navigate('/app', { replace: true })}
        onSave={async s => {
          await persist(s);
          setAuto(s.allowAI ? s.id : '');
          navigate('/app/session/' + s.id, { replace: true });
          if (s.allowAI) void generate(s);
        }} /></Route>
      <Route path="/app/session/:id">{({ id }) => {
        const session = sessions.find(s => s.id === id);
        if (!session) return <Page title="Session not found" back={{ href: '/app/notes', label: 'Notes' }}>
          <div className="empty"><Icon name="notes" size={40} /><p className="empty-title">It isn’t saved in this browser</p>
            <Button href="/app/notes" kind="secondary">Go to Notes</Button></div>
        </Page>;
        return <SessionScreen key={session.id} session={session} auto={auto === session.id} job={jobs[session.id]}
          generate={generate} onUpdate={persist} onDelete={() => remove(session.id)} />;
      }}</Route>
      <Route path="/app/study"><Study cards={cards} topics={topics} chosen={decks} onChoose={chooseDecks} progress={progress} onGrade={grade} /></Route>
      <Route path="/app/settings"><Settings onRestored={load} /></Route>
      <Route path="/app/settings/captions"><CaptionSettings /></Route>
      <Route><Redirect to="/app" replace /></Route>
    </Switch>
  </Shell>;
}
