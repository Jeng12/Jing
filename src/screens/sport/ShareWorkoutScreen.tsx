import React, { useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppScreenProps } from '../../types/navigation';
import { useTracker } from '../../store/TrackerContext';
import { useMapPrefs } from '../../store/useMapPrefs';
import { usePhotoSources } from '../../store/usePhotoSources';
import { useWorkoutTrack } from '../../store/useWorkoutTrack';
import { useMapExport } from '../../store/useMapExport';
import { SPORTS } from '../../utils/sports';
import { COLOR_MODES, MAP_STYLES, MapMessage, MapStyleKey, RouteColorMode, ShareColor, ShareTemplate } from '../../utils/mapHtml';
import { buildVideoInfo } from '../../utils/shareInfo';
import { workoutTitle } from '../../utils/track';
import RouteMap, { RouteMapHandle } from '../../components/RouteMap';
import ChipRow from '../../components/ChipRow';
import ExportSheet from '../../components/ExportSheet';
import ScreenHeader from '../../components/ScreenHeader';
import colors from '../../theme/colors';

type Props = AppScreenProps<'ShareWorkout'>;
type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Strava-style share styles: map images, a photo card, and stickers with a transparent background. */
const TEMPLATES: { key: ShareTemplate; label: string; icon: IconName; kind: 'map' | 'photo' | 'sticker'; hasRoute: boolean }[] = [
  { key: 'story', label: 'Map story', icon: 'phone-portrait-outline', kind: 'map', hasRoute: true },
  { key: 'post', label: 'Map card', icon: 'albums-outline', kind: 'map', hasRoute: true },
  { key: 'photo', label: 'Photo', icon: 'camera-outline', kind: 'photo', hasRoute: true },
  { key: 'routeStats', label: 'Route + stats', icon: 'map-outline', kind: 'sticker', hasRoute: true },
  { key: 'route', label: 'Route', icon: 'git-commit-outline', kind: 'sticker', hasRoute: true },
  { key: 'stats', label: 'Stats', icon: 'speedometer-outline', kind: 'sticker', hasRoute: false },
  { key: 'chart', label: 'Chart', icon: 'trending-up-outline', kind: 'sticker', hasRoute: false },
];

const STICKER_COLORS: Record<ShareColor, string> = { white: 'White', black: 'Black', color: 'Colour' };
const STYLE_LABELS = Object.fromEntries(Object.entries(MAP_STYLES).map(([k, v]) => [k, v.label])) as Record<MapStyleKey, string>;
/** Portrait 720p video, as on the flyby. */
const VIDEO = { width: 720, height: 1280, fps: 30 };

function fileSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'workout';
}

