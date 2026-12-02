import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { useApp } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import { AudioEngine } from '@/engine/audio/AudioEngine';

// Read-only handle for automated tests / support diagnostics.
(window as unknown as Record<string, unknown>).__classicalStudio = { useProject, AudioEngine };

void useApp.getState().loadSettings();

// Offline support: precached app shell, auto-updating service worker.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // Updates never reload the page by themselves (that could interrupt an edit or an export):
  // the new version is installed in the background and applied the next time the app is opened.
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({
    immediate: true,
    onNeedRefresh: () => useApp.getState().toast({ kind: 'info', title: 'Nuova versione disponibile', message: 'Verrà applicata alla prossima apertura di Classical Studio.' }),
    onOfflineReady: () => useApp.getState().toast({ kind: 'success', title: 'Pronta per l’uso offline' }),
  })).catch(() => {});
}

// Safari: prevent pinch-to-zoom of the whole page (the timeline has its own zoom).
document.addEventListener('gesturestart', (e) => e.preventDefault());

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
