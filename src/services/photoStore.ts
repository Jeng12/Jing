import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { WorkoutPhoto } from '../types/tracker';

// Workout photos on the phone: a resized copy of each picked image in the app's own storage
// (photos/<workout id>/<photo id>.jpg), so it stays even if the original is deleted from the gallery.
// Web resolves to photoStore.web.ts.

/** Longest side of a kept photo: sharp in the flyby and the video, small enough to load fast. */
const MAX_SIDE = 1280;

function folder(workoutId: string): Directory {
  return new Directory(Paths.document, 'photos', workoutId);
}

export async function storePhoto(
  workoutId: string,
  photoId: string,
  sourceUri: string,
  width: number,
  height: number,
): Promise<{ uri: string; width: number; height: number }> {
  const context = ImageManipulator.manipulate(sourceUri);
  const scale = width && height ? Math.min(1, MAX_SIDE / Math.max(width, height)) : 1;
  if (scale < 1) context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  const dir = folder(workoutId);
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${photoId}.jpg`);
  if (target.exists) target.delete();
  new File(saved.uri).move(target);
  return { uri: target.uri, width: saved.width, height: saved.height };
}

const cache = new Map<string, string>();

/** The photo as a data: URI, for the map page (which cannot read the app's files). */
export async function photoDataUri(photo: WorkoutPhoto): Promise<string | null> {
  const hit = cache.get(photo.uri);
  if (hit) return hit;
  try {
    const data = `data:image/jpeg;base64,${await new File(photo.uri).base64()}`;
    cache.set(photo.uri, data);
    return data;
  } catch {
    return null;
  }
}

export function deletePhotoFile(photo: WorkoutPhoto): void {
  cache.delete(photo.uri);
  try {
    const file = new File(photo.uri);
    if (file.exists) file.delete();
  } catch {
    // already gone
  }
}

export function deleteWorkoutPhotos(workoutId: string): void {
  try {
    const dir = folder(workoutId);
    if (dir.exists) dir.delete();
  } catch {
    // nothing to delete
  }
}
