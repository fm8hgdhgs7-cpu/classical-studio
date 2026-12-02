/** Contextual side panel: clip, track (volume, pan, EQ) and master properties. */
import { useState } from 'react';
import { clamp, dbToGain, formatDb, formatTime, gainToDb, parseTime } from '@/lib/format';
import { useMedia } from '@/engine/media/mediaLibrary';
import { useApp } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { Clip, TimelineKey, Track } from '@/types/project';
import { Button, Slider, Toggle, cx } from '@/ui/controls';
import { IconLink, IconNormalize, IconTrash, IconUnlink } from '@/ui/Icons';
import { Commands } from '@/features/shared/editCommands';
import { clipEnd, findClip } from '@/features/timeline/timelineOps';

export function Inspector({ tlKey }: { tlKey: TimelineKey }) {
  const tl = useProject((s) => s.project![tlKey]);
  const selection = useProject((s) => s.selection);
  const trackId = useProject((s) => s.selectedTrackId);
  const cutId = useProject((s) => s.selectedCutId);
  const ids = [...selection];
  const first = ids.length ? findClip(tl, ids[0]) : null;
  const track = tl.tracks.find((t) => t.id === trackId) ?? first?.track ?? null;
  const cut = cutId ? tl.cuts.find((c) => c.id === cutId) : null;

  return (
    <div className="scroll-y h-full px-4 pt-3 pb-6">
      {cut && <CutPanel tlKey={tlKey} cutId={cut.id} />}
      {first && ids.length === 1 && <ClipPanel tlKey={tlKey} clip={first.clip} track={first.track} />}
      {ids.length > 1 && <MultiPanel tlKey={tlKey} count={ids.length} />}
      {track && <TrackPanel tlKey={tlKey} track={track} />}
      <MasterPanel tlKey={tlKey} />
      {!first && !track && !cut && <p className="mt-6 text-center text-[13px] text-fg3">Seleziona una clip o una traccia per modificarne le proprietà.</p>}
    </div>
  );
}

function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="mb-5">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[12px] font-semibold tracking-wide text-fg2 uppercase">{title}</h3>{right}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

/** Editable time field: type "1:02.345" and press Enter. */
function TimeField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => { if (text != null) { const v = parseTime(text); if (v != null) onCommit(v); } setText(null); };
  return (
    <label className="flex items-center justify-between gap-3 text-[13px]">
      <span className="text-fg2">{label}</span>
      <input
        value={text ?? formatTime(value)} inputMode="decimal"
        onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className="tabular h-8 w-[118px] rounded-[8px] bg-fill px-2 text-right font-mono text-[13px] outline-none focus:ring-2 focus:ring-accent"
      />
    </label>
  );
}

function useLiveEdit(tlKey: TimelineKey) {
  const s = useProject.getState;
  return {
    begin: () => s().checkpoint(tlKey),
    clip: (id: string, fn: (c: Clip) => void, history = false) => s().edit(tlKey, (d) => { const f = findClip(d, id); if (f) fn(f.clip); }, { history }),
    track: (id: string, fn: (t: Track) => void, history = false) => s().edit(tlKey, (d) => { const t = d.tracks.find((x) => x.id === id); if (t) fn(t); }, { history }),
  };
}

