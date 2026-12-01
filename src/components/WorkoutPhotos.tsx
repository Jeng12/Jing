import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import * as ImagePicker from 'expo-image-picker';
import { TrackPoint, Workout, WorkoutPhoto } from '../types/tracker';
import { deletePhotoFile, storePhoto } from '../services/photoStore';
import { placePhoto } from '../utils/photoPlacement';
import { cumulativeDistance } from '../utils/track';
import { formatDistance, formatDuration } from '../utils/sports';
import colors from '../theme/colors';

interface Props {
  workout: Workout;
  /** The workout's track: photos are placed and moved along it. */
  points: TrackPoint[];
  onChange: (photos: WorkoutPhoto[]) => void;
}

const MAX_PHOTOS = 12;

const PLACED_BY: Record<WorkoutPhoto['placedBy'], string> = {
  time: 'Placed by the time it was taken',
  gps: 'Placed by where it was taken',
  manual: 'Placed by you',
  end: 'Put at the end: move it to where you took it',
};

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Photos on the route: added from the gallery, placed by their time or GPS, moved with a slider. */
export default function WorkoutPhotos({ workout, points, onChange }: Props) {
  const photos = useMemo(() => workout.photos ?? [], [workout.photos]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sliding, setSliding] = useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const end = points.length ? points[points.length - 1][0] : 0;
  const dist = useMemo(() => cumulativeDistance(points), [points]);
  const selected = photos.find(p => p.id === selectedId) ?? null;

  const distanceAt = (t: number): number => {
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid][0] <= t) lo = mid;
      else hi = mid - 1;
    }
    return dist[lo] ?? 0;
  };

  const addPhotos = async () => {
    setMessage('');
    const left = MAX_PHOTOS - photos.length;
    if (left <= 0) return setMessage(`A workout can have up to ${MAX_PHOTOS} photos.`);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: left,
      exif: true,
      quality: 1,
    });
    if (result.canceled || !result.assets?.length) return;
    setBusy(true);
    const added: WorkoutPhoto[] = [];
    let failed = 0;
    for (const asset of result.assets.slice(0, left)) {
      try {
        const id = newId();
        const place = placePhoto(asset.exif, points, workout.startedAt);
        const stored = await storePhoto(workout.id, id, asset.uri, asset.width, asset.height);
        added.push({ id, ...stored, ...place });
      } catch {
        failed++;
      }
    }
    setBusy(false);
    if (added.length) onChange([...photos, ...added].sort((a, b) => a.at - b.at));
    const atEnd = added.filter(p => p.placedBy === 'end').length;
    setMessage(
      [
        added.length ? `Added ${added.length} ${added.length === 1 ? 'photo' : 'photos'}.` : '',
        atEnd ? `${atEnd} had no time or place from this workout and ${atEnd === 1 ? 'was' : 'were'} put at the end: tap ${atEnd === 1 ? 'it' : 'them'} to move.` : '',
        failed ? `${failed} could not be read.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
    if (added.length === 1) setSelectedId(added[0].id);
  };

  const move = (photo: WorkoutPhoto, at: number) => {
    setSliding(null);
    setMessage('');
    onChange(photos.map(p => (p.id === photo.id ? { ...p, at, placedBy: 'manual' as const } : p)).sort((a, b) => a.at - b.at));
  };

  const remove = (photo: WorkoutPhoto) => {
    if (!confirmRemove) return setConfirmRemove(true);
    deletePhotoFile(photo);
    setConfirmRemove(false);
    setSelectedId(null);
    onChange(photos.filter(p => p.id !== photo.id));
  };

  const shownAt = selected ? (sliding ?? selected.at) : 0;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Photos</Text>
        <TouchableOpacity style={styles.addBtn} onPress={busy ? undefined : addPhotos} accessibilityLabel="Add photos">
          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="images-outline" size={16} color={colors.primary} />}
          <Text style={styles.addText}>{busy ? 'Adding…' : 'Add photos'}</Text>
        </TouchableOpacity>
      </View>

      {photos.length === 0 ? (
        <Text style={styles.body}>
          Add photos from your gallery. Jing puts each one where you took it, and it pops up there in the flyby and the video.
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {photos.map(p => (
            <TouchableOpacity
              key={p.id}
              onPress={() => {
                setSelectedId(p.id === selectedId ? null : p.id);
                setConfirmRemove(false);
              }}
              accessibilityLabel={`Photo at ${formatDistance(distanceAt(p.at))} km`}
            >
              <Image source={{ uri: p.uri }} style={[styles.thumb, p.id === selectedId && styles.thumbSelected]} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {selected && (
        <View style={styles.editor}>
          <Image source={{ uri: selected.uri }} style={[styles.preview, { aspectRatio: selected.width / selected.height || 1 }]} resizeMode="cover" />
          <Text style={styles.where}>
            Pops up at {formatDistance(distanceAt(shownAt))} km · {formatDuration(shownAt)}
          </Text>
          <Text style={styles.note}>{sliding !== null ? 'Placed by you' : PLACED_BY[selected.placedBy]}</Text>
          <Slider
            minimumValue={0}
            maximumValue={Math.max(end, 1)}
            step={1}
            value={selected.at}
            onValueChange={setSliding}
            onSlidingComplete={v => move(selected, v)}
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.ringTrack}
            thumbTintColor={colors.primary}
            accessibilityLabel="Photo place on the route"
          />
          <TouchableOpacity onPress={() => remove(selected)} style={styles.remove}>
            <Text style={styles.removeText}>{confirmRemove ? 'Tap again to remove this photo' : 'Remove photo'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {!!message && <Text style={styles.message}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, marginBottom: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.white, fontSize: 15, fontWeight: '700' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  addText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  body: { color: colors.gray, fontSize: 13, lineHeight: 19 },
  thumbs: { gap: 8 },
  thumb: { width: 72, height: 72, borderRadius: 12, borderWidth: 2, borderColor: colors.card },
  thumbSelected: { borderColor: colors.primary },
  editor: { gap: 6 },
  preview: { width: '100%', maxHeight: 260, borderRadius: 14, backgroundColor: colors.cardRaised },
  where: { color: colors.white, fontSize: 14, fontWeight: '700', marginTop: 4 },
  note: { color: colors.gray, fontSize: 12 },
  remove: { alignItems: 'center', paddingTop: 4 },
  removeText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  message: { color: colors.white, fontSize: 13, lineHeight: 19 },
});
