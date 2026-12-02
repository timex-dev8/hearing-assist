import 'fake-indexeddb/auto';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createStore, set } from 'idb-keyval';
import { localStore } from '../src/storage/local';
import { defaults } from '../src/settings/caption-style';
import { makeBackup, restoreBackup } from '../src/storage/backup';
import { recoverDrafts } from '../src/storage/drafts';
import { noteEdit } from '../src/storage/journal';
import type { Notes, Session } from '../src/types';

const store = localStore();
const session = (id: string, startedAt: number, extra: Partial<Session> = {}): Session =>
  ({ id, startedAt, title: id, mode: 'Lecture', durationMs: 0, captions: [], allowAI: false, ...extra });
const notes: Notes = { summary: 'Saved', sections: [] };
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'mine' }] }] };

test('a saved session reopens, updates by id, lists newest first, and can be deleted', async () => {
  await store.save(session('old', 1));
  await store.save(session('recent', 2));
  await store.save(session('old', 1, { title: 'Updated' }));
  assert.deepEqual((await store.list()).map(s => s.title), ['recent', 'Updated']);
  await store.remove('recent');
  await store.remove('old');
  assert.equal((await store.list()).length, 0);
});

test('notes only attach to a surviving session that still allows AI, and never overwrite an edited doc unless asked', async () => {
  await store.save(session('private', 3));
  assert.equal(await store.attachNotes('private', notes, doc), undefined);
  await store.save(session('chosen', 4, { allowAI: true }));
  const first = await store.attachNotes('chosen', notes, doc);
  assert.equal(first?.notes?.summary, 'Saved');
  assert.deepEqual(first?.doc, doc);
  await store.save({ ...first!, doc: { type: 'doc', content: [] }, docEditedAt: 5 });
  const kept = await store.attachNotes('chosen', { ...notes, summary: 'Again' }, doc);
  assert.equal(kept?.notes?.summary, 'Again');
  assert.deepEqual(kept?.doc, { type: 'doc', content: [] }, 'an edited doc is kept');
  const replaced = await store.attachNotes('chosen', notes, doc, { replaceDoc: true });
  assert.deepEqual(replaced?.doc, doc);
  await store.remove('chosen');
  assert.equal(await store.attachNotes('chosen', notes, doc), undefined, 'a deleted session is not recreated');
  await store.remove('private');
});

test('preferences save and reload with defaults for new fields, and migrate the first version’s size', async () => {
  await set('size', 34, createStore('hearing-assist-preferences', 'preferences'));
  const migrated = await store.loadPreferences();
  assert.equal(migrated.preset, 'custom');
  assert.equal(migrated.size, 3);
  await store.savePreferences({ ...defaults, preset: 'classic', flash: true });
  const prefs = await store.loadPreferences();
  assert.equal(prefs.preset, 'classic');
  assert.equal(prefs.announce, true);
  assert.equal(prefs.appearance, 'light');
});

test('study progress is kept', async () => {
  assert.deepEqual(await store.loadProgress(), {});
  await store.saveProgress({ x: { box: 1, due: 9 } });
  assert.deepEqual(await store.loadProgress(), { x: { box: 1, due: 9 } });
});

test('the topics chosen for Study are kept, and none are chosen at first', async () => {
  assert.deepEqual(await store.loadDecks(), []);
  await store.saveDecks(['a', 'b']);
  assert.deepEqual(await store.loadDecks(), ['a', 'b']);
});

test('a backup brings back cleared sessions and groups, and never overwrites what is already here', async () => {
  await store.save(session('lost', 1, { notes, doc }));
  await store.save(session('here', 2));
  const group = { id: 'g', name: 'Biology', sessionIds: ['lost', 'here'], createdAt: 1 };
  await store.saveGroups([group]);
  const { text, count } = await makeBackup(store);
  assert.equal(count, 2);
  await store.remove('lost');
  await store.saveGroups([]);
  await store.save(session('here', 2, { title: 'Renamed since' }));
  assert.equal(await restoreBackup(store, text), 1);
  const list = await store.list();
  assert.deepEqual(list.find(s => s.id === 'lost')?.doc, doc);
  assert.equal(list.find(s => s.id === 'here')?.title, 'Renamed since');
  assert.deepEqual(await store.loadGroups(), [group]);
  for (const bad of ['nope', '{}', '{"app":"clarity","sessions":[{"id":1}]}']) await assert.rejects(restoreBackup(store, bad), /isn’t a Clarity backup/);
  await store.remove('lost'); await store.remove('here');
});

test('a tab with an old copy saves only what it changed', async () => {
  const old = session('shared', 1);
  await store.save(old);
  await store.save({ ...old, doc }, { doc }); // another tab
  const saved = await store.save({ ...old, title: 'Renamed' }, { title: 'Renamed' });
  assert.deepEqual([saved.title, saved.doc], ['Renamed', doc]);
  await store.remove('shared');
});

test('a dropped database connection is opened again instead of failing every save', async () => {
  const opened: IDBDatabase[] = [];
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (...args) => { const r = open(...args); r.addEventListener('success', () => opened.push(r.result)); return r; };
  try {
    const fresh = localStore();
    await fresh.save(session('one', 1));
    opened[0].close(); // Safari does this without telling the page
    await fresh.save(session('two', 2));
    assert.deepEqual((await fresh.list()).map(s => s.id), ['two', 'one']);
    assert.equal(opened.length, 2);
    await fresh.remove('one'); await fresh.remove('two');
  } finally { indexedDB.open = open; }
});

test('a recording left without saving becomes a session, once, and never replaces a saved one', async () => {
  await store.saveDraft(session('crashed', 1));
  await store.save(session('kept', 2, { title: 'Edited' }));
  await store.saveDraft(session('kept', 2));
  assert.equal(await recoverDrafts(store), 1);
  assert.deepEqual((await store.list()).map(s => s.title), ['Edited', 'crashed']);
  assert.deepEqual(await store.listDrafts(), []);
  assert.equal(await recoverDrafts(store), 0);
  await store.remove('crashed'); await store.remove('kept');
});

test('edits a closing tab never got into the database are applied next time, in order, even after another tab saved', async () => {
  const kept = new Map<string, string>();
  const fake = new Proxy({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } },
    { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  try {
    const s = session('edited', 1);
    await store.save(s);
    noteEdit('edited', { title: 'First' }); noteEdit('edited', { title: 'Second', doc }); // the tab died here
    noteEdit('gone', { title: 'Deleted session' });
    await store.save({ ...s, mode: 'Meeting' }, { mode: 'Meeting' });
    const [after] = await store.list();
    assert.deepEqual([after.title, after.mode, after.doc], ['Second', 'Meeting', doc]);
    assert.equal(kept.size, 0);
    assert.equal((await store.list()).length, 1, 'a deleted session is not brought back');
    await store.remove('edited');
  } finally { if (real) Object.defineProperty(globalThis, 'localStorage', real); else delete (globalThis as any).localStorage; }
});
