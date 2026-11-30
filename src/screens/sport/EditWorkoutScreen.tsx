import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { AppScreenProps } from '../../types/navigation';
import { SportKey, TrackPoint, Workout } from '../../types/tracker';
import { useTracker } from '../../store/TrackerContext';
import { loadTrack, saveTrack } from '../../services/trackStore';
import { SPORTS, SPORT_ORDER, estimateCalories, formatDistance, formatDuration } from '../../utils/sports';
import { compactTrack, cropWorkout, cumulativeDistance } from '../../utils/track';
import AuthButton from '../../components/AuthButton';
import AuthInput from '../../components/AuthInput';
import ScreenHeader from '../../components/ScreenHeader';
import colors from '../../theme/colors';

type Props = AppScreenProps<'EditWorkout'>;

const MIN_KEEP_SEC = 30;

export default function EditWorkoutScreen({ navigation, route }: Props) {
  const { data, addWorkout, removeWorkout } = useTracker();
  const workout = data.workouts.find(w => w.id === route.params.workoutId);
  const [title, setTitle] = useState(workout?.title ?? '');
  const [sport, setSport] = useState<SportKey>(workout?.sport ?? 'run');
  const [notes, setNotes] = useState(workout?.notes ?? '');
  const [track, setTrack] = useState<TrackPoint[] | null>(null);
  const [trim, setTrim] = useState<[number, number]>([0, 0]);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!workout?.hasTrack) return;
    loadTrack(workout.id).then(points => {
      if (!points || points.length < 2) return;
      setTrack(points);
      setTrim([0, points[points.length - 1][0]]);
    });
  }, [workout?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fullEnd = track ? track[track.length - 1][0] : 0;
  const trimmed = !!track && (trim[0] > 0 || trim[1] < fullEnd);

  // Live preview of what trimming keeps.
  const preview = useMemo(() => {
    if (!track) return null;
    // Same points the crop keeps, so the preview matches the saved result exactly.
    const kept = track.filter(p => p[0] >= trim[0] && p[0] <= trim[1]);
    const dist = cumulativeDistance(kept);
    const seconds = kept.length > 1 ? kept[kept.length - 1][0] - kept[0][0] : 0;
    return { seconds, meters: dist[dist.length - 1] ?? 0 };
  }, [track, trim]);

  if (!workout) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Edit Workout" onBack={() => navigation.goBack()} />
        <Text style={styles.body}>This workout is no longer available.</Text>
      </SafeAreaView>
    );
  }

  const save = async () => {
    setSaving(true);
    let updated: Workout = { ...workout, title: title.trim() || undefined, sport, notes: notes.trim() || undefined };
    if (track && trimmed) {
      const result = cropWorkout(updated, track, trim[0], trim[1], data.goals.maxHeartRate);
      updated = { ...result.workout, coachReport: undefined };
      await saveTrack(workout.id, compactTrack(result.points));
    }
    // Calories for Jing workouts come from the sport's MET value, so they follow a sport or length change.
    if ((updated.source ?? 'jing') === 'jing') {
      updated.calories = estimateCalories(updated.sport, updated.durationSec, data.goals.weightKg);
    }
    if (updated.sport !== workout.sport) updated.coachReport = undefined;
    addWorkout(updated);
    setSaving(false);
    navigation.goBack();
  };

  const remove = () => {
    if (!confirmDelete) return setConfirmDelete(true);
    removeWorkout(workout.id);
    navigation.navigate('Tabs', { screen: 'Sport' });
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Edit Workout" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AuthInput label="Title" placeholder={SPORTS[sport].label} value={title} onChangeText={setTitle} maxLength={80} />

        <Text style={styles.label}>Sport</Text>
        <View style={styles.sports}>
          {SPORT_ORDER.map(key => {
            const s = SPORTS[key];
            const active = key === sport;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.sportChip, active && { borderColor: s.color, backgroundColor: `${s.color}22` }]}
                onPress={() => setSport(key)}
                accessibilityLabel={`Sport: ${s.label}`}
                accessibilityState={{ selected: active }}
              >
                <MaterialCommunityIcons name={s.icon} size={16} color={s.color} />
                <Text style={[styles.sportText, active && styles.sportTextActive]}>{s.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Notes</Text>
        <TextInput
          style={styles.notes}
          placeholder="How did it feel? Route, weather, gear…"
          placeholderTextColor={colors.placeholder}
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={1000}
        />

        {track && preview && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Trim</Text>
            <Text style={styles.body}>Cut off the start or the end, for example if you forgot to stop the recording.</Text>
            <Text style={styles.sliderLabel}>Start at {formatDuration(trim[0])}</Text>
            <Slider
              minimumValue={0}
              maximumValue={fullEnd}
              step={1}
              value={trim[0]}
              onValueChange={v => setTrim([Math.min(v, trim[1] - MIN_KEEP_SEC), trim[1]])}
              minimumTrackTintColor={colors.ringTrack}
              maximumTrackTintColor={colors.primary}
              thumbTintColor={colors.primary}
              accessibilityLabel="Trim start"
            />
            <Text style={styles.sliderLabel}>End at {formatDuration(trim[1])}</Text>
            <Slider
              minimumValue={0}
              maximumValue={fullEnd}
              step={1}
              value={trim[1]}
              onValueChange={v => setTrim([trim[0], Math.max(v, trim[0] + MIN_KEEP_SEC)])}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.ringTrack}
              thumbTintColor={colors.primary}
              accessibilityLabel="Trim end"
            />
            <Text style={[styles.keep, trimmed && styles.keepChanged]}>
              Keeps {formatDuration(preview.seconds)} · {formatDistance(preview.meters)} km
              {trimmed ? ` (was ${formatDuration(fullEnd)})` : ''}
            </Text>
          </View>
        )}
        {workout.hasTrack && !track && <ActivityIndicator color={colors.primary} style={styles.loading} />}

        <AuthButton title={saving ? 'Saving…' : 'Save changes'} onPress={saving ? () => undefined : save} style={styles.save} />
        <TouchableOpacity style={styles.delete} onPress={remove}>
          <Text style={styles.deleteText}>{confirmDelete ? 'Tap again to delete this workout' : 'Delete workout'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 32 },
  label: { color: colors.white, fontSize: 14, marginBottom: 8 },
  body: { color: colors.gray, fontSize: 13, lineHeight: 19 },
  sports: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  sportChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  sportText: { color: colors.gray, fontSize: 13 },
  sportTextActive: { color: colors.white, fontWeight: '700' },
  notes: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 12,
    color: colors.white,
    fontSize: 15,
    minHeight: 90,
    padding: 14,
    textAlignVertical: 'top',
    marginBottom: 18,
  },
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, gap: 6, marginBottom: 18 },
  cardTitle: { color: colors.white, fontSize: 15, fontWeight: '700' },
  sliderLabel: { color: colors.white, fontSize: 13, marginTop: 10 },
  keep: { color: colors.gray, fontSize: 13, marginTop: 8 },
  keepChanged: { color: colors.primary, fontWeight: '700' },
  loading: { marginVertical: 12 },
  save: { marginTop: 4 },
  delete: { alignItems: 'center', paddingVertical: 16 },
  deleteText: { color: colors.danger, fontSize: 15, fontWeight: '600' },
});
