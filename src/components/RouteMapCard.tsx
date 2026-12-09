import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TrackPoint } from '../types/tracker';
import { COLOR_MODES, MAP_STYLES, MapPhoto, MapStyleKey, RouteColorMode } from '../utils/mapHtml';
import { useMapPrefs } from '../store/useMapPrefs';
import RouteMap from './RouteMap';
import ChipRow from './ChipRow';
import colors from '../theme/colors';

interface Props {
  points: TrackPoint[];
  routeColor: string;
  maxHeartRate: number;
  showSpeed: boolean;
  /** Photo pins on the route (tap one to see it). */
  photos?: MapPhoto[];
  onPlayFlyby: () => void;
  /** Opens the share styles (image, GIF, video). */
  onShare?: () => void;
}

const STYLE_LABELS = Object.fromEntries(Object.entries(MAP_STYLES).map(([k, v]) => [k, v.label])) as Record<MapStyleKey, string>;

/** The route on a real map inside a summary card, with style and colouring choices and a flyby button. */
export default function RouteMapCard({ points, routeColor, maxHeartRate, showSpeed, photos, onPlayFlyby, onShare }: Props) {
  const [prefs, setPrefs] = useMapPrefs();
  const hasHr = points.some(p => p[3]);
  const hasEle = points.some(p => p[4] !== null);
  const modes = Object.fromEntries(
    Object.entries(COLOR_MODES).filter(([k]) => (k !== 'heart' || hasHr) && (k !== 'elevation' || hasEle)),
  ) as Record<RouteColorMode, string>;
  const colorMode = modes[prefs.colorMode] ? prefs.colorMode : 'solid';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Route</Text>
        <View style={styles.actions}>
          {onShare && (
            <TouchableOpacity style={styles.share} onPress={onShare} accessibilityLabel="Share workout">
              <Ionicons name="share-social-outline" size={14} color={colors.primary} />
              <Text style={styles.shareText}>Share</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.flyby} onPress={onPlayFlyby} accessibilityLabel="Play flyby">
            <Ionicons name="play" size={14} color={colors.background} />
            <Text style={styles.flybyText}>Play flyby</Text>
          </TouchableOpacity>
        </View>
      </View>
      <RouteMap
        height={300}
        points={points}
        routeColor={routeColor}
        style={prefs.style}
        colorMode={colorMode}
        camera="overview"
        maxHeartRate={maxHeartRate}
        showSpeed={showSpeed}
        autoplay={false}
        fullScreen={false}
        photos={photos}
      />
      <View style={styles.options}>
        <ChipRow label="Map style" options={STYLE_LABELS} value={prefs.style} onChange={style => setPrefs({ style })} />
        <ChipRow label="Route colour" options={modes} value={colorMode} onChange={c => setPrefs({ colorMode: c })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 12, marginBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingHorizontal: 4 },
  title: { color: colors.white, fontSize: 15, fontWeight: '700' },
  flyby: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  flybyText: { color: colors.background, fontSize: 13, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
  share: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  shareText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  options: { gap: 8, marginTop: 10 },
});
