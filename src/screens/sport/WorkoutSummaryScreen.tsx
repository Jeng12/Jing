import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { AppScreenProps } from '../../types/navigation';
import { useWorkout } from '../../store/WorkoutContext';
import { useTracker } from '../../store/TrackerContext';
import { SPORTS, formatDistance, formatDuration, formatPace, formatSpeed } from '../../utils/sports';
import { ZONE_LIST } from '../../utils/heartRate';
import { pointsFromRoute } from '../../utils/mapHtml';
import { workoutTitle } from '../../utils/track';
import { loadTrack, saveTrack } from '../../services/trackStore';
import { pickActivityFile } from '../../services/pickActivityFile';
import { addRouteTo, workoutFromFile } from '../../services/importWorkout';
import { ImportError, parseActivityFile } from '../../utils/activityImport';
import { TrackPoint } from '../../types/tracker';
import RouteMapCard from '../../components/RouteMapCard';
import WorkoutPhotos from '../../components/WorkoutPhotos';
import { usePhotoSources } from '../../store/usePhotoSources';
import AuthButton from '../../components/AuthButton';
import ScreenHeader from '../../components/ScreenHeader';
import Sparkline from '../../components/Sparkline';
import CoachReportView from '../../components/CoachReportView';
import { getAiCredentials } from '../../services/apiKeyStore';
import { describeAiError } from '../../services/ai';
import { analyzeWorkout } from '../../services/coach';
import colors from '../../theme/colors';

type Props = AppScreenProps<'WorkoutSummary'>;

const SOURCE_LABEL = {
  garmin: 'Imported from Garmin',
  healthconnect: 'Imported from Health Connect',
  file: 'Imported from a file',
  jing: 'Recorded in Jing',
} as const;

