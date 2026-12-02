import { useEffect, useState } from 'react';
import { canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { collectGarbage, requestPersistence, storageEstimate } from '@/lib/db';
import { formatBytes } from '@/lib/format';
import { toast, useApp, type Accent, type ThemePref } from '@/store/appStore';
import { Button, Field, Group, Segmented, Toggle, cx } from '@/ui/controls';

interface Caps { label: string; ok: boolean | null; note: string }

export function Settings() {
  const s = useApp((x) => x.settings);
  const update = useApp((x) => x.updateSettings);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageEstimate>>>(null);
  const [caps, setCaps] = useState<Caps[]>([]);
  const refresh = () => storageEstimate().then(setStorage);

  useEffect(() => {
    void refresh();
    (async () => {
      const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const list: Caps[] = [
        { label: 'App installata (schermata Home)', ok: standalone, note: standalone ? 'In esecuzione come app' : 'In Safari: Condividi → Aggiungi alla schermata Home' },
        { label: 'Funzionamento offline', ok: 'serviceWorker' in navigator, note: 'Service Worker' },
        { label: 'Archiviazione locale', ok: 'indexedDB' in window, note: 'IndexedDB' },
        { label: 'Motore audio', ok: 'AudioContext' in window, note: 'Web Audio API' },
        { label: 'Export video H.264', ok: 'VideoEncoder' in window ? await canEncodeVideo('avc', { width: 1920, height: 1080 }).catch(() => false) : false, note: 'WebCodecs – iPadOS 16.4+' },
        { label: 'Audio AAC nei video', ok: 'AudioEncoder' in window ? await canEncodeAudio('aac').catch(() => false) : false, note: 'Se assente si usa MP3 nel file MP4' },
        { label: 'Condivisione file', ok: !!navigator.canShare, note: 'Salva su File / Foto' },
      ];
      setCaps(list);
    })();
  }, []);

  const themes: { value: ThemePref; label: string }[] = [{ value: 'system', label: 'Automatico' }, { value: 'light', label: 'Chiaro' }, { value: 'dark', label: 'Scuro' }];
  const accents: { value: Accent; color: string; label: string }[] = [
    { value: 'blue', color: '#0a84ff', label: 'Blu' }, { value: 'indigo', color: '#5e5ce6', label: 'Indaco' },
    { value: 'gold', color: '#c9a227', label: 'Oro' }, { value: 'crimson', color: '#d1344b', label: 'Cremisi' },
  ];

  return (
    <div className="scroll-y h-full px-6 pt-[max(24px,env(safe-area-inset-top))] pb-28 md:px-10">
      <div className="mx-auto max-w-2xl">
        <p className="text-[13px] font-semibold tracking-wide text-accent uppercase">Classical Studio</p>
        <h1 className="mb-6 text-[34px] font-bold tracking-tight">Settings</h1>

        <Group title="Aspetto">
          <Field label="Tema"><Segmented value={s.theme} onChange={(v) => update({ theme: v })} options={themes} /></Field>
          <Field label="Colore di accento">
            <div className="flex gap-2.5">
              {accents.map((a) => (
                <button key={a.value} aria-label={a.label} title={a.label} onClick={() => update({ accent: a.value })}
                  className={cx('press h-8 w-8 rounded-full ring-offset-2 ring-offset-[var(--bg-elev)]', s.accent === a.value && 'ring-2 ring-[var(--text-3)]')} style={{ background: a.color }} />
              ))}
            </div>
          </Field>
        </Group>

        <Group title="Editing">
          <Field label="Aggancio magnetico" hint="Le clip si agganciano a bordi, testina e stacchi"><Toggle checked={s.snapping} onChange={(v) => update({ snapping: v })} /></Field>
          <Field label="Segui la testina" hint="La timeline scorre durante la riproduzione"><Toggle checked={s.autoFollow} onChange={(v) => update({ autoFollow: v })} /></Field>
        </Group>

        <Group title="Esportazione audio predefinita">
          <Field label="Frequenza di campionamento">
            <Segmented value={s.exportSampleRate} onChange={(v) => update({ exportSampleRate: v })} options={[{ value: 44100, label: '44.1' }, { value: 48000, label: '48' }, { value: 96000, label: '96 kHz' }]} />
          </Field>
          <Field label="Risoluzione WAV">
            <Segmented value={s.exportBitDepth} onChange={(v) => update({ exportBitDepth: v })} options={[{ value: 16, label: '16' }, { value: 24, label: '24' }, { value: 32, label: '32f' }]} />
          </Field>
        </Group>

        <Group title="Archiviazione" footer="Progetti e file restano solo su questo dispositivo. I file originali non vengono mai modificati.">
          <Field label="Spazio usato" hint={storage ? `Disponibile: ${formatBytes(storage.quota)}` : 'Non disponibile'}>
            <span className="text-[15px] text-fg2">{storage ? formatBytes(storage.usage) : '—'}</span>
          </Field>
          <Field label="Archiviazione persistente" hint="Impedisce al sistema di cancellare i dati quando lo spazio scarseggia">
            {storage?.persisted ? <span className="text-[15px] text-success">Attiva</span>
              : <Button size="sm" onClick={async () => { const ok = await requestPersistence(); toast({ kind: ok ? 'success' : 'info', title: ok ? 'Archiviazione persistente attiva' : 'Il sistema non ha concesso la persistenza', message: ok ? undefined : 'Installa l’app sulla schermata Home per una maggiore protezione dei dati.' }); void refresh(); }}>Attiva</Button>}
          </Field>
          <Field label="Pulisci media inutilizzati" hint="Elimina i file non usati da nessun progetto">
            <Button size="sm" onClick={async () => { const n = await collectGarbage(); toast({ kind: 'success', title: n ? `Liberati ${formatBytes(n)}` : 'Nessun file da eliminare' }); void refresh(); }}>Pulisci</Button>
          </Field>
        </Group>

        <Group title="Compatibilità di questo dispositivo">
          {caps.map((c) => (
            <Field key={c.label} label={c.label} hint={c.note}>
              <span className={cx('text-[15px] font-medium', c.ok ? 'text-success' : 'text-warning')}>{c.ok ? 'Sì' : 'No'}</span>
            </Field>
          ))}
        </Group>

        <Group title="Scorciatoie da tastiera">
          {[
            ['Spazio', 'Play / Pausa'], ['S  o  ⌘B', 'Dividi alla testina'], ['⌘Z / ⇧⌘Z', 'Annulla / Ripeti'], ['⌘C  ⌘X  ⌘V', 'Copia, taglia, incolla alla testina'],
            ['⌫', 'Elimina selezione'], ['← →', 'Sposta la testina (⇧ = 1 s)'], ['⌥← ⌥→', 'Sposta la clip selezionata (fotogramma / 10 ms)'],
            ['+  −  Z', 'Zoom avanti, indietro, adatta'], ['1 … 9', 'Multicam: taglia sull’inquadratura'], ['Invio', 'Torna all’inizio'],
          ].map(([k, v]) => <Field key={k} label={v}><kbd className="rounded-[6px] bg-fill px-2 py-1 font-mono text-[12px]">{k}</kbd></Field>)}
        </Group>

        <p className="pb-4 text-center text-[12px] text-fg3">Classical Studio 1.0 · Funziona offline · Nessun dato lascia il dispositivo</p>
      </div>
    </div>
  );
}
