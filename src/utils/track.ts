import { TrackPoint, Workout } from '../types/tracker';
import { distanceMeters, thin } from './geo';
import { heartRateZone } from './heartRate';

const MAX_SPEED_MPS = 40; // faster jumps between points are GPS glitches
const MAX_STORED_POINTS = 1500;
const ROUTE_SUMMARY_POINTS = 400;
const ELEVATION_NOISE_M = 3; // ignore climbs smaller than this between points

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

/** Rounds coordinates (~1 m), times and heart rate so long tracks stay small, and thins to a storable size. */
export function compactTrack(points: TrackPoint[]): TrackPoint[] {
  return thin(points, MAX_STORED_POINTS).map(([t, lat, lon, hr, ele]) => [
    Math.round(t),
    round(lat, 5),
    round(lon, 5),
    hr === null ? null : Math.round(hr),
    ele === null ? null : round(ele, 1),
  ]);
}

/** Cumulative distance in meters at each point, skipping GPS glitches. */
export function cumulativeDistance(points: TrackPoint[]): number[] {
  const out: number[] = [];
  let total = 0;
  points.forEach((p, i) => {
    if (i > 0) {
      const prev = points[i - 1];
      const d = distanceMeters([prev[1], prev[2]], [p[1], p[2]]);
      const seconds = Math.max(p[0] - prev[0], 0.5);
      if (d / seconds <= MAX_SPEED_MPS) total += d;
    }
    out.push(total);
  });
  return out;
}

export interface HeartRateStats {
  avgHeartRate?: number;
  maxHeartRate?: number;
  zoneSeconds?: number[];
  heartRateSeries?: number[];
}

/** Average, max, time in zones and a ~10 s chart series from [seconds, bpm] samples in time order. */
export function heartRateStats(samples: [number, number][], maxHeartRate: number): HeartRateStats {
  if (!samples.length) return {};
  const zoneSeconds = [0, 0, 0, 0, 0, 0];
  const series: number[] = [];
  let nextSample = samples[0][0];
  samples.forEach(([t, bpm], i) => {
    const next = samples[i + 1];
    // A long gap means the strap or watch stopped; don't credit more than 30 s to one sample.
    zoneSeconds[heartRateZone(bpm, maxHeartRate).zone] += next ? Math.max(Math.min(next[0] - t, 30), 0) : 0;
    if (t >= nextSample) {
      series.push(bpm);
      nextSample = t + 10;
    }
  });
  return {
    avgHeartRate: Math.round(samples.reduce((sum, s) => sum + s[1], 0) / samples.length),
    maxHeartRate: Math.max(...samples.map(s => s[1])),
    zoneSeconds: zoneSeconds.map(Math.round),
    heartRateSeries: series.length > 1 ? thin(series, 720) : undefined,
  };
}

export interface TrackStats {
  durationSec: number;
  distanceM: number;
  elevationGainM?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  zoneSeconds?: number[];
  heartRateSeries?: number[];
  route: [number, number][];
}

/** Everything the summary shows, derived from a track. */
export function trackStats(points: TrackPoint[], maxHeartRate: number): TrackStats {
  const distance = cumulativeDistance(points);
  const durationSec = points.length > 1 ? points[points.length - 1][0] - points[0][0] : 0;

  let gain = 0;
  let base: number | null = null;
  points.forEach(p => {
    const ele = p[4];
    if (ele === null) return;
    if (base === null) base = ele;
    else if (ele - base >= ELEVATION_NOISE_M) {
      gain += ele - base;
      base = ele;
    } else if (ele < base) base = ele;
  });

  const hr = heartRateStats(points.filter(p => p[3] !== null && (p[3] as number) > 0).map(p => [p[0], p[3] as number]), maxHeartRate);

  return {
    durationSec: Math.max(0, Math.round(durationSec)),
    distanceM: Math.round(distance[distance.length - 1] ?? 0),
    elevationGainM: points.some(p => p[4] !== null) ? Math.round(gain) : undefined,
    ...hr,
    route: thin(
      points.map(p => [p[1], p[2]] as [number, number]),
      ROUTE_SUMMARY_POINTS,
    ),
  };
}

/** Keeps only the part of the track between two times (seconds from start), re-based to start at 0. */
export function cropTrack(points: TrackPoint[], fromSec: number, toSec: number): TrackPoint[] {
  const kept = points.filter(p => p[0] >= fromSec && p[0] <= toSec);
  const start = kept[0]?.[0] ?? 0;
  return kept.map(([t, lat, lon, hr, ele]) => [t - start, lat, lon, hr, ele]);
}

/** Trims a workout to [fromSec, toSec] of its track: the start time moves and every stat is recalculated. */
export function cropWorkout(
  workout: Workout,
  points: TrackPoint[],
  fromSec: number,
  toSec: number,
  maxHeartRate: number,
): { workout: Workout; points: TrackPoint[] } {
  const cropped = cropTrack(points, fromSec, toSec);
  const firstKept = points.find(p => p[0] >= fromSec)?.[0] ?? 0;
  const end = cropped[cropped.length - 1]?.[0] ?? 0;
  // Photos keep their place on the route; ones in a cut-off part move to the nearest end.
  const photos = workout.photos?.map(p => ({ ...p, at: Math.min(Math.max(p.at - firstKept, 0), end) }));
  const shifted = {
    ...workout,
    startedAt: new Date(new Date(workout.startedAt).getTime() + firstKept * 1000).toISOString(),
    photos,
  };
  return { workout: applyTrack(shifted, cropped, maxHeartRate), points: cropped };
}

/** Workout fields recalculated from a (possibly cropped) track; calories scale with the new duration. */
export function applyTrack(workout: Workout, points: TrackPoint[], maxHeartRate: number): Workout {
  const stats = trackStats(points, maxHeartRate);
  const startedAt = new Date(workout.startedAt);
  const ratio = workout.durationSec > 0 ? stats.durationSec / workout.durationSec : 1;
  return {
    ...workout,
    durationSec: stats.durationSec,
    distanceM: stats.distanceM || undefined,
    elevationGainM: stats.elevationGainM,
    avgHeartRate: stats.avgHeartRate ?? workout.avgHeartRate,
    maxHeartRate: stats.maxHeartRate ?? workout.maxHeartRate,
    zoneSeconds: stats.zoneSeconds ?? workout.zoneSeconds,
    heartRateSeries: stats.heartRateSeries ?? workout.heartRateSeries,
    route: stats.route.length > 1 ? stats.route : undefined,
    calories: Math.round(workout.calories * ratio),
    endedAt: new Date(startedAt.getTime() + stats.durationSec * 1000).toISOString(),
    hasTrack: points.length > 1,
  };
}

/** The name shown for a workout. */
export function workoutTitle(w: Pick<Workout, 'title' | 'sport'>, sportLabel: string): string {
  return w.title?.trim() || sportLabel;
}
