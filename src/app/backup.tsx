import { useEffect, useRef, useState } from 'react';
import { Banner, Button, GlassIcon } from '../components/ui';
import { downloadBackup } from '../notes/export';
import { store } from '../storage';
import { makeBackup, restoreBackup } from '../storage/backup';

// Restoring reloads the app's data, which remounts this screen, so the result is kept outside it.
let restored = '';

/** Says whether the browser may clear saved notes, and saves or restores a copy as a file. */
export function BackupSection({ onRestored }: { onRestored: () => Promise<void> }) {
  const [safe, setSafe] = useState<boolean | null>(null);
  const [notice, setNotice] = useState(restored);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { restored = ''; void store.keep().then(setSafe); }, []);

  async function run(work: () => Promise<void>, failed: string) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); } catch (e) { setError(e instanceof Error && e.message.startsWith('That isn’t') ? e.message : failed); }
    finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const { text, count } = await makeBackup(store);
    if (!count) return setNotice('There are no sessions to back up yet.');
    downloadBackup(text);
    setNotice(`Backup downloaded with ${count} ${count === 1 ? 'session' : 'sessions'}.`);
  }, 'Couldn’t make the backup. Try again.');
  const restore = (chosen: File) => run(async () => {
    const count = await restoreBackup(store, await chosen.text());
    restored = count ? `${count} ${count === 1 ? 'session' : 'sessions'} restored.` : 'Every session in that backup is already here.';
    await onRestored();
  }, 'Couldn’t restore that backup. Try again.');

  return <div className="backup">
    {safe !== null && <div className="card settings-note"><GlassIcon name="note" size={32} />
      <p>{safe ? 'This browser has agreed not to clear your notes on its own. Clearing website data yourself still deletes them.'
        : 'This browser may clear your notes on its own. Add Clarity to your Home Screen or install it, and download a backup.'}</p></div>}
    <div className="backup-actions">
      <Button kind="secondary" icon="export" disabled={busy} onClick={() => void save()}>Download backup</Button>
      <Button kind="secondary" icon="undo" disabled={busy} onClick={() => file.current?.click()}>Restore backup</Button>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Backup file"
        onChange={e => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) void restore(chosen); }} />
    </div>
    <p className="meta" role="status">{notice}</p>
    {!!error && <Banner>{error}</Banner>}
  </div>;
}
