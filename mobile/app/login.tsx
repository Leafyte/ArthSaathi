import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import {
  LanguageCode,
  OccupationType,
  parseRupeeInputToPaise,
  PayoutFrequency,
} from '@/src/core';
import { DatePickerField } from '@/src/components/DatePickerField';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { getAuthProvider } from '@/src/services/auth';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

const OCCUPATIONS: { id: OccupationType; icon: string }[] = [
  { id: 'delivery_rider', icon: 'moped' },
  { id: 'auto_driver', icon: 'rickshaw' },
  { id: 'street_vendor', icon: 'flower' },
  { id: 'daily_wage', icon: 'hammer-wrench' },
  { id: 'other', icon: 'briefcase' },
];

const PAYOUTS: PayoutFrequency[] = ['daily', 'weekly', 'biweekly', 'monthly'];

const DEMO_PHONE = '9845012345';

export default function LoginScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang: LanguageCode = i18n.language === 'kn' ? 'kn' : 'en';

  const existingUser = useFinanceStore((s) => s.user);
  const loginUser = useFinanceStore((s) => s.loginUser);
  const completeOnboarding = useFinanceStore((s) => s.completeOnboarding);
  const startTrialMode = useFinanceStore((s) => s.startTrialMode);

  // Step 1 = Login (Name + Phone + OTP), Step 2 = Work profile (new users), Step 3 = Starting Money (new users)
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(existingUser?.name ?? '');
  const [phone, setPhone] = useState(existingUser?.phone ?? '');
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [demoOtp, setDemoOtp] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [occupation, setOccupation] = useState<OccupationType>('delivery_rider');
  const [customOccupation, setCustomOccupation] = useState('');
  const [payoutFrequency, setPayoutFrequency] = useState<PayoutFrequency>('weekly');
  const [cashText, setCashText] = useState('1500');
  const [upiText, setUpiText] = useState('4500');
  const [billTitle, setBillTitle] = useState('Room Rent');
  const [billAmountText, setBillAmountText] = useState('5500');
  const [billDueDate, setBillDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });

  const handleStartTrial = async () => {
    setError(null);
    await startTrialMode(lang);
    router.replace('/(tabs)' as never);
  };

  const handleUseDemoPhone = () => {
    setError(null);
    setPhone(DEMO_PHONE);
    if (!name.trim()) {
      setName(lang === 'kn' ? 'ರಮೇಶ್' : 'Ramesh');
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    if (!name.trim()) {
      setError(t('onboarding.invalidName'));
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      const auth = getAuthProvider();
      const res = await auth.sendOtp(phone);
      setDemoOtp(res.demoOtp ?? null);
      setOtp('');
      setVerificationId(res.verificationId);
    } catch (e) {
      const err = e as { status?: number; message?: string };
      if (err.message === 'INVALID_PHONE' || err.status === 400) {
        setError(t('onboarding.invalidPhone'));
      } else if (err.status === 429) {
        setError(t('onboarding.tooManyRequests'));
      } else {
        setError(t('onboarding.serverError'));
      }
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    if (!verificationId || sending) return;
    setSending(true);
    try {
      const auth = getAuthProvider();
      const cleanedPhone = phone.replace(/\D/g, '');
      await auth.verifyOtp(verificationId, otp, cleanedPhone, name.trim());
      const { onboardingDone } = await loginUser({
        name: name.trim(),
        phone: cleanedPhone,
        language: lang,
      });
      if (onboardingDone) {
        router.replace('/(tabs)' as never);
      } else {
        setStep(2);
      }
    } catch (e) {
      const err = e as { status?: number; message?: string };
      if (err.status === 429) setError(t('onboarding.tooManyRequests'));
      else if (err.message === 'INVALID_OTP' || err.status === 400 || err.status === 401 || err.status === 422) {
        setError(t('onboarding.invalidOtp'));
      } else {
        setError(t('onboarding.serverError'));
      }
    } finally {
      setSending(false);
    }
  };

  const handleFinish = async () => {
    const cashPaise = parseRupeeInputToPaise(cashText) ?? 0;
    const digitalPaise = parseRupeeInputToPaise(upiText) ?? 0;
    const billAmountPaise = parseRupeeInputToPaise(billAmountText) ?? 0;
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(billDueDate)
      ? billDueDate
      : (() => {
          const d = new Date();
          d.setDate(d.getDate() + 10);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        })();

    const resolvedOccupation =
      occupation === 'other' && customOccupation.trim() ? customOccupation.trim() : occupation;

    await completeOnboarding({
      name: name.trim(),
      phone: phone.replace(/\D/g, '') || DEMO_PHONE,
      occupation: resolvedOccupation,
      payoutFrequency,
      language: lang,
      cashPaise,
      digitalPaise,
      firstBill:
        billTitle.trim() && billAmountPaise > 0
          ? { title: billTitle.trim(), amountPaise: billAmountPaise, dueDate }
          : null,
    });
    router.replace('/(tabs)' as never);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Top bar: Language Toggle */}
          <View style={styles.topRow}>
            <View style={styles.progressRow}>
              {[1, 2, 3].map((s) => (
                <View
                  key={s}
                  style={[styles.progressDot, s <= step && styles.progressDotActive]}
                />
              ))}
            </View>
            <LanguageToggle />
          </View>

          {step === 1 && (
            <View style={styles.card}>
              <Image
                source={require('@/assets/images/logo.png')}
                style={styles.brandLogo}
                accessibilityLabel={t('app.name')}
              />
              <Text style={[styles.brandName, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('app.name')}
              </Text>
              <Text style={[styles.heading, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {verificationId ? t('onboarding.otpTitle') : t('onboarding.phoneTitle')}
              </Text>
              <Text style={[styles.sub, { fontFamily: getFontFamily(lang, 'regular') }]}>
                {verificationId
                  ? t('onboarding.sentToPhone', { phone: phone.replace(/\D/g, '') })
                  : t('onboarding.phoneSub')}
              </Text>

              {!verificationId ? (
                <>
                  <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                    {t('onboarding.nameLabel')}
                  </Text>
                  <TextInput
                    style={styles.input}
                    autoCapitalize="words"
                    placeholder={t('onboarding.namePlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={name}
                    onChangeText={(val) => {
                      setName(val);
                      if (error) setError(null);
                    }}
                  />

                  <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                    {t('onboarding.phoneLabel')}
                  </Text>
                  <View style={styles.phoneInputRow}>
                    <View style={styles.countryCodeBox}>
                      <Text style={styles.countryCodeText}>+91</Text>
                    </View>
                    <TextInput
                      style={[styles.input, styles.flex]}
                      keyboardType="phone-pad"
                      maxLength={10}
                      placeholder={t('onboarding.phonePlaceholder')}
                      placeholderTextColor={colors.textMuted}
                      value={phone}
                      onChangeText={(val) => {
                        setPhone(val.replace(/\D/g, ''));
                        if (error) setError(null);
                      }}
                    />
                  </View>

                  <Pressable
                    style={styles.demoChip}
                    onPress={handleUseDemoPhone}
                    accessibilityRole="button"
                  >
                    <MaterialCommunityIcons
                      name="account-check-outline"
                      size={18}
                      color={colors.primary}
                    />
                    <Text
                      style={[
                        styles.demoChipText,
                        { fontFamily: getFontFamily(lang, 'semibold') },
                      ]}
                    >
                      {t('onboarding.useDemoPhone')}
                    </Text>
                  </Pressable>

                  {error && <Text style={styles.errorText}>{error}</Text>}
                  <Pressable
                    style={styles.primaryBtn}
                    onPress={() => void handleSendOtp()}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}
                    >
                      {t('onboarding.sendOtp')}
                    </Text>
                    <MaterialCommunityIcons name="arrow-right" size={20} color={colors.onPrimary} />
                  </Pressable>

                  <View style={styles.trialDividerRow}>
                    <View style={styles.trialDividerLine} />
                  </View>

                  <Pressable
                    style={({ pressed }) => [styles.trialBtn, pressed && { opacity: 0.85 }]}
                    onPress={() => void handleStartTrial()}
                    accessibilityRole="button"
                  >
                    <MaterialCommunityIcons
                      name="compass-outline"
                      size={22}
                      color={colors.primary}
                    />
                    <View style={styles.flex}>
                      <Text
                        style={[
                          styles.trialBtnTitle,
                          { fontFamily: getFontFamily(lang, 'bold') },
                        ]}
                      >
                        {t('onboarding.tryTrial')}
                      </Text>
                      <Text
                        style={[
                          styles.trialBtnSub,
                          { fontFamily: getFontFamily(lang, 'regular') },
                        ]}
                      >
                        {t('onboarding.tryTrialSub')}
                      </Text>
                    </View>
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={22}
                      color={colors.primary}
                    />
                  </Pressable>
                </>
              ) : (
                <>
                  {demoOtp ? (
                    <View style={styles.demoOtpBox}>
                      <View style={styles.demoOtpInfo}>
                        <MaterialCommunityIcons
                          name="shield-key-outline"
                          size={20}
                          color={colors.primary}
                        />
                        <Text
                          style={[
                            styles.demoOtpText,
                            { fontFamily: getFontFamily(lang, 'bold') },
                          ]}
                        >
                          {t('onboarding.demoOtpBanner', { code: demoOtp })}
                        </Text>
                      </View>
                      <Pressable
                        style={styles.autofillPill}
                        onPress={() => {
                          setOtp(demoOtp);
                          setError(null);
                        }}
                        accessibilityRole="button"
                      >
                        <Text
                          style={[
                            styles.autofillText,
                            { fontFamily: getFontFamily(lang, 'bold') },
                          ]}
                        >
                          {t('onboarding.autofillOtp')}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  <TextInput
                    style={[styles.input, styles.otpInput]}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder={t('onboarding.otpPlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={otp}
                    onChangeText={(val) => {
                      setOtp(val.replace(/\D/g, ''));
                      if (error) setError(null);
                    }}
                  />
                  {error && <Text style={styles.errorText}>{error}</Text>}
                  <Pressable
                    style={styles.primaryBtn}
                    onPress={() => void handleVerifyOtp()}
                    accessibilityRole="button"
                  >
                    <MaterialCommunityIcons
                      name="check-circle-outline"
                      size={20}
                      color={colors.onPrimary}
                    />
                    <Text
                      style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}
                    >
                      {t('onboarding.verifyOtp')}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => {
                      setVerificationId(null);
                      setOtp('');
                      setError(null);
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>{t('onboarding.changeNumber')}</Text>
                  </Pressable>
                </>
              )}
            </View>
          )}

          {step === 2 && (
            <View style={styles.card}>
              <Text style={[styles.heading, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('onboarding.profileTitle')}
              </Text>
              <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {t('onboarding.occupationLabel')}
              </Text>
              <View style={styles.chipWrap}>
                {OCCUPATIONS.map((occ) => {
                  const selected = occupation === occ.id;
                  return (
                    <Pressable
                      key={occ.id}
                      onPress={() => {
                        setOccupation(occ.id);
                        if (error) setError(null);
                      }}
                      style={[styles.choiceChip, selected && styles.choiceChipSelected]}
                    >
                      <MaterialCommunityIcons
                        name={occ.icon as never}
                        size={20}
                        color={selected ? colors.onPrimary : colors.primary}
                      />
                      <Text
                        style={[
                          styles.choiceChipText,
                          selected && styles.choiceChipTextSelected,
                          { fontFamily: getFontFamily(lang, 'semibold') },
                        ]}
                      >
                        {t(`onboarding.occupations.${occ.id}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {occupation === 'other' && (
                <>
                  <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                    {t('onboarding.otherWorkLabel')}
                  </Text>
                  <TextInput
                    style={styles.input}
                    autoCapitalize="words"
                    placeholder={t('onboarding.otherWorkPlaceholder')}
                    placeholderTextColor={colors.textMuted}
                    value={customOccupation}
                    onChangeText={(val) => {
                      setCustomOccupation(val);
                      if (error) setError(null);
                    }}
                  />
                </>
              )}

              <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {t('onboarding.payoutLabel')}
              </Text>
              <View style={styles.chipWrap}>
                {PAYOUTS.map((p) => {
                  const selected = payoutFrequency === p;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => setPayoutFrequency(p)}
                      style={[styles.choiceChip, selected && styles.choiceChipSelected]}
                    >
                      <Text
                        style={[
                          styles.choiceChipText,
                          selected && styles.choiceChipTextSelected,
                          { fontFamily: getFontFamily(lang, 'semibold') },
                        ]}
                      >
                        {t(`onboarding.payouts.${p}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {error && <Text style={styles.errorText}>{error}</Text>}

              <Pressable
                style={styles.primaryBtn}
                onPress={() => {
                  if (occupation === 'other' && !customOccupation.trim()) {
                    setError(t('onboarding.invalidOtherWork'));
                    return;
                  }
                  setError(null);
                  setStep(3);
                }}
              >
                <Text style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('common.continue')}
                </Text>
              </Pressable>
            </View>
          )}

          {step === 3 && (
            <View style={styles.card}>
              <Text style={[styles.heading, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('onboarding.baselineTitle')}
              </Text>
              <Text style={[styles.sub, { fontFamily: getFontFamily(lang, 'regular') }]}>
                {t('onboarding.baselineSub')}
              </Text>

              <Text style={styles.label}>{t('onboarding.cashInHand')}</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={cashText}
                onChangeText={setCashText}
                placeholder="0"
              />

              <Text style={styles.label}>{t('onboarding.upiBalance')}</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={upiText}
                onChangeText={setUpiText}
                placeholder="0"
              />

              <Text style={[styles.label, { marginTop: spacing.md }]}>
                {t('onboarding.firstBillTitle')}
              </Text>
              <TextInput
                style={styles.input}
                value={billTitle}
                onChangeText={setBillTitle}
                placeholder={t('onboarding.billNamePlaceholder')}
              />
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={billAmountText}
                onChangeText={setBillAmountText}
                placeholder={t('onboarding.billAmountPlaceholder')}
              />
              <DatePickerField
                label={t('bills.dueDate')}
                value={billDueDate}
                onChange={setBillDueDate}
              />

              <Pressable
                style={styles.primaryBtn}
                onPress={() => void handleFinish()}
                accessibilityRole="button"
              >
                <MaterialCommunityIcons name="check-circle" size={20} color={colors.onPrimary} />
                <Text style={[styles.primaryBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('onboarding.finishSetup')}
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { padding: spacing.xl, gap: spacing.lg },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  progressDot: {
    height: 6,
    width: 32,
    borderRadius: radii.full,
    backgroundColor: colors.border,
  },
  progressDotActive: {
    backgroundColor: colors.primary,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  brandLogo: {
    width: 80,
    height: 80,
    borderRadius: 20,
    alignSelf: 'center',
  },
  brandName: {
    fontSize: typography.sizes.lg,
    color: colors.primary,
    textAlign: 'center',
    marginTop: -spacing.xs,
  },
  heading: {
    fontSize: typography.sizes.xl,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  sub: {
    fontSize: typography.sizes.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  label: {
    fontSize: typography.sizes.sm,
    color: colors.textPrimary,
    fontFamily: typography.fontSemiBold,
  },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    fontSize: typography.sizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    fontFamily: typography.fontSemiBold,
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  countryCodeBox: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryCodeText: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
  },
  demoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.md,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
  },
  demoChipText: {
    fontSize: typography.sizes.sm,
    color: colors.primary,
  },
  demoOtpBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  demoOtpInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  demoOtpText: {
    fontSize: typography.sizes.sm,
    color: colors.primary,
  },
  autofillPill: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 36,
    justifyContent: 'center',
  },
  autofillText: {
    fontSize: typography.sizes.xs,
    color: colors.onPrimary,
  },
  otpInput: {
    textAlign: 'center',
    letterSpacing: 8,
    fontSize: typography.sizes.xl,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  choiceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    backgroundColor: colors.surface,
  },
  choiceChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  choiceChipText: {
    fontSize: typography.sizes.sm,
    color: colors.textPrimary,
  },
  choiceChipTextSelected: {
    color: colors.onPrimary,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    minHeight: 54,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.sm,
  },
  primaryBtnText: {
    fontSize: typography.sizes.md,
    color: colors.onPrimary,
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TOUCH_TARGET,
  },
  secondaryBtnText: {
    color: colors.textSecondary,
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontSemiBold,
  },
  errorText: {
    color: colors.danger,
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontSemiBold,
  },
  trialDividerRow: {
    paddingVertical: spacing.xs,
  },
  trialDividerLine: {
    height: 1,
    backgroundColor: colors.border,
  },
  trialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radii.lg,
    padding: spacing.md,
    minHeight: 58,
  },
  trialBtnTitle: {
    fontSize: typography.sizes.md,
    color: colors.primary,
  },
  trialBtnSub: {
    fontSize: typography.sizes.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
