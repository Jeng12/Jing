import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExportKind, ExportState } from '../store/useMapExport';
import { canSaveToGallery } from '../services/exportFile';
import AuthButton from './AuthButton';
import colors from '../theme/colors';

interface Props {
  state: ExportState;
  onCancel: () => void;
  onShare: () => void;
  onSave: () => void;
  onClose: () => void;
}

const WHAT: Record<ExportKind, { making: string; ready: string; note: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  video: {
    making: 'Making your video',
    ready: 'Your video is ready',
    note: 'Keep Jing open. The flyby is filmed frame by frame; this takes about a minute.',
    icon: 'film-outline',
  },
  gif: { making: 'Making your GIF', ready: 'Your GIF is ready', note: 'Keep Jing open, this takes a few seconds.', icon: 'sparkles-outline' },
  image: { making: 'Making your image', ready: 'Your image is ready', note: '', icon: 'image-outline' },
};

/** Progress of an export over the screen, then Share / Save to gallery, or the reason it failed. */
export default function ExportSheet({ state, onCancel, onShare, onSave, onClose }: Props) {
  if (state.stage === 'idle') return null;
  return (
    <View style={styles.overlay}>
      <View style={styles.sheet}>
        {state.stage === 'working' && (
          <>
            <Ionicons name={WHAT[state.kind].icon} size={30} color={colors.primary} />
            <Text style={styles.title}>{WHAT[state.kind].making}</Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${Math.round(state.progress * 100)}%` }]} />
            </View>
            <Text style={styles.percent}>{Math.round(state.progress * 100)}%</Text>
            {!!WHAT[state.kind].note && <Text style={styles.text}>{WHAT[state.kind].note}</Text>}
            <TouchableOpacity onPress={onCancel} style={styles.linkBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </>
        )}
        {state.stage === 'done' && (
          <>
            <Ionicons name="checkmark-circle" size={36} color={colors.success} />
            <Text style={styles.title}>{WHAT[state.info.kind].ready}</Text>
            <Text style={styles.text}>
              {[
                state.info.kind === 'image' ? null : `${Math.round(state.info.seconds)} seconds`,
                state.info.ext.toUpperCase(),
                `${state.info.width} × ${state.info.height}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <AuthButton title="Share" onPress={onShare} style={styles.btn} />
            <TouchableOpacity onPress={onSave} style={styles.secondaryBtn} accessibilityLabel="Save to gallery">
              <Ionicons name="download-outline" size={18} color={colors.primary} />
              <Text style={styles.secondaryText}>{canSaveToGallery ? 'Save to gallery' : 'Download'}</Text>
            </TouchableOpacity>
            {!!state.note && <Text style={styles.note}>{state.note}</Text>}
            <TouchableOpacity onPress={onClose} style={styles.linkBtn}>
              <Text style={styles.closeText}>Close</Text>
            </TouchableOpacity>
          </>
        )}
        {state.stage === 'error' && (
          <>
            <Ionicons name="alert-circle" size={34} color={colors.danger} />
            <Text style={styles.title}>It could not be made</Text>
            <Text style={styles.text}>{state.message}</Text>
            <TouchableOpacity onPress={onClose} style={styles.linkBtn}>
              <Text style={styles.closeText}>Close</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { width: '100%', maxWidth: 380, backgroundColor: colors.card, borderRadius: 24, padding: 22, alignItems: 'center', gap: 10 },
  title: { color: colors.white, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  text: { color: colors.gray, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  barTrack: { width: '100%', height: 10, borderRadius: 5, backgroundColor: colors.ringTrack, overflow: 'hidden', marginTop: 6 },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.primary },
  percent: { color: colors.white, fontSize: 15, fontWeight: '700' },
  btn: { alignSelf: 'stretch', marginTop: 6 },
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
