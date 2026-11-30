import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { TabScreenProps } from '../../types/navigation';
import { useTracker } from '../../store/TrackerContext';
import { useWorkout, movingSeconds } from '../../store/WorkoutContext';
import { useLiveHeartRate } from '../../store/LiveHeartRateContext';
import { useGarminSync } from '../../store/GarminSyncContext';
import { dayRange } from '../../utils/trackerStats';
import { SPORTS, SPORT_ORDER, formatDistance, formatDuration, formatTimeAgo } from '../../utils/sports';
import { workoutTitle } from '../../utils/track';
import colors from '../../theme/colors';

type Props = TabScreenProps<'Sport'>;

function workoutTime(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

export default function SportScreen({ navigation }: Props) {
  const { data } = useTracker();
  const workout = useWorkout();
  const live = useLiveHeartRate();
  const garmin = useGarminSync();
  const [, setTick] = useState(0);

  // Keep the in-progress timer on the banner moving.
  useEffect(() => {
    if (!workout.active) return;
    const t = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(t);
  }, [workout.active]);

  const week = dayRange(7);
  const thisWeek = data.workouts.filter(w => week.includes(w.date));
  const weekSeconds = thisWeek.reduce((sum, w) => sum + w.durationSec, 0);
  const weekMeters = thisWeek.reduce((sum, w) => sum + (w.distanceM ?? 0), 0);
  // Newest first by start time: imported activities can be older than workouts already in the list.
  const recent = [...data.workouts].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 15);

  // The automatic Garmin Connect check, in one line.
  const lastImport = garmin.lastImport;
  const recentImport = lastImport && Date.now() - Date.parse(lastImport.at) < 24 * 60 * 60 * 1000 ? lastImport : undefined;
  const garminError = !garmin.syncing ? garmin.last?.error : undefined;
  const garminTitle = garminError
    ? 'Garmin Connect: check failed'
    : recentImport && !garmin.syncing
      ? recentImport.imported
        ? `${recentImport.imported} new ${recentImport.imported === 1 ? 'activity' : 'activities'} from Garmin`
        : `Added ${recentImport.maps} ${recentImport.maps === 1 ? 'map' : 'maps'} from Garmin`
      : 'Garmin Connect';
  const garminText = garmin.syncing
    ? 'Checking for new activities…'
    : garminError
      ? garminError
      : [
          recentImport ? `Imported ${formatTimeAgo(recentImport.at)}` : null,
          garmin.lastCheckAt ? `checked ${formatTimeAgo(garmin.lastCheckAt)}` : 'not checked yet',
          garmin.auto ? null : 'automatic import is off',
        ]
          .filter(Boolean)
          .join(' · ')
          .replace(/^./, c => c.toUpperCase());

  const startSport = (key: keyof typeof SPORTS) => {
    if (!workout.active) workout.start(key);
    navigation.navigate('Workout');
  };

  const hrLive = live.status === 'live';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <Text style={styles.title}>Sport</Text>
            <Text style={styles.subtitle}>Record a workout with live heart rate and GPS</Text>
          </View>
          <TouchableOpacity
            style={styles.importBtn}
            onPress={() => navigation.navigate('ImportActivities')}
            accessibilityLabel="Import activities"
          >
            <Ionicons name="cloud-download-outline" size={18} color={colors.primary} />
            <Text style={styles.importText}>Import</Text>
          </TouchableOpacity>
        </View>

        {workout.active && (
          <TouchableOpacity style={[styles.banner, styles.bannerActive]} onPress={() => navigation.navigate('Workout')}>
            <MaterialCommunityIcons name={SPORTS[workout.active.sport].icon} size={26} color={colors.background} />
            <View style={styles.flex}>
              <Text style={styles.bannerTitle}>
                {SPORTS[workout.active.sport].label} {workout.active.pausedAt ? 'paused' : 'in progress'}
              </Text>
              <Text style={styles.bannerText}>{formatDuration(movingSeconds(workout.active))}</Text>
            </View>
            <Text style={styles.bannerAction}>Open</Text>
          </TouchableOpacity>
        )}

        {!workout.active && workout.draft && (
          <TouchableOpacity style={[styles.banner, styles.bannerDraft]} onPress={() => navigation.navigate('WorkoutSummary')}>
            <Ionicons name="save-outline" size={22} color={colors.white} />
            <View style={styles.flex}>
              <Text style={styles.bannerTitleLight}>Unsaved {SPORTS[workout.draft.sport].label.toLowerCase()}</Text>
              <Text style={styles.bannerTextLight}>Save or discard it</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.white} />
          </TouchableOpacity>
        )}

        {!!garmin.key && (
          <TouchableOpacity
            style={[styles.hrRow, styles.garminRow]}
            onPress={() => navigation.navigate('ImportActivities')}
            accessibilityLabel="Garmin Connect status"
          >
            <MaterialCommunityIcons name="watch" size={20} color={garminError ? colors.danger : colors.primary} />
            <View style={styles.flex}>
              <Text style={[styles.hrTitle, !!garminError && styles.errorTitle]}>{garminTitle}</Text>
              <Text style={styles.hrText} numberOfLines={2}>
                {garminText}
              </Text>
            </View>
            {garmin.syncing ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <TouchableOpacity onPress={garmin.syncNow} style={styles.refreshBtn} accessibilityLabel="Check Garmin now">
                <Ionicons name="refresh" size={18} color={colors.primary} />
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.hrRow} onPress={() => navigation.navigate('HeartRate')}>
          <Ionicons name="heart" size={20} color={hrLive ? colors.heart : colors.gray} />
          <View style={styles.flex}>
            <Text style={styles.hrTitle}>{hrLive ? `Watch heart rate · ${live.bpm ?? '--'} bpm` : 'Watch heart rate not connected'}</Text>
            <Text style={styles.hrText}>
              {hrLive ? live.device?.name : 'Connect your Forerunner to see heart rate and zones during workouts'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.gray} />
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Start a workout</Text>
        <View style={styles.grid}>
          {SPORT_ORDER.map(key => {
            const sport = SPORTS[key];
            return (
              <TouchableOpacity
                key={key}
                style={[styles.sportTile, !!workout.active && workout.active.sport !== key && styles.dimmed]}
                onPress={() => startSport(key)}
                accessibilityLabel={`Start ${sport.label}`}
              >
                <View style={[styles.sportIcon, { backgroundColor: `${sport.color}26` }]}>
                  <MaterialCommunityIcons name={sport.icon} size={28} color={sport.color} />
                </View>
                <Text style={styles.sportLabel}>{sport.label}</Text>
                {sport.gps && <Text style={styles.sportTag}>GPS</Text>}
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>This week</Text>
        <View style={styles.weekRow}>
          {[
            { label: 'Workouts', value: String(thisWeek.length) },
            { label: 'Time', value: formatDuration(weekSeconds) },
            { label: 'Distance', value: `${formatDistance(weekMeters)} km` },
          ].map(s => (
            <View key={s.label} style={styles.weekStat}>
              <Text style={styles.weekValue}>{s.value}</Text>
              <Text style={styles.weekLabel}>{s.label}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Recent workouts</Text>
        {recent.length === 0 ? (
          <Text style={styles.empty}>No workouts yet. Pick a sport above to start one, or import from Garmin.</Text>
        ) : (
          recent.map(w => {
            const sport = SPORTS[w.sport];
            return (
              <TouchableOpacity
                key={w.id}
                style={styles.workoutRow}
                onPress={() => navigation.navigate('WorkoutSummary', { workoutId: w.id })}
              >
                <View style={[styles.rowIcon, { backgroundColor: `${sport.color}26` }]}>
                  <MaterialCommunityIcons name={sport.icon} size={22} color={sport.color} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {workoutTitle(w, sport.label)}
                    {w.source === 'garmin' || w.source === 'healthconnect' ? '  ⌚' : w.source === 'file' ? '  📄' : ''}
                  </Text>
                  <Text style={styles.rowText}>{workoutTime(w.startedAt)}</Text>
                </View>
                <View style={styles.rowStats}>
                  <Text style={styles.rowValue}>{formatDuration(w.durationSec)}</Text>
                  <Text style={styles.rowText}>
                    {[w.distanceM ? `${formatDistance(w.distanceM)} km` : null, w.avgHeartRate ? `${w.avgHeartRate} bpm` : null]
                      .filter(Boolean)
                      .join(' · ') || `${w.calories} kcal`}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 32 },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 6,
  },
  importText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  title: { color: colors.white, fontSize: 28, fontWeight: '700' },
  subtitle: { color: colors.gray, fontSize: 13, marginTop: 2, marginBottom: 16 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, padding: 14, marginBottom: 12 },
  bannerActive: { backgroundColor: colors.primary },
  bannerDraft: { backgroundColor: colors.cardRaised, borderWidth: 1, borderColor: colors.primary },
  bannerTitle: { color: colors.background, fontSize: 15, fontWeight: '700' },
  bannerText: { color: colors.background, fontSize: 13, marginTop: 2 },
  bannerAction: { color: colors.background, fontSize: 15, fontWeight: '800' },
  bannerTitleLight: { color: colors.white, fontSize: 15, fontWeight: '700' },
  bannerTextLight: { color: colors.gray, fontSize: 13, marginTop: 2 },
  hrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 14,
    marginBottom: 22,
  },
  hrTitle: { color: colors.white, fontSize: 14, fontWeight: '600' },
  garminRow: { marginBottom: 10 },
  errorTitle: { color: colors.danger },
  refreshBtn: { padding: 6 },
  hrText: { color: colors.gray, fontSize: 12, marginTop: 2 },
  sectionTitle: { color: colors.white, fontSize: 17, fontWeight: '600', marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 },
  sportTile: {
    flexBasis: '30%',
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
  },
  dimmed: { opacity: 0.4 },
  sportIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  sportLabel: { color: colors.white, fontSize: 14, fontWeight: '600' },
  sportTag: { color: colors.gray, fontSize: 10, fontWeight: '700', letterSpacing: 1, position: 'absolute', top: 8, right: 10 },
  weekRow: { flexDirection: 'row', gap: 10, marginBottom: 24 },
  weekStat: { flex: 1, backgroundColor: colors.card, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  weekValue: { color: colors.white, fontSize: 18, fontWeight: '700' },
  weekLabel: { color: colors.gray, fontSize: 12, marginTop: 2 },
  empty: { color: colors.gray, fontSize: 14 },
  workoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  rowIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.white, fontSize: 15, fontWeight: '600' },
  rowText: { color: colors.gray, fontSize: 12, marginTop: 2 },
  rowStats: { alignItems: 'flex-end' },
  rowValue: { color: colors.white, fontSize: 15, fontWeight: '700' },
});