function ClipPanel({ tlKey, clip, track }: { tlKey: TimelineKey; clip: Clip; track: Track }) {
  const live = useLiveEdit(tlKey);
  const asset = useMedia((s) => s.assets[clip.assetId]);
  const isAudio = track.kind === 'audio';
  const srcDur = asset?.duration ?? clip.offset + clip.duration;
  const tl = useProject((s) => s.project![tlKey]);
  const linked = clip.linkId ? tl.tracks.flatMap((t) => t.clips).filter((c) => c.linkId === clip.linkId && c.id !== clip.id) : [];

  const unlink = () => useProject.getState().edit(tlKey, (d) => { for (const t of d.tracks) for (const c of t.clips) if (c.linkId === clip.linkId) delete c.linkId; });
  const removeLinkedAudio = () => useProject.getState().edit(tlKey, (d) => {
    for (const t of d.tracks) if (t.kind === 'audio') t.clips = t.clips.filter((c) => !(c.linkId && c.linkId === clip.linkId));
    for (const t of d.tracks) for (const c of t.clips) if (c.linkId === clip.linkId) delete c.linkId;
  });

  return (
    <Section title="Clip" right={<button className="press rounded-full p-1.5 text-danger hover:bg-fill" title="Elimina clip" onClick={() => Commands.delete(tlKey)}><IconTrash size={18} /></button>}>
      <div className="truncate text-[15px] font-semibold">{clip.name}</div>
      {asset && <div className="-mt-2 text-[12px] text-fg3">{asset.kind === 'video' ? `${asset.width}×${asset.height} · ${asset.fps ?? ''} fps · ` : ''}{asset.sampleRate ? `${(asset.sampleRate / 1000).toFixed(1)} kHz · ${asset.channels} ch · ` : ''}sorgente {formatTime(asset.duration, false)}</div>}
      <TimeField label="Inizio" value={clip.start} onCommit={(v) => live.clip(clip.id, (c) => { c.start = Math.max(0, v); }, true)} />
      <TimeField label="Fine" value={clipEnd(clip)} onCommit={(v) => live.clip(clip.id, (c) => { c.duration = clamp(v - c.start, 0.01, srcDur - c.offset); }, true)} />
      <TimeField label="Durata" value={clip.duration} onCommit={(v) => live.clip(clip.id, (c) => { c.duration = clamp(v, 0.01, srcDur - c.offset); }, true)} />
      <TimeField label="Inizio nel file" value={clip.offset} onCommit={(v) => live.clip(clip.id, (c) => { c.offset = clamp(v, 0, srcDur - 0.01); c.duration = Math.min(c.duration, srcDur - c.offset); }, true)} />
      {isAudio && (
        <>
          <Slider label="Guadagno clip" min={-24} max={24} step={0.1} value={clip.gainDb} defaultValue={0} format={formatDb}
            onStart={live.begin} onChange={(v) => live.clip(clip.id, (c) => { c.gainDb = v; })} />
          <Slider label="Fade in" min={0} max={Math.max(0.01, Math.min(30, clip.duration - clip.fadeOut))} step={0.01} value={clip.fadeIn} defaultValue={0} format={(v) => `${v.toFixed(2)} s`}
            onStart={live.begin} onChange={(v) => live.clip(clip.id, (c) => { c.fadeIn = v; })} />
          <Slider label="Fade out" min={0} max={Math.max(0.01, Math.min(30, clip.duration - clip.fadeIn))} step={0.01} value={clip.fadeOut} defaultValue={0} format={(v) => `${v.toFixed(2)} s`}
            onStart={live.begin} onChange={(v) => live.clip(clip.id, (c) => { c.fadeOut = v; })} />
          <Button size="sm" className="w-full" onClick={() => Commands.normalize(tlKey)}><IconNormalize size={16} />Normalizza a −1 dBFS</Button>
        </>
      )}
      {clip.linkId && linked.length > 0 && (
        <div className="space-y-2 rounded-[12px] bg-fill p-3">
          <div className="flex items-center gap-1.5 text-[13px] font-medium"><IconLink size={15} />Collegata a {linked.length} clip</div>
          <p className="text-[12px] text-fg3">Video e audio della camera si spostano, tagliano e dividono insieme.</p>
          <Button size="sm" className="w-full" onClick={unlink}><IconUnlink size={16} />Separa audio dal video</Button>
          {!isAudio && <Button size="sm" variant="danger" className="w-full" onClick={removeLinkedAudio}>Elimina audio originale</Button>}
        </div>
      )}
    </Section>
  );
}

