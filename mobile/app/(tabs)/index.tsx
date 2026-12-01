import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { formatINR } from '@/src/core';
import { BrutalButton, BrutalCard } from '@/src/components/Brutal';
import { EditBalanceModal } from '@/src/components/EditBalanceModal';
import { ForecastStrip } from '@/src/components/ForecastStrip';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { StatusRing } from '@/src/components/StatusRing';
import { checkTtsCapability, speakSafeToSpendSummary } from '@/src/services/tts';
import { selectForecast, selectSafeToSpend, useFinanceStore } from '@/src/store/useFinanceStore';
import {
  brutal,
  getFontFamily,
  headingCaps,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
} from '@/src/theme';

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
        {/* Top bar: Framed Logo + Uppercase Title + Language Pill + Settings */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View style={styles.logoFrame}>
              <Image
                source={require('@/assets/images/logo.png')}
                style={styles.headerLogo}
                accessibilityLabel={t('app.name')}
              />
            </View>
            <View style={styles.titleBlock}>
              <Text
                style={[
                  styles.appTitle,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
                numberOfLines={1}
              >
                {t('home.title')}
              </Text>
              {state.user?.name ? (
                <Text style={[styles.greeting, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {state.user.name}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.topActions}>
            <LanguageToggle />
            <BrutalButton
              bg={brutal.card}
              offset={2}
              onPress={() => router.push('/settings' as never)}
              contentStyle={styles.iconBtn}
              accessibilityLabel={t('home.settingsButton')}
            >
              <MaterialCommunityIcons name="cog-outline" size={22} color={brutal.ink} />
            </BrutalButton>
          </View>
        </View>

        {/* Trial Mode Banner */}
        {state.isTrialMode && (
          <BrutalCard offset={3} bg={brutal.yellow} contentStyle={styles.trialBanner}>
            <MaterialCommunityIcons name="compass-outline" size={20} color={brutal.ink} />
            <Text
              style={[
                styles.trialBannerText,
                { fontFamily: getFontFamily(lang, 'bold') },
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
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {t('home.exitTrial')}
              </Text>
            </Pressable>
          </BrutalCard>
        )}

        {/* Total Balance Neo-Brutalist Hero Card (tap to open Calculator Modal) */}
        <BrutalButton
          bg={brutal.teal}
          offset={5}
          borderWidth={3}
          radius={24}
          onPress={() => setBalanceModalOpen(true)}
          accessibilityLabel={t('home.editBalance')}
          contentStyle={styles.balanceCard}
        >
          <View style={styles.balanceInner}>
            <View style={styles.balanceHeaderRow}>
              <View style={styles.balanceRow}>
                <View style={styles.walletIconBox}>
                  <MaterialCommunityIcons name="wallet-outline" size={18} color={brutal.ink} />
                </View>
                <Text
                  style={[
                    styles.balanceLabel,
                    { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                  ]}
                >
                  {t('home.totalBalance')}
                </Text>
              </View>
              <View style={styles.editBalanceChip}>
                <MaterialCommunityIcons name="pencil-outline" size={14} color={brutal.ink} />
                <Text
                  style={[
                    styles.editBalanceChipText,
                    { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                  ]}
                >
                  {t('common.edit')}
                </Text>
              </View>
            </View>
            <Text style={styles.balanceValue}>{formatINR(safe.liquidBalancePaise)}</Text>
            <View style={styles.walletSplitPill}>
              <Text style={[styles.walletSplit, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('home.walletsSplit', {
                  cash: formatINR(state.wallets.cashPaise),
                  upi: formatINR(state.wallets.digitalPaise),
                })}
              </Text>
            </View>
          </View>
        </BrutalButton>

        {/* Hero Safe-to-Spend Card */}
        <BrutalCard offset={5} bg={brutal.card} contentStyle={styles.heroCard}>
          <StatusRing
            safeToSpendPaise={safe.safeToSpendPaise}
            liquidBalancePaise={safe.liquidBalancePaise}
            status={safe.status}
            statusLabel={statusLabel}
            caption={t('home.safeToSpendLabel')}
            language={lang}
          />
          <View
            style={[
              styles.insightBox,
              { backgroundColor: safe.status === 'red' ? brutal.coral : brutal.yellow },
            ]}
          >
            <MaterialCommunityIcons
              name={safe.status === 'red' ? 'alert-circle-outline' : 'lightbulb-on-outline'}
              size={20}
              color={brutal.ink}
            />
            <Text
              style={[
                styles.insightText,
                { fontFamily: getFontFamily(lang, 'bold') },
              ]}
            >
              {insightText}
            </Text>
          </View>

          {ttsAvailable && (
            <BrutalButton
              bg={brutal.lilac}
              offset={3}
              contentStyle={styles.heroActionPill}
              onPress={() => void speakSafeToSpendSummary(safe, lang)}
              accessibilityLabel={t('home.readAloud')}
            >
              <MaterialCommunityIcons name="volume-high" size={18} color={brutal.ink} />
              <Text
                style={[
                  styles.heroActionText,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {t('home.readAloud')}
              </Text>
            </BrutalButton>
          )}
        </BrutalCard>

        {/* Quick Actions Row */}
        <View style={styles.quickRow}>
          <BrutalButton
            bg={brutal.mint}
            offset={3}
            radius={22}
            style={styles.quickFlex}
            contentStyle={styles.quickBtn}
            onPress={() =>
              router.push({ pathname: '/(tabs)/ledger', params: { quickType: 'income' } } as never)
            }
          >
            <MaterialCommunityIcons name="arrow-down-bold-circle" size={24} color={brutal.ink} />
            <Text
              style={[
                styles.quickText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('home.addEarning')}
            </Text>
          </BrutalButton>

          <BrutalButton
            bg={brutal.coral}
            offset={3}
            radius={22}
            style={styles.quickFlex}
            contentStyle={styles.quickBtn}
            onPress={() =>
              router.push({ pathname: '/(tabs)/ledger', params: { quickType: 'expense' } } as never)
            }
          >
            <MaterialCommunityIcons name="arrow-up-bold-circle" size={24} color={brutal.ink} />
            <Text
              style={[
                styles.quickText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('home.addExpense')}
            </Text>
          </BrutalButton>

          <BrutalButton
            bg={brutal.yellow}
            offset={3}
            radius={22}
            style={styles.quickFlex}
            contentStyle={styles.quickBtn}
            onPress={() => router.push('/voice-modal' as never)}
          >
            <MaterialCommunityIcons name="microphone" size={24} color={brutal.ink} />
            <Text
              style={[
                styles.quickText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('home.voiceLog')}
            </Text>
          </BrutalButton>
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
  safe: { flex: 1, backgroundColor: brutal.canvas },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 96,
    gap: spacing.lg,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: spacing.sm,
    borderBottomWidth: 3,
    borderBottomColor: brutal.ink,
  },
  brandRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.sm,
  },
  logoFrame: {
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 14,
    backgroundColor: brutal.mint,
    padding: 3,
    overflow: 'hidden',
  },
  headerLogo: {
    width: 34,
    height: 34,
    borderRadius: 10,
  },
  titleBlock: { flex: 1 },
  appTitle: {
    fontSize: typography.sizes.lg,
    color: brutal.ink,
    letterSpacing: -0.3,
  },
  greeting: {
    fontSize: typography.sizes.xs,
    color: '#27272A',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
  },
  trialBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  trialBannerText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  exitTrialBtn: {
    backgroundColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
  },
  exitTrialText: {
    fontSize: typography.sizes.xs,
    color: brutal.yellow,
  },
  balanceCard: {
    padding: spacing.lg,
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  balanceInner: {
    gap: 6,
  },
  balanceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  walletIconBox: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: brutal.card,
    borderWidth: 2,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBalanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: brutal.yellow,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  editBalanceChipText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  balanceLabel: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    letterSpacing: 0.4,
  },
  balanceValue: {
    fontSize: 34,
    fontFamily: typography.fontBold,
    color: brutal.ink,
    letterSpacing: -0.8,
  },
  walletSplitPill: {
    alignSelf: 'flex-start',
    backgroundColor: brutal.card,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  walletSplit: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  heroCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  insightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 18,
    padding: spacing.md,
  },
  insightText: {
    flex: 1,
    fontSize: typography.sizes.sm,
    color: brutal.ink,
    lineHeight: 20,
  },
  heroActionPill: {
    minHeight: MIN_TOUCH_TARGET - 4,
  },
  heroActionText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    letterSpacing: 0.4,
  },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickFlex: {
    flex: 1,
  },
  quickBtn: {
    minHeight: 70,
    flexDirection: 'column',
    padding: spacing.sm,
    gap: 4,
  },
  quickText: {
    fontSize: 11,
    color: brutal.ink,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
});
