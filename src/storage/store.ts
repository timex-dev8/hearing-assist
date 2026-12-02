import type { DocNode, Group, Notes, Session } from '../types';
import type { Preferences } from '../settings/caption-style';
import type { Progress } from '../study/cards';

/**
 * Everything the app saves goes through this interface. Today it is the browser (local.ts);
 * a Supabase implementation can replace it later without touching the screens.
 */
export interface Store {
  list(): Promise<Session[]>;
  /** With `change`, only those fields are written over the saved copy, so a tab left open can't undo newer work from
   *  another tab. Returns the session as saved. */
  save(session: Session, change?: Partial<Session>): Promise<Session>;
  remove(id: string): Promise<void>;
  /** Attach finished notes to a session that still exists and still allows AI. The doc is set only if the
   *  student hasn't edited theirs, unless replaceDoc. Returns the updated session, or undefined. */
  attachNotes(id: string, notes: Notes, doc: DocNode, options?: { replaceDoc?: boolean }): Promise<Session | undefined>;
  /** A recording still in progress, kept until it is saved or discarded. */
  saveDraft(session: Session): Promise<void>;
  listDrafts(): Promise<Session[]>;
  dropDraft(id: string): Promise<void>;
  loadPreferences(): Promise<Preferences>;
  savePreferences(prefs: Preferences): Promise<void>;
  loadProgress(): Promise<Progress>;
  saveProgress(progress: Progress): Promise<void>;
  /** The sessions the student chose to study. Cards are made only from these. */
  loadDecks(): Promise<string[]>;
  saveDecks(ids: string[]): Promise<void>;
  /** Groups of sessions the student made in Notes. */
  loadGroups(): Promise<Group[]>;
  saveGroups(groups: Group[]): Promise<void>;
  /** Ask the browser not to clear sessions on its own. False means it may still do so. */
  keep(): Promise<boolean>;
}
