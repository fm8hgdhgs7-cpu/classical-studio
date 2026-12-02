import { Component, useEffect, useState, type ReactNode } from 'react';
import { useApp } from '@/store/appStore';
import { useTheme } from '@/features/shell/useTheme';
import { Sidebar, TabBar } from '@/features/shell/Sidebar';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { AudioStudio } from '@/features/audio/AudioStudio';
import { VideoStudio } from '@/features/video/VideoStudio';
import { Settings } from '@/features/settings/Settings';
import { ConfirmHost, PromptHost, Toaster } from '@/ui/Overlays';
import { Button } from '@/ui/controls';

function useWide() {
  const [wide, setWide] = useState(() => window.innerWidth >= 768);
  useEffect(() => {
    const on = () => setWide(window.innerWidth >= 768);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return wide;
}

export default function App() {
  useTheme();
  const section = useApp((s) => s.section);
  const wide = useWide();
  const inStudio = section === 'audio' || section === 'video';

  return (
    <div className="relative flex h-full overflow-hidden" style={{ paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}>
      <div className="ambient" />
      {wide && <Sidebar compact={inStudio} />}
      <main className={`relative z-10 min-w-0 flex-1 ${!wide && inStudio ? 'pb-20' : ''}`} style={{ paddingTop: inStudio ? 'env(safe-area-inset-top)' : undefined }}>
        <ErrorBoundary key={section}>
          <div key={section} className="anim-fade h-full">
            {section === 'projects' && <Dashboard />}
            {section === 'audio' && <AudioStudio />}
            {section === 'video' && <VideoStudio />}
            {section === 'settings' && <Settings />}
          </div>
        </ErrorBoundary>
      </main>
      {!wide && <TabBar />}
      <Toaster />
      <ConfirmHost />
      <PromptHost />
    </div>
  );
}

/** Keeps a rendering bug in one screen from taking down the app (work is already autosaved). */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="glass max-w-md rounded-[28px] p-8 text-center">
          <h2 className="text-[20px] font-semibold">Si è verificato un errore</h2>
          <p className="mt-2 text-[14px] text-fg2">Il tuo lavoro è salvato. Puoi riprovare senza perdere nulla.</p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-[10px] bg-fill p-2 text-left text-[11px] whitespace-pre-wrap text-fg3">{this.state.error.message}</pre>
          <Button variant="primary" className="mt-5" onClick={() => this.setState({ error: null })}>Riprova</Button>
        </div>
      </div>
    );
  }
}
