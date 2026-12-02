import type { ImportStatus } from './projectActions';
import { ProgressBar } from '@/ui/controls';

export function ImportOverlay({ status }: { status: ImportStatus | null }) {
  if (!status) return null;
  return (
    <div className="glass-strong anim-toast fixed top-[max(16px,env(safe-area-inset-top))] left-1/2 z-50 w-[min(420px,90vw)] -translate-x-1/2 rounded-[20px] px-5 py-4">
      <div className="mb-1 text-[15px] font-semibold">Importazione {status.total > 1 ? `${status.index + 1} di ${status.total}` : ''}</div>
      <div className="mb-3 truncate text-[13px] text-fg2">{status.message}</div>
      <ProgressBar value={(status.index + 0.5) / status.total} />
    </div>
  );
}

/** Accepts files dropped on the studio (iPad drag & drop from Files, desktop). */
export function useDropFiles(onFiles: (files: File[]) => void) {
  return {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) onFiles(f); },
  };
}
