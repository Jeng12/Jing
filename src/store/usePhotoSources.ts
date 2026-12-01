import { useEffect, useState } from 'react';
import { WorkoutPhoto } from '../types/tracker';
import { photoDataUri } from '../services/photoStore';
import type { MapPhoto } from '../utils/mapHtml';

/** A workout's photos as data: URIs for the map page, reloaded when a photo is added, moved or removed. */
export function usePhotoSources(photos: WorkoutPhoto[] | undefined): MapPhoto[] {
  const key = (photos ?? []).map(p => `${p.id}@${p.at}`).join('|');
  const [sources, setSources] = useState<MapPhoto[]>([]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      (photos ?? []).map(async (p): Promise<MapPhoto | null> => {
        const src = await photoDataUri(p);
        return src ? { id: p.id, at: p.at, src, w: p.width, h: p.height } : null;
      }),
    ).then(list => {
      if (!cancelled) setSources(list.filter((p): p is MapPhoto => !!p));
    });
    return () => {
      cancelled = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return sources;
}
