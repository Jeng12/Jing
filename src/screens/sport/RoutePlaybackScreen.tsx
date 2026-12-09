import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppScreenProps } from '../../types/navigation';
import { useTracker } from '../../store/TrackerContext';
import { useMapPrefs } from '../../store/useMapPrefs';
import { usePhotoSources } from '../../store/usePhotoSources';
import { useWorkoutTrack } from '../../store/useWorkoutTrack';
import { SPORTS } from '../../utils/sports';
import { COLOR_MODES, MAP_STYLES, MapStyleKey, RouteColorMode } from '../../utils/mapHtml';
import { buildVideoInfo } from '../../utils/shareInfo';
import { workoutTitle } from '../../utils/track';
import RouteMap from '../../components/RouteMap';
import ChipRow from '../../components/ChipRow';
import ScreenHeader from '../../components/ScreenHeader';
import colors from '../../theme/colors';

type Props = AppScreenProps<'RoutePlayback'>;

const STYLE_LABELS = Object.fromEntries(Object.entries(MAP_STYLES).map(([k, v]) => [k, v.label])) as Record<MapStyleKey, string>;

/** Full-screen flyby: the route draws itself while the camera follows and photos pop up; Share opens the export styles. */
export default function RoutePlaybackScreen({ navigation, route }: Props) {
  const workoutId = route.params?.workoutId;
  const { data } = useTracker();
  const { workout, points } = useWorkoutTrack(workoutId);
  const [prefs, setPrefs] = useMapPrefs();
  const photoSources = usePhotoSources(workoutId ? workout?.photos : undefined);
  const sport = workout ? SPORTS[workout.sport] : SPORTS.run;
  const title = workout ? workoutTitle(workout, sport.label) : '';
  const video = useMemo(() => (workout ? buildVideoInfo(workout, sport, title) : undefined), [workout, sport, title]);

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

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title={title} onBack={() => navigation.goBack()} />
      <View style={styles.mapArea}>
        {ready ? (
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
            photos={photoSources}
            video={video}
          />
        ) : (
          <Text style={styles.empty}>{points === null ? 'This workout has no GPS route.' : 'Loading route…'}</Text>
        )}
      </View>
      <View style={styles.options}>
        <ChipRow label="Map style" options={STYLE_LABELS} value={prefs.style} onChange={style => setPrefs({ style })} />
        <ChipRow label="Route colour" options={modes} value={colorMode} onChange={c => setPrefs({ colorMode: c })} />
        {ready && (
          <TouchableOpacity
            style={styles.shareBtn}
            onPress={() => navigation.navigate('ShareWorkout', workoutId ? { workoutId } : undefined)}
            accessibilityLabel="Share"
          >
            <Ionicons name="share-social" size={18} color={colors.background} />
            <Text style={styles.shareText}>Share · image, GIF or video</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  mapArea: { flex: 1, marginHorizontal: 12, marginTop: 4 },
  empty: { color: colors.gray, fontSize: 14, textAlign: 'center', marginTop: 40 },
  options: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 22,
    paddingVertical: 11,
    marginTop: 4,
  },
  shareText: { color: colors.background, fontSize: 15, fontWeight: '800' },
});
