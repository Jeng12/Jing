import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Linking, Switch } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useGarminSync } from '../../store/GarminSyncContext';
import { GARMIN_KEY_PAGE, GarminActivity, GarminError, listGarminActivities } from '../../services/garminApi';
import { sportFromName } from '../../utils/activityImport';
import { SPORTS, formatDistance, formatDuration, formatTimeAgo } from '../../utils/sports';
import AuthButton from '../../components/AuthButton';
import AuthInput from '../../components/AuthInput';
import colors from '../../theme/colors';

interface Props {
  /** Opens a workout that is already in Jing. */
  onOpenWorkout: (workoutId: string) => void;
}

/** 'removed': imported before, then deleted in Jing; only imported again on request. */
type RowState = 'import' | 'addMap' | 'done' | 'removed';

const DAYS = 30;

const KEY_STEPS = [
  'Open Garmin Connect in a browser and sign in (tap the link below).',
  'Under Personal API Key, tap Create Key, accept the terms, choose how long the key lasts (1 year is easiest) and tap Create.',
  'Copy the key and paste it here. Garmin shows it only once.',
];

/**
 * Garmin Connect with the user's Personal API key: key setup, automatic import switch, and the activities
 * of the last 30 days to import one by one or all at once (imports go through GarminSyncContext).
 */
