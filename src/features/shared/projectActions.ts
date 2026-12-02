/** High-level project actions shared by Dashboard and studios. */
import { AudioEngine } from '@/engine/audio/AudioEngine';
import { MediaLibrary, useMedia } from '@/engine/media/mediaLibrary';
import { ProjectsDB } from '@/lib/db';
import { uid } from '@/lib/id';
import { createClip, createProject, createTrack, duplicateProject } from '@/lib/projectFactory';
import { toast, useApp, type Section } from '@/store/appStore';
import { useProject } from '@/store/projectStore';
import type { MediaAsset, Project, Timeline } from '@/types/project';

export async function openProject(id: string, section: Section = 'audio') {
  const cur = useProject.getState();
  if (cur.project?.id !== id) {
    AudioEngine.stop();
    await cur.saveNow();
    const p = await ProjectsDB.get(id);
    if (!p) { toast({ kind: 'error', title: 'Progetto non trovato' }); return; }
    useProject.getState().open(p);
    MediaLibrary.retainOnly(p.assetIds);
    void MediaLibrary.loadProjectAssets(p.assetIds);
  }
  const p = useProject.getState().project!;
  // open the studio that has content (video first if it has video)
  if (section === 'audio' && !p.audio.tracks.length && p.video.tracks.length) section = 'video';
  useApp.getState().setSection(section);
}

export async function newProject(name: string): Promise<Project> {
  const p = createProject(name);
  await ProjectsDB.put(p);
  return p;
}

export async function duplicate(id: string) {
  if (useProject.getState().project?.id === id) await useProject.getState().saveNow();
  const p = await ProjectsDB.get(id);
  if (!p) return;
  const copy = duplicateProject(p);
  await ProjectsDB.put(copy);
  return copy;
}

export async function removeProject(id: string) {
  if (useProject.getState().project?.id === id) { AudioEngine.stop(); useProject.getState().close(); }
  await ProjectsDB.delete(id);
}

export async function renameProject(id: string, name: string) {
  const open = useProject.getState().project;
  if (open?.id === id) { useProject.getState().editProject((d) => { d.name = name; }); return; }
  const p = await ProjectsDB.get(id);
  if (p) await ProjectsDB.put({ ...p, name, updatedAt: Date.now() });
}

export interface ImportStatus { message: string; index: number; total: number }

function addAssetsToProject(assets: MediaAsset[]) {
  useProject.getState().editProject((d) => {
    for (const a of assets) if (!d.assetIds.includes(a.id)) d.assetIds.push(a.id);
    if (!d.thumbnail) d.thumbnail = assets.find((a) => a.thumbnail)?.thumbnail;
  }, { history: false });
}

async function runImport(files: File[], onStatus: (s: ImportStatus | null) => void) {
  onStatus({ message: 'Preparazione…', index: 0, total: files.length });
  try {
    const { assets, failed } = await MediaLibrary.importFiles(files, (message, index, total) => onStatus({ message, index, total }));
    for (const f of failed) toast({ kind: 'error', title: `Impossibile importare «${f.name}»`, message: f.error });
    if (assets.length) toast({ kind: 'success', title: assets.length === 1 ? 'File importato' : `${assets.length} file importati` });
    return assets;
  } finally {
    onStatus(null);
  }
}

/** Audio Studio: every file becomes its own track, starting at `at` (multi-mic sessions line up at 0). */
export async function importToAudio(files: File[], at: number, onStatus: (s: ImportStatus | null) => void) {
  const assets = await runImport(files, onStatus);
  const audible = assets.filter((a) => a.hasAudio);
  if (!audible.length) { if (assets.length) toast({ kind: 'error', title: 'Nessuna traccia audio nei file selezionati' }); return; }
  addAssetsToProject(audible);
  useProject.getState().edit('audio', (tl) => {
    for (const a of audible) {
      const tr = createTrack('audio', a.name, tl.tracks.length);
      tr.clips.push(createClip({ assetId: a.id, name: a.name, start: at, offset: 0, duration: a.duration }));
      tl.tracks.push(tr);
    }
  });
}

/**
 * Video Studio: a video becomes a camera angle (video track) plus its linked
 * camera-audio clip; an audio file becomes an external audio track.
 */
export async function importToVideo(files: File[], at: number, onStatus: (s: ImportStatus | null) => void) {
  const assets = await runImport(files, onStatus);
  if (!assets.length) return [];
  addAssetsToProject(assets);
  const project = useProject.getState().project!;
  const firstVideo = assets.find((a) => a.kind === 'video');
  const noVideoYet = !project.video.tracks.some((t) => t.kind === 'video' && t.clips.length);
  if (firstVideo && noVideoYet && firstVideo.width && firstVideo.height) {
    useProject.getState().editProject((d) => {
      d.videoSettings = { width: firstVideo.width!, height: firstVideo.height!, fps: Math.round(firstVideo.fps || 30) };
    }, { history: false });
  }
  const created: string[] = [];
  useProject.getState().edit('video', (tl: Timeline) => {
    for (const a of assets) {
      if (a.kind === 'video') {
        const angle = tl.tracks.filter((t) => t.kind === 'video').length + 1;
        const vt = createTrack('video', `Camera ${angle}`, tl.tracks.length);
        const linkId = a.hasAudio ? uid() : undefined;
        const vc = createClip({ assetId: a.id, name: a.name, start: at, offset: 0, duration: a.duration, linkId });
        vt.clips.push(vc);
        // video tracks are kept above audio tracks
        const firstAudio = tl.tracks.findIndex((t) => t.kind === 'audio');
        tl.tracks.splice(firstAudio < 0 ? tl.tracks.length : firstAudio, 0, vt);
        created.push(vc.id);
        if (a.hasAudio) {
          const at2 = createTrack('audio', `Audio camera ${angle}`, tl.tracks.length);
          at2.clips.push(createClip({ assetId: a.id, name: a.name, start: at, offset: 0, duration: a.duration, linkId }));
          tl.tracks.push(at2);
        }
      } else if (a.hasAudio) {
        const tr = createTrack('audio', a.name, tl.tracks.length);
        const c = createClip({ assetId: a.id, name: a.name, start: at, offset: 0, duration: a.duration });
        tr.clips.push(c);
        tl.tracks.push(tr);
        created.push(c.id);
      }
    }
  });
  return created;
}

export const assetOf = (id: string) => useMedia.getState().assets[id];
