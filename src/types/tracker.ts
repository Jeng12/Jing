export interface LearningSession {
  id: string;
  date: string; // local YYYY-MM-DD
  topic: string;
  minutes: number;
}

export interface HealthLog {
  date: string; // local YYYY-MM-DD
  waterGlasses: number;
  sleepHours: number;
  exerciseMinutes: number;
  mood: number; // 1 (bad) – 5 (great), 0 = not set
}

/** One day of data read from the watch via Health Connect. Missing fields were not shared. */
export interface WatchDay {
  date: string; // local YYYY-MM-DD
  steps?: number;
  sleepHours?: number;
  exerciseMinutes?: number;
  restingHeartRate?: number;
  /** Most recent heart-rate sample Garmin wrote to Health Connect that day. */
  latestHeartRate?: number;
  latestHeartRateAt?: string; // ISO timestamp
}

export interface WatchSync {
  enabled: boolean;
  lastSyncedAt: string | null; // ISO timestamp
}

export type WatchConnectResult = 'connected' | 'denied' | 'needs-update' | 'unavailable';

export interface TrackerGoals {
  steps: number;
  /** Used for heart-rate zones; roughly 220 minus age. */
  maxHeartRate: number;
  /** Used to estimate workout calories. */
  weightKg: number;
  learningMinutes: number;
  waterGlasses: number;
  sleepHours: number;
  exerciseMinutes: number;
}

export interface ReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
}

export interface TrackerData {
  sessions: LearningSession[];
  health: Record<string, HealthLog>;
  goals: TrackerGoals;
  reminder: ReminderSettings;
  watch: Record<string, WatchDay>;
  watchSync: WatchSync;
  workouts: Workout[];
}

export type SportKey = 'run' | 'walk' | 'cycle' | 'hike' | 'gym' | 'yoga' | 'football' | 'basketball' | 'other';

/**
 * One point of a GPS track: [seconds from start, latitude, longitude, heart rate or null, altitude m or null].
 * Kept as a tuple so long tracks stay small in storage.
 */
export type TrackPoint = [number, number, number, number | null, number | null];

export type WorkoutSource = 'jing' | 'garmin' | 'healthconnect' | 'file';

/** A workout recorded in Sport mode, or imported from Garmin / a GPX, TCX or FIT file. */
/** A photo shown on the route map and in the flyby, where it was taken. */
export interface WorkoutPhoto {
  id: string;
  /** The image file kept by Jing (file:// on the phone, a data: URI on web). */
  uri: string;
  width: number;
  height: number;
  /** Seconds from the start of the track where the photo pops up. */
  at: number;
  /** How `at` was found: the photo's time, its GPS position, moved by hand, or put at the end. */
  placedBy: 'time' | 'gps' | 'manual' | 'end';
  /** When the photo was taken (ISO), from its EXIF data. */
  takenAt?: string;
}

export interface Workout {
  id: string;
  sport: SportKey;
  /** User-editable name; when missing the sport name is shown. */
  title?: string;
  notes?: string;
  source?: WorkoutSource;
  /** Health Connect record id or file fingerprint, so the same activity is not imported twice. */
  externalId?: string;
  elevationGainM?: number;
  /** True when a full track is saved separately (trackStore), for the animated map and trimming. */
  hasTrack?: boolean;
  date: string; // local YYYY-MM-DD of the start
  startedAt: string; // ISO
  endedAt: string; // ISO
  /** Moving time, pauses excluded. */
  durationSec: number;
  distanceM?: number;
  calories: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  /** Seconds in heart-rate zones 0–5 (0 = below zone 1). */
  zoneSeconds?: number[];
  /** Heart rate about every 10 seconds, for the summary chart. */
  heartRateSeries?: number[];
  /** Route as [latitude, longitude] pairs, thinned to at most a few hundred points. */
  route?: [number, number][];
  /** AI Coach analysis of this workout, kept so it is not requested again. */
  coachReport?: CoachReport;
  /** Photos placed along the route (files kept by photoStore). */
  photos?: WorkoutPhoto[];
}

export type CoachArea = 'sleep' | 'activity' | 'heart' | 'workouts' | 'learning' | 'hydration' | 'mood' | 'overall';
export type CoachTone = 'positive' | 'watch' | 'neutral';

export interface CoachInsight {
  area: CoachArea;
  tone: CoachTone;
  title: string;
  detail: string;
}

/** A structured analysis from Claude. */
export interface CoachReport {
  headline: string;
  insights: CoachInsight[];
  actions: string[];
  generatedAt: string; // ISO
}

export interface ProgressSummary {
  title: string;
  body: string;
  today: string[];
  week: string[];
}

export type MetricKey = 'steps' | 'heart' | 'sleep' | 'exercise' | 'learning' | 'water';

/** What Health Connect holds for one record type, shown on the Watch screen to explain missing data. */
export interface WatchDiagnosticsRow {
  type: string;
  count: number;
  sources: string[];
  error?: string;
}

export interface WatchDiagnostics {
  status: 'available' | 'needs-update' | 'unavailable';
  granted: string[];
  rows: WatchDiagnosticsRow[];
  checkedAt: string;
}
