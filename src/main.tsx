import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { useSettings } from '@/store/settings';
import { useLibrary } from '@/store/library';
import { useUi } from '@/store/ui';
import { usePractice } from '@/features/practice/practiceStore';
import { syncMetronomeFromSettings, scheduled as metronomeBeats } from '@/features/tools/metronome';
import { useSync } from '@/sync/syncStore';
import { requestPersistence } from '@/lib/db';
import { tr } from '@/i18n';

async function boot() {
  await useSettings.getState().load();
  syncMetronomeFromSettings();
  await Promise.all([useLibrary.getState().load(), usePractice.getState().load()]);
  // Ask Safari to keep the library even under storage pressure (granted to Home Screen apps).
  void requestPersistence();
  void useSync.getState().init();
}
void boot().catch((e) => {
  console.error(e);
  document.getElementById('root')!.textContent = 'Classico could not open its local database. Close other Classico tabs and reload.';
});

// Offline support: the app shell is precached by a service worker.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // An update never reloads by itself (it could interrupt a performance); it applies at the next launch.
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({
    immediate: true,
    onNeedRefresh: () => useUi.getState().toast({ kind: 'info', text: tr('pwa.update') }),
    onOfflineReady: () => useUi.getState().toast({ kind: 'success', text: tr('pwa.offline') }),
  })).catch(() => {});
}

// Safari: no page zoom on pinch (the reader handles its own gestures).
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Diagnostics hook for automated tests.
(window as unknown as Record<string, unknown>).__classico = { useLibrary, useUi, usePractice, useSettings, metronomeBeats };

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