/** Share a workout like on Strava: pick a style, see it, and save it as PNG, GIF or video. */
export default function ShareWorkoutScreen({ navigation, route }: Props) {
  const workoutId = route.params?.workoutId;
  const { data } = useTracker();
  const { workout, points } = useWorkoutTrack(workoutId);
  const [prefs, setPrefs] = useMapPrefs();
  const photos = usePhotoSources(workoutId ? workout?.photos : undefined);
  const [template, setTemplate] = useState<ShareTemplate>('story');
  const [color, setColor] = useState<ShareColor>('white');
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const mapRef = useRef<RouteMapHandle>(null);

  const sport = workout ? SPORTS[workout.sport] : SPORTS.run;
  const title = workout ? workoutTitle(workout, sport.label) : '';
  const video = useMemo(() => (workout ? buildVideoInfo(workout, sport, title) : undefined), [workout, sport, title]);
  const date = workout?.startedAt.slice(0, 10) ?? '';
  const exporter = useMapExport(mapRef, info => `jing-${fileSlug(title)}-${date}-${info.kind === 'video' ? 'flyby' : template}`);

  if (!workout) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="Share" onBack={() => navigation.goBack()} />
        <Text style={styles.empty}>This workout is no longer available.</Text>
      </SafeAreaView>
    );
  }

  const available = TEMPLATES.filter(t => t.key !== 'photo' || photos.length > 0);
  const current = available.find(t => t.key === template) ?? available[0];
  const hasHr = !!points?.some(p => p[3]);
  const hasEle = !!points?.some(p => p[4] !== null);
  const modes = Object.fromEntries(
    Object.entries(COLOR_MODES).filter(([k]) => (k !== 'heart' || hasHr) && (k !== 'elevation' || hasEle)),
  ) as Record<RouteColorMode, string>;
  const colorMode = modes[prefs.colorMode] ? prefs.colorMode : 'solid';
  const showRouteColour = current.kind === 'map' || (current.kind === 'sticker' && current.hasRoute && color === 'color');

  /** Template, colour and photo change in the page without reloading the map. */
  const choose = (change: { template?: ShareTemplate; color?: ShareColor; photoId?: string | null }) => {
    const next = { template: current.key, color, photoId, ...change };
    setTemplate(next.template);
    setColor(next.color);
    setPhotoId(next.photoId);
    setReady(false);
    mapRef.current?.send({ type: 'share-set', ...next });
  };

  const onMessage = async (message: MapMessage) => {
    if (message.type === 'share-ready') {
      // A page that loaded before the latest choice draws what it was built with: bring it up to date.
      if (message.template !== current.key || message.color !== color || (message.photoId ?? null) !== photoId) {
        mapRef.current?.send({ type: 'share-set', template: current.key, color, photoId });
      } else setReady(true);
      return;
    }
    await exporter.onMessage(message);
  };

  const busy = exporter.state.stage === 'working';

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Share" onBack={() => navigation.goBack()} />
      <View style={styles.preview}>
        {points && points.length > 1 ? (
          <>
            <RouteMap
              ref={mapRef}
              points={points}
              routeColor={sport.color}
              style={prefs.style}
              colorMode={colorMode}
              camera="overview"
              maxHeartRate={data.goals.maxHeartRate}
              showSpeed={sport.showSpeed}
              autoplay={false}
              fullScreen
              photos={photos}
              video={video}
              share={{ template: current.key, color, photoId }}
              onMessage={onMessage}
            />
            {!ready && (
              <View style={styles.previewBusy} pointerEvents="none">
                <ActivityIndicator color={colors.primary} />
              </View>
            )}
          </>
        ) : (
          <Text style={styles.empty}>{points === null ? 'This workout has no GPS route to share.' : 'Loading route…'}</Text>
        )}
      </View>

      <View style={styles.panel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templates}>
          {available.map(t => {
            const active = t.key === current.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.templateCard, active && styles.templateActive]}
                onPress={() => choose({ template: t.key })}
                accessibilityLabel={`Style: ${t.label}`}
                accessibilityState={{ selected: active }}
              >
                <Ionicons name={t.icon} size={20} color={active ? colors.primary : colors.gray} />
                <Text style={[styles.templateText, active && styles.templateTextActive]}>{t.label}</Text>
                {t.kind === 'sticker' && <Text style={styles.templateTag}>No background</Text>}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {current.kind === 'map' && (
          <ChipRow label="Map style" options={STYLE_LABELS} value={prefs.style} onChange={style => setPrefs({ style })} />
        )}
        {current.kind === 'sticker' && <ChipRow label="Colour" options={STICKER_COLORS} value={color} onChange={c => choose({ color: c })} />}
        {showRouteColour && <ChipRow label="Route colour" options={modes} value={colorMode} onChange={c => setPrefs({ colorMode: c })} />}
        {current.kind === 'photo' && photos.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
            {(workout.photos ?? []).map(p => {
              const active = (photoId ?? photos[0]?.id) === p.id;
              return (
                <TouchableOpacity key={p.id} onPress={() => choose({ photoId: p.id })} accessibilityLabel="Background photo">
                  <Image source={{ uri: p.uri }} style={[styles.photo, active && styles.photoActive]} />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
        {current.kind === 'sticker' && (
          <Text style={styles.hint}>Transparent background: put it on your own photo in Instagram, WhatsApp or any editor.</Text>
        )}

        <View style={styles.exportRow}>
          {[
            { label: 'PNG', icon: 'image-outline' as IconName, run: () => exporter.start('image', { type: 'share-export', format: 'png' }) },
            { label: 'GIF', icon: 'sparkles-outline' as IconName, run: () => exporter.start('gif', { type: 'share-export', format: 'gif' }) },
            { label: 'Video', icon: 'videocam-outline' as IconName, run: () => exporter.start('video', { type: 'export', ...VIDEO }) },
          ].map(b => (
            <TouchableOpacity
              key={b.label}
              style={[styles.exportBtn, !ready && styles.exportDisabled]}
              onPress={ready && !busy ? b.run : undefined}
              accessibilityLabel={`Export ${b.label}`}
            >
              <Ionicons name={b.icon} size={18} color={colors.background} />
              <Text style={styles.exportText}>{b.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ExportSheet
        state={exporter.state}
        onCancel={exporter.cancel}
        onShare={exporter.share}
        onSave={exporter.save}
        onClose={exporter.close}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  empty: { color: colors.gray, fontSize: 14, textAlign: 'center', marginTop: 40, paddingHorizontal: 24 },
  preview: { flex: 1, marginHorizontal: 12, marginTop: 4 },
  previewBusy: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  panel: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8 },
  templates: { gap: 8, paddingRight: 8 },
  templateCard: {
    width: 92,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.card,
  },
  templateActive: { borderColor: colors.primary },
  templateText: { color: colors.gray, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  templateTextActive: { color: colors.white },
  templateTag: { color: colors.placeholder, fontSize: 9, fontWeight: '700', textAlign: 'center' },
  photos: { gap: 8 },
  photo: { width: 52, height: 52, borderRadius: 10, borderWidth: 2, borderColor: colors.card },
  photoActive: { borderColor: colors.primary },
  hint: { color: colors.gray, fontSize: 12, lineHeight: 17 },
  exportRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 22,
    paddingVertical: 11,
  },
  exportDisabled: { opacity: 0.45 },
  exportText: { color: colors.background, fontSize: 14, fontWeight: '800' },
});
