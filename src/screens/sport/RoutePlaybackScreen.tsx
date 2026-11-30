import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppScreenProps } from '../../types/navigation';
import { TrackPoint } from '../../types/tracker';
import { useTracker } from '../../store/TrackerContext';
import { useWorkout } from '../../store/WorkoutContext';
import { useMapPrefs } from '../../store/useMapPrefs';
import { loadTrack } from '../../services/trackStore';
import { SPORTS } from '../../utils/sports';
import { COLOR_MODES, MAP_STYLES, MapStyleKey, RouteColorMode, pointsFromRoute } from '../../utils/mapHtml';
import { workoutTitle } from '../../utils/track';
import RouteMap from '../../components/RouteMap';
import ChipRow from '../../components/ChipRow';
import ScreenHeader from '../../components/ScreenHeader';
import colors from '../../theme/colors';

type Props = AppScreenProps<'RoutePlayback'>;

const STYLE_LABELS = Object.fromEntries(Object.entries(MAP_STYLES).map(([k, v]) => [k, v.label])) as Record<MapStyleKey, string>;

/** Full-screen flyby: the route draws itself while the camera follows, like a replay of the workout. */
export default function RoutePlaybackScreen({ navigation, route }: Props) {
  const workoutId = route.params?.workoutId;
  const { data } = useTracker();
  const { draft, draftTrack } = useWorkout();
  const [prefs, setPrefs] = useMapPrefs();
  const [points, setPoints] = useState<TrackPoint[] | null>(null);
  const workout = workoutId ? data.workouts.find(w => w.id === workoutId) : draft;

  useEffect(() => {
    if (!workout) return;
    const fallback = workout.route && workout.route.length > 1 ? pointsFromRoute(workout.route) : null;
    if (!workoutId) return setPoints(draftTrack ?? fallback);
    if (!workout.hasTrack) return setPoints(fallback);
    loadTrack(workout.id).then(p => setPoints(p ?? fallback));
  }, [workout?.id, workout?.durationSec]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!workout) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Flyby" onBack={() => navigation.goBack()} />
      </SafeAreaView>
    );
  }

  const sport = SPORTS[workout.sport];
  const hasHr = !!points?.some(p => p[3]);
  const hasEle = !!points?.some(p => p[4] !== null);
  const modes = Object.fromEntries(
    Object.entries(COLOR_MODES).filter(([k]) => (k !== 'heart' || hasHr) && (k !== 'elevation' || hasEle)),
  ) as Record<RouteColorMode, string>;
  const colorMode = modes[prefs.colorMode] ? prefs.colorMode : 'solid';

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title={workoutTitle(workout, sport.label)} onBack={() => navigation.goBack()} />
      <View style={styles.mapArea}>
        {points && points.length > 1 ? (
          <RouteMap
            points={points}
            routeColor={sport.color}
            style={prefs.style}
            colorMode={colorMode}
            camera="follow"
            maxHeartRate={data.goals.maxHeartRate}
            showSpeed={sport.showSpeed}
            autoplay
            fullScreen
          />
        ) : (
          <Text style={styles.empty}>{points ? 'This workout has no GPS route.' : 'Loading route…'}</Text>
        )}
      </View>
      <View style={styles.options}>
        <ChipRow label="Map style" options={STYLE_LABELS} value={prefs.style} onChange={style => setPrefs({ style })} />
        <ChipRow label="Route colour" options={modes} value={colorMode} onChange={c => setPrefs({ colorMode: c })} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  mapArea: { flex: 1, marginHorizontal: 12, marginTop: 4 },
  empty: { color: colors.gray, fontSize: 14, textAlign: 'center', marginTop: 40 },
  options: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
});
