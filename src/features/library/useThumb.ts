import { useEffect, useState } from 'react';
import { db } from '@/lib/db';

const urls = new Map<string, string>();

/** Object URL of a document's first-page thumbnail (cached for the session). */
export function useThumb(fileId: string) {
  const [url, setUrl] = useState(() => urls.get(fileId) ?? null);
  useEffect(() => {
    if (urls.has(fileId)) { setUrl(urls.get(fileId)!); return; }
    let alive = true;
    db().then((d) => d.get('thumbs', fileId)).then((r) => {
      if (!r || !alive) return;
      const u = URL.createObjectURL(r.blob);
      urls.set(fileId, u);
      setUrl(u);
    }).catch(() => {});
    return () => { alive = false; };
  }, [fileId]);
  return url;
}
