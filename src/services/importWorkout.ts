import { TrackPoint, TrackerGoals, Workout } from '../types/tracker';
import { ParsedActivity, fileFingerprint, parseActivityFile, sportFromName } from '../utils/activityImport';
import { compactTrack, heartRateStats, trackStats } from '../utils/track';
import { estimateCalories } from '../utils/sports';
import { dateKey } from '../utils/trackerStats';
import type { WatchSession, WatchSessionImport } from './healthConnect';
import { GarminActivity, downloadGarminActivityFile } from './garminApi';

// Turns imported activities into Jing workouts plus a storable track.

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export interface ImportedWorkout {
  workout: Workout;
  points: TrackPoint[] | null;
}

export function workoutFromFile(parsed: ParsedActivity, goals: TrackerGoals): ImportedWorkout {
  const stats = trackStats(parsed.points, goals.maxHeartRate);
  const durationSec = parsed.durationSec ?? stats.durationSec;
  const started = new Date(parsed.startedAt);
  return {
    workout: {
      id: newId(),
      sport: parsed.sport,
      title: parsed.title,
      date: dateKey(started),
      startedAt: started.toISOString(),
      endedAt: new Date(started.getTime() + Math.max(durationSec, stats.durationSec) * 1000).toISOString(),
      durationSec,
      distanceM: Math.round(parsed.distanceM ?? stats.distanceM) || undefined,
      calories: Math.round(parsed.calories ?? estimateCalories(parsed.sport, durationSec, goals.weightKg)),
      elevationGainM: stats.elevationGainM,
      avgHeartRate: stats.avgHeartRate,
      maxHeartRate: stats.maxHeartRate,
      zoneSeconds: stats.zoneSeconds,
      heartRateSeries: stats.heartRateSeries,
      route: stats.route.length > 1 ? stats.route : undefined,
      source: 'file',
      externalId: fileFingerprint(parsed),
      hasTrack: true,
    },
    points: compactTrack(parsed.points),
  };
}

export function workoutFromSession(session: WatchSession, data: WatchSessionImport, goals: TrackerGoals): ImportedWorkout {
  const started = new Date(session.startedAt);
  const durationSec = Math.max(0, Math.round((new Date(session.endedAt).getTime() - started.getTime()) / 1000));
  const stats = data.points ? trackStats(data.points, goals.maxHeartRate) : null;
  // Heart rate from all samples during the session is more complete than the values matched to route points.
  const hr = data.heartRate.length ? heartRateStats(data.heartRate, goals.maxHeartRate) : {};
  return {
    workout: {
      id: newId(),
      sport: session.sport,
      title: session.title,
      date: dateKey(started),
      startedAt: started.toISOString(),
      endedAt: session.endedAt,
      durationSec,
      distanceM: Math.round(data.distanceM ?? stats?.distanceM ?? 0) || undefined,
      calories: data.calories ?? estimateCalories(session.sport, durationSec, goals.weightKg),
      elevationGainM: stats?.elevationGainM,
      avgHeartRate: hr.avgHeartRate ?? stats?.avgHeartRate,
      maxHeartRate: hr.maxHeartRate ?? stats?.maxHeartRate,
      zoneSeconds: hr.zoneSeconds ?? stats?.zoneSeconds,
      heartRateSeries: hr.heartRateSeries ?? stats?.heartRateSeries,
      route: stats && stats.route.length > 1 ? stats.route : undefined,
      source: session.fromGarmin ? 'garmin' : 'healthconnect',
      externalId: `hc:${session.id}`,
      hasTrack: !!data.points,
    },
    points: data.points ? compactTrack(data.points) : null,
  };
}

/** Start times this close are taken to be the same activity (a watch file and its Health Connect copy, say). */
const SAME_ACTIVITY_MS = 3 * 60 * 1000;

/** A workout already in Jing that is the same activity as one starting at `startedAt`. */
export function findSameActivity(workouts: Workout[], startedAt: string): Workout | undefined {
  const t = new Date(startedAt).getTime();
  return workouts.find(w => Math.abs(new Date(w.startedAt).getTime() - t) <= SAME_ACTIVITY_MS);
}

