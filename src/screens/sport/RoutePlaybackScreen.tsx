import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { AppScreenProps } from '../../types/navigation';
import { TrackPoint } from '../../types/tracker';
import { useTracker } from '../../store/TrackerContext';
import { useWorkout } from '../../store/WorkoutContext';
import { useMapPrefs } from '../../store/useMapPrefs';
import { usePhotoSources } from '../../store/usePhotoSources';
import { loadTrack } from '../../services/trackStore';
import { VideoWriter, canSaveToGallery, createVideoWriter, saveVideoToGallery, shareVideo } from '../../services/videoExport';
import { SPORTS, formatDistance, formatDuration, formatPace, formatSpeed } from '../../utils/sports';
import { COLOR_MODES, MAP_STYLES, MapMessage, MapStyleKey, RouteColorMode, VideoInfo, pointsFromRoute } from '../../utils/mapHtml';
import { workoutTitle } from '../../utils/track';
import RouteMap, { RouteMapHandle } from '../../components/RouteMap';
import ChipRow from '../../components/ChipRow';
import ScreenHeader from '../../components/ScreenHeader';
import AuthButton from '../../components/AuthButton';
import colors from '../../theme/colors';

type Props = AppScreenProps<'RoutePlayback'>;

const STYLE_LABELS = Object.fromEntries(Object.entries(MAP_STYLES).map(([k, v]) => [k, v.label])) as Record<MapStyleKey, string>;

/** Portrait 720p: right for phone screens and stories, and supported by phone video encoders. */
const VIDEO = { width: 720, height: 1280, fps: 30 };
const KEEP_AWAKE_TAG = 'jing-video';

type ExportState =
  | { stage: 'idle' }
  | { stage: 'working'; progress: number }
  | { stage: 'done'; uri: string; mime: string; name: string; seconds: number; note?: string }
  | { stage: 'error'; message: string };

function fileSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'flyby';
}

