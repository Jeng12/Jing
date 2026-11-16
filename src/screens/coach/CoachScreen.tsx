import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppScreenProps } from '../../types/navigation';
import { CoachReport } from '../../types/tracker';
import { useTracker } from '../../store/TrackerContext';
import { useSession } from '../../store/SessionContext';
import { clearAiCredentials, getAiCredentials, setAiCredentials } from '../../services/apiKeyStore';
import {
  AiCredentials,
  AiError,
  AiProvider,
  ChatTurn,
  ConnectionResult,
  PROVIDER_NAMES,
  describeAiError,
  detectProvider,
  testConnection,
} from '../../services/ai';
import { analyzeRecent, askCoach, questionOnly } from '../../services/coach';
import { timeAgo } from '../../utils/trackerStats';
import AuthButton from '../../components/AuthButton';
import AuthInput from '../../components/AuthInput';
import ScreenHeader from '../../components/ScreenHeader';
import CoachReportView from '../../components/CoachReportView';
import colors from '../../theme/colors';

type Props = AppScreenProps<'Coach'>;

const REPORT_KEY = 'jing.coach.v1';
const SUGGESTIONS = ['What should I focus on this week?', 'How is my sleep affecting my workouts?', 'Am I learning enough?'];

export default function CoachScreen({ navigation }: Props) {
  const { data } = useTracker();
  const { profile } = useSession();
  const [creds, setCreds] = useState<AiCredentials | null | undefined>(undefined);
  const [keyInput, setKeyInput] = useState('');
  const [chosen, setChosen] = useState<AiProvider>('gemini');
  const [report, setReport] = useState<CoachReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionResult | null>(null);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    getAiCredentials().then(setCreds);
    AsyncStorage.getItem(REPORT_KEY)
      .then(raw => raw && setReport(JSON.parse(raw)))
      .catch(() => undefined);
  }, []);

  const provider = creds?.provider;
  const aiName = provider ? PROVIDER_NAMES[provider] : 'The AI';

  // Pick the service automatically when the pasted key's format is known; the user can still change it.
  const onKeyChange = (text: string) => {
    setKeyInput(text);
    const detected = detectProvider(text);
    if (detected) setChosen(detected);
  };

  const saveKey = async () => {
    const value = keyInput.trim().replace(/\s+/g, '');
    if (value.length < 20) return setError('Paste the whole API key.');
    const next = { provider: chosen, key: value };
    await setAiCredentials(next);
    setCreds(next);
    setKeyInput('');
    setError('');
  };

  const removeKey = async () => {
    await clearAiCredentials();
    setCreds(null);
    setTestResult(null);
  };

  const runTest = async () => {
    if (!creds || testing) return;
    setTesting(true);
    setTestResult(null);
    setTestResult(await testConnection(creds));
    setTesting(false);
  };

  const analyze = async () => {
    if (!creds) return;
    setAnalyzing(true);
    setError('');
    setErrorDetail('');
    try {
      const result = await analyzeRecent(creds, data, profile.name);
      setReport(result);
      AsyncStorage.setItem(REPORT_KEY, JSON.stringify(result)).catch(() => undefined);
    } catch (e) {
      setError(describeAiError(e, provider));
      setErrorDetail(e instanceof AiError ? [e.detail, e.message].filter(Boolean).join(' · ') : '');
    } finally {
      setAnalyzing(false);
    }
  };

  const ask = async (text: string) => {
    const q = text.trim();
    if (!creds || !q || asking) return;
    setAsking(true);
    setError('');
    setErrorDetail('');
    setQuestion('');
    setHistory([...history, { role: 'user', content: q }]);
    try {
      // The stored turn keeps the data block, so follow-up questions have the context.
      const { answer, userTurn } = await askCoach(creds, history, q, data, profile.name);
      setHistory([...history, userTurn, { role: 'assistant', content: answer }]);
    } catch (e) {
      setHistory(history);
      setQuestion(q);
      setError(describeAiError(e, provider));
      setErrorDetail(e instanceof AiError ? [e.detail, e.message].filter(Boolean).join(' · ') : '');
    } finally {
      setAsking(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  if (creds === undefined) {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader title="AI Coach" onBack={() => navigation.goBack()} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="AI Coach" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!creds ? (
            <View style={styles.card}>
              <Ionicons name="sparkles" size={32} color={colors.primary} />
              <Text style={styles.cardTitle}>Analyse your data with AI</Text>
              <Text style={styles.body}>
                The AI Coach reads your last 14 days of health, workouts and learning, then points out what is going well
                and what to try next. You can also ask it questions.
              </Text>
              <Text style={styles.body}>
                Paste your own API key. A Gemini key comes from aistudio.google.com → Get API key (new keys start with AQ.,
                older ones with AIza; there is a free tier). A Claude key from console.anthropic.com also works.
              </Text>
              <Text style={styles.label}>Service</Text>
              <View style={styles.segment}>
                {(['gemini', 'claude'] as AiProvider[]).map(p => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.segmentItem, chosen === p && styles.segmentActive]}
                    onPress={() => setChosen(p)}
                    accessibilityState={{ selected: chosen === p }}
                  >
                    <Text style={[styles.segmentText, chosen === p && styles.segmentTextActive]}>
                      {p === 'gemini' ? 'Gemini (Google)' : 'Claude (Anthropic)'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <AuthInput
                label={`${PROVIDER_NAMES[chosen]} API key`}
                placeholder={chosen === 'gemini' ? 'AQ.… or AIza…' : 'sk-ant-…'}
                value={keyInput}
                onChangeText={onKeyChange}
                autoCapitalize="none"
                autoCorrect={false}
                secureToggle
              />
              <AuthButton title="Save key" onPress={saveKey} />
              <Text style={styles.privacy}>
                Your key is stored encrypted on this phone. Nothing is sent until you tap Analyse or Ask; then a summary of
                your last 14 days goes to Google (Gemini) or Anthropic (Claude) to write the answer. Check the provider's terms
                for how they handle data, especially on free tiers.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.sectionTitle}>Your last 2 weeks</Text>
                <Text style={styles.meta}>Using {aiName}</Text>
              </View>
              {report && <Text style={[styles.meta, styles.updated]}>Updated {timeAgo(report.generatedAt)}</Text>}

              {analyzing ? (
                <View style={[styles.card, styles.center]}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={styles.body}>{aiName} is reading your data… this can take up to a minute.</Text>
                </View>
              ) : report ? (
                <CoachReportView report={report} />
              ) : (
                <Text style={styles.body}>No analysis yet. Tap the button below to get your first one.</Text>
              )}

              <AuthButton
                title={analyzing ? 'Analysing…' : report ? 'Analyse again' : 'Analyse my last 2 weeks'}
                onPress={analyzing ? () => undefined : analyze}
                style={styles.analyzeBtn}
              />

              <Text style={[styles.sectionTitle, styles.askTitle]}>Ask the coach</Text>
              {history.length === 0 && (
                <View style={styles.chips}>
                  {SUGGESTIONS.map(s => (
                    <TouchableOpacity key={s} style={styles.chip} onPress={() => ask(s)}>
                      <Text style={styles.chipText}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {history.map((turn, i) => (
                <View key={i} style={[styles.bubble, turn.role === 'user' ? styles.userBubble : styles.coachBubble]}>
                  <Text style={turn.role === 'user' ? styles.userText : styles.coachText}>
                    {turn.role === 'user' ? questionOnly(turn) : turn.content}
                  </Text>
                </View>
              ))}
              {asking && (
                <View style={[styles.bubble, styles.coachBubble]}>
                  <ActivityIndicator color={colors.primary} size="small" />
                </View>
              )}
            </>
          )}
          {!!error && <Text style={styles.error}>{error}</Text>}
          {!!errorDetail && <Text style={styles.errorDetail}>Details: {errorDetail}</Text>}
          {creds && (
            <View style={styles.tools}>
              <TouchableOpacity style={styles.testBtn} onPress={runTest} disabled={testing}>
                {testing ? (
                  <ActivityIndicator color={colors.primary} size="small" />
                ) : (
                  <Ionicons name="pulse-outline" size={16} color={colors.primary} />
                )}
                <Text style={styles.testText}>{testing ? 'Testing…' : `Test ${aiName} connection`}</Text>
              </TouchableOpacity>
              {testResult && (
                <View style={[styles.testResult, testResult.ok ? styles.testOk : styles.testFail]}>
                  <Text style={styles.testResultText}>
                    {testResult.ok ? `✓ Connected. Model: ${testResult.model}` : `✗ ${testResult.message}`}
                  </Text>
                  {!testResult.ok && !!testResult.detail && <Text style={styles.errorDetail}>Details: {testResult.detail}</Text>}
                  {!testResult.ok && (
                    <TouchableOpacity
                      onPress={() => Share.share({ message: `Jing AI Coach test (${aiName}): ${testResult.message}\n${testResult.detail ?? ''}` })}
                    >
                      <Text style={styles.link}>Share these details</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
              <TouchableOpacity style={styles.removeKey} onPress={removeKey}>
                <Text style={styles.removeKeyText}>Remove API key from this phone</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>

        {creds && (
          <View style={styles.inputBar}>
            <TextInput
              style={styles.input}
              placeholder="Ask about your sleep, workouts, learning…"
              placeholderTextColor={colors.placeholder}
              value={question}
              onChangeText={setQuestion}
              onSubmitEditing={() => ask(question)}
              returnKeyType="send"
              editable={!asking}
            />
            <TouchableOpacity
              style={[styles.send, (!question.trim() || asking) && styles.sendDisabled]}
              onPress={() => ask(question)}
              accessibilityLabel="Send question"
            >
              <Ionicons name="arrow-up" size={20} color={colors.background} />
            </TouchableOpacity>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 24 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 18, gap: 12, marginBottom: 14 },
  center: { alignItems: 'center' },
  cardTitle: { color: colors.white, fontSize: 18, fontWeight: '700' },
  body: { color: colors.gray, fontSize: 14, lineHeight: 21 },
  privacy: { color: colors.gray, fontSize: 12, lineHeight: 18 },
  label: { color: colors.white, fontSize: 14, marginBottom: -4 },
  segment: { flexDirection: 'row', backgroundColor: colors.background, borderRadius: 14, padding: 4, gap: 4 },
  segmentItem: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.gray, fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { color: colors.white, fontSize: 17, fontWeight: '700' },
  meta: { color: colors.gray, fontSize: 12 },
  updated: { marginTop: -8, marginBottom: 12 },
  analyzeBtn: { marginTop: 14 },
  askTitle: { marginTop: 28, marginBottom: 12 },
  chips: { gap: 8, marginBottom: 8 },
  chip: { alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { color: colors.white, fontSize: 13 },
  bubble: { borderRadius: 16, padding: 12, marginBottom: 8, maxWidth: '88%' },
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  coachBubble: { alignSelf: 'flex-start', backgroundColor: colors.card },
  userText: { color: colors.background, fontSize: 14, lineHeight: 20 },
  coachText: { color: colors.white, fontSize: 14, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19, marginTop: 12, textAlign: 'center' },
  errorDetail: { color: colors.gray, fontSize: 11, lineHeight: 16, marginTop: 6, textAlign: 'center' },
  tools: { marginTop: 18 },
  testBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  testText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  testResult: { borderRadius: 14, padding: 12, gap: 6, borderWidth: 1 },
  testOk: { borderColor: colors.success },
  testFail: { borderColor: colors.danger },
  testResultText: { color: colors.white, fontSize: 13, lineHeight: 19 },
  link: { color: colors.primary, fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 4 },
  removeKey: { alignItems: 'center', paddingVertical: 18 },
  removeKeyText: { color: colors.gray, fontSize: 12, textDecorationLine: 'underline' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.inputBorder,
    backgroundColor: colors.background,
  },
  input: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: colors.white,
    fontSize: 15,
  },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.4 },
});
