import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { WorkoutPhoto } from '../types/tracker';

// Web (development): no file system, so a small resized copy is kept as a data: URI in the photo itself.

const MAX_SIDE = 640;

export async function storePhoto(
  _workoutId: string,
  _photoId: string,
  sourceUri: string,
  width: number,
  height: number,
): Promise<{ uri: string; width: number; height: number }> {
  const context = ImageManipulator.manipulate(sourceUri);
  const scale = width && height ? Math.min(1, MAX_SIDE / Math.max(width, height)) : 1;
  if (scale < 1) context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG, base64: true });
  return { uri: `data:image/jpeg;base64,${saved.base64}`, width: saved.width, height: saved.height };
}

export async function photoDataUri(photo: WorkoutPhoto): Promise<string | null> {
  return photo.uri.startsWith('data:') ? photo.uri : null;
}

export function deletePhotoFile(_photo: WorkoutPhoto): void {}

export function deleteWorkoutPhotos(_workoutId: string): void {}
