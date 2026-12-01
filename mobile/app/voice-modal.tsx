import React, { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AudioModule, RecordingPresets, useAudioRecorder } from 'expo-audio';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  CATEGORIES,
  CategoryId,
  CORE_CONFIG,
  ParsedVoiceIntent,
  parseRupeeInputToPaise,
  PaymentMode,
  TransactionType,
} from '@/src/core';
import { WaveForm } from '@/src/components/WaveForm';
import { getVoicePipelineService, VOICE_SAMPLE_PHRASES } from '@/src/services/voice';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

export default function VoiceModalScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language === 'kn' ? 'kn' : 'en';

  const micConsent = useFinanceStore((s) => s.settings.micConsent);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const addTransaction = useFinanceStore((s) => s.addTransaction);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [textDraft, setTextDraft] = useState('');
  const [parsed, setParsed] = useState<ParsedVoiceIntent | null>(null);
  const [editing, setEditing] = useState(false);

  // Editable fields
  const [type, setType] = useState<TransactionType>('expense');
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState<CategoryId>('fuel');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pressStartMsRef = useRef<number>(0);
  const startPromiseRef = useRef<Promise<boolean> | null>(null);
  const isStoppingRef = useRef<boolean>(false);
  const webRecorderRef = useRef<MediaRecorder | null>(null);
  const webChunksRef = useRef<Blob[]>([]);
  const webStreamRef = useRef<MediaStream | null>(null);

  const applyParsed = (result: ParsedVoiceIntent) => {
    setParsed(result);
    setType(result.type);
    setAmountText(result.amountPaise ? String(Math.round(result.amountPaise / 100)) : '');
    setCategory(result.category);
    setPaymentMode(result.paymentMode);
    setEditing(result.needsManualReview);
  };

  const stopWebRecorder = (): Promise<string | null> =>
    new Promise((resolve) => {
      const rec = webRecorderRef.current;
      if (!rec || rec.state === 'inactive') {
        webStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        webStreamRef.current = null;
        webRecorderRef.current = null;
        resolve(null);
        return;
      }
      rec.onstop = () => {
        const mime = rec.mimeType || 'audio/webm';
        const blob = new Blob(webChunksRef.current, { type: mime });
        webChunksRef.current = [];
        webStreamRef.current?.getTracks().forEach((tr) => tr.stop());
        webStreamRef.current = null;
        webRecorderRef.current = null;
        resolve(blob.size > 0 ? URL.createObjectURL(blob) : null);
      };
      rec.stop();
    });

  const stopAndParse = async () => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setIsProcessing(true);

    // Ensure recorder finished initializing before stopping (avoids race on quick taps/holds)
    const pendingStart = startPromiseRef.current;
    if (pendingStart) {
      await pendingStart.catch(() => false);
    }

    let uri: string | null = null;
    try {
      if (Platform.OS === 'web') {
        uri = await stopWebRecorder();
      } else {
        await audioRecorder.stop();
        uri = audioRecorder.uri ?? null;
      }
    } catch {
      // Recorder may not be active
    }
    try {
      const pipeline = getVoicePipelineService();
      const res = await pipeline.parseAudio(uri, lang);
      applyParsed(res);
    } finally {
      if (Platform.OS === 'web' && uri) {
        URL.revokeObjectURL(uri);
      }
      setIsProcessing(false);
      isStoppingRef.current = false;
    }
  };

  const startRecording = async () => {
    if (isRecording || isProcessing || isStoppingRef.current) return;
    pressStartMsRef.current = Date.now();
    setElapsedSec(0);
    setIsRecording(true);

    const startTask = (async (): Promise<boolean> => {
      try {
        if (Platform.OS === 'web') {
          if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            return false;
          }
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          webStreamRef.current = stream;
          webChunksRef.current = [];
          const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(
            (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
          );
          const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
          rec.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) webChunksRef.current.push(e.data);
          };
          webRecorderRef.current = rec;
          rec.start(250);
          return true;
        }
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) {
          return false;
        }
        await AudioModule.setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        return true;
      } catch {
        return false;
      }
    })();

    startPromiseRef.current = startTask;
    const started = await startTask;
    startPromiseRef.current = null;

    if (!started) {
      setIsRecording(false);
      const pipeline = getVoicePipelineService();
      const res = await pipeline.parseAudio(null, lang);
      applyParsed(res);
      return;
    }

    if (isStoppingRef.current) return;

    timerRef.current = setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (next >= CORE_CONFIG.MAX_VOICE_RECORDING_SECONDS) {
          void stopAndParse();
          return CORE_CONFIG.MAX_VOICE_RECORDING_SECONDS;
        }
        return next;
      });
    }, 1000);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      webStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const handleSamplePhrase = async (phrase: string) => {
    const pipeline = getVoicePipelineService();
    const res = await pipeline.parseText(phrase);
    applyParsed(res);
  };

  const handleSave = async () => {
    const amountPaise = parseRupeeInputToPaise(amountText);
    if (!amountPaise || amountPaise <= 0) {
      setEditing(true);
      return;
    }
    await addTransaction({
      type,
      amountPaise,
      category,
      paymentMode,
      note: parsed?.transcript ?? null,
      source: 'voice',
    });
    router.back();
  };

  const handleAcceptConsent = async () => {
    try {
      await AudioModule.requestRecordingPermissionsAsync();
    } catch {
      // ignore
    }
    await updateSettings({ micConsent: 1 });
  };

  // DPDP Act 2023 explicit consent screen before mic usage
  if (micConsent === 0) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.consentContainer}>
          <View style={styles.consentIcon}>
            <MaterialCommunityIcons name="shield-lock-outline" size={40} color={colors.primary} />
          </View>
          <Text style={[styles.heading, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('voice.micConsentTitle')}
          </Text>
          <Text style={[styles.consentBody, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('voice.micConsentBody')}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => void handleAcceptConsent()}>
            <MaterialCommunityIcons name="microphone" size={20} color={colors.onPrimary} />
            <Text style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('voice.allowMic')}
            </Text>
          </Pressable>
          <Pressable style={styles.cancelBtn} onPress={() => router.back()}>
            <Text style={styles.cancelText}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const filteredCategories = CATEGORIES.filter((c) => c.type === type);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <Text style={[styles.heading, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('voice.title')}
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
          >
            <MaterialCommunityIcons name="close" size={24} color={colors.textPrimary} />
          </Pressable>
        </View>

        {/* Press-and-hold OR tap-to-toggle Mic Area */}
        <View style={styles.micCard}>
          <WaveForm active={isRecording} />
          <Pressable
            disabled={isProcessing}
            onPressIn={() => {
              if (isRecording) {
                void stopAndParse();
              } else {
                void startRecording();
              }
            }}
            onPressOut={() => {
              // If held >= 450ms, treat as press-and-hold; a quick tap stays recording until tapped again.
              if (isRecording && Date.now() - pressStartMsRef.current >= 450) {
                void stopAndParse();
              }
            }}
            style={[styles.holdBtn, isRecording && styles.holdBtnActive]}
            accessibilityRole="button"
            accessibilityLabel={t('voice.holdToSpeak')}
          >
            <MaterialCommunityIcons
              name={isRecording ? 'stop' : 'microphone'}
              size={40}
              color={colors.onPrimary}
            />
          </Pressable>
          <Text style={[styles.micHint, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {isProcessing
              ? lang === 'kn'
                ? 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...'
                : 'Processing...'
              : isRecording
                ? t('voice.recording', { sec: elapsedSec })
                : t('voice.holdToSpeak')}
          </Text>
        </View>

        {/* Sample Kanglish / Kannada phrases + quick text/keyboard-dictation box */}
        <View style={styles.samplesCard}>
          <Text style={[styles.sampleLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('voice.trySample')}
          </Text>
          <View style={styles.textParseRow}>
            <TextInput
              style={styles.textParseInput}
              value={textDraft}
              onChangeText={setTextDraft}
              placeholder="e.g. Tea 40 rupees UPI / Petrol 150"
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => {
                const q = textDraft.trim();
                if (q) void handleSamplePhrase(q);
              }}
            />
            <Pressable
              style={styles.textParseBtn}
              onPress={() => {
                const q = textDraft.trim();
                if (q) void handleSamplePhrase(q);
              }}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name="send" size={18} color={colors.onPrimary} />
            </Pressable>
          </View>
          <View style={styles.sampleList}>
            {VOICE_SAMPLE_PHRASES.map((phrase) => (
              <Pressable
                key={phrase}
                style={styles.sampleChip}
                onPress={() => void handleSamplePhrase(phrase)}
              >
                <MaterialCommunityIcons name="play-circle-outline" size={18} color={colors.primary} />
                <Text style={styles.sampleText}>{phrase}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Parsed Confirmation Card */}
        {parsed && (
          <View style={styles.resultCard}>
            <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
              {t('voice.transcriptLabel')}: &ldquo;{parsed.transcript}&rdquo;
            </Text>

            {parsed.needsManualReview && (
              <View style={styles.warnBox}>
                <MaterialCommunityIcons name="alert-outline" size={18} color={colors.amber} />
                <Text style={[styles.warnText, { fontFamily: getFontFamily(lang, 'medium') }]}>
                  {t('voice.lowConfidence')}
                </Text>
              </View>
            )}

            {/* Editable Chips: Type, Amount, Cash/UPI */}
            <View style={styles.chipRow}>
              <Pressable
                style={[styles.chip, type === 'income' && styles.chipIncome]}
                onPress={() => {
                  setType('income');
                  setCategory('daily_earning');
                }}
              >
                <Text style={[styles.chipText, type === 'income' && styles.chipTextActive]}>
                  {t('common.income')}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chip, type === 'expense' && styles.chipExpense]}
                onPress={() => {
                  setType('expense');
                  setCategory('fuel');
                }}
              >
                <Text style={[styles.chipText, type === 'expense' && styles.chipTextActive]}>
                  {t('common.expense')}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chip, styles.chipMode]}
                onPress={() => setPaymentMode(paymentMode === 'cash' ? 'upi' : 'cash')}
              >
                <MaterialCommunityIcons
                  name={paymentMode === 'cash' ? 'cash' : 'cellphone-nfc'}
                  size={16}
                  color={colors.primary}
                />
                <Text style={[styles.chipText, { color: colors.primary }]}>
                  {paymentMode === 'cash' ? t('common.cash') : 'UPI'}
                </Text>
              </Pressable>
            </View>

            <TextInput
              style={styles.amountInput}
              keyboardType="numeric"
              value={amountText}
              onChangeText={setAmountText}
              placeholder="₹ 0"
              placeholderTextColor={colors.textMuted}
            />

            {editing && (
              <View style={styles.catGrid}>
                {filteredCategories.map((c) => {
                  const active = category === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      style={[styles.catChip, active && styles.catChipActive]}
                      onPress={() => setCategory(c.id)}
                    >
                      <MaterialCommunityIcons
                        name={c.icon as never}
                        size={16}
                        color={active ? colors.onPrimary : c.color}
                      />
                      <Text style={[styles.catText, active && styles.catTextActive]}>
                        {t(c.i18nKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={styles.actionRow}>
              <Pressable
                style={styles.secondaryAction}
                onPress={() => setEditing((v) => !v)}
              >
                <MaterialCommunityIcons name="pencil-outline" size={20} color={colors.primary} />
                <Text style={[styles.secondaryText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('voice.editManually')}
                </Text>
              </Pressable>

              <Pressable
                style={styles.saveAction}
                onPress={() => void handleSave()}
              >
                <MaterialCommunityIcons name="check-circle" size={20} color={colors.onPrimary} />
                <Text style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('voice.saveTransaction')}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heading: { fontSize: typography.sizes.xl, color: colors.textPrimary },
  closeBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentContainer: {
    flex: 1,
    padding: spacing.xxl,
    justifyContent: 'center',
    gap: spacing.lg,
  },
  consentIcon: {
    width: 72,
    height: 72,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  consentBody: {
    fontSize: typography.sizes.md,
    color: colors.textSecondary,
    lineHeight: 24,
    textAlign: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    minHeight: 54,
    borderRadius: radii.lg,
  },
  primaryBtnText: { fontSize: typography.sizes.md, color: colors.onPrimary },
  cancelBtn: { alignItems: 'center', justifyContent: 'center', minHeight: MIN_TOUCH_TARGET },
  cancelText: { color: colors.textSecondary, fontFamily: typography.fontSemiBold },
  micCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: spacing.md,
  },
  holdBtn: {
    width: 88,
    height: 88,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdBtnActive: {
    backgroundColor: colors.danger,
    transform: [{ scale: 1.06 }],
  },
  micHint: { fontSize: typography.sizes.md, color: colors.textPrimary },
  samplesCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  sampleLabel: { fontSize: typography.sizes.xs, color: colors.textSecondary },
  sampleList: { gap: spacing.xs },
  sampleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sampleText: { fontSize: typography.sizes.sm, color: colors.textPrimary, flex: 1 },
  textParseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  textParseInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    fontSize: typography.sizes.sm,
  },
  textParseBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    gap: spacing.md,
  },
  label: { fontSize: typography.sizes.sm, color: colors.textPrimary },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.amberLight,
    padding: spacing.sm,
    borderRadius: radii.md,
  },
  warnText: { flex: 1, fontSize: typography.sizes.xs, color: colors.amber },
  chipRow: { flexDirection: 'row', gap: spacing.xs },
  chip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceAlt,
  },
  chipIncome: { backgroundColor: colors.success },
  chipExpense: { backgroundColor: colors.danger },
  chipMode: { backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primary },
  chipText: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold, color: colors.textPrimary },
  chipTextActive: { color: colors.onPrimary },
  amountInput: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 54,
    fontSize: typography.sizes.xxl,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    textAlign: 'center',
  },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    minHeight: 38,
  },
  catChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  catText: { fontSize: typography.sizes.xs, color: colors.textPrimary },
  catTextActive: { color: colors.onPrimary },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
  secondaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 52,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  secondaryText: { fontSize: typography.sizes.sm, color: colors.primary },
  saveAction: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 52,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
});
