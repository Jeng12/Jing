import './textDecoderPolyfill';
import { Decoder, Stream } from '@garmin/fitsdk';
import { unzipSync } from 'fflate';
import { SportKey, TrackPoint } from '../types/tracker';

// Readers for activity files exported from Garmin Connect (and most other apps): GPX, TCX and FIT,
// including Garmin's "Export Original" .zip that wraps a .fit file.

export interface ParsedActivity {
  sport: SportKey;
  title?: string;
  startedAt: string; // ISO
  points: TrackPoint[];
  /** Totals the file states itself (more exact than recomputing from points), when present. */
  distanceM?: number;
  calories?: number;
  durationSec?: number;
}

export class ImportError extends Error {}

/** Maps sport names used by Garmin, GPX/TCX/FIT and Health Connect to Jing's sports. */
export function sportFromName(name: string | undefined | null): SportKey {
  const n = (name ?? '').toLowerCase();
  if (/run|jog|trail/.test(n)) return 'run';
  if (/walk/.test(n)) return 'walk';
  if (/cycl|bik|ride|mtb/.test(n)) return 'cycle';
  if (/hik|mountaineer/.test(n)) return 'hike';
  if (/strength|training|gym|weight|fitness_equipment/.test(n)) return 'gym';
  if (/yoga|pilates/.test(n)) return 'yoga';
  if (/soccer|football/.test(n)) return 'football';
  if (/basketball/.test(n)) return 'basketball';
  return 'other';
}

