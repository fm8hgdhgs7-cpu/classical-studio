/**
 * Saves a file. On iPad the share sheet is used ("Save to Files", AirDrop, Mail…), because
 * Safari cannot write into folders directly; elsewhere the file is downloaded.
 */
export async function saveFile(blob: Blob, filename: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const touch = navigator.maxTouchPoints > 1;
  if (touch && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'downloaded';
}

export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Classico';
