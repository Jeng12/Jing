import { useEffect, useState } from 'react';
import { TrackPoint, Workout } from '../types/tracker';
import { useTracker } from './TrackerContext';
import { useWorkout } from './WorkoutContext';
import { loadTrack } from '../services/trackStore';
import { pointsFromRoute } from '../utils/mapHtml';

/**
 * A saved workout (by id) or the unsaved draft (no id), with its full track: from trackStore, the draft's track,
 * or the old route outline. `points` is undefined while loading and null when there is no route.
 */
export function useWorkoutTrack(workoutId?: string): { workout: Workout | undefined; points: TrackPoint[] | null | undefined } {
  const { data } = useTracker();
  const { draft, draftTrack } = useWorkout();
  const [points, setPoints] = useState<TrackPoint[] | null | undefined>(undefined);
  const workout = workoutId ? data.workouts.find(w => w.id === workoutId) : draft ?? undefined;

  useEffect(() => {
    if (!workout) return;
    const fallback = workout.route && workout.route.length > 1 ? pointsFromRoute(workout.route) : null;
    if (!workoutId) return setPoints(draftTrack ?? fallback);
    if (!workout.hasTrack) return setPoints(fallback);
    let cancelled = false;
    loadTrack(workout.id).then(p => !cancelled && setPoints(p ?? fallback));
    return () => {
      cancelled = true;
    };
  }, [workout?.id, workout?.durationSec, workout?.hasTrack]); // eslint-disable-line react-hooks/exhaustive-deps

  return { workout, points };
}
