import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icons';
import { useT } from '@/i18n';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'plain' | 'danger' | 'tinted'; size?: 'sm' | 'md' | 'lg' };

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...p }: BtnProps) {
  return (
    <button
      type={type}
      {...p}
      className={cx(
        'press inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' && 'h-8 px-3.5 text-[13px]',
        size === 'md' && 'h-11 px-5 text-[15px]',
        size === 'lg' && 'h-14 px-8 text-[17px]',
        variant === 'primary' && 'bg-accent text-white shadow-[0_6px_18px_rgb(var(--accent-rgb)/.3)]',
        variant === 'secondary' && 'bg-fill text-fg',
        variant === 'tinted' && 'bg-accent-soft text-accent',
        variant === 'plain' && 'text-accent',
        variant === 'danger' && 'bg-danger text-white',
        className,
      )}
    />
  );
}

type IconBtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; label: string; size?: number };

/** 44 pt minimum touch target (Apple HIG). */
export function IconButton({ active, label, size = 44, className, children, type = 'button', ...p }: IconBtnProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      {...p}
      style={{ width: size, height: size, ...p.style }}
      className={cx(
        'press inline-flex shrink-0 items-center justify-center rounded-full disabled:pointer-events-none disabled:opacity-30',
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
      type="button" role="switch" aria-checked={checked} aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-accent' : 'bg-fill2')}
    >
      <span className={cx('absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15),0_1px_1px_rgba(0,0,0,.16)] transition-transform duration-200', checked && 'translate-x-[20px]')} />
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; className?: string }) {
  const idx = options.findIndex((o) => o.value === value);
  return (
    <div role="radiogroup" className={cx('relative grid rounded-[11px] bg-fill p-[2px]', className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {idx >= 0 && (
        <span
          className="absolute top-[2px] bottom-[2px] rounded-[9px] bg-elev shadow-[0_3px_8px_rgba(0,0,0,.1),0_0_0_.5px_rgba(0,0,0,.04)] transition-transform duration-200 ease-out"
          style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${idx * 100}%)`, left: 2 }}
        />
      )}
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={o.value === value} title={o.title} key={String(o.value)} onClick={() => onChange(o.value)} className={cx('relative z-10 flex h-8 min-w-0 items-center whitespace-nowrap justify-center gap-1.5 px-2 text-[13px] font-medium transition-colors', o.value === value ? 'text-fg' : 'text-fg2')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ value, min, max, step = 1, onChange, label, className }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; className?: string }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range" aria-label={label} className={cx('slider', className)} min={min} max={max} step={step} value={value}
      style={{ ['--fill-pct' as string]: `${pct}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function Sheet({ open, onClose, title, children, footer, width = 520 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" data-modal>
      <div className="anim-fade absolute inset-0 bg-black/25" onClick={onClose} />
      <div className="glass-strong anim-sheet relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-[26px]" style={{ maxWidth: width }} role="dialog" aria-modal aria-label={typeof title === 'string' ? title : undefined}>
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
          <h2 className="min-w-0 truncate text-[19px] font-semibold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fill text-fg2">
            <Icon name="close" size={14} strokeWidth={2.2} />
          </button>
        </div>
        <div className="scroll-y px-6 pb-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-6 pb-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export interface MenuItem { label: string; icon?: ReactNode; onSelect: () => void; destructive?: boolean; disabled?: boolean; hidden?: boolean }

/** iPadOS-style context menu anchored to its trigger (rendered in a portal, kept on screen). */
export function Menu({ trigger, items, align = 'right' }: { trigger: (toggle: () => void) => ReactNode; items: MenuItem[]; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const r = anchor.current!.getBoundingClientRect();
    const w = 240;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, align === 'right' ? r.right - w : r.left));
    const shown = items.filter((i) => !i.hidden).length;
    const h = shown * 46 + 8;
    const top = r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6;
    setPos({ top, left });
    const close = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('keydown', esc); };
  }, [open, align, items]);
  return (
    <div ref={anchor} className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      {trigger(() => setOpen((o) => !o))}
      {open && pos && createPortal(
        <div ref={menu} role="menu" className="glass-strong anim-pop fixed z-[70] w-[240px] overflow-hidden rounded-[14px] py-1" style={pos}>
          {items.filter((i) => !i.hidden).map((it, i) => (
            <button
              type="button" role="menuitem" key={i} disabled={it.disabled}
              onClick={(e) => { e.stopPropagation(); setOpen(false); it.onSelect(); }}
              className={cx('flex h-[46px] w-full items-center justify-between gap-4 px-4 text-left text-[15px] hover:bg-fill active:bg-fill2 disabled:opacity-40', it.destructive ? 'text-danger' : 'text-fg', i > 0 && 'hairline-t')}
            >
              <span className="truncate">{it.label}</span><span className="shrink-0 opacity-80">{it.icon}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

export function Row({ label, children, hint, onClick }: { label: ReactNode; children?: ReactNode; hint?: ReactNode; onClick?: () => void }) {
  const C = onClick ? 'button' : 'div';
  return (
    <C type={onClick ? 'button' : undefined} onClick={onClick} className={cx('flex min-h-[48px] w-full items-center justify-between gap-4 py-2 text-left', onClick && 'press')}>
      <div className="min-w-0">
        <div className="text-[15px]">{label}</div>
        {hint && <div className="text-[12.5px] text-fg2">{hint}</div>}
      </div>
      {children != null && <div className="shrink-0">{children}</div>}
    </C>
  );
}

export function Group({ title, children, footer }: { title?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="mb-7">
      {title && <h3 className="mb-1.5 px-4 text-[12.5px] font-semibold tracking-wide text-fg2 uppercase">{title}</h3>}
      <div className="card rounded-[16px] px-4 [&>*+*]:hairline-t">{children}</div>
      {footer && <div className="mt-1.5 px-4 text-[12.5px] text-fg2">{footer}</div>}
    </section>
  );
}

export function TextInput({ value, onChange, placeholder, autoFocus, onEnter, label, className }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; onEnter?: () => void; label?: string; className?: string }) {
  return (
    <input
      aria-label={label ?? placeholder}
      className={cx('h-11 w-full rounded-[12px] bg-fill px-3.5 text-[16px] outline-none placeholder:text-fg3 focus:ring-2 focus:ring-accent/40', className)}
      value={value} placeholder={placeholder} autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); }}
    />
  );
}

/** Rename / name prompt. */
export function PromptSheet({ open, title, initial, placeholder, confirm, onClose, onSubmit }: { open: boolean; title: string; initial: string; placeholder?: string; confirm: string; onClose: () => void; onSubmit: (v: string) => void }) {
  const t = useT();
  const [v, setV] = useState(initial);
  useEffect(() => { if (open) setV(initial); }, [open, initial]);
  const ok = () => { if (v.trim()) { onSubmit(v.trim()); onClose(); } };
  return (
    <Sheet open={open} onClose={onClose} title={title} width={440}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!v.trim()} onClick={ok}>{confirm}</Button></>}>
      <TextInput value={v} onChange={setV} placeholder={placeholder} autoFocus onEnter={ok} />
    </Sheet>
  );
}

export function ConfirmSheet({ open, title, message, confirm, destructive, onClose, onConfirm }: { open: boolean; title: string; message: ReactNode; confirm: string; destructive?: boolean; onClose: () => void; onConfirm: () => void }) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={title} width={440}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant={destructive ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose(); }}>{confirm}</Button></>}>
      <p className="text-[15px] text-fg2">{message}</p>
    </Sheet>
  );
}

/** Stepper: −/+ with press-and-hold auto-repeat. */
export function StepButton({ dir, onStep, label, size = 52 }: { dir: -1 | 1; onStep: (d: number) => void; label: string; size?: number }) {
  const timer = useRef<number>(0);
  const stop = () => { clearTimeout(timer.current); clearInterval(timer.current); };
  useEffect(() => stop, []);
  return (
    <button
      type="button" aria-label={label} title={label}
      className="press flex shrink-0 items-center justify-center rounded-full bg-fill text-fg active:bg-fill2"
      style={{ width: size, height: size }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onStep(dir);
        timer.current = window.setTimeout(() => { timer.current = window.setInterval(() => onStep(dir), 70); }, 420);
      }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onStep(dir); } }}
    >
      <Icon name={dir < 0 ? 'minus' : 'plus'} size={22} strokeWidth={2.2} />
    </button>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-8 py-20 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-accent-soft text-accent">{icon}</div>
      <div className="text-[18px] font-semibold">{title}</div>
      {text && <p className="mt-1.5 max-w-[420px] text-[14.5px] text-fg2">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
