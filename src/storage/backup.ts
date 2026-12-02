import { isMode } from '../../shared/modes';
import type { Group, Session } from '../types';
import type { Store } from './store';

type Backup = { app: 'clarity'; version: 1; savedAt: number; sessions: Session[]; groups: Group[] };

export async function makeBackup(store: Store): Promise<{ text: string; count: number }> {
  const [sessions, groups] = await Promise.all([store.list(), store.loadGroups()]);
  const backup: Backup = { app: 'clarity', version: 1, savedAt: Date.now(), sessions, groups };
  return { text: JSON.stringify(backup), count: sessions.length };
}

const isSession = (s: any): s is Session => !!s && typeof s.id === 'string' && typeof s.title === 'string' && Number.isFinite(s.startedAt)
  && Number.isFinite(s.durationMs) && Array.isArray(s.captions) && s.captions.every((c: any) => typeof c?.text === 'string' && Number.isFinite(c.at));
const isGroup = (g: any): g is Group => !!g && typeof g.id === 'string' && typeof g.name === 'string'
  && Array.isArray(g.sessionIds) && g.sessionIds.every((id: unknown) => typeof id === 'string');

/** Adds back what is missing. Sessions and groups already here are never overwritten by an older copy. */
export async function restoreBackup(store: Store, text: string): Promise<number> {
  let data: any;
  try { data = JSON.parse(text); } catch { data = null; }
  if (data?.app !== 'clarity' || !Array.isArray(data.sessions) || !data.sessions.every(isSession)) throw new Error('That isn’t a Clarity backup file.');
  const have = new Set((await store.list()).map(s => s.id));
  const missing = (data.sessions as Session[]).filter(s => !have.has(s.id));
  for (const s of missing) await store.save({ ...s, mode: isMode(s.mode) ? s.mode : 'Lecture', allowAI: s.allowAI === true });
  const groups = await store.loadGroups();
  const added = (Array.isArray(data.groups) ? data.groups.filter(isGroup) : []).filter((g: Group) => !groups.some(x => x.id === g.id));
  if (added.length) await store.saveGroups([...groups, ...added]);
  return missing.length;
}