export default function GarminConnectSection({ onOpenWorkout }: Props) {
  const garmin = useGarminSync();
  const { key } = garmin;
  const [keyInput, setKeyInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [activities, setActivities] = useState<GarminActivity[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); // an activity id, or 'all'
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState('');
  const [noGps, setNoGps] = useState<Set<string>>(new Set());
  const [confirmRemove, setConfirmRemove] = useState(false);

  const showError = (e: unknown, fallback: string) => {
    if (e instanceof GarminError) {
      setMessage(e.message);
      setDetail(e.detail ?? '');
    } else {
      setMessage(`${fallback}${e instanceof Error && e.message ? `: ${e.message}` : '.'}`);
      setDetail('');
    }
  };

  const load = useCallback(async (k: string) => {
    setLoading(true);
    setMessage('');
    setDetail('');
    try {
      const list = await listGarminActivities(k, DAYS);
      setActivities(list);
      if (!list.length) setMessage(`No activities in Garmin Connect in the last ${DAYS} days.`);
    } catch (e) {
      showError(e, 'Could not read your Garmin activities');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (key) load(key);
    else setActivities(null);
  }, [key, load]);

  const saveKey = async () => {
    setChecking(true);
    setMessage('');
    setDetail('');
    try {
      await garmin.connect(keyInput);
      setKeyInput('');
    } catch (e) {
      showError(e, 'Could not check the key');
    } finally {
      setChecking(false);
    }
  };

  const removeKey = async () => {
    if (!confirmRemove) return setConfirmRemove(true);
    await garmin.disconnect();
    setConfirmRemove(false);
    setMessage('');
    setDetail('');
  };

  const stateOf = (a: GarminActivity): RowState => {
    const existing = garmin.workoutFor(a);
    if (!existing) return garmin.isSeen(a.id) ? 'removed' : 'import';
    if (existing.hasTrack || a.hasGps === false || noGps.has(a.id)) return 'done';
    return 'addMap';
  };

  const importRow = async (a: GarminActivity) => {
    setBusy(a.id);
    setMessage('');
    setDetail('');
    try {
      const { outcome, problem } = await garmin.importActivity(a);
      if (outcome === 'noMap') {
        setNoGps(prev => new Set(prev).add(a.id));
        setMessage('This activity has no GPS track in Garmin Connect, so there is no map to add.');
      } else if (problem) setMessage(`Imported without the map: ${problem}`);
    } catch (e) {
      showError(e, 'Could not import this activity');
    } finally {
      setBusy(null);
    }
  };

  const rows = (activities ?? []).map(a => ({ a, existing: garmin.workoutFor(a), state: stateOf(a) }));
  const todo = rows.filter(r => r.state === 'import' || r.state === 'addMap');

  const importAll = async () => {
    if (!todo.length) return;
    setBusy('all');
    setMessage('');
    setDetail('');
    let imported = 0;
    let maps = 0;
    const failed: string[] = [];
    let stop = '';
    for (let i = 0; i < todo.length; i++) {
      const { a } = todo[i];
      setProgress(`${i + 1} of ${todo.length}`);
      try {
        const { outcome } = await garmin.importActivity(a);
        if (outcome === 'imported') imported++;
        if (outcome === 'map') maps++;
        if (outcome === 'noMap') setNoGps(prev => new Set(prev).add(a.id));
      } catch (e) {
        failed.push(a.name ?? SPORTS[sportFromName(a.typeKey)].label);
        if (e instanceof GarminError) setDetail(e.detail ?? '');
        // Without a working key or connection the rest would fail the same way.
        if (e instanceof GarminError && (e.kind === 'key' || e.kind === 'network' || e.kind === 'limit')) {
          stop = e.message;
          break;
        }
      }
    }
    setProgress('');
    setBusy(null);
    const done = [
      imported && `Imported ${imported} ${imported === 1 ? 'activity' : 'activities'}`,
      maps && `added ${maps} ${maps === 1 ? 'map' : 'maps'}`,
    ]
      .filter(Boolean)
      .join(' and ');
    setMessage([done && `${done}.`, failed.length ? `Could not import: ${failed.join(', ')}.` : '', stop].filter(Boolean).join(' '));
  };

  if (key === undefined) return <ActivityIndicator color={colors.primary} style={styles.loading} />;

  if (key === null) {
    return (
      <View style={styles.card}>
        <Text style={styles.body}>
          Use your Garmin Personal API key to get your activities straight from Garmin Connect, with the map, heart rate
          and elevation. New activities then come in by themselves, like Strava.
        </Text>
        {KEY_STEPS.map((step, i) => (
          <Text key={step} style={styles.step}>
            {i + 1}. {step}
          </Text>
        ))}
        <TouchableOpacity onPress={() => Linking.openURL(GARMIN_KEY_PAGE)} accessibilityRole="link">
          <Text style={styles.link}>connect.garmin.com → Personal API Key</Text>
        </TouchableOpacity>
        <AuthInput
          label="Personal API key"
          placeholder="Paste your Garmin key"
          value={keyInput}
          onChangeText={setKeyInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureToggle
        />
        <AuthButton
          title={checking ? 'Checking the key…' : 'Connect Garmin'}
          onPress={checking || !keyInput.trim() ? () => undefined : saveKey}
        />
        <Text style={styles.note}>The key stays on this phone, in encrypted storage. Jing only reads your data.</Text>
        {!!message && <Text style={styles.error}>{message}</Text>}
        {!!detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
    );
  }

  const last = garmin.last;
  const status = garmin.syncing
    ? 'Checking for new activities…'
    : last?.error
      ? `Last check failed: ${last.error}`
      : garmin.lastCheckAt
        ? `Last checked ${formatTimeAgo(garmin.lastCheckAt)}${
            garmin.lastImport ? ` · last import ${formatTimeAgo(garmin.lastImport.at)}` : ''
          }`
        : '';

  return (
    <View style={styles.card}>
      <View style={styles.connectedRow}>
        <Ionicons name="checkmark-circle" size={20} color={colors.success} />
        <Text style={[styles.connected, styles.flex]}>Connected to Garmin Connect</Text>
        <TouchableOpacity
          onPress={() => {
            load(key);
            garmin.syncNow();
          }}
          disabled={loading || !!busy || garmin.syncing}
          accessibilityLabel="Refresh Garmin activities"
          style={styles.iconBtn}
        >
          <Ionicons name="refresh" size={20} color={loading || busy || garmin.syncing ? colors.gray : colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.autoRow}>
        <View style={styles.flex}>
          <Text style={styles.autoTitle}>Import new activities automatically</Text>
          <Text style={styles.note}>
            Jing checks Garmin when you open it and every 15 minutes while it is open. Workouts you delete in Jing are not
            imported again.
          </Text>
        </View>
        <Switch
          value={garmin.auto}
          onValueChange={garmin.setAuto}
          trackColor={{ false: colors.ringTrack, true: colors.primary }}
          thumbColor={colors.white}
          accessibilityLabel="Import new activities automatically"
        />
      </View>
      {!!status && <Text style={[styles.note, !!last?.error && !garmin.syncing && styles.errorSmall]}>{status}</Text>}
      {!!last?.error && !garmin.syncing && !!last.errorDetail && <Text style={styles.detail}>{last.errorDetail}</Text>}

      {loading && !activities ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : (
        <>
          {todo.length > 0 && (
            <AuthButton
              title={busy === 'all' ? `Importing ${progress}…` : `Import all new (${todo.length})`}
              onPress={busy ? () => undefined : importAll}
            />
          )}
          {rows.map(({ a, existing, state }) => {
            const sport = SPORTS[sportFromName(a.typeKey)];
            const open = existing && state === 'done' ? () => onOpenWorkout(existing.id) : undefined;
            const content = (
              <>
                <View style={[styles.icon, { backgroundColor: `${sport.color}26` }]}>
                  <MaterialCommunityIcons name={sport.icon} size={20} color={sport.color} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {a.name ?? sport.label}
                  </Text>
                  <Text style={styles.rowText}>
                    {[
                      new Date(a.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
                      a.durationSec ? formatDuration(a.durationSec) : null,
                      a.distanceM ? `${formatDistance(a.distanceM)} km` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {state === 'removed' ? (
                    <Text style={[styles.badge, styles.badgeMuted]}>Removed from Jing</Text>
                  ) : (
                    a.hasGps !== undefined && (
                      <Text style={[styles.badge, !a.hasGps && styles.badgeMuted]}>{a.hasGps ? 'Map' : 'No GPS'}</Text>
                    )
                  )}
                </View>
                {busy === a.id ? (
                  <ActivityIndicator color={colors.primary} />
                ) : state === 'done' ? (
                  <Ionicons name="checkmark-circle" size={22} color={colors.success} accessibilityLabel="In Jing" />
                ) : (
                  <TouchableOpacity style={styles.importBtn} onPress={() => importRow(a)} disabled={!!busy}>
                    <Text style={styles.importText}>{state === 'addMap' ? 'Add map' : 'Import'}</Text>
                  </TouchableOpacity>
                )}
              </>
            );
            // Only activities already in Jing open on tap; the others have their own Import button.
            return open ? (
              <TouchableOpacity key={a.id} style={styles.row} onPress={open} accessibilityLabel={`Open ${a.name ?? sport.label}`}>
                {content}
              </TouchableOpacity>
            ) : (
              <View key={a.id} style={styles.row}>
                {content}
              </View>
            );
          })}
          {rows.length > 0 && <Text style={styles.note}>Tap an activity with ✓ to open it in Jing.</Text>}
        </>
      )}

      {!!message && <Text style={styles.message}>{message}</Text>}
      {!!detail && <Text style={styles.detail}>{detail}</Text>}

      <TouchableOpacity onPress={removeKey} style={styles.remove}>
        <Text style={styles.removeText}>{confirmRemove ? 'Tap again to remove the key from Jing' : 'Remove Garmin key'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 12, marginBottom: 22 },
  flex: { flex: 1 },
  loading: { marginVertical: 12 },
  body: { color: colors.gray, fontSize: 13, lineHeight: 19 },
  step: { color: colors.white, fontSize: 13, lineHeight: 20 },
  link: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  note: { color: colors.gray, fontSize: 12, lineHeight: 17 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  errorSmall: { color: colors.danger },
  message: { color: colors.white, fontSize: 13, lineHeight: 19 },
  detail: { color: colors.gray, fontSize: 11, lineHeight: 16 },
  connectedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  connected: { color: colors.white, fontSize: 14, fontWeight: '700' },
  iconBtn: { padding: 4 },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  autoTitle: { color: colors.white, fontSize: 14, fontWeight: '600', marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.white, fontSize: 14, fontWeight: '700' },
  rowText: { color: colors.gray, fontSize: 12, marginTop: 2 },
  badge: { color: colors.primary, fontSize: 11, fontWeight: '700', marginTop: 3 },
  badgeMuted: { color: colors.gray },
  importBtn: { borderWidth: 1.5, borderColor: colors.primary, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  importText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  remove: { alignItems: 'center', paddingTop: 4 },
  removeText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});
