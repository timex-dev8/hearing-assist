import type { Session } from '../types';

/**
 * The database saves in several steps, and a tab that is closing can be shut down between them. Each edit is first
 * written here in one step (localStorage is synchronous) and removed once the database confirms it. An edit still here
 * when sessions are next read never made it, and is applied then. Every edit has its own entry, so tabs can't
 * overwrite each other's.
 */
const PREFIX = 'ha-edit:';
let count = 0;
const drop = (key: string) => { try { localStorage.removeItem(key); } catch { /* storage off */ } };

/** Returns a function to call once the database has the edit. */
export function noteEdit(id: string, change: Partial<Session>): () => void {
  // Sorts by time, then by order within this tab.
  const key = PREFIX + Date.now() + ':' + String(count++).padStart(8, '0') + ':' + Math.random().toString(36).slice(2);
  try { localStorage.setItem(key, JSON.stringify({ id, change })); } catch { /* storage off or full: the database save still goes ahead */ }
  return () => drop(key);
}

/** Oldest first. `waiting` turns false once the tab that made the edit has saved it itself. */
export function unsavedEdits(): { id: string; change: Partial<Session>; waiting: () => boolean; done: () => void }[] {
  try {
    return Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).sort().flatMap(key => {
      try {
        const { id, change } = JSON.parse(localStorage.getItem(key)!);
        return [{ id, change, waiting: () => localStorage.getItem(key) !== null, done: () => drop(key) }];
      } catch { drop(key); return []; }
    });
  } catch { return []; }
}
