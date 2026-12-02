import { del, entries, get, set, update } from 'idb-keyval';
import { steadyStore } from './database';
import { noteEdit, unsavedEdits } from './journal';
import { defaults, legacySize, type Preferences } from '../settings/caption-style';
import type { Store } from './store';
import type { Group, Session } from '../types';

/** Sessions, preferences and study progress in this browser's IndexedDB. */
export function localStore(): Store {
  const sessions = steadyStore('hearing-assist', 'sessions');
  const preferences = steadyStore('hearing-assist-preferences', 'preferences');
  const study = steadyStore('hearing-assist-study', 'progress');
  return {
    async list() {
      for (const { id, change, waiting, done } of unsavedEdits()) {
        if (await get(id, sessions)) await update<Session>(id, current => waiting() ? { ...current!, ...change } : current!, sessions);
        done();
      }
      const rows = await entries<string, Session>(sessions);
      return rows.map(([, s]) => s).sort((a, b) => b.startedAt - a.startedAt);
    },
    async save(session, change) {
      const done = change && noteEdit(session.id, change);
      let saved = session;
      await update<Session>(session.id, current => saved = current && change ? { ...current, ...change } : session, sessions);
      done?.();
      return saved;
    },
    remove: id => del(id, sessions),
    async attachNotes(id, notes, doc, { replaceDoc = false } = {}) {
      if (!(await get<Session>(id, sessions))?.allowAI) return undefined;
      let next: Session | undefined;
      // Read and written in one step, so an edit saved at the same moment isn't lost.
      await update<Session>(id, current => next = { ...current!, notes, ...(replaceDoc || !current!.doc || !current!.docEditedAt ? { doc, docEditedAt: undefined } : {}) }, sessions);
      return next;
    },
    saveDraft: session => set('draft:' + session.id, session, study),
    listDrafts: async () => (await entries<string, Session>(study)).filter(([key]) => key.startsWith('draft:')).map(([, s]) => s),
    dropDraft: id => del('draft:' + id, study),
    async loadPreferences(): Promise<Preferences> {
      const saved = await get<Partial<Preferences>>('prefs', preferences);
      if (saved) return { ...defaults, ...saved };
      const size = await get<number>('size', preferences); // the first version saved one caption size
      return size === undefined ? defaults : { ...defaults, preset: 'custom', size: legacySize(size) };
    },
    savePreferences: prefs => set('prefs', prefs, preferences),
    loadProgress: async () => (await get('progress', study)) ?? {},
    saveProgress: progress => set('progress', progress, study),
    loadDecks: async () => (await get<string[]>('decks', study)) ?? [],
    saveDecks: ids => set('decks', ids, study),
    loadGroups: async () => (await get<Group[]>('groups', study)) ?? [],
    saveGroups: groups => set('groups', groups, study),
    async keep() {
      try { return await navigator.storage.persisted() || await navigator.storage.persist(); } catch { return false; }
    },
  };
}
