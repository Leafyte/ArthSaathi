import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { formatINR } from '@/src/core';
import { EditBalanceModal } from '@/src/components/EditBalanceModal';
import { ForecastStrip } from '@/src/components/ForecastStrip';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { StatusRing } from '@/src/components/StatusRing';
import { checkTtsCapability, speakSafeToSpendSummary } from '@/src/services/tts';
import { selectForecast, selectSafeToSpend, useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language === 'kn' ? 'kn' : 'en';
  const [ttsAvailable, setTtsAvailable] = useState(true);
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);

  useEffect(() => {
    void checkTtsCapability().then((cap) => setTtsAvailable(cap.available));
  }, []);

  const state = useFinanceStore();
  const safe = useMemo(() => selectSafeToSpend(state), [state]);
  const forecast = useMemo(() => selectForecast(state), [state]);

  const statusLabel =
    safe.status === 'green'
      ? t('home.statusGreen')
      : safe.status === 'amber'
        ? t('home.statusAmber')
        : t('home.statusRed');

  const insightText = useMemo(() => {
    if (safe.billDeficitPaise > 0) {
      return t('home.insightDeficit', { amount: formatINR(safe.billDeficitPaise) });
    }
    if (safe.nextBillDue) {
      return t('home.insightNextBill', {
        amount: formatINR(safe.nextBillDue.dailySavePaise),
        bill: safe.nextBillDue.title,
      });
    }
    return t('home.insightHealthy', { days: safe.horizonDays });
  }, [safe, t]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Top bar: Logo + Title + Language Pill + Settings */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <Image
              source={require('@/assets/images/logo.png')}
              style={styles.headerLogo}
              accessibilityLabel={t('app.name')}
            />
            <View style={styles.titleBlock}>
              <Text
                style={[styles.appTitle, { fontFamily: getFontFamily(lang, 'bold') }]}
                numberOfLines={1}
              >
                {t('home.title')}
              </Text>
              {state.user?.name ? (
                <Text style={[styles.greeting, { fontFamily: getFontFamily(lang, 'regular') }]}>
                  {state.user.name}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.topActions}>
            <LanguageToggle />
            <Pressable
              onPress={() => router.push('/settings' as never)}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={t('home.settingsButton')}
            >
              <MaterialCommunityIcons name="cog-outline" size={24} color={colors.primary} />
            </Pressable>
          </View>
        </View>

        {/* Trial Mode Banner */}
        {state.isTrialMode && (
          <View style={styles.trialBanner}>
            <MaterialCommunityIcons name="compass-outline" size={18} color={colors.amber} />
            <Text
              style={[
                styles.trialBannerText,
                { fontFamily: getFontFamily(lang, 'semibold') },
              ]}
            >
              {t('home.trialBanner')}
            </Text>
            <Pressable
              style={styles.exitTrialBtn}
              onPress={() => {
                void state.logout().then(() => {
                  router.replace('/login' as never);
                });
              }}
              accessibilityRole="button"
            >
              <Text
                style={[
                  styles.exitTrialText,
                  { fontFamily: getFontFamily(lang, 'bold') },
                ]}
              >
                {t('home.exitTrial')}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Total Balance Pill (tap to edit Cash / UPI balances anytime) */}
        <Pressable
          style={({ pressed }) => [styles.balancePill, pressed && { opacity: 0.92 }]}
          onPress={() => setBalanceModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t('home.editBalance')}
        >
          <View style={styles.balanceHeaderRow}>
            <View style={styles.balanceRow}>
              <MaterialCommunityIcons name="wallet-outline" size={22} color={colors.onPrimary} />
              <Text style={[styles.balanceLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {t('home.totalBalance')}
              </Text>
            </View>
            <View style={styles.editBalanceChip}>
              <MaterialCommunityIcons name="pencil-outline" size={14} color={colors.primary} />
              <Text
                style={[
                  styles.editBalanceChipText,
                  { fontFamily: getFontFamily(lang, 'bold') },
                ]}
              >
                {t('common.edit')}
              </Text>
            </View>
          </View>
          <Text style={styles.balanceValue}>{formatINR(safe.liquidBalancePaise)}</Text>
          <Text style={[styles.walletSplit, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('home.walletsSplit', {
              cash: formatINR(state.wallets.cashPaise),
              upi: formatINR(state.wallets.digitalPaise),
            })}
          </Text>
        </Pressable>

        {/* Hero Safe-to-Spend Card */}
        <View style={styles.heroCard}>
          <StatusRing
            safeToSpendPaise={safe.safeToSpendPaise}
            liquidBalancePaise={safe.liquidBalancePaise}
            status={safe.status}
            statusLabel={statusLabel}
            caption={t('home.safeToSpendLabel')}
            language={lang}
          />
          <View style={styles.insightBox}>
            <MaterialCommunityIcons
              name={safe.status === 'red' ? 'alert-circle-outline' : 'lightbulb-on-outline'}
              size={20}
              color={safe.status === 'red' ? colors.danger : colors.primary}
            />
            <Text
              style={[
                styles.insightText,
                { fontFamily: getFontFamily(lang, 'medium') },
              ]}
            >
              {insightText}
            </Text>
          </View>

          <View style={styles.heroFooterRow}>
            {ttsAvailable && (
              <Pressable
                style={styles.heroActionPill}
                onPress={() => void speakSafeToSpendSummary(safe, lang)}
                accessibilityRole="button"
                accessibilityLabel={t('home.readAloud')}
              >
                <MaterialCommunityIcons name="volume-high" size={18} color={colors.primary} />
                <Text
                  style={[
                    styles.heroActionText,
                    { fontFamily: getFontFamily(lang, 'bold') },
                  ]}
                >
                  {t('home.readAloud')}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={styles.heroActionPill}
              onPress={() => router.push('/sms-modal' as never)}
              accessibilityRole="button"
              accessibilityLabel={t('home.smsImport')}
            >
              <MaterialCommunityIcons
                name="message-processing-outline"
                size={18}
                color={colors.primary}
              />
              <Text
                style={[
                  styles.heroActionText,
                  { fontFamily: getFontFamily(lang, 'bold') },
                ]}
              >
                {t('home.smsImport')}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Quick Actions Row */}
        <View style={styles.quickRow}>
          <Pressable
            style={[styles.quickBtn, styles.incomeBtn]}
            onPress={() => router.push({ pathname: '/(tabs)/ledger', params: { quickType: 'income' } } as never)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="arrow-down-bold-circle" size={24} color={colors.success} />
            <Text style={[styles.quickText, { color: colors.success, fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('home.addEarning')}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.quickBtn, styles.expenseBtn]}
            onPress={() => router.push({ pathname: '/(tabs)/ledger', params: { quickType: 'expense' } } as never)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="arrow-up-bold-circle" size={24} color={colors.danger} />
            <Text style={[styles.quickText, { color: colors.danger, fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('home.addExpense')}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.quickBtn, styles.voiceBtn]}
            onPress={() => router.push('/voice-modal' as never)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="microphone" size={24} color={colors.onPrimary} />
            <Text style={[styles.quickText, { color: colors.onPrimary, fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('home.voiceLog')}
            </Text>
          </Pressable>
        </View>

        {/* 7-Day Forecast Strip */}
        <ForecastStrip forecast={forecast} />
      </ScrollView>

      <EditBalanceModal
        visible={balanceModalOpen}
        onClose={() => setBalanceModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 96,
    gap: spacing.lg,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  headerLogo: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  titleBlock: { flex: 1 },
  appTitle: {
    fontSize: typography.sizes.xl,
    color: colors.textPrimary,
  },
  greeting: {
    fontSize: typography.sizes.sm,
    color: colors.textSecondary,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.amberLight,
    borderWidth: 1,
    borderColor: colors.amberRing,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  trialBannerText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    color: colors.amber,
  },
  exitTrialBtn: {
    backgroundColor: colors.amber,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
    minHeight: 34,
    justifyContent: 'center',
  },
  exitTrialText: {
    fontSize: typography.sizes.xs,
    color: colors.onAmber,
  },
  balancePill: {
    backgroundColor: colors.primary,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 4,
  },
  balanceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editBalanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.onPrimary,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  editBalanceChipText: {
    fontSize: typography.sizes.xs,
    color: colors.primary,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  balanceLabel: {
    fontSize: typography.sizes.sm,
    color: colors.onPrimary,
    opacity: 0.9,
  },
  balanceValue: {
    fontSize: typography.sizes.xxl,
    fontFamily: typography.fontBold,
    color: colors.onPrimary,
  },
  walletSplit: {
    fontSize: typography.sizes.xs,
    color: colors.onPrimary,
    opacity: 0.9,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  insightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  insightText: {
    flex: 1,
    fontSize: typography.sizes.sm,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  heroFooterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  heroActionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  heroActionText: {
    fontSize: typography.sizes.xs,
    color: colors.primary,
  },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickBtn: {
    flex: 1,
    minHeight: 64,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    gap: 4,
    borderWidth: 1,
  },
  incomeBtn: {
    backgroundColor: colors.successLight,
    borderColor: colors.success,
  },
  expenseBtn: {
    backgroundColor: colors.dangerLight,
    borderColor: colors.danger,
  },
  voiceBtn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  quickText: {
    fontSize: typography.sizes.xs,
    textAlign: 'center',
  },
});
