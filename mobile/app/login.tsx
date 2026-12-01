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
import { BrutalButton, BrutalCard, BrutalSticker } from '@/src/components/Brutal';
import { DatePickerField } from '@/src/components/DatePickerField';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { getAuthProvider } from '@/src/services/auth';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import {
  brutal,
  colors,
  getFontFamily,
  headingCaps,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
} from '@/src/theme';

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
            <BrutalCard offset={5} bg={brutal.card} contentStyle={styles.card}>
              <View style={styles.brandHeader}>
                <View style={styles.logoFrame}>
                  <Image
                    source={require('@/assets/images/logo.png')}
                    style={styles.brandLogo}
                    accessibilityLabel={t('app.name')}
                  />
                </View>
                <BrutalSticker
                  text={t('app.name')}
                  lang={lang}
                  bg={brutal.yellow}
                  rotate="-2deg"
                />
              </View>
              <Text
                style={[
                  styles.heading,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {verificationId ? t('onboarding.otpTitle') : t('onboarding.phoneTitle')}
              </Text>
              <Text style={[styles.sub, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {verificationId
                  ? t('onboarding.sentToPhone', { phone: phone.replace(/\D/g, '') })
                  : t('onboarding.phoneSub')}
              </Text>

              {!verificationId ? (
                <>
                  <Text
                    style={[
                      styles.label,
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                    ]}
                  >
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

                  <Text
                    style={[
                      styles.label,
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                    ]}
                  >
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

                  <BrutalButton
                    bg={brutal.yellow}
                    offset={2}
                    contentStyle={styles.demoChip}
                    onPress={handleUseDemoPhone}
                  >
                    <MaterialCommunityIcons
                      name="account-check-outline"
                      size={18}
                      color={brutal.ink}
                    />
                    <Text
                      style={[
                        styles.demoChipText,
                        {
                          fontFamily: getFontFamily(lang, 'bold'),
                          textTransform: headingCaps(lang),
                        },
                      ]}
                    >
                      {t('onboarding.useDemoPhone')}
                    </Text>
                  </BrutalButton>

                  {error && <Text style={styles.errorText}>{error}</Text>}
                  <BrutalButton
                    bg={brutal.mint}
                    offset={4}
                    contentStyle={styles.primaryBtn}
                    onPress={() => void handleSendOtp()}
                  >
                    <Text
                      style={[
                        styles.primaryBtnText,
                        {
                          fontFamily: getFontFamily(lang, 'bold'),
                          textTransform: headingCaps(lang),
                        },
                      ]}
                    >
                      {t('onboarding.sendOtp')}
                    </Text>
                    <MaterialCommunityIcons name="arrow-right" size={20} color={brutal.ink} />
                  </BrutalButton>

                  <View style={styles.trialDividerRow}>
                    <View style={styles.trialDividerLine} />
                  </View>

                  <BrutalButton
                    bg={brutal.teal}
                    offset={3}
                    radius={20}
                    contentStyle={styles.trialBtn}
                    onPress={() => void handleStartTrial()}
                  >
                    <MaterialCommunityIcons name="compass-outline" size={22} color={brutal.ink} />
                    <View style={styles.flex}>
                      <Text
                        style={[
                          styles.trialBtnTitle,
                          {
                            fontFamily: getFontFamily(lang, 'bold'),
                            textTransform: headingCaps(lang),
                          },
                        ]}
                      >
                        {t('onboarding.tryTrial')}
                      </Text>
                      <Text
                        style={[
                          styles.trialBtnSub,
                          { fontFamily: getFontFamily(lang, 'medium') },
                        ]}
                      >
                        {t('onboarding.tryTrialSub')}
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={22} color={brutal.ink} />
                  </BrutalButton>
                </>
              ) : (
                <>
                  {demoOtp ? (
                    <View style={styles.demoOtpBox}>
                      <View style={styles.demoOtpInfo}>
                        <MaterialCommunityIcons
                          name="shield-key-outline"
                          size={20}
                          color={brutal.ink}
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
                            {
                              fontFamily: getFontFamily(lang, 'bold'),
                              textTransform: headingCaps(lang),
                            },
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
                  <BrutalButton
                    bg={brutal.mint}
                    offset={4}
                    contentStyle={styles.primaryBtn}
                    onPress={() => void handleVerifyOtp()}
                  >
                    <MaterialCommunityIcons
                      name="check-circle-outline"
                      size={20}
                      color={brutal.ink}
                    />
                    <Text
                      style={[
                        styles.primaryBtnText,
                        {
                          fontFamily: getFontFamily(lang, 'bold'),
                          textTransform: headingCaps(lang),
                        },
                      ]}
                    >
                      {t('onboarding.verifyOtp')}
                    </Text>
                  </BrutalButton>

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
            </BrutalCard>
          )}

          {step === 2 && (
            <BrutalCard offset={5} bg={brutal.card} contentStyle={styles.card}>
              <Text
                style={[
                  styles.heading,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {t('onboarding.profileTitle')}
              </Text>
              <Text
                style={[
                  styles.label,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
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
                        color={brutal.ink}
                      />
                      <Text
                        style={[
                          styles.choiceChipText,
                          selected && styles.choiceChipTextSelected,
                          { fontFamily: getFontFamily(lang, 'bold') },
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
                  <Text
                    style={[
                      styles.label,
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                    ]}
                  >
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

              <Text
                style={[
                  styles.label,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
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
                          { fontFamily: getFontFamily(lang, 'bold') },
                        ]}
                      >
                        {t(`onboarding.payouts.${p}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {error && <Text style={styles.errorText}>{error}</Text>}

              <BrutalButton
                bg={brutal.mint}
                offset={4}
                contentStyle={styles.primaryBtn}
                onPress={() => {
                  if (occupation === 'other' && !customOccupation.trim()) {
                    setError(t('onboarding.invalidOtherWork'));
                    return;
                  }
                  setError(null);
                  setStep(3);
                }}
              >
                <Text
                  style={[
                    styles.primaryBtnText,
                    { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                  ]}
                >
                  {t('common.continue')}
                </Text>
              </BrutalButton>
            </BrutalCard>
          )}

          {step === 3 && (
            <BrutalCard offset={5} bg={brutal.card} contentStyle={styles.card}>
              <Text
                style={[
                  styles.heading,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {t('onboarding.baselineTitle')}
              </Text>
              <Text style={[styles.sub, { fontFamily: getFontFamily(lang, 'medium') }]}>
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

              <BrutalButton
                bg={brutal.mint}
                offset={4}
                contentStyle={styles.primaryBtn}
                onPress={() => void handleFinish()}
              >
                <MaterialCommunityIcons name="check-circle" size={20} color={brutal.ink} />
                <Text
                  style={[
                    styles.primaryBtnText,
                    { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                  ]}
                >
                  {t('onboarding.finishSetup')}
                </Text>
              </BrutalButton>
            </BrutalCard>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: brutal.canvas },
  flex: { flex: 1 },
  scroll: { padding: spacing.lg, gap: spacing.lg },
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
    height: 10,
    width: 30,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: brutal.card,
  },
  progressDotActive: {
    backgroundColor: brutal.mint,
  },
  card: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  brandHeader: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  logoFrame: {
    borderWidth: 3,
    borderColor: brutal.ink,
    borderRadius: 20,
    backgroundColor: brutal.teal,
    padding: 5,
    overflow: 'hidden',
  },
  brandLogo: {
    width: 68,
    height: 68,
    borderRadius: 14,
  },
  heading: {
    fontSize: typography.sizes.xl,
    color: brutal.ink,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  sub: {
    fontSize: typography.sizes.sm,
    color: '#27272A',
    textAlign: 'center',
    lineHeight: 20,
  },
  label: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    fontFamily: typography.fontBold,
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    minHeight: MIN_TOUCH_TARGET,
    fontSize: typography.sizes.md,
    color: brutal.ink,
    backgroundColor: brutal.canvas,
    fontFamily: typography.fontBold,
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  countryCodeBox: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    backgroundColor: brutal.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryCodeText: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  demoChip: {
    minHeight: MIN_TOUCH_TARGET - 4,
    paddingHorizontal: spacing.md,
  },
  demoChipText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    letterSpacing: 0.3,
  },
  demoOtpBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: brutal.yellow,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 18,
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
    color: brutal.ink,
  },
  autofillPill: {
    backgroundColor: brutal.ink,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 34,
    justifyContent: 'center',
  },
  autofillText: {
    fontSize: typography.sizes.xs,
    color: brutal.yellow,
  },
  otpInput: {
    textAlign: 'center',
    letterSpacing: 8,
    fontSize: typography.sizes.xl,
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
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET - 4,
    backgroundColor: brutal.card,
  },
  choiceChipSelected: {
    backgroundColor: brutal.yellow,
  },
  choiceChipText: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
  },
  choiceChipTextSelected: {
    color: brutal.ink,
  },
  primaryBtn: {
    minHeight: 54,
    paddingHorizontal: spacing.xl,
  },
  primaryBtnText: {
    fontSize: typography.sizes.md,
    color: brutal.ink,
    letterSpacing: 0.5,
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TOUCH_TARGET,
  },
  secondaryBtnText: {
    color: '#27272A',
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    textDecorationLine: 'underline',
  },
  errorText: {
    color: colors.danger,
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
  },
  trialDividerRow: {
    paddingVertical: 2,
  },
  trialDividerLine: {
    height: 3,
    backgroundColor: brutal.ink,
  },
  trialBtn: {
    padding: spacing.md,
    minHeight: 58,
    justifyContent: 'flex-start',
  },
  trialBtnTitle: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
  },
  trialBtnSub: {
    fontSize: typography.sizes.xs,
    color: '#18181B',
    marginTop: 2,
  },
});
