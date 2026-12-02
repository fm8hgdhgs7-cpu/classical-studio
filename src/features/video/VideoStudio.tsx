/** Video Studio – editing of concert, audition and exam videos, with multicam. */
import { useEffect, useState } from 'react';
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { toast } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import { Inspector } from '@/features/inspector/Inspector';
import { ExportSheet } from '@/features/export/ExportSheet';
import { Transport } from '@/features/transport/Transport';
import { Timeline } from '@/features/timeline/Timeline';
import { activeVideoAt, addCut, timelineDuration } from '@/features/timeline/timelineOps';
import { zoomToFit } from '@/features/timeline/viewStore';
import { useShortcuts } from '@/features/shared/editCommands';
import { ImportOverlay, useDropFiles } from '@/features/shared/ImportOverlay';
import { NoProject } from '@/features/shared/NoProject';
import { importToVideo, type ImportStatus } from '@/features/shared/projectActions';
import { StudioToolbar } from '@/features/shared/StudioToolbar';
import { SyncSheet } from '@/features/shared/SyncSheet';
import { MEDIA_ACCEPT, useFilePicker } from '@/features/shared/useFilePicker';
import { Button, IconButton, Menu, Sheet, Toggle, cx } from '@/ui/controls';
import { IconGrid, IconImport } from '@/ui/Icons';
import { VideoPreview } from './VideoPreview';

export function VideoStudio() {
  const project = useProject((s) => s.project);
  if (!project) return <NoProject studio="Video Studio" />;
  return <VideoStudioInner />;
}

