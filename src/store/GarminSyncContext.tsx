import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Workout } from '../types/tracker';
import { useTracker } from './TrackerContext';
import { useSession } from './SessionContext';
import { clearGarminKey, getGarminKey, setGarminKey } from '../services/apiKeyStore';
import { GarminActivity, GarminError, forgetGarminToken, listGarminActivities, testGarminKey } from '../services/garminApi';
import { addRouteTo, fetchGarminWorkout, findSameActivity } from '../services/importWorkout';
import { saveTrack } from '../services/trackStore';

// Garmin Connect with the user's Personal API key: the key, every import from Garmin (manual or automatic,
// one at a time so nothing is imported twice) and the automatic check for new activities, like Strava:
// when Jing opens, when it comes back to the foreground, and every 15 minutes while it is open.

const STORAGE_KEY = 'jing.garminSync.v1';
/** Automatic checks closer together than this are skipped (the refresh button always checks). */
const MIN_GAP_MS = 2 * 60 * 1000;
const INTERVAL_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Days an automatic check looks back: a week, or back to the last check (at most 30 days). */
const DEFAULT_DAYS = 7;
const MAX_DAYS = 30;
const MAX_SEEN = 1000;

export type GarminImportOutcome = 'imported' | 'map' | 'noMap' | 'exists';

export interface GarminImportResult {
  outcome: GarminImportOutcome;
  /** Why an activity with GPS came in without a map. */
  problem?: string;
  workoutId?: string;
}

export interface GarminSyncResult {
  at: string; // ISO
  imported: number;
  maps: number;
  /** Workouts imported or given a map, newest first. */
  workoutIds: string[];
  error?: string;
  errorDetail?: string;
}

interface SyncState {
  auto: boolean;
  lastCheckAt?: string;
  lastOkAt?: string;
  /** Garmin activity ids already handled, so an imported workout the user deletes is not imported again. */
  seen: string[];
  last?: GarminSyncResult;
  /** The last check that brought something in. */
  lastImport?: GarminSyncResult;
}

const DEFAULT_STATE: SyncState = { auto: true, seen: [] };

type SyncMode = 'auto' | 'connect' | 'manual';

interface GarminSyncValue {
  /** The saved Personal API key; undefined while loading, null when there is none. */
  key: string | null | undefined;
  auto: boolean;
  syncing: boolean;
  lastCheckAt?: string;
  last?: GarminSyncResult;
  lastImport?: GarminSyncResult;
  /** Checks the key with Garmin, saves it and starts the first check. Throws GarminError with the reason. */
  connect: (key: string) => Promise<void>;
  disconnect: () => Promise<void>;
  setAuto: (on: boolean) => void;
  /** Checks Garmin for new activities now, whether automatic import is on or not. */
  syncNow: () => Promise<void>;
  /** Imports one activity, or adds its map to the same workout already in Jing. */
  importActivity: (activity: GarminActivity) => Promise<GarminImportResult>;
  /** The workout in Jing for this activity, if any. */
  workoutFor: (activity: GarminActivity) => Workout | undefined;
  /** Whether Jing has handled this activity before (imported it, or found it already here). */
  isSeen: (activityId: string) => boolean;
}

const GarminSyncContext = createContext<GarminSyncValue | null>(null);

function findWorkout(workouts: Workout[], activity: GarminActivity): Workout | undefined {
  return workouts.find(w => w.externalId === `gc:${activity.id}`) ?? findSameActivity(workouts, activity.startedAt);
}

