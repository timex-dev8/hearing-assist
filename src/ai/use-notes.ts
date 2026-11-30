import { useRef, useState } from 'react';
import type { Session } from '../types';
import type { Store } from '../storage/store';
import { notesToDoc } from '../notes/doc';
import { makeNotes } from './client';
import { usePreferences } from '../settings/use-preferences';

/** `waitUntil`: the free AI tier is busy and the notes will be asked for again at this time. */
export type NoteJob = { busy: boolean; error?: string; waitUntil?: number };
/** Notes keep generating while the student moves around the app. */
export function useNotes(store: Store, onSaved: (session: Session) => void) {
  const active = useRef(new Set<string>());
  const [jobs, setJobs] = useState<Record<string, NoteJob>>({});
  const { prefs } = usePreferences();
  async function generate(session: Session, replaceDoc = false) {
    if (active.current.has(session.id)) return;
    active.current.add(session.id);
    const update = (job: NoteJob) => setJobs(previous => ({ ...previous, [session.id]: job }));
    update({ busy: true });
    // Fetch the editor while the AI writes, so it's ready when the notes arrive.
    void import('../components/doc-editor').catch(() => {});
    try {
      const notes = await makeNotes(session, { detail: prefs.noteDetail, onWait: seconds => update({ busy: true, waitUntil: Date.now() + seconds * 1000 }) });
      const saved = await store.attachNotes(session.id, notes, notesToDoc(notes, session.captions), { replaceDoc });
      if (saved) onSaved(saved);
      update({ busy: false });
    } catch (e) {
      update({ busy: false, error: e instanceof Error ? e.message : 'Couldn’t save the notes. Try again.' });
    } finally { active.current.delete(session.id); }
  }
  return { jobs, generate };
}
