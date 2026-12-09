import { Icon } from '@/ui/Icons';
import { useT } from '@/i18n';
import { clock } from '@/lib/format';
import { useUi } from '@/store/ui';
import { usePractice } from './practiceStore';
import * as T from './timer';

/** Study timer inside the reader when a score was opened from a running practice session. */
export function PracticeReaderPill() {
  const t = useT();
  const run = usePractice((s) => s.run);
  usePractice((s) => s.tick);
  if (!run) return null;
  const now = Date.now();
  const rec = run.recovery;
  return (
    <button type="button" onClick={() => { useUi.getState().closeReader(); useUi.getState().go('practice'); }}
      className="press flex h-9 items-center gap-2 rounded-full bg-accent px-3.5 text-[13.5px] font-semibold text-white" aria-label={t('practice.backToSession')}>
      <Icon name={rec ? 'coffee' : 'timer'} size={16} />
      <span className="tabular">{rec ? clock(T.recoveryRemaining(rec, now)) : clock(T.studyMs(run, now))}</span>
      {run.studySince == null && !rec && <Icon name="pause" size={12} fill />}
    </button>
  );
}
