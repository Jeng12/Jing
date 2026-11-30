import AsyncStorage from '@react-native-async-storage/async-storage';
import { TrackPoint } from '../types/tracker';

// Full GPS tracks live under their own key per workout, so the main tracker entry stays small.

const keyFor = (workoutId: string) => `jing.track.${workoutId}`;

export async function saveTrack(workoutId: string, points: TrackPoint[]): Promise<void> {
  await AsyncStorage.setItem(keyFor(workoutId), JSON.stringify(points));
}

export async function loadTrack(workoutId: string): Promise<TrackPoint[] | null> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(workoutId));
    return raw ? (JSON.parse(raw) as TrackPoint[]) : null;
  } catch {
    return null;
  }
}

export async function deleteTrack(workoutId: string): Promise<void> {
  await AsyncStorage.removeItem(keyFor(workoutId)).catch(() => undefined);
}
