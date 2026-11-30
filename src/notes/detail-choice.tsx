import { useId } from 'react';
import { Choice } from '../components/ui';
import { usePreferences } from '../settings/use-preferences';
import { detailHints, detailNames, details } from '../../shared/modes';

/** Low, Medium or High: how much of the transcript AI notes keep. One setting, shown in Settings and before a session. */
export function DetailChoice() {
  const { prefs, update } = usePreferences();
  const id = useId();
  return <div className="list-row stack detail-choice">
    <span className="row-title" id={id}>Note detail</span>
    <Choice variant="segmented" labelledBy={id} values={details} selected={prefs.noteDetail} names={detailNames}
      onChange={noteDetail => update({ noteDetail })} />
    <p className="meta" aria-live="polite">{detailHints[prefs.noteDetail]}</p>
  </div>;
}