export function GarminSyncProvider({ children }: { children: ReactNode }) {
  const { data, loaded, addWorkout } = useTracker();
  const { signedIn } = useSession();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [state, setState] = useState<SyncState>(DEFAULT_STATE);
  const [stateLoaded, setStateLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Refs so the import loop and the AppState/interval listeners always see current values.
  const keyRef = useRef<string | null>(null);
  const stateRef = useRef<SyncState>(DEFAULT_STATE);
  const workoutsRef = useRef<Workout[]>(data.workouts);
  const goalsRef = useRef(data.goals);
  const syncingRef = useRef(false);
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  workoutsRef.current = data.workouts;
  goalsRef.current = data.goals;

  const update = useCallback((change: (prev: SyncState) => SyncState) => {
    const next = change(stateRef.current);
    stateRef.current = next;
    setState(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  const markSeen = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      update(prev => {
        const seen = [...prev.seen.filter(id => !ids.includes(id)), ...ids];
        return { ...prev, seen: seen.slice(-MAX_SEEN) };
      });
    },
    [update],
  );

  useEffect(() => {
    Promise.all([getGarminKey(), AsyncStorage.getItem(STORAGE_KEY).catch(() => null)]).then(([savedKey, raw]) => {
      let saved: SyncState = DEFAULT_STATE;
      try {
        if (raw) saved = { ...DEFAULT_STATE, ...(JSON.parse(raw) as Partial<SyncState>) };
      } catch {
        // keep the defaults
      }
      stateRef.current = saved;
      setState(saved);
      setStateLoaded(true);
      keyRef.current = savedKey;
      setKey(savedKey);
    });
  }, []);

  /** Runs imports one at a time, whether they come from the automatic check or from the Import screen. */
  const exclusive = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = chainRef.current.then(task, task);
    chainRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const importActivity = useCallback(
    (activity: GarminActivity) =>
      exclusive(async (): Promise<GarminImportResult> => {
        const k = keyRef.current;
        if (!k) throw new GarminError('key', 'Connect Garmin first.');
        const before = findWorkout(workoutsRef.current, activity);
        if (before && (before.hasTrack || activity.hasGps === false)) {
          markSeen([activity.id]);
          return { outcome: 'exists', workoutId: before.id };
        }
        const { workout, points, fileProblem } = await fetchGarminWorkout(k, activity, goalsRef.current);
        // Look again: the workout list may have changed during the download.
        const existing = findWorkout(workoutsRef.current, activity);
        if (existing) {
          if (existing.hasTrack) {
            markSeen([activity.id]);
            return { outcome: 'exists', workoutId: existing.id };
          }
          if (!points) {
            markSeen([activity.id]);
            return { outcome: 'noMap', problem: fileProblem, workoutId: existing.id };
          }
          const merged = addRouteTo(existing, { workout, points });
          await saveTrack(existing.id, points);
          addWorkout(merged.workout);
          workoutsRef.current = workoutsRef.current.map(w => (w.id === existing.id ? merged.workout : w));
          markSeen([activity.id]);
          return { outcome: 'map', workoutId: existing.id };
        }
        if (points) await saveTrack(workout.id, points);
        addWorkout(workout);
        workoutsRef.current = [workout, ...workoutsRef.current];
        markSeen([activity.id]);
        return { outcome: 'imported', problem: fileProblem, workoutId: workout.id };
      }),
    [exclusive, markSeen, addWorkout],
  );

  const sync = useCallback(
    async (mode: SyncMode) => {
      const k = keyRef.current;
      const s = stateRef.current;
      if (!k || !loaded || !signedIn || syncingRef.current) return;
      if (mode !== 'manual' && !s.auto) return;
      if (mode === 'auto' && s.lastCheckAt && Date.now() - Date.parse(s.lastCheckAt) < MIN_GAP_MS) return;

      syncingRef.current = true;
      setSyncing(true);
      const started = new Date();
      const result: GarminSyncResult = { at: started.toISOString(), imported: 0, maps: 0, workoutIds: [] };
      let ok = false;
      try {
        const since = s.lastOkAt ? Date.parse(s.lastOkAt) : NaN;
        const days = Number.isFinite(since)
          ? Math.min(MAX_DAYS, Math.max(DEFAULT_DAYS, Math.ceil((started.getTime() - since) / DAY_MS) + 2))
          : DEFAULT_DAYS;
        const list = await listGarminActivities(k, days);
        const seen = new Set(s.seen);
        const alreadyHere: string[] = [];
        // Oldest first, so the newest activity is imported last.
        for (const activity of [...list].reverse()) {
          if (seen.has(activity.id)) continue;
          const existing = findWorkout(workoutsRef.current, activity);
          if (existing && (existing.hasTrack || activity.hasGps === false)) {
            alreadyHere.push(activity.id);
            continue;
          }
          try {
            const { outcome, workoutId } = await importActivity(activity);
            if (outcome === 'imported') result.imported++;
            if (outcome === 'map') result.maps++;
            if (workoutId && (outcome === 'imported' || outcome === 'map')) result.workoutIds.unshift(workoutId);
          } catch (e) {
            // A key, connection or rate problem would stop every other import too; other errors are retried next time.
            if (e instanceof GarminError && e.kind !== 'server' && e.kind !== 'format') throw e;
            result.error = e instanceof Error ? e.message : String(e);
            result.errorDetail = e instanceof GarminError ? e.detail : undefined;
          }
        }
        markSeen(alreadyHere);
        ok = true;
      } catch (e) {
        result.error = e instanceof Error ? e.message : 'Could not check Garmin Connect.';
        result.errorDetail = e instanceof GarminError ? e.detail : undefined;
      } finally {
        update(prev => ({
          ...prev,
          lastCheckAt: result.at,
          lastOkAt: ok ? result.at : prev.lastOkAt,
          last: result,
          lastImport: result.imported || result.maps ? result : prev.lastImport,
        }));
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [loaded, signedIn, importActivity, markSeen, update],
  );

  // The listeners below are set up once; they call the current sync through this ref.
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const ready = !!key && loaded && signedIn && stateLoaded;
  useEffect(() => {
    if (ready) syncRef.current('auto');
  }, [ready]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') syncRef.current('auto');
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') syncRef.current('auto');
    }, INTERVAL_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);

  const connect = useCallback(async (newKey: string) => {
    const k = newKey.trim();
    await testGarminKey(k);
    await setGarminKey(k);
    keyRef.current = k;
    setKey(k);
    // The first check runs once the key is in place (see below), so new activities come in right away.
    setTimeout(() => syncRef.current('connect'), 0);
  }, []);

  const disconnect = useCallback(async () => {
    await clearGarminKey();
    forgetGarminToken();
    keyRef.current = null;
    setKey(null);
    update(prev => ({ ...prev, last: undefined }));
  }, [update]);

  const setAuto = useCallback(
    (on: boolean) => {
      update(prev => ({ ...prev, auto: on }));
      if (on) setTimeout(() => syncRef.current('connect'), 0);
    },
    [update],
  );

  const syncNow = useCallback(() => syncRef.current('manual'), []);
  const workoutFor = useCallback((activity: GarminActivity) => findWorkout(data.workouts, activity), [data.workouts]);
  const seenSet = useMemo(() => new Set(state.seen), [state.seen]);
  const isSeen = useCallback((activityId: string) => seenSet.has(activityId), [seenSet]);

  const value = useMemo<GarminSyncValue>(
    () => ({
      key,
      auto: state.auto,
      syncing,
      lastCheckAt: state.lastCheckAt,
      last: state.last,
      lastImport: state.lastImport,
      connect,
      disconnect,
      setAuto,
      syncNow,
      importActivity,
      workoutFor,
      isSeen,
    }),
    [key, state, syncing, connect, disconnect, setAuto, syncNow, importActivity, workoutFor, isSeen],
  );

  return <GarminSyncContext.Provider value={value}>{children}</GarminSyncContext.Provider>;
}

export function useGarminSync(): GarminSyncValue {
  const ctx = useContext(GarminSyncContext);
  if (!ctx) throw new Error('useGarminSync must be used inside GarminSyncProvider');
  return ctx;
}
