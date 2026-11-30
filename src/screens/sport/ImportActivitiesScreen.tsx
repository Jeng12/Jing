import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { AppScreenProps } from '../../types/navigation';
import { useTracker } from '../../store/TrackerContext';
import {
  WatchSession,
  importWatchSession,
  listWatchSessions,
  requestWatchAccess,
  watchSupported,
} from '../../services/healthConnect';
import { saveTrack } from '../../services/trackStore';
import { pickActivityFile } from '../../services/pickActivityFile';
import { ImportedWorkout, workoutFromFile, workoutFromSession } from '../../services/importWorkout';
import { ImportError, parseActivityFile } from '../../utils/activityImport';
import { SPORTS, formatDuration } from '../../utils/sports';
import AuthButton from '../../components/AuthButton';
import ScreenHeader from '../../components/ScreenHeader';
import colors from '../../theme/colors';

type Props = AppScreenProps<'ImportActivities'>;

const ROUTE_BADGE: Record<WatchSession['route'], string> = {
  available: 'Map',
  ask: 'Map (Android will ask)',
  none: 'No map',
};

const EXPORT_STEPS = [
  'On connect.garmin.com, open the activity.',
  'Tap the gear icon (⚙) and choose Export to GPX, Export to TCX, or Export Original (a .zip with the FIT file).',
  'Send the file to this phone (email, Google Drive or a USB cable), then choose it below.',
];

export default function ImportActivitiesScreen({ navigation }: Props) {
  const { data, addWorkout } = useTracker();
  const [sessions, setSessions] = useState<WatchSession[] | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const imported = new Set(data.workouts.map(w => w.externalId).filter(Boolean));

  const save = async ({ workout, points }: ImportedWorkout) => {
    if (points) await saveTrack(workout.id, points);
    addWorkout(workout);
    navigation.replace('WorkoutSummary', { workoutId: workout.id });
  };

  const findSessions = async () => {
    setLoadingList(true);
    setMessage('');
    try {
      // Asks for any permission not granted yet (distance and calories are new for imports).
      await requestWatchAccess().catch(() => false);
      const list = await listWatchSessions(30);
      setSessions(list);
      if (!list.length) setMessage('No activities in Health Connect from the last 30 days. Sync your watch in Garmin Connect, then try again.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not read Health Connect.');
    } finally {
      setLoadingList(false);
    }
  };

  const importSession = async (session: WatchSession) => {
    setBusyId(session.id);
    setMessage('');
    try {
      const result = await importWatchSession(session);
      await save(workoutFromSession(session, result, data.goals));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not import this activity.');
      setBusyId(null);
    }
  };

  const importFile = async () => {
    setMessage('');
    try {
      const file = await pickActivityFile();
      if (!file) return;
      setBusyId('file');
      const result = workoutFromFile(parseActivityFile(file.name, file.bytes), data.goals);
      if (imported.has(result.workout.externalId)) {
        setMessage('This activity is already in Jing.');
        setBusyId(null);
        return;
      }
      await save(result);
    } catch (e) {
      setMessage(e instanceof ImportError ? e.message : `Could not read this file${e instanceof Error ? `: ${e.message}` : '.'}`);
      setBusyId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Import Activities" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>From Garmin (Health Connect)</Text>
        {watchSupported ? (
          <View style={styles.card}>
            <Text style={styles.body}>
              Activities Garmin Connect shared with Health Connect, with heart rate, distance and calories. Garmin does not
              always share the GPS route; when it doesn't, import the file below to get the map.
            </Text>
            {sessions === null ? (
              <AuthButton title={loadingList ? 'Looking…' : 'Find my activities'} onPress={loadingList ? () => undefined : findSessions} />
            ) : (
              sessions.map(s => {
                const sport = SPORTS[s.sport];
                const done = imported.has(`hc:${s.id}`);
                const seconds = (new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime()) / 1000;
                return (
                  <View key={s.id} style={styles.row}>
                    <View style={[styles.icon, { backgroundColor: `${sport.color}26` }]}>
                      <MaterialCommunityIcons name={sport.icon} size={20} color={sport.color} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {s.title || sport.label}
                      </Text>
                      <Text style={styles.rowText}>
                        {new Date(s.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ·{' '}
                        {formatDuration(seconds)} · {s.fromGarmin ? 'Garmin' : s.source}
                      </Text>
                      <Text style={[styles.badge, s.route === 'none' && styles.badgeMuted]}>{ROUTE_BADGE[s.route]}</Text>
                    </View>
                    {done ? (
                      <Ionicons name="checkmark-circle" size={22} color={colors.success} accessibilityLabel="Imported" />
                    ) : busyId === s.id ? (
                      <ActivityIndicator color={colors.primary} />
                    ) : (
                      <TouchableOpacity style={styles.importBtn} onPress={() => importSession(s)} disabled={!!busyId}>
                        <Text style={styles.importText}>Import</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </View>
        ) : (
          <Text style={[styles.body, styles.note]}>
            Importing from Health Connect works in the Android app. You can still import a file below.
          </Text>
        )}

        <Text style={styles.sectionTitle}>From a file (GPX, TCX or FIT)</Text>
        <View style={styles.card}>
          {EXPORT_STEPS.map((step, i) => (
            <Text key={step} style={styles.step}>
              {i + 1}. {step}
            </Text>
          ))}
          <AuthButton
            title={busyId === 'file' ? 'Reading file…' : 'Choose a file'}
            onPress={busyId ? () => undefined : importFile}
            style={styles.fileBtn}
          />
        </View>

        {!!message && <Text style={styles.message}>{message}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 32 },
  flex: { flex: 1 },
  sectionTitle: { color: colors.white, fontSize: 17, fontWeight: '700', marginBottom: 10, marginTop: 6 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 12, marginBottom: 22 },
  body: { color: colors.gray, fontSize: 13, lineHeight: 19 },
  note: { marginBottom: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.white, fontSize: 14, fontWeight: '700' },
  rowText: { color: colors.gray, fontSize: 12, marginTop: 2 },
  badge: { color: colors.primary, fontSize: 11, fontWeight: '700', marginTop: 3 },
  badgeMuted: { color: colors.gray },
  importBtn: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  importText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  step: { color: colors.white, fontSize: 13, lineHeight: 20 },
  fileBtn: { marginTop: 4 },
  message: { color: colors.white, fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
