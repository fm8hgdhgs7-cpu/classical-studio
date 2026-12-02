import { useEffect, useRef, useState } from 'react';
import { deliverFile, exportMp3, exportVideo, exportWav, ExportCancelled, videoCodecs, type CancelToken } from '@/engine/export/ExportEngine';
import { formatBytes, formatTime } from '@/lib/format';
import { toast, useApp } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { TimelineKey } from '@/types/project';
import { Button, Field, ProgressBar, Segmented, Sheet } from '@/ui/controls';
import { timelineDuration } from '@/features/timeline/timelineOps';

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Classical Studio';

export function ExportSheet({ tlKey, open, onClose }: { tlKey: TimelineKey; open: boolean; onClose: () => void }) {
  const project = useProject((s) => s.project);
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const [format, setFormat] = useState<'wav' | 'mp3' | 'mp4'>(tlKey === 'video' ? 'mp4' : 'wav');
  const [quality, setQuality] = useState<'medium' | 'high' | 'max'>('high');
  const [progress, setProgress] = useState<{ f: number; label: string } | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; url: string } | null>(null);
  const [codecInfo, setCodecInfo] = useState<string>('');
  const cancel = useRef<CancelToken>({ cancelled: false });

  useEffect(() => { if (result && !open) URL.revokeObjectURL(result.url); }, [open, result]);
  useEffect(() => { if (open) { setResult(null); setFormat(tlKey === 'video' ? 'mp4' : 'wav'); } }, [open, tlKey]);
  useEffect(() => {
    if (!open || format !== 'mp4' || !project) return;
    const h = settings.videoExportHeight || project.videoSettings.height;
    videoCodecs(Math.round((h * project.videoSettings.width) / project.videoSettings.height), h).then((c) =>
      setCodecInfo(c.video ? `${c.container.toUpperCase()} · video ${c.video === 'avc' ? 'H.264' : 'HEVC'} · audio ${c.audio === 'aac' ? 'AAC' : 'PCM lossless'}` : 'Codifica video non disponibile su questo browser'));
  }, [open, format, project, settings.videoExportHeight]);

  if (!project) return null;
  const tl = project[tlKey];
  const duration = timelineDuration(tl);
  const sr = settings.exportSampleRate;
  const estimate = format === 'wav' ? duration * sr * 2 * (settings.exportBitDepth / 8) : format === 'mp3' ? (duration * settings.mp3Bitrate) / 8 : null;

  const start = async () => {
    cancel.current = { cancelled: false };
    setProgress({ f: 0, label: 'Preparazione' });
    const onP = (f: number, label: string) => setProgress({ f, label });
    try {
      let blob: Blob;
      let ext: string;
      if (format === 'wav') { blob = await exportWav(tl, { sampleRate: sr, bitDepth: settings.exportBitDepth }, onP, cancel.current); ext = 'wav'; }
      else if (format === 'mp3') { blob = await exportMp3(tl, { sampleRate: sr, bitrate: settings.mp3Bitrate }, onP, cancel.current); ext = 'mp3'; }
      else { blob = await exportVideo(project, { height: settings.videoExportHeight, fps: project.videoSettings.fps, quality }, onP, cancel.current); ext = blob.type === 'video/quicktime' ? 'mov' : 'mp4'; }
      setResult({ blob, name: `${safeName(project.name)}.${ext}`, url: URL.createObjectURL(blob) });
    } catch (e) {
      if (!(e instanceof ExportCancelled)) toast({ kind: 'error', title: 'Esportazione non riuscita', message: e instanceof Error ? e.message : String(e) });
    } finally {
      setProgress(null);
    }
  };

  const deliver = async (share: boolean) => {
    if (!result) return;
    const r = await deliverFile(result.blob, result.name, share);
    if (r !== 'cancelled') toast({ kind: 'success', title: r === 'shared' ? 'File condiviso' : 'File scaricato', message: r === 'downloaded' ? 'Lo trovi nella cartella Download dell’app File.' : undefined });
  };

  const busy = !!progress;
  return (
    <Sheet open={open} onClose={() => { if (busy) cancel.current.cancelled = true; else onClose(); }} title="Esporta" width={520}
      footer={result ? (
        <>
          <Button onClick={() => setResult(null)}>Nuova esportazione</Button>
          <Button onClick={() => deliver(false)}>Scarica</Button>
          {typeof navigator.share === 'function' && <Button variant="primary" onClick={() => deliver(true)}>Condividi / Salva…</Button>}
        </>
      ) : busy ? (
        <Button onClick={() => { cancel.current.cancelled = true; }}>Annulla esportazione</Button>
      ) : (
        <>
          <Button onClick={onClose}>Annulla</Button>
          <Button variant="primary" disabled={duration <= 0} onClick={start}>Esporta</Button>
        </>
      )}>
      {result ? (
        <div className="anim-pop rounded-[16px] bg-fill p-5 text-center">
          <div className="text-[17px] font-semibold">{result.name}</div>
          <div className="mt-1 text-[13px] text-fg2">{formatBytes(result.blob.size)} · {formatTime(duration, false)}</div>
          {format === 'mp4' && <video className="mt-4 w-full rounded-[12px] bg-black" src={result.url} controls playsInline />}
          {format !== 'mp4' && <audio className="mt-4 w-full" src={result.url} controls />}
          <p className="mt-3 text-[12px] text-fg3">Su iPad usa «Condividi / Salva…» e scegli «Salva su File» o «Salva video».</p>
        </div>
      ) : (
        <div className={busy ? 'pointer-events-none opacity-60' : ''}>
          <Segmented className="mb-4" value={format} onChange={setFormat}
            options={tlKey === 'video'
              ? [{ value: 'mp4', label: 'Video' }, { value: 'wav', label: 'Solo audio WAV' }, { value: 'mp3', label: 'Solo audio MP3' }]
              : [{ value: 'wav', label: 'WAV' }, { value: 'mp3', label: 'MP3' }]} />
          <div className="rounded-[16px] bg-fill px-4 [&>*+*]:hairline-t">
            {format !== 'mp4' && (
              <Field label="Frequenza di campionamento">
                <select value={sr} onChange={(e) => update({ exportSampleRate: Number(e.target.value) })} className="h-9 rounded-[8px] bg-elev px-2 text-[15px]">
                  {[44100, 48000, ...(format === 'wav' ? [88200, 96000] : [])].map((r) => <option key={r} value={r}>{(r / 1000).toFixed(1)} kHz</option>)}
                </select>
              </Field>
            )}
            {format === 'wav' && (
              <Field label="Risoluzione">
                <Segmented value={settings.exportBitDepth} onChange={(v) => update({ exportBitDepth: v })} options={[{ value: 16, label: '16 bit' }, { value: 24, label: '24 bit' }, { value: 32, label: '32 float' }]} />
              </Field>
            )}
            {format === 'mp3' && (
              <Field label="Qualità">
                <Segmented value={settings.mp3Bitrate} onChange={(v) => update({ mp3Bitrate: v })} options={[{ value: 192000, label: '192k' }, { value: 256000, label: '256k' }, { value: 320000, label: '320k' }]} />
              </Field>
            )}
            {format === 'mp4' && (
              <>
                <Field label="Risoluzione" hint={`Progetto: ${project.videoSettings.width}×${project.videoSettings.height} · ${project.videoSettings.fps} fps`}>
                  <select value={settings.videoExportHeight} onChange={(e) => update({ videoExportHeight: Number(e.target.value) })} className="h-9 rounded-[8px] bg-elev px-2 text-[15px]">
                    <option value={0}>Originale</option><option value={2160}>4K (2160p)</option><option value={1080}>1080p</option><option value={720}>720p</option>
                  </select>
                </Field>
                <Field label="Qualità">
                  <Segmented value={quality} onChange={setQuality} options={[{ value: 'medium', label: 'Media' }, { value: 'high', label: 'Alta' }, { value: 'max', label: 'Massima' }]} />
                </Field>
                <Field label="Codec"><span className="text-[13px] text-fg2">{codecInfo}</span></Field>
              </>
            )}
            <Field label="Durata"><span className="tabular text-[15px] text-fg2">{formatTime(duration)}</span></Field>
            {estimate != null && <Field label="Dimensione stimata"><span className="text-[15px] text-fg2">{formatBytes(estimate)}</span></Field>}
          </div>
          {format === 'mp4' && <p className="mt-3 text-[12px] text-fg3">L’export video avviene sul dispositivo, fotogramma per fotogramma: richiede tempo per i concerti lunghi. Tieni l’app in primo piano.</p>}
        </div>
      )}
      {progress && <div className="mt-5 space-y-2"><div className="flex justify-between text-[13px] text-fg2"><span>{progress.label}</span><span className="tabular">{Math.round(progress.f * 100)}%</span></div><ProgressBar value={progress.f} /></div>}
    </Sheet>
  );
}
