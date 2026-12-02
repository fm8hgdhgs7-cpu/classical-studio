/** App-wide toasts, confirmation and text-prompt dialogs. */
import { useEffect, useState } from 'react';
import { useApp } from '@/store/appStore';
import { Button, Sheet, cx } from './controls';
import { IconCheck, IconWarn } from './Icons';

export function Toaster() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 pt-[max(12px,env(safe-area-inset-top))]">
      {toasts.map((t) => (
        <button key={t.id} onClick={() => dismiss(t.id)} className="glass-strong anim-toast pointer-events-auto flex max-w-[min(520px,92vw)] items-start gap-3 rounded-[20px] px-4 py-3 text-left">
          <span className={cx('mt-0.5', t.kind === 'error' ? 'text-danger' : t.kind === 'success' ? 'text-success' : 'text-accent')}>
            {t.kind === 'error' ? <IconWarn size={20} /> : <IconCheck size={20} />}
          </span>
          <span>
            <span className="block text-[15px] font-semibold">{t.title}</span>
            {t.message && <span className="block text-[13px] text-fg2">{t.message}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function ConfirmHost() {
  const req = useApp((s) => s.confirmReq);
  if (!req) return null;
  return (
    <Sheet open onClose={() => req.resolve(false)} title={req.title} width={420}
      footer={<>
        <Button onClick={() => req.resolve(false)}>Annulla</Button>
        <Button variant={req.destructive ? 'danger' : 'primary'} onClick={() => req.resolve(true)} autoFocus>{req.confirmLabel}</Button>
      </>}>
      <p className="text-[15px] text-fg2">{req.message}</p>
    </Sheet>
  );
}

export function PromptHost() {
  const req = useApp((s) => s.promptReq);
  const [v, setV] = useState('');
  useEffect(() => { if (req) setV(req.value); }, [req]);
  if (!req) return null;
  const ok = () => { if (v.trim()) req.resolve(v.trim()); };
  return (
    <Sheet open onClose={() => req.resolve(null)} title={req.title} width={420}
      footer={<>
        <Button onClick={() => req.resolve(null)}>Annulla</Button>
        <Button variant="primary" disabled={!v.trim()} onClick={ok}>{req.confirmLabel}</Button>
      </>}>
      {req.message && <p className="mb-3 text-[15px] text-fg2">{req.message}</p>}
      <input
        autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()}
        onFocus={(e) => e.target.select()}
        className="h-11 w-full rounded-[12px] bg-fill px-4 text-[17px] outline-none focus:ring-2 focus:ring-accent"
      />
    </Sheet>
  );
}
