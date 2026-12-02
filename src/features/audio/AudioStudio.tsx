/** Audio Studio – multitrack editor for recordings. */
import { useEffect, useState } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { createTrack } from '@/lib/projectFactory';
import { useProject } from '@/store/projectStore';
import { Inspector } from '@/features/inspector/Inspector';
import { ExportSheet } from '@/features/export/ExportSheet';
import { Transport } from '@/features/transport/Transport';
import { Timeline } from '@/features/timeline/Timeline';
import { timelineDuration } from '@/features/timeline/timelineOps';
import { zoomToFit } from '@/features/timeline/viewStore';
import { useShortcuts } from '@/features/shared/editCommands';
import { ImportOverlay, useDropFiles } from '@/features/shared/ImportOverlay';
import { NoProject } from '@/features/shared/NoProject';
import { importToAudio, type ImportStatus } from '@/features/shared/projectActions';
import { StudioToolbar } from '@/features/shared/StudioToolbar';
import { SyncSheet } from '@/features/shared/SyncSheet';
import { AUDIO_ACCEPT, useFilePicker } from '@/features/shared/useFilePicker';
import { Overview } from './Overview';
import { cx } from '@/ui/controls';
import { IconImport, IconTrackAdd } from '@/ui/Icons';

export function AudioStudio() {
  const project = useProject((s) => s.project);
  if (!project) return <NoProject studio="Audio Studio" />;
  return <AudioStudioInner />;
}

function AudioStudioInner() {
  const tl = useProject((s) => s.project!.audio);
  const [inspector, setInspector] = useState(() => window.innerWidth >= 1000);
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const duration = timelineDuration(tl);

  // this studio drives the audio engine
  useEffect(() => { AudioEngine.setTimeline(tl); }, [tl]);
  useEffect(() => () => AudioEngine.pause(), []);
  useShortcuts('audio', 0.01);

  const doImport = async (files: File[]) => {
    const wasEmpty = !tl.tracks.length;
    await importToAudio(files, wasEmpty ? 0 : 0, setStatus);
    if (wasEmpty) setTimeout(() => zoomToFit('audio', timelineDuration(useProject.getState().project!.audio)), 50);
  };
  const pick = useFilePicker(AUDIO_ACCEPT, doImport);
  const drop = useDropFiles(doImport);
  const addTrack = () => useProject.getState().edit('audio', (d) => { d.tracks.push(createTrack('audio', `Traccia ${d.tracks.length + 1}`, d.tracks.length)); });

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-2" {...drop}>
      <StudioToolbar tlKey="audio" title="Audio Studio" onImport={pick} onSync={() => setSyncOpen(true)} onExport={() => setExportOpen(true)}
        inspectorOpen={inspector} onToggleInspector={() => setInspector((v) => !v)} />
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Transport duration={duration} />
            <div className="glass h-[72px] min-w-[200px] flex-1 rounded-[20px] p-2"><Overview tlKey="audio" /></div>
          </div>
          <div className="glass relative min-h-0 flex-1 overflow-hidden rounded-[22px]">
            <Timeline tlKey="audio" />
            <div className="absolute bottom-3 left-3 z-30 flex gap-2">
              <button onClick={addTrack} className="press glass flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold"><IconTrackAdd size={18} />Traccia</button>
              {!tl.tracks.length && <button onClick={pick} className="press flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-[13px] font-semibold text-white"><IconImport size={18} />Importa audio</button>}
            </div>
          </div>
        </div>
        <aside className={cx('glass shrink-0 overflow-hidden rounded-[22px] transition-[width,opacity] duration-300 ease-out', inspector ? 'w-[300px] opacity-100' : 'w-0 border-0 opacity-0')}>
          {inspector && <Inspector tlKey="audio" />}
        </aside>
      </div>
      <ImportOverlay status={status} />
      <SyncSheet tlKey="audio" open={syncOpen} onClose={() => setSyncOpen(false)} />
      <ExportSheet tlKey="audio" open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