/**
 * Puts an imported route on a workout already in Jing, for example a Garmin activity that came through
 * Health Connect without its map. The workout keeps its id, title, notes, sport and stats; the route,
 * elevation and any stats it was missing come from the import.
 */
export function addRouteTo(existing: Workout, imported: ImportedWorkout): ImportedWorkout {
  const w = imported.workout;
  return {
    workout: {
      ...existing,
      title: existing.title ?? w.title,
      distanceM: existing.distanceM ?? w.distanceM,
      elevationGainM: w.elevationGainM ?? existing.elevationGainM,
      avgHeartRate: existing.avgHeartRate ?? w.avgHeartRate,
      maxHeartRate: existing.maxHeartRate ?? w.maxHeartRate,
      zoneSeconds: existing.zoneSeconds ?? w.zoneSeconds,
      heartRateSeries: existing.heartRateSeries ?? w.heartRateSeries,
      route: w.route ?? existing.route,
      hasTrack: !!imported.points || existing.hasTrack,
    },
    points: imported.points,
  };
}

/**
 * A Garmin Connect activity as a Jing workout: from its FIT file when that has a GPS track (map, heart rate
 * and elevation per point), otherwise from Garmin's summary alone.
 */
export function workoutFromGarmin(activity: GarminActivity, parsed: ParsedActivity | null, goals: TrackerGoals): ImportedWorkout {
  const sport = sportFromName(activity.typeKey);
  if (parsed) {
    const { workout, points } = workoutFromFile(parsed, goals);
    return {
      workout: {
        ...workout,
        sport: sport === 'other' ? workout.sport : sport,
        title: activity.name ?? workout.title,
        calories: activity.calories ?? workout.calories,
        distanceM: workout.distanceM ?? activity.distanceM,
        avgHeartRate: workout.avgHeartRate ?? activity.avgHeartRate,
        maxHeartRate: workout.maxHeartRate ?? activity.maxHeartRate,
        zoneSeconds: workout.zoneSeconds ?? activity.zoneSeconds,
        source: 'garmin',
        externalId: `gc:${activity.id}`,
      },
      points,
    };
  }
  const started = new Date(activity.startedAt);
  const durationSec = activity.durationSec;
  return {
    workout: {
      id: newId(),
      sport,
      title: activity.name,
      date: dateKey(started),
      startedAt: started.toISOString(),
      endedAt: new Date(started.getTime() + durationSec * 1000).toISOString(),
      durationSec,
      distanceM: activity.distanceM,
      calories: activity.calories ?? estimateCalories(sport, durationSec, goals.weightKg),
      elevationGainM: activity.elevationGainM,
      avgHeartRate: activity.avgHeartRate,
      maxHeartRate: activity.maxHeartRate,
      zoneSeconds: activity.zoneSeconds,
      source: 'garmin',
      externalId: `gc:${activity.id}`,
      hasTrack: false,
    },
    points: null,
  };
}

/**
 * Downloads a Garmin Connect activity's FIT file and turns it into a workout. Garmin errors (key, network)
 * are thrown. A file without a GPS track (treadmill, gym) gives a workout from the summary, and
 * `fileProblem` says why there is no map when Garmin said the activity has GPS.
 */
export async function fetchGarminWorkout(
  key: string,
  activity: GarminActivity,
  goals: TrackerGoals,
): Promise<ImportedWorkout & { fileProblem?: string }> {
  if (activity.hasGps === false) return workoutFromGarmin(activity, null, goals);
  const file = await downloadGarminActivityFile(key, activity.id);
  try {
    return workoutFromGarmin(activity, parseActivityFile(file.name, file.bytes), goals);
  } catch (e) {
    const fileProblem = activity.hasGps ? (e instanceof Error ? e.message : String(e)) : undefined;
    return { ...workoutFromGarmin(activity, null, goals), fileProblem };
  }
}