export default function WorkoutSummaryScreen({ navigation, route }: Props) {
  const workoutId = route.params?.workoutId;
  const { data, removeWorkout, addWorkout } = useTracker();
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const { draft, draftTrack, saveDraft, discardDraft } = useWorkout();
  const [track, setTrack] = useState<TrackPoint[] | null>(null);
  const [width, setWidth] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [addingMap, setAddingMap] = useState(false);
  const [mapMessage, setMapMessage] = useState('');

  const workout = workoutId ? data.workouts.find(w => w.id === workoutId) : draft;
  const isDraft = !workoutId;

  // The full track (for the animated map) is stored apart from the workout; older workouts only have a route outline.
  const hasTrack = !!workout?.hasTrack;
  const trackKey = `${workout?.id}:${workout?.durationSec}:${hasTrack}`;
  useEffect(() => {
    if (!workout) return;
    if (isDraft) return setTrack(draftTrack);
    if (!hasTrack) return setTrack(null);
    let cancelled = false;
    loadTrack(workout.id).then(points => !cancelled && setTrack(points));
    return () => {
      cancelled = true;
    };
  }, [trackKey, isDraft, draftTrack]); // eslint-disable-line react-hooks/exhaustive-deps

  const photoSources = usePhotoSources(workout?.photos);

  if (!workout) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Workout" onBack={() => navigation.goBack()} />
        <Text style={styles.empty}>This workout is no longer available.</Text>
      </SafeAreaView>
    );
  }

  const runAnalysis = async () => {
    const creds = await getAiCredentials();
    if (!creds) return navigation.navigate('Coach');
    setAnalyzing(true);
    setAiError('');
    try {
      const coachReport = await analyzeWorkout(creds, workout, data);
      addWorkout({ ...workout, coachReport });
    } catch (e) {
      setAiError(describeAiError(e, creds.provider));
    } finally {
      setAnalyzing(false);
    }
  };

  const sport = SPORTS[workout.sport];
  const start = new Date(workout.startedAt);
  const end = new Date(workout.endedAt);
  const zoneTotal = workout.zoneSeconds?.reduce((a, b) => a + b, 0) ?? 0;
  const distance = workout.distanceM ?? 0;

  const stats = [
    { label: 'Time', value: formatDuration(workout.durationSec) },
    ...(distance
      ? [
          { label: 'Distance', value: `${formatDistance(distance)} km` },
          sport.showSpeed
            ? { label: 'Avg speed', value: `${formatSpeed(workout.durationSec, distance)} km/h` }
            : { label: 'Avg pace', value: `${formatPace(workout.durationSec, distance)} /km` },
        ]
      : []),
    { label: 'Calories', value: `${workout.calories} kcal` },
    ...(workout.elevationGainM ? [{ label: 'Elevation gain', value: `${workout.elevationGainM} m` }] : []),
    ...(workout.avgHeartRate
      ? [
          { label: 'Avg heart rate', value: `${workout.avgHeartRate} bpm` },
          { label: 'Max heart rate', value: `${workout.maxHeartRate} bpm` },
        ]
      : []),
  ];

  const mapPoints = track ?? (workout.route && workout.route.length > 1 ? pointsFromRoute(workout.route) : null);
  const hasMap = !!mapPoints && mapPoints.length > 1;
  const fromWatch = workout.source === 'garmin' || workout.source === 'healthconnect';

  // Adds the route from a Garmin export (GPX, TCX, FIT or zip) to this workout.
  const addMapFromFile = async () => {
    setMapMessage('');
    try {
      const file = await pickActivityFile();
      if (!file) return;
      setAddingMap(true);
      const imported = workoutFromFile(parseActivityFile(file.name, file.bytes), data.goals);
      const fileStart = new Date(imported.workout.startedAt);
      if (Math.abs(fileStart.getTime() - start.getTime()) > 30 * 60 * 1000) {
        setMapMessage(
          `This file is a different activity (${fileStart.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}). Choose the file for this workout.`,
        );
        return;
      }
      const { workout: updated, points } = addRouteTo(workout, imported);
      if (points) await saveTrack(workout.id, points);
      addWorkout(updated);
    } catch (e) {
      setMapMessage(e instanceof ImportError ? e.message : `Could not read this file${e instanceof Error ? `: ${e.message}` : '.'}`);
    } finally {
      setAddingMap(false);
    }
  };
  const title = workoutTitle(workout, sport.label);

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title={isDraft ? 'Workout Finished' : 'Workout'}
        onBack={isDraft ? undefined : () => navigation.goBack()}
        right={
          isDraft ? undefined : (
            <TouchableOpacity
              style={styles.editBtn}
              onPress={() => navigation.navigate('EditWorkout', { workoutId: workout.id })}
              accessibilityLabel="Edit workout"
            >
              <Ionicons name="create-outline" size={20} color={colors.white} />
            </TouchableOpacity>
          )
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <View style={[styles.sportIcon, { backgroundColor: `${sport.color}26` }]}>
            <MaterialCommunityIcons name={sport.icon} size={30} color={sport.color} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.sportName}>{title}</Text>
            {title !== sport.label && <Text style={styles.when}>{sport.label}</Text>}
            <Text style={styles.when}>
              {start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
              {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}–
              {end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
        </View>

        {(!!workout.notes || (workout.source && workout.source !== 'jing')) && (
          <View style={styles.meta}>
            {!!workout.notes && <Text style={styles.notes}>{workout.notes}</Text>}
            {workout.source && workout.source !== 'jing' && (
              <Text style={styles.sourceText}>
                {workout.source === 'file' ? '📄 ' : '⌚ '}
                {SOURCE_LABEL[workout.source]}
              </Text>
            )}
          </View>
        )}

        <View style={styles.grid}>
          {stats.map(s => (
            <View key={s.label} style={styles.stat}>
              <Text style={styles.statLabel}>{s.label}</Text>
              <Text style={styles.statValue}>{s.value}</Text>
            </View>
          ))}
        </View>

        {!isDraft && !hasMap && !hasTrack && sport.gps && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No map for this workout</Text>
            <Text style={styles.body}>
              {fromWatch
                ? 'Garmin Connect did not share the GPS route with Health Connect. '
                : 'This workout has no GPS route. '}
              Add it from the activity file: on connect.garmin.com open the activity, tap the gear icon (⚙) and choose
              Export to GPX, then choose that file here. With a Garmin Personal API key, Sport → Import → Garmin Connect
              adds maps for you.
            </Text>
            <AuthButton
              title={addingMap ? 'Adding map…' : 'Add map from a file'}
              onPress={addingMap ? () => undefined : addMapFromFile}
              style={styles.addMap}
            />
            {!!mapMessage && <Text style={styles.mapMessage}>{mapMessage}</Text>}
          </View>
        )}

        {hasMap && mapPoints && (
          <RouteMapCard
            points={mapPoints}
            routeColor={sport.color}
            maxHeartRate={data.goals.maxHeartRate}
            showSpeed={sport.showSpeed}
            photos={photoSources}
            onPlayFlyby={() => navigation.navigate('RoutePlayback', isDraft ? undefined : { workoutId: workout.id })}
            onShare={() => navigation.navigate('ShareWorkout', isDraft ? undefined : { workoutId: workout.id })}
          />
        )}

        {!isDraft && hasMap && mapPoints && (
          <WorkoutPhotos workout={workout} points={mapPoints} onChange={photos => addWorkout({ ...workout, photos })} />
        )}

        {workout.heartRateSeries && workout.heartRateSeries.length > 1 && (
          <View style={styles.card} onLayout={e => !width && setWidth(e.nativeEvent.layout.width - 32)}>
            <Text style={styles.cardTitle}>Heart rate</Text>
            {width > 0 && <Sparkline values={workout.heartRateSeries} width={width} height={100} color={colors.heart} />}
          </View>
        )}

        {workout.zoneSeconds && zoneTotal > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Time in zones</Text>
            {ZONE_LIST.slice()
              .reverse()
              .map(z => {
                const seconds = workout.zoneSeconds?.[z.zone] ?? 0;
                return (
                  <View key={z.zone} style={styles.zoneRow}>
                    <Text style={styles.zoneLabel}>Z{z.zone}</Text>
                    <View style={styles.zoneTrack}>
                      <View style={[styles.zoneFill, { width: `${(seconds / zoneTotal) * 100}%`, backgroundColor: z.color }]} />
                    </View>
                    <Text style={styles.zoneTime}>{formatDuration(seconds)}</Text>
                  </View>
                );
              })}
          </View>
        )}

        {!isDraft && (
          <View style={styles.aiSection}>
            <Text style={styles.cardTitle}>AI analysis</Text>
            {workout.coachReport ? (
              <CoachReportView report={workout.coachReport} />
            ) : analyzing ? (
              <View style={styles.aiLoading}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.footnote}>The coach is looking at this workout…</Text>
              </View>
            ) : (
              <TouchableOpacity style={styles.aiButton} onPress={runAnalysis}>
                <Text style={styles.aiButtonText}>✨ Analyse with AI Coach</Text>
              </TouchableOpacity>
            )}
            {!!aiError && <Text style={styles.aiError}>{aiError}</Text>}
          </View>
        )}
        {isDraft && <Text style={styles.footnote}>Save the workout to get an AI analysis of it.</Text>}

        {!workout.avgHeartRate && (
          <Text style={styles.footnote}>No heart rate was recorded. Connect your watch in Sport → Watch heart rate before your next workout.</Text>
        )}
        <Text style={styles.footnote}>Calories are an estimate from the sport and your body weight (set in Goals).</Text>

        {isDraft ? (
          <>
            <AuthButton
              title="Save workout"
              onPress={() => {
                saveDraft();
                navigation.goBack();
              }}
              style={styles.save}
            />
            <TouchableOpacity
              style={styles.secondary}
              onPress={() => {
                if (!confirmDiscard) return setConfirmDiscard(true);
                discardDraft();
                navigation.goBack();
              }}
            >
              <Text style={styles.danger}>{confirmDiscard ? 'Tap again to discard' : 'Discard'}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => {
              if (!confirmDelete) return setConfirmDelete(true);
              removeWorkout(workout.id);
              navigation.goBack();
            }}
          >
            <Text style={styles.danger}>{confirmDelete ? 'Tap again to delete' : 'Delete workout'}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { backgroundColor: colors.card, borderRadius: 16, padding: 14, marginBottom: 16, gap: 6 },
  notes: { color: colors.white, fontSize: 14, lineHeight: 20 },
  sourceText: { color: colors.gray, fontSize: 12 },
  content: { padding: 20, paddingBottom: 32 },
  empty: { color: colors.gray, fontSize: 14, padding: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  sportIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  sportName: { color: colors.white, fontSize: 22, fontWeight: '800' },
  when: { color: colors.gray, fontSize: 13, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  stat: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.card, borderRadius: 18, padding: 14 },
  statLabel: { color: colors.gray, fontSize: 12 },
  statValue: { color: colors.white, fontSize: 20, fontWeight: '800', marginTop: 4 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, marginBottom: 16 },
  cardTitle: { color: colors.white, fontSize: 15, fontWeight: '700', marginBottom: 12 },
  body: { color: colors.gray, fontSize: 13, lineHeight: 19 },
  addMap: { marginTop: 14 },
  mapMessage: { color: colors.white, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 10 },
  zoneRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  zoneLabel: { color: colors.white, fontSize: 13, fontWeight: '700', width: 24 },
  zoneTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.ringTrack, overflow: 'hidden' },
  zoneFill: { height: 10, borderRadius: 5 },
  zoneTime: { color: colors.gray, fontSize: 12, width: 52, textAlign: 'right' },
  footnote: { color: colors.gray, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 8 },
  aiSection: { marginBottom: 8 },
  aiLoading: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  aiButton: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: 30, paddingVertical: 14, alignItems: 'center' },
  aiButtonText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  aiError: { color: colors.danger, fontSize: 13, textAlign: 'center', marginTop: 8 },
  save: { marginTop: 20 },
  secondary: { alignItems: 'center', paddingVertical: 16 },
  danger: { color: colors.danger, fontSize: 15, fontWeight: '600' },
});