function VideoStudioInner() {
  const tl = useProject((s) => s.project!.video);
  const vs = useProject((s) => s.project!.videoSettings);
  const [inspector, setInspector] = useState(() => window.innerWidth >= 1100);
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [mcOpen, setMcOpen] = useState(false);
  const [syncRef, setSyncRef] = useState<string | undefined>();
  const duration = timelineDuration(tl);
  const angles = tl.tracks.filter((t) => t.kind === 'video');

  useEffect(() => { AudioEngine.setTimeline(tl); }, [tl]);
  useEffect(() => () => AudioEngine.pause(), []);
  useShortcuts('video', 1 / vs.fps);

  const doImport = async (files: File[]) => {
    const wasEmpty = !tl.tracks.length;
    const created = await importToVideo(files, 0, setStatus);
    const now = useProject.getState().project!.video;
    if (wasEmpty) setTimeout(() => zoomToFit('video', timelineDuration(now)), 50);
    // several recordings of the same performance → offer automatic sync
    const recordings = now.tracks.filter((t) => t.clips.length && (t.kind === 'video' || !t.clips.some((c) => c.linkId)));
    if (created.length && recordings.length > 1) {
      toast({ kind: 'info', title: 'Più registrazioni dello stesso brano?', message: 'Usa «Sincronizza» per allinearle automaticamente.' });
    }
  };
  const pick = useFilePicker(MEDIA_ACCEPT, doImport);
  const drop = useDropFiles(doImport);

  const toggleMulticam = (on: boolean) => {
    useProject.getState().edit('video', (d) => {
      d.multicam = on;
      if (on && !d.cuts.length) {
        const first = activeVideoAt(d, AudioEngine.position)?.track ?? d.tracks.find((t) => t.kind === 'video');
        if (first) addCut(d, 0, first.id);
      }
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-2" {...drop}>
      <StudioToolbar tlKey="video" title="Video Studio" onImport={pick} onSync={() => { setSyncRef(undefined); setSyncOpen(true); }} onExport={() => setExportOpen(true)}
        inspectorOpen={inspector} onToggleInspector={() => setInspector((v) => !v)}
        extra={<IconButton label="Multicam" active={tl.multicam} onClick={() => setMcOpen(true)}><IconGrid /></IconButton>} />
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex min-h-[180px] flex-[1.1] gap-2">
            <div className="glass min-w-0 flex-1 rounded-[22px] p-2">
              <VideoPreview tl={tl} fps={vs.fps} aspect={vs.width / vs.height} />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Transport duration={duration} fps={vs.fps} />
            <div className="flex-1" />
            {!tl.tracks.length && <Button variant="primary" onClick={pick}><IconImport size={18} />Importa video e audio</Button>}
            {angles.length > 0 && (
              <Menu align="right" trigger={(t) => <Button onClick={t}>Audio principale</Button>} items={tl.tracks.filter((t) => t.kind === 'audio').map((a) => ({
                label: `${a.solo || (!a.mute && tl.tracks.filter((x) => x.kind === 'audio' && !x.mute).length === 1) ? '✓ ' : ''}${a.name}`,
                onSelect: () => useProject.getState().edit('video', (d) => { for (const t of d.tracks) if (t.kind === 'audio') { t.mute = t.id !== a.id; t.solo = false; } }),
              }))} />
            )}
          </div>
          <div className="glass relative min-h-[200px] flex-1 overflow-hidden rounded-[22px]">
            <Timeline tlKey="video" fps={vs.fps} />
          </div>
        </div>
        <aside className={cx('glass shrink-0 overflow-hidden rounded-[22px] transition-[width,opacity] duration-300 ease-out', inspector ? 'w-[300px] opacity-100' : 'w-0 border-0 opacity-0')}>
          {inspector && <Inspector tlKey="video" />}
        </aside>
      </div>

      <MulticamSheet open={mcOpen} onClose={() => setMcOpen(false)} onToggle={toggleMulticam}
        onSync={(ref) => { setMcOpen(false); setSyncRef(ref); setSyncOpen(true); }} />
      <ImportOverlay status={status} />
      <SyncSheet tlKey="video" open={syncOpen} onClose={() => setSyncOpen(false)} defaultReference={syncRef} />
      <ExportSheet tlKey="video" open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}

/** Guided multicam workflow: sync angles to the main audio, choose the audio, cut between angles. */
function MulticamSheet({ open, onClose, onToggle, onSync }: { open: boolean; onClose: () => void; onToggle: (on: boolean) => void; onSync: (ref?: string) => void }) {
  const tl = useProject((s) => s.project!.video);
  const angles = tl.tracks.filter((t) => t.kind === 'video');
  const audio = tl.tracks.filter((t) => t.kind === 'audio');
  const external = audio.filter((t) => t.clips.some((c) => !c.linkId));
  const mainRef = (external[0] ?? audio[0])?.clips[0]?.id;
  return (
    <Sheet open={open} onClose={onClose} title="Multicam" width={560} footer={<Button variant="primary" onClick={onClose}>Fine</Button>}>
      <div className="space-y-4 text-[14px]">
        <Step n={1} title="Importa le riprese">
          {angles.length} {angles.length === 1 ? 'inquadratura' : 'inquadrature'}, {audio.length} tracce audio. Importa tutte le camere e, se ce l’hai, la registrazione audio di qualità (registratore o microfono esterno).
        </Step>
        <Step n={2} title="Sincronizza" action={<Button size="sm" disabled={angles.length + external.length < 2} onClick={() => onSync(mainRef)}>Sincronizza</Button>}>
          Allinea automaticamente tutte le camere {external.length ? 'alla registrazione audio principale' : 'alla prima ripresa'} analizzando il suono. Puoi poi rifinire a mano trascinando le clip (⌥← / ⌥→ sposta di un fotogramma).
        </Step>
        <Step n={3} title="Scegli l’audio principale">
          <div className="mt-2 flex flex-wrap gap-2">
            {audio.map((a) => (
              <button key={a.id} onClick={() => useProject.getState().edit('video', (d) => { for (const t of d.tracks) if (t.kind === 'audio') { t.mute = t.id !== a.id; t.solo = false; } })}
                className={cx('press h-9 rounded-full px-3.5 text-[13px] font-medium', !a.mute ? 'bg-accent text-white' : 'bg-fill')}>{a.name}</button>
            ))}
          </div>
          <p className="mt-1.5 text-[12px] text-fg3">Le altre tracce audio vengono silenziate: l’audio della camera viene sostituito dalla registrazione scelta, che resta sincronizzata.</p>
        </Step>
        <Step n={4} title="Monta tra le inquadrature" action={<Toggle checked={tl.multicam} onChange={onToggle} label="Multicam" />}>
          Con il multicam attivo l’anteprima mostra tutte le inquadrature: toccane una durante la riproduzione per tagliare in diretta. Gli stacchi compaiono nella corsia «Regia» e si possono spostare o modificare.
        </Step>
      </div>
    </Sheet>
  );
}

function Step({ n, title, children, action }: { n: number; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-[16px] bg-fill p-3.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-center justify-between gap-2"><span className="font-semibold">{title}</span>{action}</div>
        <div className="text-fg2">{children}</div>
      </div>
    </div>
  );
}
