import type { UseStore } from 'idb-keyval';

/**
 * One IndexedDB store for idb-keyval, sturdier than its own createStore:
 * - a dropped connection (Safari does this to pages left open) is opened again and the work is tried once more;
 * - writes are on disk before they count as saved, so a crash or power cut doesn't undo them.
 */
export function steadyStore(dbName: string, storeName: string): UseStore {
  let opening: Promise<IDBDatabase> | undefined;
  const open = () => opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => { opening = undefined; reject(request.error); };
    request.onsuccess = () => {
      request.result.onclose = () => { opening = undefined; };
      resolve(request.result);
    };
  });
  return async (mode, work) => {
    const run = async () => work((await open()).transaction(storeName, mode, { durability: 'strict' }).objectStore(storeName));
    try { return await run(); }
    catch {
      const old = opening;
      opening = undefined;
      void old?.then(db => db.close(), () => {});
      return run();
    }
  };
}
