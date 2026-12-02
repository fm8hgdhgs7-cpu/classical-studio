# Classical Studio

Montaggio audio e video professionale per musicisti classici: registrazioni di concerti, audizioni, esami e recital.
È una Progressive Web App che funziona da Safari su iPad, si installa sulla schermata Home e lavora offline.
Tutto viene elaborato sul dispositivo e nessun dato viene inviato a un server.

## Funzioni

**Projects**: crea, apri, rinomina, duplica ed elimina progetti (con conferma). Ogni progetto ha miniatura, durata e numero di tracce, e il salvataggio è automatico con indicatore di stato.

**Audio Studio**
- Importazione di WAV, MP3, AAC, M4A, FLAC e AIFF dall'app File, anche di più file insieme, o con drag & drop.
- Timeline multitraccia virtualizzata, con waveform da panoramica fino al singolo campione.
- Gesti: pinch per lo zoom, trascinamento per scorrere, sposta, trim dai bordi e maniglie per i fade.
- Split, copia, taglia, incolla, elimina e aggancio magnetico (snapping) a bordi e testina.
- Fade a potenza costante, guadagno clip, normalizzazione a −1 dBFS.
- Per ogni traccia: volume, pan, mute, solo ed EQ a 3 bande con passa-alto a 80 Hz.
- Volume master, meter stereo con peak-hold e indicatore di clip.
- Undo/Redo fino a 200 passi e scorciatoie da tastiera (Magic Keyboard).
- Export WAV 16/24/32-bit float da 44,1 a 96 kHz, oppure MP3 a 192–320 kbps.

**Video Studio**
- Importazione di MP4 e MOV. Ogni camera diventa un'inquadratura e il suo audio una clip collegata.
- Anteprima sincronizzata sull'orologio audio, con compensazione della latenza di uscita.
- Taglio, divisione e spostamento delle clip. Separazione dell'audio dal video ed eliminazione dell'audio originale.
- Sostituzione dell'audio della camera con una registrazione esterna sincronizzata.
- **Multicam**: sincronizzazione automatica delle riprese e scelta dell'audio principale. Si taglia dal vivo toccando le inquadrature o con i tasti 1–9, e gli stacchi restano modificabili nella corsia «Regia».
- Export video H.264 in 720p, 1080p, 4K o risoluzione originale.

**Sincronizzazione automatica**: cross-correlazione con FFT degli attacchi delle note, poi rifinitura sulla forma d'onda a 24 kHz con interpolazione sub-campione. Nei test l'errore misurato è stato di 0,1 ms tra registratore e camere.

## Architettura

```
src/
  types/          modello dati (Project, Timeline, Track, Clip, Cut)
  lib/            IndexedDB, formattazione, fabbrica dei progetti
  store/          stato app/impostazioni, progetto + undo/redo + autosave
  engine/
    audio/        Audio Engine: grafo condiviso playback/export, riproduzione
    media/        import, analisi file, decodifica in streaming, cache
    waveform/     picchi multi-risoluzione e renderer canvas
    sync/         Synchronization Engine (Web Worker FFT)
    export/       Export Engine (mixdown a finestre, WAV worker, MP3, video)
  features/
    dashboard/    Projects
    audio/        Audio Studio
    video/        Video Studio, anteprima, multicam
    timeline/     timeline condivisa, operazioni di editing pure
    inspector/    pannello proprietà
    transport/    trasporto e meter
    export/       finestra di esportazione
    settings/     Settings
    shell/        navigazione, tema
  ui/             componenti Liquid Glass, icone, overlay
```

Le scelte principali:
- **Un solo grafo audio** per l'ascolto e per l'export: quello che si sente è esattamente quello che si esporta.
- **L'orologio master è l'AudioContext**: il video lo segue, corregge le piccole derive con `playbackRate` e le grandi con un seek.
- **Gli originali non vengono mai toccati**: ogni modifica è non distruttiva.
- **L'export avviene a finestre di 10 s**, così le registrazioni lunghe tengono sotto controllo la memoria.

## Compatibilità iPad / Safari

| Funzione | Requisito |
|---|---|
| Editing audio, export WAV/MP3 | Safari 16.4+ (iPadOS 16.4+) |
| Export video H.264 | WebCodecs `VideoEncoder`: iPadOS 16.4+ |
| Audio AAC nel video | Se Safari non offre l'encoder AAC, l'export diventa **MOV con audio PCM lossless**, compatibile con Foto, QuickTime, iMovie e Final Cut |
| Audio con interruttore silenzioso attivo | `navigator.audioSession` (iPadOS 17+) |

Limiti noti, con le alternative adottate:
- L'audio decodificato resta in memoria (circa 23 MB al minuto per traccia stereo a 48 kHz). Per sessioni molto lunghe su iPad con poca RAM conviene dividere il concerto in più progetti.
- Il file video esportato viene assemblato in memoria prima del salvataggio. Per concerti molto lunghi usa 1080p o 720p.
- Su iPad il salvataggio passa dal pannello Condividi («Salva su File» / «Salva video»), perché Safari non permette di scrivere direttamente nelle cartelle.

## Sviluppo

```bash
npm install
npm run dev        # server di sviluppo (raggiungibile dall'iPad sulla stessa rete)
npm run build      # build di produzione + service worker
npm run preview
```

## Pubblicazione (per usarla su iPad)

1. Carica il repository su GitHub e attiva **Settings → Pages → Source: GitHub Actions**.
2. A ogni push su `main` il workflow `.github/workflows/deploy.yml` pubblica l'app su `https://<utente>.github.io/<repo>/`.
3. Su iPad apri il link in Safari, poi **Condividi → Aggiungi alla schermata Home**.
