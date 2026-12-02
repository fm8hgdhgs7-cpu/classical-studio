import { useApp, type Section } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import { IconFilm, IconFolder, IconGear, IconWave } from '@/ui/Icons';
import { cx } from '@/ui/controls';

const ITEMS: { id: Section; label: string; Icon: typeof IconFolder }[] = [
  { id: 'projects', label: 'Projects', Icon: IconFolder },
  { id: 'audio', label: 'Audio Studio', Icon: IconWave },
  { id: 'video', label: 'Video Studio', Icon: IconFilm },
  { id: 'settings', label: 'Settings', Icon: IconGear },
];

/** iPad sidebar; collapses to an icon rail inside the studios to give the timeline room. */
export function Sidebar({ compact }: { compact: boolean }) {
  const section = useApp((s) => s.section);
  const setSection = useApp((s) => s.setSection);
  const projectName = useProject((s) => s.project?.name);
  return (
    <nav className={cx('glass relative z-20 m-2 mr-0 flex shrink-0 flex-col rounded-[26px] py-4 transition-[width] duration-300 ease-out', compact ? 'w-[68px] items-center px-2' : 'w-[240px] px-3')}>
      <div className={cx('mb-6 flex items-center gap-2.5', compact ? 'justify-center' : 'px-2')}>
        <img src="icon.svg" alt="" className="h-9 w-9 rounded-[10px] shadow-sm" />
        {!compact && <div className="leading-tight"><div className="text-[15px] font-semibold tracking-tight">Classical Studio</div><div className="max-w-[160px] truncate text-[12px] text-fg3">{projectName ?? 'Nessun progetto aperto'}</div></div>}
      </div>
      <ul className="flex flex-col gap-1">
        {ITEMS.map(({ id, label, Icon }) => (
          <li key={id}>
            <button
              onClick={() => setSection(id)}
              title={label}
              className={cx('press flex h-11 items-center gap-3 rounded-[14px] text-[15px] font-medium', compact ? 'w-11 justify-center' : 'w-full px-3',
                section === id ? 'bg-accent text-white shadow-[0_4px_14px_rgb(var(--accent-rgb)/.3)]' : 'text-fg hover:bg-fill')}
            >
              <Icon size={21} />{!compact && label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Bottom tab bar for narrow screens (iPad split view, iPhone). */
export function TabBar() {
  const section = useApp((s) => s.section);
  const setSection = useApp((s) => s.setSection);
  return (
    <nav className="glass safe-bottom fixed inset-x-3 bottom-2 z-30 flex justify-around rounded-[24px] py-1">
      {ITEMS.map(({ id, label, Icon }) => (
        <button key={id} onClick={() => setSection(id)} className={cx('press flex min-w-[64px] flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-medium', section === id ? 'text-accent' : 'text-fg2')}>
          <Icon size={22} />{label}
        </button>
      ))}
    </nav>
  );
}
