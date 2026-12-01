import { TrackPoint, WorkoutPhoto } from '../types/tracker';
import { distanceMeters } from './geo';

// Where a photo belongs on a workout's route, from its EXIF data: the time it was taken (most reliable for
// photos taken with the phone during the workout), else its GPS position, else the end of the route.

/** Photos taken this long before the start or after the end still count as taken during the workout. */
const TIME_SLACK_SEC = 10 * 60;
/** A GPS position this close to the route places the photo at the nearest point. */
const GPS_MAX_METERS = 250;

type Exif = Record<string, unknown> | null | undefined;

/** "11/1,33/1,2345/100" (degrees, minutes, seconds as rationals) → 11.5565 */
function dmsToDegrees(text: string): number | null {
  const parts = text.split(',').map(part => {
    const [n, d] = part.trim().split('/').map(Number);
    return d ? n / d : n;
  });
  if (!parts.length || parts.some(v => !Number.isFinite(v))) return null;
  return (parts[0] ?? 0) + (parts[1] ?? 0) / 60 + (parts[2] ?? 0) / 3600;
}

function coordinate(value: unknown, ref: unknown, negativeRef: string): number | null {
  let deg: number | null = null;
  if (typeof value === 'number') deg = value;
  else if (typeof value === 'string') deg = value.includes('/') || value.includes(',') ? dmsToDegrees(value) : Number(value);
  if (deg === null || !Number.isFinite(deg)) return null;
  // Android already gives a signed decimal; rationals and iOS values come with a N/S or E/W reference.
  if (typeof ref === 'string' && ref.toUpperCase().startsWith(negativeRef) && deg > 0) deg = -deg;
  return deg;
}

/** The photo's GPS position from Android (GPSLatitude…) or iOS ({GPS}) EXIF keys. */
export function exifPosition(exif: Exif): { lat: number; lon: number } | null {
  if (!exif) return null;
  const gps = (exif['{GPS}'] as Record<string, unknown> | undefined) ?? undefined;
  const lat = coordinate(exif.GPSLatitude ?? gps?.Latitude, exif.GPSLatitudeRef ?? gps?.LatitudeRef, 'S');
  const lon = coordinate(exif.GPSLongitude ?? gps?.Longitude, exif.GPSLongitudeRef ?? gps?.LongitudeRef, 'W');
  if (lat === null || lon === null || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/**
 * When the photo was taken. EXIF times ("2026:11:30 06:52:10") have no time zone, so they are read in the
 * phone's time zone, unless an offset ("+07:00") is given.
 */
export function exifTime(exif: Exif): Date | null {
  if (!exif) return null;
  const inner = (exif['{Exif}'] as Record<string, unknown> | undefined) ?? undefined;
  const raw = exif.DateTimeOriginal ?? inner?.DateTimeOriginal ?? exif.DateTimeDigitized ?? exif.DateTime;
  if (typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const offset = exif.OffsetTimeOriginal ?? inner?.OffsetTimeOriginal ?? exif.OffsetTime;
  const om = typeof offset === 'string' ? offset.trim().match(/^([+-])(\d\d):?(\d\d)$/) : null;
  const date = om
    ? new Date(Date.UTC(y, mo - 1, d, h, mi, s) - (om[1] === '-' ? -1 : 1) * (Number(om[2]) * 60 + Number(om[3])) * 60000)
    : new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function placePhoto(
  exif: Exif,
  points: TrackPoint[],
  startedAt: string,
): Pick<WorkoutPhoto, 'at' | 'placedBy' | 'takenAt'> {
  const end = points.length ? points[points.length - 1][0] : 0;
  const taken = exifTime(exif);
  const takenAt = taken?.toISOString();

  if (taken) {
    const sec = (taken.getTime() - new Date(startedAt).getTime()) / 1000;
    if (sec >= -TIME_SLACK_SEC && sec <= end + TIME_SLACK_SEC) {
      return { at: Math.min(Math.max(sec, 0), end), placedBy: 'time', takenAt };
    }
  }

  const pos = exifPosition(exif);
  if (pos && points.length) {
    let best = -1;
    let bestM = Infinity;
    for (let i = 0; i < points.length; i++) {
      const m = distanceMeters([pos.lat, pos.lon], [points[i][1], points[i][2]]);
      if (m < bestM) {
        bestM = m;
        best = i;
      }
    }
    if (best >= 0 && bestM <= GPS_MAX_METERS) return { at: points[best][0], placedBy: 'gps', takenAt };
  }

  return { at: end, placedBy: 'end', takenAt };
}
