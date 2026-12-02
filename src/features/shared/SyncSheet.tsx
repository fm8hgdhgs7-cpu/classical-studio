/**
 * "Sincronizza registrazioni": aligns one or more recordings to a reference
 * by analysing their audio (Synchronization Engine).
 */
import { useEffect, useMemo, useState } from 'react';
import { MediaLibrary, useMedia } from '@/engine/media/mediaLibrary';
import { alignedStart, findOffset } from '@/engine/sync/SyncEngine';
import { formatTime } from '@/lib/format';
import { toast } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { Clip, TimelineKey } from '@/types/project';
import { Button, ProgressBar, Sheet, cx } from '@/ui/controls';
import { findClip } from '@/features/timeline/timelineOps';

interface Candidate { clip: Clip; trackName: string; color: string; kind: 'audio' | 'video' }

export function SyncSheet({ tlKey, open, onClose, defaultReference }: { tlKey: TimelineKey; open: boolean; onClose: () => void; defaultReference?: string }) {
  const tl = useProject((s) => s.project?.[tlKey]);
  const selection = useProject((s) => s.selection);
  const assets = useMedia((s) => s.assets);

  // one candidate per "recording": skip camera-audio clips whose video partner is listed
  const candidates = useMemo<Candidate[]>(() => {
    if (!tl) return [];
    const res: Candidate[] = [];
    const videoLinks = new Set(tl.tracks.filter((t) => t.kind === 'video').flatMap((t) => t.clips.map((c) => c.linkId)).filter(Boolean));
    for (const t of tl.tracks) for (const c of t.clips) {
      if (!assets[c.assetId]?.hasAudio) continue;
      if (t.kind === 'audio' && c.linkId && videoLinks.has(c.linkId)) continue;
      res.push({ clip: c, trackName: t.name, color: t.color, kind: t.kind });
    }
    return res;
  }, [tl, assets]);

  const [ref, setRef] = useState<string | null>(null);
  const [targets, setTargets] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<{ step: string; i: number; n: number } | null>(null);
  const [results, setResults] = useState<Record<string, { confidence: number; shift: number }>>({});

  useEffect(() => {
    if (!open) return;
    const sel = candidates.filter((c) => selection.has(c.clip.id));
    const r = defaultReference && candidates.some((c) => c.clip.id === defaultReference) ? defaultReference
      : (sel[0] ?? candidates.find((c) => c.kind === 'audio') ?? candidates[0])?.clip.id ?? null;
    setRef(r);
    setTargets(new Set((sel.length > 1 ? sel : candidates).map((c) => c.clip.id).filter((id) => id !== r)));
    setResults({});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!ref || !targets.size || !tl) return;
    const refClip = findClip(tl, ref)!.clip;
    const n = targets.size;
    let i = 0;
    const res: typeof results = {};
    try {
      setBusy({ step: 'Decodifica audio', i, n });
      const refBuf = await MediaLibrary.ensureDecoded(refClip.assetId);
      if (!refBuf) throw new Error('La registrazione di riferimento non contiene audio');
      for (const id of targets) {
        const cur = useProject.getState().project![tlKey];
        const f = findClip(cur, id);
        if (!f) continue;
        const tgt = f.clip;
        setBusy({ step: `Analisi di «${tgt.name}»`, i, n });
        const buf = await MediaLibrary.ensureDecoded(tgt.assetId);
        if (!buf) continue;
        // analyse whole source files: recordings may start at very different times
        const r = await findOffset(refBuf, [0, refBuf.duration], buf, [0, buf.duration], (step) => setBusy({ step: `${tgt.name}: ${step}`, i, n }));
        const newStart = alignedStart(refClip, tgt, r.delta);
        const shift = newStart - tgt.start;
        res[id] = { confidence: r.confidence, shift };
        // move the clip and everything linked to it; trim if it would start before 0
        useProject.getState().edit(tlKey, (d) => {
          const linkId = findClip(d, id)?.clip.linkId;
          for (const t of d.tracks) for (const c of t.clips) {
            if (c.id !== id && !(linkId && c.linkId === linkId)) continue;
            c.start += shift;
            if (c.start < 0) { const cut = -c.start; c.offset += cut; c.duration = Math.max(0.01, c.duration - cut); c.start = 0; }
          }
          for (const t of d.tracks) t.clips.sort((a, b) => a.start - b.start);
        });
        i++;
      }
      setResults(res);
      const weak = Object.values(res).filter((r) => r.confidence < 0.35).length;
      toast(weak
        ? { kind: 'info', title: 'Sincronizzazione completata', message: `${weak} registrazione/i con corrispondenza debole: verifica ascoltando e correggi a mano se serve.` }
        : { kind: 'success', title: 'Registrazioni sincronizzate' });
    } catch (e) {
      toast({ kind: 'error', title: 'Sincronizzazione non riuscita', message: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="Sincronizza registrazioni" width={560}
      footer={<>
        <Button onClick={onClose} disabled={!!busy}>{Object.keys(results).length ? 'Fine' : 'Annulla'}</Button>
        <Button variant="primary" disabled={!ref || !targets.size || !!busy} onClick={run}>Sincronizza</Button>
      </>}>
      <p className="mb-4 text-[13px] text-fg2">
        Classical Studio confronta l’audio delle registrazioni (attacchi delle note, poi la forma d’onda) e le allinea con precisione al campione.
        Funziona tra camere, registratori e microfoni diversi dello stesso concerto. Per i file video viene usato l’audio della camera.
      </p>
      {candidates.length < 2 ? (
        <p className="rounded-[12px] bg-fill p-4 text-[14px] text-fg2">Servono almeno due registrazioni con audio. Importa altre riprese o tracce.</p>
      ) : (
        <div className="space-y-1.5">
          <div className="grid grid-cols-[1fr_auto_auto] px-2 text-[11px] font-semibold tracking-wide text-fg3 uppercase"><span>Registrazione</span><span className="w-24 text-center">Riferimento</span><span className="w-20 text-center">Allinea</span></div>
          {candidates.map((c) => {
            const r = results[c.clip.id];
            return (
              <div key={c.clip.id} className="grid grid-cols-[1fr_auto_auto] items-center rounded-[12px] bg-fill px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[14px] font-medium"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} /><span className="truncate">{c.clip.name}</span></div>
                  <div className="text-[12px] text-fg3">{c.trackName} · {formatTime(c.clip.duration, false)}
                    {r && <span className={cx('ml-2 font-semibold', r.confidence >= 0.35 ? 'text-success' : 'text-warning')}>
                      {r.shift >= 0 ? '+' : ''}{r.shift.toFixed(4)} s · affidabilità {Math.round(r.confidence * 100)}%</span>}
                  </div>
                </div>
                <div className="flex w-24 justify-center">
                  <input type="radio" name="ref" className="h-5 w-5 accent-[var(--accent)]" checked={ref === c.clip.id}
                    onChange={() => { setRef(c.clip.id); setTargets((t) => { const n = new Set(t); n.delete(c.clip.id); return n; }); }} />
                </div>
                <div className="flex w-20 justify-center">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" disabled={ref === c.clip.id} checked={targets.has(c.clip.id)}
                    onChange={(e) => setTargets((t) => { const n = new Set(t); if (e.target.checked) n.add(c.clip.id); else n.delete(c.clip.id); return n; })} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {busy && <div className="mt-4 space-y-2"><div className="text-[13px] text-fg2">{busy.step}</div><ProgressBar value={(busy.i + 0.5) / busy.n} /></div>}
    </Sheet>
  );
}
