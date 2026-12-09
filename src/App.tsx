import { useEffect } from 'react';
import { useUi } from '@/store/ui';
import { useSettings } from '@/store/settings';
import { useLibrary } from '@/store/library';
import { Sidebar } from '@/features/shell/Sidebar';
import { Toasts } from '@/features/shell/Toasts';
import { HomeView, SearchView, RecentView, FavoritesView } from '@/features/library/Screens';
import { LibraryView } from '@/features/library/LibraryView';
import { PracticeView } from '@/features/practice/PracticeView';
import { SettingsView } from '@/features/settings/SettingsView';
import { Reader } from '@/features/reader/Reader';
import { Logo } from '@/ui/Icons';

function useTheme() {
  const theme = useSettings((s) => s.theme);
  const lang = useSettings((s) => s.lang);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c0f11' : '#f6f8f9');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
}

export default function App() {
  useTheme();
  const section = useUi((s) => s.section);
  const reader = useUi((s) => s.reader);
  const loaded = useLibrary((s) => s.loaded);
  if (!loaded) {
    return <div className="flex h-full items-center justify-center"><div className="anim-fade"><Logo size={72} /></div></div>;
  }
  return (
    <div className="flex h-full overflow-hidden">
      {/* The sidebar steps aside while a score is open full-screen. */}
      <div className={reader ? 'hidden' : 'contents'}>
        <Sidebar />
        <main className="relative min-w-0 flex-1">
          {section === 'home' && <HomeView />}
          {section === 'library' && <LibraryView />}
          {section === 'practice' && <PracticeView />}
          {section === 'search' && <SearchView />}
          {section === 'recent' && <RecentView />}
          {section === 'favorites' && <FavoritesView />}
          {section === 'settings' && <SettingsView />}
        </main>
      </div>
      {reader && <Reader key={reader.docId} />}
      <Toasts />
    </div>
  );
}
