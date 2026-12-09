import { Icon, Logo, type IconName } from '@/ui/Icons';
import { cx } from '@/ui/controls';
import { useT, type TKey } from '@/i18n';
import { useUi, type Section } from '@/store/ui';
import { useSettings } from '@/store/settings';
import { useSync } from '@/sync/syncStore';
import { usePractice } from '@/features/practice/practiceStore';

const ITEMS: { k: Section; icon: IconName; label: TKey }[] = [
  { k: 'home', icon: 'home', label: 'nav.home' },
  { k: 'library', icon: 'library', label: 'nav.library' },
  { k: 'practice', icon: 'practice', label: 'nav.practice' },
  { k: 'search', icon: 'search', label: 'nav.search' },
  { k: 'recent', icon: 'recent', label: 'nav.recent' },
  { k: 'favorites', icon: 'star', label: 'nav.favorites' },
  { k: 'settings', icon: 'settings', label: 'nav.settings' },
];

function SyncBadge({ collapsed }: { collapsed: boolean }) {
  const t = useT();
  const { status, pending } = useSync();
  const go = useUi((s) => s.go);
  if (status === 'disabled') return null;
  const map: Record<string, { icon: IconName; label: TKey; cls: string }> = {
    signedOut: { icon: 'cloudOff', label: 'sync.signedOut', cls: 'text-fg3' },
    offline: { icon: 'cloudOff', label: 'sync.offline', cls: 'text-fg2' },
    syncing: { icon: 'sync', label: 'sync.syncing', cls: 'text-accent' },
    synced: { icon: 'cloud', label: pending ? 'sync.pendingShort' : 'sync.synced', cls: pending ? 'text-fg2' : 'text-success' },
    error: { icon: 'warning', label: 'sync.error', cls: 'text-danger' },
  };
  const m = map[status];
  return (
    <button type="button" onClick={() => go('settings')} title={t(m.label)} className={cx('press flex h-10 items-center gap-2.5 rounded-[12px] px-3 text-[13px] font-medium hover:bg-fill', m.cls, collapsed && 'justify-center px-0')}>
      <Icon name={m.icon} size={18} className={status === 'syncing' ? 'animate-spin' : ''} />
      {!collapsed && <span className="truncate">{t(m.label)}</span>}
    </button>
  );
}

/** Collapsible sidebar, like Files on iPad: icons + labels, icons only when collapsed. */
export function Sidebar() {
  const t = useT();
  const { section, go, openFolder } = useUi();
  const collapsed = useSettings((s) => s.sidebarCollapsed);
  const set = useSettings((s) => s.set);
  const practicing = usePractice((s) => !!s.run);
  return (
    <nav aria-label={t('nav.main')} className={cx('glass safe-top safe-bottom relative z-20 flex h-full shrink-0 flex-col border-y-0 border-l-0 transition-[width] duration-250 ease-out', collapsed ? 'w-[76px]' : 'w-[248px]')}>
      <div className={cx('flex h-[72px] items-center gap-3 px-4', collapsed && 'justify-center px-0')}>
        <Logo size={34} />
        {!collapsed && <span className="text-[19px] font-semibold tracking-[.14em]">CLASSICO</span>}
      </div>
      <ul className="flex flex-col gap-0.5 px-3">
        {ITEMS.map((it) => {
          const active = section === it.k;
          return (
            <li key={it.k}>
              <button type="button" aria-current={active ? 'page' : undefined} title={collapsed ? t(it.label) : undefined}
                onClick={() => (it.k === 'library' ? openFolder(null) : go(it.k))}
                className={cx('press relative flex h-11 w-full items-center gap-3 rounded-[12px] px-3 text-[15.5px] transition-colors', active ? 'bg-accent-soft font-semibold text-accent' : 'text-fg hover:bg-fill', collapsed && 'justify-center px-0')}>
                <Icon name={it.icon} size={22} />
                {!collapsed && <span className="truncate">{t(it.label)}</span>}
                {it.k === 'practice' && practicing && <span className={cx('h-2 w-2 rounded-full bg-accent', collapsed ? 'absolute top-2 right-3' : 'ml-auto')} />}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex-1" />
      <div className="flex flex-col gap-1 px-3 pb-3">
        <SyncBadge collapsed={collapsed} />
        <button type="button" onClick={() => set({ sidebarCollapsed: !collapsed })} aria-label={collapsed ? t('nav.expand') : t('nav.collapse')} title={collapsed ? t('nav.expand') : t('nav.collapse')}
          className={cx('press flex h-10 items-center gap-2.5 rounded-[12px] px-3 text-[13px] text-fg2 hover:bg-fill', collapsed && 'justify-center px-0')}>
          <Icon name="sidebar" size={20} />{!collapsed && t('nav.collapse')}
        </button>
      </div>
    </nav>
  );
}
