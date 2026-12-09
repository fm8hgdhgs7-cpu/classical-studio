import { createPortal } from 'react-dom';
import { Icon } from '@/ui/Icons';
import { cx } from '@/ui/controls';
import { useUi } from '@/store/ui';

export function Toasts() {
  const { toasts, dismiss } = useUi();
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+12px)] z-[90] flex flex-col items-center gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role="status" className="glass-strong anim-toast pointer-events-auto flex max-w-[min(560px,92vw)] items-center gap-3 rounded-full py-2 pr-2 pl-4 text-[14.5px] font-medium">
          <Icon name={t.kind === 'error' ? 'warning' : t.kind === 'success' ? 'check' : 'info'} size={18} className={cx(t.kind === 'error' ? 'text-danger' : t.kind === 'success' ? 'text-success' : 'text-accent')} />
          <span className="min-w-0 flex-1">{t.text}</span>
          {t.action && <button type="button" onClick={() => { t.action!.run(); dismiss(t.id); }} className="press rounded-full bg-accent-soft px-3 py-1.5 text-[13.5px] font-semibold text-accent">{t.action.label}</button>}
          <button type="button" onClick={() => dismiss(t.id)} aria-label="×" className="press flex h-7 w-7 items-center justify-center rounded-full text-fg2"><Icon name="close" size={13} /></button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
