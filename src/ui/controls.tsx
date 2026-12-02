import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'plain' | 'danger'; size?: 'sm' | 'md' | 'lg' };

export function Button({ variant = 'secondary', size = 'md', className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        'press inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none',
        size === 'sm' && 'h-8 px-3.5 text-[13px]',
        size === 'md' && 'h-10 px-5 text-[15px]',
        size === 'lg' && 'h-12 px-6 text-[17px]',
        variant === 'primary' && 'bg-accent text-white shadow-[0_4px_14px_rgb(var(--accent-rgb)/.35)]',
        variant === 'secondary' && 'bg-fill text-fg',
        variant === 'plain' && 'text-accent',
        variant === 'danger' && 'bg-danger text-white',
        className,
      )}
    />
  );
}

type IconBtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; label: string; size?: number };

/** 44 pt minimum touch target, per Apple HIG. */
export function IconButton({ active, label, size = 44, className, children, ...p }: IconBtnProps) {
  return (
    <button
      aria-label={label}
      title={label}
      {...p}
      style={{ width: size, height: size, ...p.style }}
      className={cx(
        'press inline-flex shrink-0 items-center justify-center rounded-full disabled:opacity-30 disabled:pointer-events-none',
        active ? 'bg-accent text-white' : 'text-fg hover:bg-fill active:bg-fill2',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      role="switch" aria-checked={checked} aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-success' : 'bg-fill2')}
    >
      <span className={cx('absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15),0_1px_1px_rgba(0,0,0,.16)] transition-transform duration-200', checked && 'translate-x-[20px]')} />
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className={cx('relative grid rounded-[10px] bg-fill p-[2px]', className)} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      <span
        className="absolute top-[2px] bottom-[2px] rounded-[8px] bg-elev shadow-[0_3px_8px_rgba(0,0,0,.12),0_0_0_.5px_rgba(0,0,0,.04)] transition-transform duration-250 ease-out"
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${idx * 100}%)`, left: 2 }}
      />
      {options.map((o) => (
        <button key={String(o.value)} onClick={() => onChange(o.value)} className={cx('relative z-10 h-8 px-3 text-[13px] font-medium transition-colors', o.value === value ? 'text-fg' : 'text-fg2')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Labeled slider with live value; `onCommit` fires once at the end of a gesture (for undo). */
export function Slider({ label, value, min, max, step = 0.01, onChange, onStart, format, defaultValue }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void;
  onStart?: () => void; format?: (v: number) => string; defaultValue?: number;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-0.5 flex items-baseline justify-between text-[13px]">
        <span className="text-fg2">{label}</span>
        <button
          className="tabular text-fg font-medium"
          onDoubleClick={() => { if (defaultValue != null) { onStart?.(); onChange(defaultValue); } }}
          title="Doppio tap per ripristinare"
        >{format ? format(value) : value.toFixed(2)}</button>
      </div>
      <input
        type="range" className="slider" min={min} max={max} step={step} value={value}
        style={{ ['--fill-pct' as string]: `${pct}%` }}
        onPointerDown={() => onStart?.()}
        onKeyDown={() => onStart?.()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function Sheet({ open, onClose, title, children, footer, width = 520 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="anim-fade absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
      <div className="glass-strong anim-sheet relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-[28px]" style={{ maxWidth: width }} role="dialog" aria-modal>
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} aria-label="Chiudi" className="press flex h-8 w-8 items-center justify-center rounded-full bg-fill text-fg2">
            <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M2 2l8 8M10 2 2 10" /></svg>
          </button>
        </div>
        <div className="scroll-y px-6 pb-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 pb-6">{footer}</div>}
      </div>
    </div>
  );
}

export interface MenuItem { label: string; icon?: ReactNode; onSelect: () => void; destructive?: boolean; disabled?: boolean }

/** iPadOS-style context menu anchored to its trigger. */
export function Menu({ trigger, items, align = 'right' }: { trigger: (open: () => void) => ReactNode; items: MenuItem[]; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <div className={cx('glass-strong anim-pop absolute z-40 mt-2 min-w-[220px] overflow-hidden rounded-[14px] py-1', align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left')}>
          {items.map((it, i) => (
            <button
              key={i} disabled={it.disabled}
              onClick={() => { setOpen(false); it.onSelect(); }}
              className={cx('flex w-full items-center justify-between gap-6 px-4 py-2.5 text-left text-[15px] hover:bg-fill active:bg-fill2 disabled:opacity-40', it.destructive ? 'text-danger' : 'text-fg', i > 0 && 'hairline-t')}
            >
              {it.label}<span className="opacity-80">{it.icon}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex min-h-[44px] items-center justify-between gap-4 py-1.5">
      <div>
        <div className="text-[15px]">{label}</div>
        {hint && <div className="text-[12px] text-fg3">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Group({ title, children, footer }: { title?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="mb-7">
      {title && <h3 className="mb-1.5 px-4 text-[13px] font-medium tracking-wide text-fg2 uppercase">{title}</h3>}
      <div className="glass rounded-[18px] px-4 [&>*+*]:hairline-t">{children}</div>
      {footer && <p className="mt-1.5 px-4 text-[12px] text-fg3">{footer}</p>}
    </section>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-fill">
      <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </div>
  );
}
