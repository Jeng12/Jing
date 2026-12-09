import { Workout } from '../types/tracker';
import { ShareFact, VideoInfo } from './mapHtml';
import { SPORTS, formatDistance, formatDuration, formatPace, formatSpeed } from './sports';

type Sport = (typeof SPORTS)[keyof typeof SPORTS];

/** Title, totals and formatted facts of a workout, for the exported video and the share images. */
export function buildVideoInfo(workout: Workout, sport: Sport, title: string): VideoInfo {
  const start = new Date(workout.startedAt);
  const meters = workout.distanceM ?? 0;
  const facts: ShareFact[] = [];
  if (meters) {
    facts.push({ key: 'distance', label: 'Distance', value: formatDistance(meters), unit: 'km' });
    facts.push(
      sport.showSpeed
        ? { key: 'speed', label: 'Speed', value: formatSpeed(workout.durationSec, meters), unit: 'km/h' }
        : { key: 'pace', label: 'Pace', value: formatPace(workout.durationSec, meters), unit: '/km' },
    );
  }
  facts.push({ key: 'time', label: 'Time', value: formatDuration(workout.durationSec), unit: '' });
  if (workout.elevationGainM) facts.push({ key: 'elevation', label: 'Elev. gain', value: String(Math.round(workout.elevationGainM)), unit: 'm' });
  if (workout.avgHeartRate) facts.push({ key: 'heart', label: 'Avg heart rate', value: String(workout.avgHeartRate), unit: 'bpm' });
  facts.push({ key: 'calories', label: 'Calories', value: String(workout.calories), unit: 'kcal' });

  const byKey = (key: ShareFact['key']) => facts.find(f => f.key === key);
  const stats = [
    { label: 'time', value: formatDuration(workout.durationSec) },
    byKey('pace') ? { label: 'pace /km', value: byKey('pace')!.value } : byKey('speed') ? { label: 'km/h', value: byKey('speed')!.value } : null,
    byKey('elevation') ? { label: 'elevation', value: `${byKey('elevation')!.value} m` } : null,
    byKey('heart') ? { label: 'avg heart rate', value: `${byKey('heart')!.value} bpm` } : null,
    { label: 'calories', value: `${workout.calories} kcal` },
  ].filter((s): s is { label: string; value: string } => !!s);

  return {
    title,
    subtitle: `${start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${sport.label}`,
    headline: meters ? `${formatDistance(meters)} km` : formatDuration(workout.durationSec),
    stats: stats.slice(0, 4),
    facts,
    totals: {
      distanceM: meters || undefined,
      durationSec: workout.durationSec,
      elevationM: workout.elevationGainM,
      calories: workout.calories,
    },
  };
}
