import type { Store } from './store';

const name = (id: string) => 'clarity-recording-' + id;

/** Marks a recording as still running in this tab, so no other tab takes its draft. The browser lets go if the tab dies. */
export function holdDraft(id: string): () => void {
  let release = () => {};
  const held = new Promise<void>(r => { release = r; });
  void navigator.locks?.request(name(id), () => held).catch(() => {});
  return release;
}

/** Recordings that ended without Save or Discard (a crash, a closed tab, the Back button) become saved sessions. Returns how many. */
export async function recoverDrafts(store: Store): Promise<number> {
  let count = 0;
  await Promise.all((await store.listDrafts()).map(async ({ id }) => {
    const recover = async () => {
      const draft = (await store.listDrafts()).find(d => d.id === id); // another tab may have just done it
      if (!draft) return;
      if (!(await store.list()).some(s => s.id === id)) { await store.save(draft); count++; }
      await store.dropDraft(id);
    };
    // A reload can overlap the old page for a moment, so wait briefly. Still held after that: it is recording in another tab.
    if (!navigator.locks) return recover();
    await navigator.locks.request(name(id), { signal: AbortSignal.timeout(2000) }, recover)
      .catch(e => { if (!['AbortError', 'TimeoutError'].includes(e?.name)) throw e; });
  }));
  return count;
}
