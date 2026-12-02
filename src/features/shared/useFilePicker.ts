import { useCallback, useRef } from 'react';

/** Opens the system file picker (on iPad: the Files app). */
export function useFilePicker(accept: string, onFiles: (files: File[]) => void) {
  const cb = useRef(onFiles);
  cb.current = onFiles;
  return useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = accept;
    input.style.display = 'none';
    input.onchange = () => { const files = [...(input.files ?? [])]; input.remove(); if (files.length) cb.current(files); };
    document.body.appendChild(input);
    input.click();
  }, [accept]);
}

export const AUDIO_ACCEPT = 'audio/*,.wav,.wave,.mp3,.aac,.m4a,.flac,.aif,.aiff,.caf';
export const MEDIA_ACCEPT = 'video/*,audio/*,.mp4,.mov,.m4v,.wav,.mp3,.aac,.m4a,.flac,.aif,.aiff';