function MultiPanel({ tlKey, count }: { tlKey: TimelineKey; count: number }) {
  return (
    <Section title={`${count} clip selezionate`}>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={() => Commands.normalize(tlKey)}><IconNormalize size={16} />Normalizza</Button>
        <Button size="sm" variant="danger" onClick={() => Commands.delete(tlKey)}><IconTrash size={16} />Elimina</Button>
      </div>
    </Section>
  );
}

function TrackPanel({ tlKey, track }: { tlKey: TimelineKey; track: Track }) {
  const live = useLiveEdit(tlKey);
  const set = (fn: (t: Track) => void) => live.track(track.id, fn, true);
  const remove = async () => {
    const ok = await useApp.getState().confirm({ title: `Eliminare la traccia «${track.name}»?`, message: 'Le clip della traccia verranno rimosse dal progetto. Puoi annullare con Annulla (⌘Z).', confirmLabel: 'Elimina', destructive: true });
    if (!ok) return;
    useProject.getState().edit(tlKey, (d) => {
      d.tracks = d.tracks.filter((t) => t.id !== track.id);
      d.cuts = d.cuts.filter((c) => c.trackId !== track.id);
    });
    useProject.getState().selectTrack(null);
  };
  const move = (dir: -1 | 1) => useProject.getState().edit(tlKey, (d) => {
    const i = d.tracks.findIndex((t) => t.id === track.id);
    const j = i + dir;
    if (j < 0 || j >= d.tracks.length || d.tracks[j].kind !== track.kind) return;
    [d.tracks[i], d.tracks[j]] = [d.tracks[j], d.tracks[i]];
  });
  const eq = track.eq;
  const volDb = gainToDb(track.volume);
  return (
    <Section title={track.kind === 'video' ? 'Angolo camera' : 'Traccia'} right={<button className="press rounded-full p-1.5 text-danger hover:bg-fill" title="Elimina traccia" onClick={remove}><IconTrash size={18} /></button>}>
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: track.color }} />
        <input value={track.name} onChange={(e) => live.track(track.id, (t) => { t.name = e.target.value; })} onFocus={live.begin}
          className="h-9 min-w-0 flex-1 rounded-[8px] bg-fill px-2.5 text-[15px] font-semibold outline-none focus:ring-2 focus:ring-accent" />
        <button className="press h-9 w-9 rounded-[8px] bg-fill text-fg2" title="Sposta su" onClick={() => move(-1)}>↑</button>
        <button className="press h-9 w-9 rounded-[8px] bg-fill text-fg2" title="Sposta giù" onClick={() => move(1)}>↓</button>
      </div>
      {track.kind === 'audio' ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => set((t) => { t.mute = !t.mute; })} className={cx('press h-9 rounded-[10px] text-[13px] font-semibold', track.mute ? 'bg-warning text-white' : 'bg-fill')}>Mute</button>
            <button onClick={() => set((t) => { t.solo = !t.solo; })} className={cx('press h-9 rounded-[10px] text-[13px] font-semibold', track.solo ? 'bg-success text-white' : 'bg-fill')}>Solo</button>
          </div>
          <Slider label="Volume" min={-60} max={6} step={0.1} value={Math.max(-60, volDb)} defaultValue={0}
            format={(v) => (v <= -60 ? '−∞ dB' : formatDb(v))} onStart={live.begin}
            onChange={(v) => live.track(track.id, (t) => { t.volume = v <= -60 ? 0 : dbToGain(v); })} />
          <Slider label="Pan" min={-1} max={1} step={0.01} value={track.pan} defaultValue={0}
            format={(v) => (Math.abs(v) < 0.005 ? 'C' : v < 0 ? `L ${Math.round(-v * 100)}` : `R ${Math.round(v * 100)}`)}
            onStart={live.begin} onChange={(v) => live.track(track.id, (t) => { t.pan = Math.abs(v) < 0.03 ? 0 : v; })} />
          <div className="rounded-[14px] bg-fill p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Equalizzatore</span>
              <Toggle checked={eq.enabled} onChange={(v) => set((t) => { t.eq.enabled = v; })} label="Equalizzatore" />
            </div>
            <div className={cx('space-y-2 transition-opacity', !eq.enabled && 'pointer-events-none opacity-40')}>
              <div className="flex items-center justify-between text-[13px]"><span className="text-fg2">Filtro passa-alto 80 Hz</span><Toggle checked={eq.lowCut} onChange={(v) => set((t) => { t.eq.lowCut = v; })} /></div>
              <Slider label="Bassi · 120 Hz" min={-12} max={12} step={0.1} value={eq.lowGain} defaultValue={0} format={formatDb} onStart={live.begin} onChange={(v) => live.track(track.id, (t) => { t.eq.lowGain = v; })} />
              <Slider label="Medi · guadagno" min={-12} max={12} step={0.1} value={eq.midGain} defaultValue={0} format={formatDb} onStart={live.begin} onChange={(v) => live.track(track.id, (t) => { t.eq.midGain = v; })} />
              <Slider label="Medi · frequenza" min={0} max={1} step={0.001} value={Math.log(eq.midFreq / 200) / Math.log(40)} defaultValue={Math.log(5) / Math.log(40)}
                format={() => (eq.midFreq >= 1000 ? `${(eq.midFreq / 1000).toFixed(2)} kHz` : `${Math.round(eq.midFreq)} Hz`)}
                onStart={live.begin} onChange={(v) => live.track(track.id, (t) => { t.eq.midFreq = Math.round(200 * Math.pow(40, v)); })} />
              <Slider label="Acuti · 6 kHz" min={-12} max={12} step={0.1} value={eq.highGain} defaultValue={0} format={formatDb} onStart={live.begin} onChange={(v) => live.track(track.id, (t) => { t.eq.highGain = v; })} />
            </div>
          </div>
        </>
      ) : (
        <Button size="sm" className="w-full" onClick={() => set((t) => { t.mute = !t.mute; })}>{track.mute ? 'Mostra angolo' : 'Nascondi angolo'}</Button>
      )}
    </Section>
  );
}