const tagValue = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([^<]*)</(?:\\w+:)?${tag}>`, 'i'));
  return m ? m[1].trim() : undefined;
};
const num = (v: string | undefined) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null);

function toPoints(raw: { time: number | null; lat: number; lon: number; hr: number | null; ele: number | null }[]): {
  points: TrackPoint[];
  start: number;
} {
  const timed = raw.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon) && !(p.lat === 0 && p.lon === 0));
  if (timed.length < 2) throw new ImportError('This file has no GPS track.');
  const hasTime = timed.every(p => p.time !== null);
  const start = hasTime ? (timed[0].time as number) : Date.now();
  // Without timestamps, space points one second apart so the animation and stats still work.
  const points = timed.map((p, i): TrackPoint => [
    hasTime ? ((p.time as number) - start) / 1000 : i,
    p.lat,
    p.lon,
    p.hr,
    p.ele,
  ]);
  return { points, start };
}

export function parseGpx(xml: string): ParsedActivity {
  const raw: { time: number | null; lat: number; lon: number; hr: number | null; ele: number | null }[] = [];
  const re = /<(?:\w+:)?(?:trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?(?:trkpt|rtept)>)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const body = m[2] ?? '';
    const lat = Number((attrs.match(/lat="([^"]+)"/) ?? [])[1]);
    const lon = Number((attrs.match(/lon="([^"]+)"/) ?? [])[1]);
    const time = tagValue(body, 'time');
    raw.push({ lat, lon, time: time ? Date.parse(time) : null, ele: num(tagValue(body, 'ele')), hr: num(tagValue(body, 'hr')) });
  }
  const { points, start } = toPoints(raw);
  const trk = xml.match(/<(?:\w+:)?trk\b[^>]*>([\s\S]*?)<(?:\w+:)?trkseg/i)?.[1] ?? '';
  return {
    sport: sportFromName(tagValue(trk, 'type')),
    title: tagValue(trk, 'name') ?? tagValue(xml.match(/<(?:\w+:)?metadata[\s\S]*?<\/(?:\w+:)?metadata>/i)?.[0] ?? '', 'name'),
    startedAt: new Date(start).toISOString(),
    points,
  };
}

export function parseTcx(xml: string): ParsedActivity {
  const raw: { time: number | null; lat: number; lon: number; hr: number | null; ele: number | null }[] = [];
  const re = /<(?:\w+:)?Trackpoint>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const body = m[1];
    const hrBlock = body.match(/<(?:\w+:)?HeartRateBpm[^>]*>([\s\S]*?)<\/(?:\w+:)?HeartRateBpm>/i)?.[1] ?? '';
    const time = tagValue(body, 'Time');
    raw.push({
      lat: Number(tagValue(body, 'LatitudeDegrees')),
      lon: Number(tagValue(body, 'LongitudeDegrees')),
      time: time ? Date.parse(time) : null,
      ele: num(tagValue(body, 'AltitudeMeters')),
      hr: num(tagValue(hrBlock, 'Value')),
    });
  }
  const { points, start } = toPoints(raw);
  const laps = [...xml.matchAll(/<(?:\w+:)?Lap\b[\s\S]*?<\/(?:\w+:)?Lap>/gi)].map(l => l[0]);
  const lapNumber = (tag: string) =>
    laps.reduce((sum, lap) => {
      const head = lap.split(/<(?:\w+:)?Track>/i)[0];
      return sum + (num(tagValue(head, tag)) ?? 0);
    }, 0);
  return {
    sport: sportFromName(xml.match(/<(?:\w+:)?Activity\s+Sport="([^"]+)"/i)?.[1]),
    title: tagValue(xml, 'Notes'),
    startedAt: new Date(start).toISOString(),
    points,
    distanceM: lapNumber('DistanceMeters') || undefined,
    calories: lapNumber('Calories') || undefined,
    durationSec: lapNumber('TotalTimeSeconds') || undefined,
  };
}

const SEMICIRCLE_TO_DEG = 180 / 2 ** 31;

type FitRecord = {
  timestamp?: Date;
  positionLat?: number;
  positionLong?: number;
  heartRate?: number;
  enhancedAltitude?: number;
  altitude?: number;
};
type FitSession = {
  sport?: string;
  subSport?: string;
  startTime?: Date;
  totalDistance?: number;
  totalCalories?: number;
  totalTimerTime?: number;
};

export function parseFit(bytes: Uint8Array): ParsedActivity {
  const stream = Stream.fromByteArray(Array.from(bytes));
  if (!Decoder.isFIT(stream)) throw new ImportError('This is not a valid FIT file.');
  const { messages } = new Decoder(stream).read({
    applyScaleAndOffset: true,
    expandComponents: true,
    convertTypesToStrings: true,
    convertDateTimesToDates: true,
    mergeHeartRates: true,
  }) as { messages: { recordMesgs?: FitRecord[]; sessionMesgs?: FitSession[] } };
  const records = messages.recordMesgs ?? [];
  const session = messages.sessionMesgs?.[0];
  const { points, start } = toPoints(
    records
      .filter(r => r.positionLat !== undefined && r.positionLong !== undefined)
      .map(r => ({
        time: r.timestamp ? r.timestamp.getTime() : null,
        lat: (r.positionLat as number) * SEMICIRCLE_TO_DEG,
        lon: (r.positionLong as number) * SEMICIRCLE_TO_DEG,
        hr: r.heartRate ?? null,
        ele: r.enhancedAltitude ?? r.altitude ?? null,
      })),
  );
  return {
    sport: sportFromName(`${session?.sport ?? ''} ${session?.subSport ?? ''}`),
    startedAt: new Date(session?.startTime?.getTime() ?? start).toISOString(),
    points,
    distanceM: session?.totalDistance || undefined,
    calories: session?.totalCalories || undefined,
    durationSec: session?.totalTimerTime ? Math.round(session.totalTimerTime) : undefined,
  };
}

/** Reads a picked file by its name: .gpx, .tcx, .fit, or a Garmin "Export Original" .zip. */
export function parseActivityFile(name: string, bytes: Uint8Array): ParsedActivity {
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) {
    const files = unzipSync(bytes);
    const inner = Object.keys(files).find(f => /\.(fit|gpx|tcx)$/i.test(f));
    if (!inner) throw new ImportError('The zip file has no FIT, GPX or TCX activity in it.');
    return parseActivityFile(inner, files[inner]);
  }
  if (lower.endsWith('.fit')) return parseFit(bytes);
  const text = new TextDecoder('utf-8').decode(bytes);
  if (lower.endsWith('.tcx') || /<TrainingCenterDatabase/i.test(text)) return parseTcx(text);
  if (lower.endsWith('.gpx') || /<gpx[\s>]/i.test(text)) return parseGpx(text);
  throw new ImportError('Choose a GPX, TCX or FIT file (or the .zip from Garmin "Export Original").');
}

/** A short fingerprint so importing the same file twice is detected. */
export function fileFingerprint(parsed: ParsedActivity): string {
  const first = parsed.points[0];
  return `file:${parsed.startedAt}:${parsed.points.length}:${first ? `${first[1].toFixed(4)},${first[2].toFixed(4)}` : ''}`;
}
