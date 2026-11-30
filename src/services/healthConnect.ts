import { SportKey, TrackPoint, WatchDay, WatchDiagnostics } from '../types/tracker';

// Fallback for platforms without Health Connect (iOS, web).
// Android resolves to healthConnect.android.ts instead.

export type WatchAvailability = 'available' | 'needs-update' | 'unavailable';

export const watchSupported: boolean = false;

export async function getWatchAvailability(): Promise<WatchAvailability> {
  return 'unavailable';
}

export async function requestWatchAccess(): Promise<boolean> {
  return false;
}

export interface WatchReadResult {
  days: WatchDay[];
  /** One line per data type that could not be read, e.g. "Sleep: Not allowed in Health Connect". */
  errors: string[];
}

export async function readWatchDays(_dayKeys: string[]): Promise<WatchReadResult> {
  return { days: [], errors: [] };
}

export async function diagnoseWatch(): Promise<WatchDiagnostics> {
  return { status: 'unavailable', granted: [], rows: [], checkedAt: new Date().toISOString() };
}

export function openWatchSettings(): void {}

/** An exercise session found in Health Connect (from Garmin Connect or another app). */
export interface WatchSession {
  id: string;
  title?: string;
  sport: SportKey;
  startedAt: string; // ISO
  endedAt: string; // ISO
  source: string; // package name of the app that wrote it
  fromGarmin: boolean;
  /** 'ask': Android will ask the user before sharing the route. */
  route: 'available' | 'ask' | 'none';
}

export interface WatchSessionImport {
  points: TrackPoint[] | null;
  /** [seconds from start, bpm] */
  heartRate: [number, number][];
  distanceM?: number;
  calories?: number;
}

export async function listWatchSessions(_days = 30): Promise<WatchSession[]> {
  return [];
}

export async function importWatchSession(_session: WatchSession): Promise<WatchSessionImport> {
  throw new Error('Importing from Health Connect works in the Android app.');
}