function CutPanel({ tlKey, cutId }: { tlKey: TimelineKey; cutId: string }) {
  const tl = useProject((s) => s.project![tlKey]);
  const cut = tl.cuts.find((c) => c.id === cutId)!;
  const angles = tl.tracks.filter((t) => t.kind === 'video');
  const set = (fn: (c: typeof cut) => void) => useProject.getState().edit(tlKey, (d) => { const c = d.cuts.find((x) => x.id === cutId); if (c) fn(c); d.cuts.sort((a, b) => a.time - b.time); });
  return (
    <Section title="Stacco multicam" right={<button className="press rounded-full p-1.5 text-danger hover:bg-fill" title="Elimina stacco" onClick={() => Commands.delete(tlKey)}><IconTrash size={18} /></button>}>
      <TimeField label="Tempo" value={cut.time} onCommit={(v) => set((c) => { c.time = Math.max(0, v); })} />
      <div className="grid grid-cols-2 gap-2">
        {angles.map((a) => (
          <button key={a.id} onClick={() => set((c) => { c.trackId = a.id; })}
            className={cx('press flex h-9 items-center gap-2 rounded-[10px] px-2.5 text-[13px] font-medium', cut.trackId === a.id ? 'bg-accent text-white' : 'bg-fill')}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: a.color }} /><span className="truncate">{a.name}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function MasterPanel({ tlKey }: { tlKey: TimelineKey }) {
  const master = useProject((s) => s.project![tlKey].masterVolume);
  const s = useProject.getState;
  return (
    <Section title="Master">
      <Slider label="Volume generale" min={-60} max={6} step={0.1} value={Math.max(-60, gainToDb(master))} defaultValue={0}
        format={(v) => (v <= -60 ? '−∞ dB' : formatDb(v))} onStart={() => s().checkpoint(tlKey)}
        onChange={(v) => s().edit(tlKey, (d) => { d.masterVolume = v <= -60 ? 0 : dbToGain(v); }, { history: false })} />
    </Section>
  );
}