/** Full-screen flyby: the route draws itself while the camera follows, photos pop up, and it can be saved as a video. */
export default function RoutePlaybackScreen({ navigation, route }: Props) {
  const workoutId = route.params?.workoutId;
  const { data } = useTracker();
  const { draft, draftTrack } = useWorkout();
  const [prefs, setPrefs] = useMapPrefs();
  const [points, setPoints] = useState<TrackPoint[] | null>(null);
  const [exportState, setExportState] = useState<ExportState>({ stage: 'idle' });
  const mapRef = useRef<RouteMapHandle>(null);
  const writerRef = useRef<{ writer: VideoWriter; mime: string; name: string; seconds: number } | null>(null);
  const workout = workoutId ? data.workouts.find(w => w.id === workoutId) : draft;
  const photoSources = usePhotoSources(workoutId ? workout?.photos : undefined);

  useEffect(() => {
    if (!workout) return;
    const fallback = workout.route && workout.route.length > 1 ? pointsFromRoute(workout.route) : null;
    if (!workoutId) return setPoints(draftTrack ?? fallback);
    if (!workout.hasTrack) return setPoints(fallback);
    loadTrack(workout.id).then(p => setPoints(p ?? fallback));
  }, [workout?.id, workout?.durationSec]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the screen on while the video is made: a sleeping phone pauses the map.
  const working = exportState.stage === 'working';
  useEffect(() => {
    if (!working) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [working]);

  // Leaving the screen stops a video that is being made.
  useEffect(
    () => () => {
      writerRef.current?.writer.abort();
      writerRef.current = null;
    },
    [],
  );

  const sport = workout ? SPORTS[workout.sport] : SPORTS.run;
  const title = workout ? workoutTitle(workout, sport.label) : '';

  const video = useMemo<VideoInfo | undefined>(() => {
    if (!workout) return undefined;
    const start = new Date(workout.startedAt);
    const meters = workout.distanceM ?? 0;
    const stats = [
      { label: 'time', value: formatDuration(workout.durationSec) },
      meters
        ? sport.showSpeed
          ? { label: 'km/h', value: formatSpeed(workout.durationSec, meters) }
          : { label: 'pace /km', value: formatPace(workout.durationSec, meters) }
        : null,
      workout.elevationGainM ? { label: 'elevation', value: `${Math.round(workout.elevationGainM)} m` } : null,
      workout.avgHeartRate ? { label: 'avg heart rate', value: `${workout.avgHeartRate} bpm` } : null,
      { label: 'calories', value: `${workout.calories} kcal` },
    ].filter((s): s is { label: string; value: string } => !!s);
    return {
      title,
      subtitle: `${start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${sport.label}`,
      headline: meters ? `${formatDistance(meters)} km` : formatDuration(workout.durationSec),
      stats: stats.slice(0, 4),
    };
  }, [workout, sport, title]);

  if (!workout) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Flyby" onBack={() => navigation.goBack()} />
      </SafeAreaView>
    );
  }

  const hasHr = !!points?.some(p => p[3]);
  const hasEle = !!points?.some(p => p[4] !== null);
  const modes = Object.fromEntries(
    Object.entries(COLOR_MODES).filter(([k]) => (k !== 'heart' || hasHr) && (k !== 'elevation' || hasEle)),
  ) as Record<RouteColorMode, string>;
  const colorMode = modes[prefs.colorMode] ? prefs.colorMode : 'solid';
  const ready = !!points && points.length > 1;

  const startExport = () => {
    setExportState({ stage: 'working', progress: 0 });
    mapRef.current?.send({ type: 'export', ...VIDEO });
  };

  const cancelExport = () => {
    mapRef.current?.send({ type: 'cancel-export' });
    writerRef.current?.writer.abort();
    writerRef.current = null;
    setExportState({ stage: 'idle' });
  };

  const onMessage = async (message: MapMessage) => {
    try {
      switch (message.type) {
        case 'export-progress':
          setExportState(prev => (prev.stage === 'working' ? { stage: 'working', progress: message.value } : prev));
          return;
        case 'export-file': {
          const date = workout.startedAt.slice(0, 10);
          const name = `jing-${fileSlug(title)}-${date}.${message.ext}`;
          writerRef.current = { writer: createVideoWriter(name, message.mime), mime: message.mime, name, seconds: message.seconds };
          return;
        }
        case 'export-chunk':
          writerRef.current?.writer.append(message.data);
          return;
        case 'export-done': {
          const current = writerRef.current;
          writerRef.current = null;
          if (!current) return;
          const uri = await current.writer.finish();
          setExportState({ stage: 'done', uri, mime: current.mime, name: current.name, seconds: current.seconds });
          return;
        }
        case 'export-error':
          writerRef.current?.writer.abort();
          writerRef.current = null;
          setExportState({ stage: 'error', message: message.message });
          return;
        case 'export-cancelled':
          writerRef.current?.writer.abort();
          writerRef.current = null;
          setExportState({ stage: 'idle' });
          return;
      }
    } catch (e) {
      writerRef.current?.writer.abort();
      writerRef.current = null;
      setExportState({ stage: 'error', message: e instanceof Error ? e.message : 'The video could not be saved.' });
    }
  };

  const share = async () => {
    if (exportState.stage !== 'done') return;
    try {
      await shareVideo(exportState.uri, exportState.mime, exportState.name);
    } catch (e) {
      setExportState({ ...exportState, note: e instanceof Error ? e.message : 'Could not share the video.' });
    }
  };

  const save = async () => {
    if (exportState.stage !== 'done') return;
    try {
      await saveVideoToGallery(exportState.uri, exportState.name);
      setExportState({ ...exportState, note: canSaveToGallery ? 'Saved to your gallery.' : 'Downloaded.' });
    } catch (e) {
      setExportState({ ...exportState, note: e instanceof Error ? e.message : 'Could not save the video.' });
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title={title} onBack={() => navigation.goBack()} />
      <View style={styles.mapArea}>
        {ready ? (
          <RouteMap
            ref={mapRef}
            points={points}
            routeColor={sport.color}
            style={prefs.style}
            colorMode={colorMode}
            camera="follow"
            maxHeartRate={data.goals.maxHeartRate}
            showSpeed={sport.showSpeed}
            autoplay
            fullScreen
            photos={photoSources}
            video={video}
            onMessage={onMessage}
          />
        ) : (
          <Text style={styles.empty}>{points ? 'This workout has no GPS route.' : 'Loading route…'}</Text>
        )}
      </View>
      <View style={styles.options}>
        <ChipRow label="Map style" options={STYLE_LABELS} value={prefs.style} onChange={style => setPrefs({ style })} />
        <ChipRow label="Route colour" options={modes} value={colorMode} onChange={c => setPrefs({ colorMode: c })} />
        {ready && (
          <TouchableOpacity style={styles.exportBtn} onPress={startExport} accessibilityLabel="Export video">
            <Ionicons name="videocam" size={18} color={colors.background} />
            <Text style={styles.exportText}>Export video</Text>
          </TouchableOpacity>
        )}
      </View>

      {exportState.stage !== 'idle' && (
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            {exportState.stage === 'working' && (
              <>
                <Ionicons name="film-outline" size={30} color={colors.primary} />
                <Text style={styles.sheetTitle}>Making your video</Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${Math.round(exportState.progress * 100)}%` }]} />
                </View>
                <Text style={styles.percent}>{Math.round(exportState.progress * 100)}%</Text>
                <Text style={styles.sheetText}>
                  Keep Jing open. The flyby is filmed frame by frame{photoSources.length ? ', with your photos' : ''}; this
                  takes about a minute.
                </Text>
                <TouchableOpacity onPress={cancelExport} style={styles.linkBtn}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
            {exportState.stage === 'done' && (
              <>
                <Ionicons name="checkmark-circle" size={36} color={colors.success} />
                <Text style={styles.sheetTitle}>Your video is ready</Text>
                <Text style={styles.sheetText}>
                  {Math.round(exportState.seconds)} seconds · {exportState.mime === 'video/mp4' ? 'MP4' : 'WebM'} · 720 × 1280
                </Text>
                <AuthButton title="Share" onPress={share} style={styles.sheetBtn} />
                <TouchableOpacity onPress={save} style={styles.secondaryBtn} accessibilityLabel="Save to gallery">
                  <Ionicons name="download-outline" size={18} color={colors.primary} />
                  <Text style={styles.secondaryText}>{canSaveToGallery ? 'Save to gallery' : 'Download'}</Text>
                </TouchableOpacity>
                {!!exportState.note && <Text style={styles.note}>{exportState.note}</Text>}
                <TouchableOpacity onPress={() => setExportState({ stage: 'idle' })} style={styles.linkBtn}>
                  <Text style={styles.closeText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
            {exportState.stage === 'error' && (
              <>
                <Ionicons name="alert-circle" size={34} color={colors.danger} />
                <Text style={styles.sheetTitle}>The video could not be made</Text>
                <Text style={styles.sheetText}>{exportState.message}</Text>
                <TouchableOpacity onPress={() => setExportState({ stage: 'idle' })} style={styles.linkBtn}>
                  <Text style={styles.closeText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  mapArea: { flex: 1, marginHorizontal: 12, marginTop: 4 },
  empty: { color: colors.gray, fontSize: 14, textAlign: 'center', marginTop: 40 },
  options: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 22,
    paddingVertical: 11,
    marginTop: 4,
  },
  exportText: { color: colors.background, fontSize: 15, fontWeight: '800' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { width: '100%', maxWidth: 380, backgroundColor: colors.card, borderRadius: 24, padding: 22, alignItems: 'center', gap: 10 },
  sheetTitle: { color: colors.white, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  sheetText: { color: colors.gray, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  barTrack: { width: '100%', height: 10, borderRadius: 5, backgroundColor: colors.ringTrack, overflow: 'hidden', marginTop: 6 },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.primary },
  percent: { color: colors.white, fontSize: 15, fontWeight: '700' },
  sheetBtn: { alignSelf: 'stretch', marginTop: 6 },
  secondaryBtn: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 30,
    paddingVertical: 13,
  },
  secondaryText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  note: { color: colors.white, fontSize: 13, textAlign: 'center' },
  linkBtn: { paddingVertical: 8, paddingHorizontal: 16 },
  cancelText: { color: colors.danger, fontSize: 15, fontWeight: '600' },
  closeText: { color: colors.gray, fontSize: 15, fontWeight: '600' },
});
