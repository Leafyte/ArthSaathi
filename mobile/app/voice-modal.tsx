import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

const SAGE = {
  bg: '#F6F8F5',
  card: '#FFFFFF',
  badgeBg: '#E6EFEA',
  haloOuter: 'rgba(182, 208, 199, 0.28)',
  haloMid: 'rgba(182, 208, 199, 0.50)',
  micIdle: '#C4D7D0',
  haloRecOuter: 'rgba(220, 38, 38, 0.16)',
  haloRecMid: 'rgba(220, 38, 38, 0.28)',
  accent: '#0E6655',
  pillActive: '#DCE8E2',
  textDark: '#161C19',
  textSub: '#6B7772',
  textMuted: '#88948E',
  border: '#E4EAE6',
};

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
  const [showMoreExamples, setShowMoreExamples] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [parsed, setParsed] = useState<ParsedVoiceIntent | null>(null);
  const [editing, setEditing] = useState(false);

  // Editable parsed fields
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
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      const pipeline = getVoicePipelineService();
      const res = await pipeline.parseText(phrase);
      applyParsed(res);
    } finally {
      setIsProcessing(false);
    }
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
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={SAGE.textDark} />
          </Pressable>
          <Text style={[styles.headerTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('voice.headerTitle')}
          </Text>
        </View>
        <View style={styles.consentContainer}>
          <View style={styles.consentIcon}>
            <MaterialCommunityIcons name="shield-lock-outline" size={38} color={SAGE.accent} />
          </View>
          <Text style={[styles.consentTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('voice.micConsentTitle')}
          </Text>
          <Text style={[styles.consentBody, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('voice.micConsentBody')}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => void handleAcceptConsent()}>
            <MaterialCommunityIcons name="microphone-outline" size={20} color="#FFFFFF" />
            <Text style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('voice.allowMic')}
            </Text>
          </Pressable>
          <Pressable style={styles.cancelBtn} onPress={() => router.back()}>
            <Text style={[styles.cancelText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
              {t('common.cancel')}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const filteredCategories = CATEGORIES.filter((c) => c.type === type);

  const exampleCards = [
    {
      key: 'spent',
      icon: 'shopping-outline' as const,
      title: t('voice.cardSpentTitle'),
      quote: t('voice.cardSpentExample'),
    },
    {
      key: 'gave',
      icon: 'arrow-top-right' as const,
      title: t('voice.cardGaveTitle'),
      quote: t('voice.cardGaveExample'),
    },
    {
      key: 'received',
      icon: 'arrow-down' as const,
      title: t('voice.cardReceivedTitle'),
      quote: t('voice.cardReceivedExample'),
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Clean Top Bar: Back arrow + "Voice" */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={SAGE.textDark} />
        </Pressable>
        <Text style={[styles.headerTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
          {t('voice.headerTitle')}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!parsed ? (
          <View style={styles.promptSection}>
            <View style={styles.heroBlock}>
              <Text style={[styles.heroTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('voice.heroTitle')}
              </Text>
              <Text style={[styles.heroSub, { fontFamily: getFontFamily(lang, 'regular') }]}>
                {t('voice.heroSub')}
              </Text>
            </View>

            {/* 3 Floating Example Cards */}
            <View style={styles.cardsStack}>
              {exampleCards.map((item) => (
                <Pressable
                  key={item.key}
                  style={({ pressed }) => [styles.exampleCard, pressed && styles.exampleCardPressed]}
                  onPress={() => void handleSamplePhrase(item.quote)}
                  accessibilityRole="button"
                >
                  <View style={styles.exampleIconCircle}>
                    <MaterialCommunityIcons name={item.icon} size={20} color={SAGE.accent} />
                  </View>
                  <View style={styles.exampleTextCol}>
                    <Text style={[styles.exampleTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.exampleQuote, { fontFamily: getFontFamily(lang, 'regular') }]}
                      numberOfLines={2}
                    >
                      &ldquo;{item.quote}&rdquo;
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>

            {/* "Show me more examples >" Expandable Trigger */}
            <Pressable
              style={styles.moreLinkRow}
              onPress={() => setShowMoreExamples((v) => !v)}
              accessibilityRole="button"
            >
              <Text style={[styles.moreLinkText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {showMoreExamples ? t('voice.hideExamples') : t('voice.moreExamples')}
              </Text>
              <MaterialCommunityIcons
                name={showMoreExamples ? 'chevron-up' : 'chevron-right'}
                size={18}
                color={SAGE.accent}
              />
            </Pressable>

            {showMoreExamples && (
              <View style={styles.moreBox}>
                <Text style={[styles.moreBoxLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {t('voice.orType')}
                </Text>
                <View style={styles.textParseRow}>
                  <TextInput
                    style={styles.textParseInput}
                    value={textDraft}
                    onChangeText={setTextDraft}
                    placeholder="e.g. Tea 40 rupees UPI / Petrol 150"
                    placeholderTextColor={SAGE.textMuted}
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
                    <MaterialCommunityIcons name="send" size={18} color="#FFFFFF" />
                  </Pressable>
                </View>

                <View style={styles.extraPhrasesList}>
                  {VOICE_SAMPLE_PHRASES.map((phrase) => (
                    <Pressable
                      key={phrase}
                      style={styles.extraPhraseChip}
                      onPress={() => void handleSamplePhrase(phrase)}
                    >
                      <MaterialCommunityIcons
                        name="play-circle-outline"
                        size={17}
                        color={SAGE.accent}
                      />
                      <Text style={styles.extraPhraseText}>{phrase}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>
        ) : (
          /* Clean Review Card matching the Sage-White Voice Theme */
          <View style={styles.resultCard}>
            <View style={styles.resultTopRow}>
              <View style={styles.heardBadge}>
                <MaterialCommunityIcons name="microphone-outline" size={15} color={SAGE.accent} />
                <Text style={[styles.heardBadgeText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('voice.transcriptLabel')}
                </Text>
              </View>
              <Pressable
                onPress={() => setParsed(null)}
                style={styles.resetPill}
                accessibilityRole="button"
              >
                <MaterialCommunityIcons name="refresh" size={15} color={SAGE.accent} />
                <Text style={[styles.resetPillText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {t('voice.tryAgain')}
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.transcriptQuote, { fontFamily: getFontFamily(lang, 'medium') }]}>
              &ldquo;{parsed.transcript}&rdquo;
            </Text>

            {parsed.needsManualReview && (
              <View style={styles.warnBox}>
                <MaterialCommunityIcons name="alert-outline" size={18} color={colors.amber} />
                <Text style={[styles.warnText, { fontFamily: getFontFamily(lang, 'medium') }]}>
                  {t('voice.lowConfidence')}
                </Text>
              </View>
            )}

            <View style={styles.chipRow}>
              <Pressable
                style={[styles.chip, type === 'expense' && styles.chipActive]}
                onPress={() => {
                  setType('expense');
                  setCategory('fuel');
                }}
              >
                <MaterialCommunityIcons
                  name="arrow-up"
                  size={15}
                  color={type === 'expense' ? SAGE.accent : SAGE.textSub}
                />
                <Text style={[styles.chipText, type === 'expense' && styles.chipTextActive]}>
                  {t('common.expense')}
                </Text>
              </Pressable>

              <Pressable
                style={[styles.chip, type === 'income' && styles.chipActive]}
                onPress={() => {
                  setType('income');
                  setCategory('daily_earning');
                }}
              >
                <MaterialCommunityIcons
                  name="arrow-down"
                  size={15}
                  color={type === 'income' ? SAGE.accent : SAGE.textSub}
                />
                <Text style={[styles.chipText, type === 'income' && styles.chipTextActive]}>
                  {t('common.income')}
                </Text>
              </Pressable>

              <Pressable
                style={styles.chip}
                onPress={() => setPaymentMode(paymentMode === 'cash' ? 'upi' : 'cash')}
              >
                <MaterialCommunityIcons
                  name={paymentMode === 'cash' ? 'cash' : 'wallet-outline'}
                  size={15}
                  color={SAGE.accent}
                />
                <Text style={[styles.chipText, styles.chipTextActive]}>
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
              placeholderTextColor={SAGE.textMuted}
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
                        size={15}
                        color={active ? SAGE.accent : c.color}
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
              <Pressable style={styles.secondaryAction} onPress={() => setEditing((v) => !v)}>
                <MaterialCommunityIcons name="pencil-outline" size={18} color={SAGE.accent} />
                <Text style={[styles.secondaryText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {t('voice.editManually')}
                </Text>
              </Pressable>

              <Pressable style={styles.saveAction} onPress={() => void handleSave()}>
                <MaterialCommunityIcons name="check" size={20} color="#FFFFFF" />
                <Text style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('voice.saveTransaction')}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Focal Mic Dock (with soft glowing halo ring) */}
      <View style={styles.micDock}>
        {isRecording && (
          <View style={styles.waveWrap}>
            <WaveForm active={isRecording} />
          </View>
        )}

        <View style={[styles.haloOuter, isRecording && styles.haloOuterRec]}>
          <View style={[styles.haloMid, isRecording && styles.haloMidRec]}>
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
                // Held >= 450ms -> press-and-hold; quick tap -> stays recording until tapped again.
                if (isRecording && Date.now() - pressStartMsRef.current >= 450) {
                  void stopAndParse();
                }
              }}
              style={({ pressed }) => [
                styles.micCircle,
                isRecording && styles.micCircleRec,
                pressed && !isRecording && { transform: [{ scale: 0.96 }] },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('voice.tapAndSpeak')}
            >
              {isProcessing ? (
                <ActivityIndicator size="small" color={SAGE.accent} />
              ) : (
                <MaterialCommunityIcons
                  name={isRecording ? 'stop' : 'microphone-outline'}
                  size={34}
                  color={isRecording ? '#FFFFFF' : SAGE.accent}
                />
              )}
            </Pressable>
          </View>
        </View>

        <Text style={[styles.micPrimaryHint, { fontFamily: getFontFamily(lang, 'semibold') }]}>
          {isProcessing
            ? t('voice.processing')
            : isRecording
              ? t('voice.tapToStop', { sec: elapsedSec })
              : t('voice.tapAndSpeak')}
        </Text>
        <Text style={[styles.micSecondaryHint, { fontFamily: getFontFamily(lang, 'regular') }]}>
          {t('voice.reviewHint')}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: SAGE.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
  },
  backBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 20,
    color: SAGE.textDark,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    justifyContent: 'center',
  },
  promptSection: {
    gap: spacing.lg,
  },
  heroBlock: {
    gap: 6,
  },
  heroTitle: {
    fontSize: 26,
    lineHeight: 33,
    color: SAGE.textDark,
    letterSpacing: -0.3,
  },
  heroSub: {
    fontSize: 15,
    color: SAGE.textSub,
  },
  cardsStack: {
    gap: 14,
  },
  exampleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: SAGE.card,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOpacity: 0.045,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  exampleCardPressed: {
    backgroundColor: '#EFF5F2',
  },
  exampleIconCircle: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: SAGE.badgeBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exampleTextCol: {
    flex: 1,
    gap: 3,
  },
  exampleTitle: {
    fontSize: 16,
    color: SAGE.textDark,
  },
  exampleQuote: {
    fontSize: 14,
    fontStyle: 'italic',
    color: SAGE.textSub,
  },
  moreLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  moreLinkText: {
    fontSize: 14,
    color: SAGE.accent,
    textDecorationLine: 'underline',
  },
  moreBox: {
    backgroundColor: SAGE.card,
    borderRadius: 18,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: SAGE.border,
  },
  moreBoxLabel: {
    fontSize: typography.sizes.xs,
    color: SAGE.textSub,
  },
  textParseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  textParseInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: SAGE.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    color: SAGE.textDark,
    backgroundColor: SAGE.bg,
    fontSize: typography.sizes.sm,
  },
  textParseBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    backgroundColor: SAGE.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extraPhrasesList: {
    gap: spacing.xs,
  },
  extraPhraseChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: SAGE.bg,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 42,
  },
  extraPhraseText: {
    fontSize: typography.sizes.sm,
    color: SAGE.textDark,
    flex: 1,
  },
  micDock: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: 6,
  },
  waveWrap: {
    marginBottom: 4,
  },
  haloOuter: {
    width: 126,
    height: 126,
    borderRadius: radii.full,
    backgroundColor: SAGE.haloOuter,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  haloOuterRec: {
    backgroundColor: SAGE.haloRecOuter,
  },
  haloMid: {
    width: 102,
    height: 102,
    borderRadius: radii.full,
    backgroundColor: SAGE.haloMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloMidRec: {
    backgroundColor: SAGE.haloRecMid,
  },
  micCircle: {
    width: 78,
    height: 78,
    borderRadius: radii.full,
    backgroundColor: SAGE.micIdle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCircleRec: {
    backgroundColor: colors.danger,
  },
  micPrimaryHint: {
    fontSize: 16,
    color: SAGE.textSub,
  },
  micSecondaryHint: {
    fontSize: 13,
    color: SAGE.textMuted,
  },
  consentContainer: {
    flex: 1,
    padding: spacing.xxl,
    justifyContent: 'center',
    gap: spacing.lg,
  },
  consentIcon: {
    width: 76,
    height: 76,
    borderRadius: radii.full,
    backgroundColor: SAGE.badgeBg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  consentTitle: {
    fontSize: typography.sizes.xl,
    color: SAGE.textDark,
    textAlign: 'center',
  },
  consentBody: {
    fontSize: typography.sizes.md,
    color: SAGE.textSub,
    lineHeight: 24,
    textAlign: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: SAGE.accent,
    minHeight: 54,
    borderRadius: radii.full,
  },
  primaryBtnText: {
    fontSize: typography.sizes.md,
    color: '#FFFFFF',
  },
  cancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TOUCH_TARGET,
  },
  cancelText: {
    color: SAGE.textSub,
    fontSize: typography.sizes.sm,
  },
  resultCard: {
    backgroundColor: SAGE.card,
    borderRadius: 24,
    padding: spacing.xl,
    gap: spacing.md,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  resultTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: SAGE.badgeBg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  heardBadgeText: {
    fontSize: typography.sizes.xs,
    color: SAGE.accent,
  },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  resetPillText: {
    fontSize: typography.sizes.xs,
    color: SAGE.accent,
  },
  transcriptQuote: {
    fontSize: 16,
    fontStyle: 'italic',
    color: SAGE.textDark,
    lineHeight: 23,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.amberLight,
    padding: spacing.sm,
    borderRadius: radii.md,
  },
  warnText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    color: colors.amber,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  chip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 42,
    borderRadius: radii.full,
    backgroundColor: SAGE.bg,
    borderWidth: 1,
    borderColor: SAGE.border,
  },
  chipActive: {
    backgroundColor: SAGE.pillActive,
    borderColor: SAGE.accent,
  },
  chipText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: SAGE.textSub,
  },
  chipTextActive: {
    color: SAGE.accent,
  },
  amountInput: {
    borderWidth: 1.5,
    borderColor: SAGE.border,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    minHeight: 58,
    fontSize: 32,
    fontFamily: typography.fontBold,
    color: SAGE.textDark,
    backgroundColor: SAGE.bg,
    textAlign: 'center',
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: SAGE.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    minHeight: 36,
    backgroundColor: SAGE.card,
  },
  catChipActive: {
    backgroundColor: SAGE.pillActive,
    borderColor: SAGE.accent,
  },
  catText: {
    fontSize: typography.sizes.xs,
    color: SAGE.textDark,
  },
  catTextActive: {
    color: SAGE.accent,
    fontFamily: typography.fontBold,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  secondaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 50,
    borderRadius: radii.full,
    backgroundColor: SAGE.pillActive,
  },
  secondaryText: {
    fontSize: typography.sizes.sm,
    color: SAGE.accent,
  },
  saveAction: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 50,
    borderRadius: radii.full,
    backgroundColor: SAGE.accent,
  },
});
