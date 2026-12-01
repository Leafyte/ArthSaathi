import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import Svg, { Circle, Rect } from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  CategoryId,
  CORE_CONFIG,
  diffDaysIso,
  formatINR,
  getCategoryMeta,
  getTodayIso,
  HealthGrade,
  runResilienceSimulation,
} from '@/src/core';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { checkTtsCapability, speakSimulationSummary } from '@/src/services/tts';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

function healthColors(grade: HealthGrade): { ring: string; bg: string; text: string } {
  switch (grade) {
    case 'strong':
      return { ring: colors.success, bg: colors.successLight, text: colors.success };
    case 'stable':
      return { ring: colors.primary, bg: colors.primaryLight, text: colors.primary };
    case 'caution':
      return { ring: colors.amberRing, bg: colors.amberLight, text: colors.amber };
    default:
      return { ring: colors.dangerRing, bg: colors.dangerLight, text: colors.danger };
  }
}

type ScenarioId = 'sick' | 'rain' | 'save' | 'custom';

export default function SimulateScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'kn' ? 'kn' : 'en';

  const wallets = useFinanceStore((s) => s.wallets);
  const transactions = useFinanceStore((s) => s.transactions);
  const bills = useFinanceStore((s) => s.bills);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [activeScenario, setActiveScenario] = useState<ScenarioId>('sick');
  const [workLossDays, setWorkLossDays] = useState(3);
  const [dailyMicroSavingsRs, setDailyMicroSavingsRs] = useState(50);
  const [expenseReductionPct, setExpenseReductionPct] = useState(10);
  const [ttsAvailable, setTtsAvailable] = useState(true);

  useEffect(() => {
    void checkTtsCapability().then((cap) => setTtsAvailable(cap.available));
  }, []);

  const applyScenario = (id: 'sick' | 'rain' | 'save') => {
    setActiveScenario(id);
    if (id === 'sick') {
      setWorkLossDays(3);
      setDailyMicroSavingsRs(30);
      setExpenseReductionPct(10);
    } else if (id === 'rain') {
      setWorkLossDays(5);
      setDailyMicroSavingsRs(50);
      setExpenseReductionPct(15);
    } else {
      setWorkLossDays(0);
      setDailyMicroSavingsRs(50);
      setExpenseReductionPct(15);
    }
  };

  // Derive historical averages & top 30-day expenses
  const { baseline, topExpenses, total30dExpensePaise } = useMemo(() => {
    const todayIso = getTodayIso();
    let expenseSum = 0;
    let incomeSum = 0;
    const expenseDays = new Set<string>();
    const incomeDays = new Set<string>();
    const byCategory = new Map<CategoryId, number>();

    for (const tx of transactions) {
      const dateStr = tx.occurredAt.slice(0, 10);
      const age = diffDaysIso(dateStr, todayIso);
      if (age < 0 || age > 30) continue;
      if (tx.type === 'expense') {
        expenseSum += tx.amountPaise;
        expenseDays.add(dateStr);
        byCategory.set(tx.category, (byCategory.get(tx.category) ?? 0) + tx.amountPaise);
      } else {
        incomeSum += tx.amountPaise;
        incomeDays.add(dateStr);
      }
    }

    const avgDailyExpensePaise =
      expenseDays.size > 0
        ? Math.round(expenseSum / expenseDays.size)
        : CORE_CONFIG.DEFAULT_DAILY_EXPENSE_PAISE;
    const avgDailyIncomePaise =
      incomeDays.size > 0
        ? Math.round(incomeSum / incomeDays.size)
        : CORE_CONFIG.DEFAULT_DAILY_INCOME_PAISE;

    let upcomingBills30dPaise = 0;
    for (const b of bills) {
      if (b.status === 'paid') continue;
      const daysUntil = diffDaysIso(todayIso, b.dueDate);
      if (daysUntil <= 30) {
        upcomingBills30dPaise += Math.max(0, b.amountPaise - b.reservedPaise);
      }
    }

    const sortedExpenses = Array.from(byCategory.entries())
      .map(([category, totalPaise]) => ({ category, totalPaise }))
      .sort((a, b) => b.totalPaise - a.totalPaise)
      .slice(0, 4);

    return {
      baseline: {
        liquidBalancePaise: wallets.cashPaise + wallets.digitalPaise,
        avgDailyExpensePaise,
        avgDailyIncomePaise,
        upcomingBills30dPaise,
      },
      topExpenses: sortedExpenses,
      total30dExpensePaise: expenseSum,
    };
  }, [wallets, transactions, bills]);

  const sim = useMemo(
    () =>
      runResilienceSimulation({
        ...baseline,
        workLossDays,
        dailyMicroSavingsPaise: dailyMicroSavingsRs * 100,
        expenseReductionPct,
      }),
    [baseline, workLossDays, dailyMicroSavingsRs, expenseReductionPct],
  );

  // Friendly derived values (rupees instead of confusing ratios)
  const dailyExpenseCutPaise = Math.round(
    (baseline.avgDailyExpensePaise * expenseReductionPct) / 100,
  );
  const ringSize = 108;
  const strokeW = 10;
  const radius = (ringSize - strokeW) / 2;
  const circumference = 2 * Math.PI * radius;
  const scoreDashOffset = circumference * (1 - sim.projectedHealthScore / 100);
  const scorePalette = healthColors(sim.projectedHealthGrade);
  const scoreDelta = sim.projectedHealthScore - sim.healthScore;

  const gradeLabelKey =
    sim.projectedHealthGrade === 'strong'
      ? 'simulate.gradeStrong'
      : sim.projectedHealthGrade === 'stable'
        ? 'simulate.gradeStable'
        : sim.projectedHealthGrade === 'caution'
          ? 'simulate.gradeCaution'
          : 'simulate.gradeCritical';

  // Simple traffic-light checks (no fractions!)
  const spendingStatus =
    sim.projectedHealthBreakdown.expenseControlScore >= 25
      ? { label: t('simulate.statusGood'), bg: colors.successLight, text: colors.success }
      : sim.projectedHealthBreakdown.expenseControlScore >= 14
        ? { label: t('simulate.statusOkay'), bg: colors.amberLight, text: colors.amber }
        : { label: t('simulate.statusHigh'), bg: colors.dangerLight, text: colors.danger };

  const billsStatus =
    sim.projectedShortfallPaise === 0
      ? { label: t('simulate.statusSafe'), bg: colors.successLight, text: colors.success }
      : { label: t('simulate.statusShort'), bg: colors.dangerLight, text: colors.danger };

  const backupStatus =
    sim.adjustedRunwayDays >= 14
      ? { bg: colors.successLight, text: colors.success }
      : sim.adjustedRunwayDays >= 7
        ? { bg: colors.amberLight, text: colors.amber }
        : { bg: colors.dangerLight, text: colors.danger };

  const gaugeRatio = Math.min(1, sim.adjustedRunwayDays / 30);
  const gaugeColor =
    sim.adjustedRunwayDays >= 14
      ? colors.success
      : sim.adjustedRunwayDays >= 7
        ? colors.amberRing
        : colors.dangerRing;

  const handleAcceptTarget = async () => {
    const newGoalPaise = sim.recommendedDailySavePaise * 30;
    await updateSettings({ emergencyGoalPaise: newGoalPaise });
    Alert.alert(t('simulate.acceptedToast'));
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header with Read-Aloud & Language Toggle */}
        <View style={styles.topRow}>
          <Text
            style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}
            numberOfLines={1}
          >
            {t('simulate.title')}
          </Text>
          <View style={styles.topActions}>
            {ttsAvailable && (
              <Pressable
                style={styles.speakBtn}
                onPress={() =>
                  void speakSimulationSummary({
                    runwayDays: sim.adjustedRunwayDays,
                    healthScore: sim.projectedHealthScore,
                    shortfallPaise: sim.projectedShortfallPaise,
                    recommendedDailySavePaise: sim.recommendedDailySavePaise,
                    lang,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={t('home.readAloud')}
              >
                <MaterialCommunityIcons name="volume-high" size={22} color={colors.primary} />
              </Pressable>
            )}
            <LanguageToggle />
          </View>
        </View>

        {/* 1-Tap Real-Life Story Scenarios */}
        <View style={styles.scenarioBlock}>
          <Text style={[styles.sectionHint, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('simulate.tryScenario')}
          </Text>
          <View style={styles.scenarioRow}>
            {(
              [
                { id: 'sick', icon: 'thermometer', label: t('simulate.scenarioSick') },
                { id: 'rain', icon: 'weather-pouring', label: t('simulate.scenarioRain') },
                { id: 'save', icon: 'piggy-bank-outline', label: t('simulate.scenarioSave') },
              ] as const
            ).map((sc) => {
              const selected = activeScenario === sc.id;
              return (
                <Pressable
                  key={sc.id}
                  style={[styles.scenarioChip, selected && styles.scenarioChipActive]}
                  onPress={() => applyScenario(sc.id)}
                  accessibilityRole="button"
                >
                  <MaterialCommunityIcons
                    name={sc.icon}
                    size={20}
                    color={selected ? colors.onPrimary : colors.primary}
                  />
                  <Text
                    style={[
                      styles.scenarioText,
                      selected && styles.scenarioTextActive,
                      { fontFamily: getFontFamily(lang, 'bold') },
                    ]}
                    numberOfLines={2}
                  >
                    {sc.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Simplified Financial Health Score Card */}
        <View style={styles.healthCard}>
          <View style={styles.healthHeader}>
            <Text style={[styles.cardTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.healthTitle')}
            </Text>
            <View style={[styles.gradeBadge, { backgroundColor: scorePalette.bg }]}>
              <Text
                style={[
                  styles.gradeText,
                  { color: scorePalette.text, fontFamily: getFontFamily(lang, 'bold') },
                ]}
              >
                {t(gradeLabelKey)}
              </Text>
            </View>
          </View>

          <View style={styles.healthBody}>
            <View style={styles.ringWrap}>
              <Svg width={ringSize} height={ringSize}>
                <Circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  stroke={colors.surfaceAlt}
                  strokeWidth={strokeW}
                  fill="none"
                />
                <Circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  stroke={scorePalette.ring}
                  strokeWidth={strokeW}
                  fill="none"
                  strokeDasharray={`${circumference} ${circumference}`}
                  strokeDashoffset={scoreDashOffset}
                  strokeLinecap="round"
                  rotation="-90"
                  origin={`${ringSize / 2}, ${ringSize / 2}`}
                />
              </Svg>
              <View style={styles.ringCenter}>
                <Text style={styles.scoreNum}>{sim.projectedHealthScore}</Text>
                <Text style={styles.scoreDenom}>/ 100</Text>
              </View>
            </View>

            {/* 3 Plain Traffic-Light Checks */}
            <View style={styles.checksCol}>
              <View style={styles.checkRow}>
                <Text style={[styles.checkLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {t('simulate.checkSpending')}
                </Text>
                <View style={[styles.statusPill, { backgroundColor: spendingStatus.bg }]}>
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: spendingStatus.text, fontFamily: getFontFamily(lang, 'bold') },
                    ]}
                  >
                    {spendingStatus.label}
                  </Text>
                </View>
              </View>

              <View style={styles.checkRow}>
                <Text style={[styles.checkLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {t('simulate.checkBills')}
                </Text>
                <View style={[styles.statusPill, { backgroundColor: billsStatus.bg }]}>
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: billsStatus.text, fontFamily: getFontFamily(lang, 'bold') },
                    ]}
                  >
                    {billsStatus.label}
                  </Text>
                </View>
              </View>

              <View style={styles.checkRow}>
                <Text style={[styles.checkLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {t('simulate.checkBackup')}
                </Text>
                <View style={[styles.statusPill, { backgroundColor: backupStatus.bg }]}>
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: backupStatus.text, fontFamily: getFontFamily(lang, 'bold') },
                    ]}
                  >
                    {t('simulate.daysCount', { days: sim.adjustedRunwayDays })}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Plain-language answer box */}
          <View style={styles.plainAnswerBox}>
            <Text style={[styles.moneyLastsText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.moneyLasts', { days: sim.adjustedRunwayDays })}
            </Text>

            <Svg width="100%" height={12} viewBox="0 0 300 12">
              <Rect x={0} y={1} width={300} height={10} rx={5} fill={colors.surfaceAlt} />
              <Rect
                x={0}
                y={1}
                width={Math.max(12, Math.round(300 * gaugeRatio))}
                height={10}
                rx={5}
                fill={gaugeColor}
              />
            </Svg>

            <View style={styles.answerFooterRow}>
              <Text style={[styles.runsOutText, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {t('simulate.runsOutOn', { date: sim.zeroBalanceDateIso })}
              </Text>
              <Text
                style={[
                  styles.scoreDeltaText,
                  { color: scoreDelta > 0 ? colors.success : scoreDelta < 0 ? colors.danger : colors.textSecondary },
                ]}
              >
                {scoreDelta > 0
                  ? t('simulate.scoreChangeUp', { delta: scoreDelta })
                  : scoreDelta < 0
                    ? t('simulate.scoreChangeDown', { delta: scoreDelta })
                    : t('simulate.scoreChangeSame')}
              </Text>
            </View>

            <View
              style={[
                styles.shortfallBanner,
                {
                  backgroundColor:
                    sim.projectedShortfallPaise > 0 ? colors.dangerLight : colors.successLight,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={sim.projectedShortfallPaise > 0 ? 'alert-circle-outline' : 'check-circle-outline'}
                size={18}
                color={sim.projectedShortfallPaise > 0 ? colors.danger : colors.success}
              />
              <Text
                style={[
                  styles.shortfallText,
                  {
                    color: sim.projectedShortfallPaise > 0 ? colors.danger : colors.success,
                    fontFamily: getFontFamily(lang, 'bold'),
                  },
                ]}
              >
                {sim.projectedShortfallPaise > 0
                  ? t('simulate.billsShort', { amount: formatINR(sim.projectedShortfallPaise) })
                  : t('simulate.billsSafe')}
              </Text>
            </View>
          </View>
        </View>

        {/* Slider 1: If you can't work */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <View style={styles.sliderTitleRow}>
              <MaterialCommunityIcons name="calendar-remove-outline" size={20} color={colors.danger} />
              <Text style={[styles.sliderLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('simulate.friendlyWorkLossTitle')}
              </Text>
            </View>
            <Text style={styles.sliderValue}>
              {t('simulate.workLossValue', { days: workLossDays })}
            </Text>
          </View>
          <Slider
            minimumValue={0}
            maximumValue={15}
            step={1}
            value={workLossDays}
            onValueChange={(v) => {
              setActiveScenario('custom');
              setWorkLossDays(v);
            }}
            minimumTrackTintColor={colors.dangerRing}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.danger}
          />
          <Text style={[styles.helperText, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('simulate.friendlyWorkLossHint')}
          </Text>
        </View>

        {/* Slider 2: Put aside daily (1 Month & 3 Month Rupee Boxes) */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <View style={styles.sliderTitleRow}>
              <MaterialCommunityIcons name="piggy-bank-outline" size={20} color={colors.success} />
              <Text style={[styles.sliderLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('simulate.friendlySaveTitle')}
              </Text>
            </View>
            <Text style={[styles.sliderValue, { color: colors.success }]}>
              {t('simulate.microSavingsValue', { amount: formatINR(dailyMicroSavingsRs * 100) })}
            </Text>
          </View>
          <Slider
            minimumValue={10}
            maximumValue={200}
            step={10}
            value={dailyMicroSavingsRs}
            onValueChange={(v) => {
              setActiveScenario('custom');
              setDailyMicroSavingsRs(v);
            }}
            minimumTrackTintColor={colors.success}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.success}
          />
          <View style={styles.milestoneRow}>
            <View style={styles.milestoneBox}>
              <Text style={[styles.milestoneLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {t('simulate.inOneMonth')}
              </Text>
              <Text style={styles.milestoneAmt}>+{formatINR(sim.microSavings30dPaise)}</Text>
              <Text style={styles.milestoneDays}>
                {t('simulate.extraSafeDays', { days: sim.runwayExtension30dDays })}
              </Text>
            </View>
            <View style={styles.milestoneBox}>
              <Text style={[styles.milestoneLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {t('simulate.inThreeMonths')}
              </Text>
              <Text style={styles.milestoneAmt}>+{formatINR(sim.microSavings90dPaise)}</Text>
              <Text style={styles.milestoneDays}>
                {t('simulate.extraSafeDays', { days: sim.runwayExtension90dDays })}
              </Text>
            </View>
          </View>
        </View>

        {/* Slider 3: Spend less daily (Rupees/day, not confusing %) */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <View style={styles.sliderTitleRow}>
              <MaterialCommunityIcons name="scissors-cutting" size={20} color={colors.primary} />
              <Text style={[styles.sliderLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('simulate.friendlyTrimTitle')}
              </Text>
            </View>
            <Text style={[styles.sliderValue, { color: colors.primary }]}>
              {t('simulate.lessPerDay', { amount: formatINR(dailyExpenseCutPaise) })}
            </Text>
          </View>
          <Slider
            minimumValue={5}
            maximumValue={30}
            step={5}
            value={expenseReductionPct}
            onValueChange={(v) => {
              setActiveScenario('custom');
              setExpenseReductionPct(v);
            }}
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.primary}
          />
          <Text style={[styles.trimHighlight, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('simulate.friendlyTrimResult', {
              amount: formatINR(sim.expenseReductionMonthlyPaise),
            })}
          </Text>
        </View>

        {/* Where You Can Save Every Month (Top Expenses) */}
        <View style={styles.expenseCard}>
          <Text style={[styles.cardTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('simulate.whereToSaveTitle')}
          </Text>
          {topExpenses.length === 0 ? (
            <Text style={[styles.emptyExpense, { fontFamily: getFontFamily(lang, 'regular') }]}>
              {t('simulate.expenseShowcaseEmpty')}
            </Text>
          ) : (
            <View style={styles.expenseList}>
              {topExpenses.map((item) => {
                const meta = getCategoryMeta(item.category);
                const sharePct =
                  total30dExpensePaise > 0
                    ? Math.round((item.totalPaise / total30dExpensePaise) * 100)
                    : 0;
                const savedPaise = Math.round((item.totalPaise * expenseReductionPct) / 100);

                return (
                  <View key={item.category} style={styles.expenseRow}>
                    <View style={[styles.catIconBox, { backgroundColor: `${meta.color}18` }]}>
                      <MaterialCommunityIcons name={meta.icon as never} size={20} color={meta.color} />
                    </View>
                    <View style={styles.expenseInfo}>
                      <View style={styles.expenseTopLine}>
                        <Text
                          style={[styles.expenseCatName, { fontFamily: getFontFamily(lang, 'bold') }]}
                        >
                          {t(meta.i18nKey)}
                        </Text>
                        <Text style={styles.saveTag}>
                          {t('simulate.monthlySaveTag', { amount: formatINR(savedPaise) })}
                        </Text>
                      </View>
                      <View style={styles.expenseBarTrack}>
                        <View
                          style={[
                            styles.expenseBarFill,
                            { width: `${Math.max(10, sharePct)}%`, backgroundColor: meta.color },
                          ]}
                        />
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Actionable Recommendation Card */}
        <View style={styles.recCard}>
          <View style={styles.recHeader}>
            <MaterialCommunityIcons name="shield-check" size={24} color={colors.primary} />
            <Text style={[styles.recTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.recommendationTitle')}
            </Text>
          </View>
          <Text style={[styles.recBody, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('simulate.recommendationBody', {
              amount: formatINR(sim.recommendedDailySavePaise),
            })}
          </Text>
          <Pressable
            style={styles.acceptBtn}
            onPress={() => void handleAcceptTarget()}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="check-circle" size={20} color={colors.onPrimary} />
            <Text style={[styles.acceptBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.acceptTarget')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, paddingBottom: 100, gap: spacing.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontSize: typography.sizes.xl, color: colors.textPrimary },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  speakBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scenarioBlock: { gap: spacing.xs },
  sectionHint: { fontSize: typography.sizes.xs, color: colors.textSecondary },
  scenarioRow: { flexDirection: 'row', gap: spacing.xs },
  scenarioChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    minHeight: 68,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  scenarioChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  scenarioText: {
    fontSize: typography.sizes.xs,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  scenarioTextActive: { color: colors.onPrimary },
  healthCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  healthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: { fontSize: typography.sizes.lg, color: colors.textPrimary },
  gradeBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  gradeText: { fontSize: typography.sizes.xs },
  healthBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  ringWrap: {
    width: 108,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNum: {
    fontSize: 28,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
    lineHeight: 32,
  },
  scoreDenom: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontSemiBold,
    color: colors.textSecondary,
  },
  checksCol: {
    flex: 1,
    gap: spacing.sm,
  },
  checkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  checkLabel: { fontSize: typography.sizes.xs, color: colors.textPrimary, flex: 1 },
  statusPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  statusPillText: { fontSize: typography.sizes.xs },
  plainAnswerBox: {
    backgroundColor: colors.background,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  moneyLastsText: {
    fontSize: typography.sizes.md,
    color: colors.textPrimary,
  },
  answerFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  runsOutText: { fontSize: typography.sizes.xs, color: colors.textSecondary },
  scoreDeltaText: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold },
  shortfallBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  shortfallText: { fontSize: typography.sizes.sm, flex: 1 },
  sliderCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  sliderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  sliderLabel: { fontSize: typography.sizes.md, color: colors.textPrimary },
  sliderValue: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    color: colors.danger,
  },
  helperText: { fontSize: typography.sizes.xs, color: colors.textSecondary, lineHeight: 18 },
  milestoneRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  milestoneBox: {
    flex: 1,
    backgroundColor: colors.successLight,
    borderRadius: radii.md,
    padding: spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  milestoneLabel: { fontSize: typography.sizes.xs, color: colors.textSecondary },
  milestoneAmt: { fontSize: typography.sizes.md, fontFamily: typography.fontBold, color: colors.success },
  milestoneDays: { fontSize: typography.sizes.xs, fontFamily: typography.fontSemiBold, color: colors.primary },
  trimHighlight: {
    fontSize: typography.sizes.sm,
    color: colors.success,
  },
  expenseCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  emptyExpense: {
    fontSize: typography.sizes.sm,
    color: colors.textMuted,
    paddingVertical: spacing.sm,
  },
  expenseList: { gap: spacing.md, marginTop: spacing.xs },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  catIconBox: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseInfo: { flex: 1, gap: 4 },
  expenseTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  expenseCatName: { fontSize: typography.sizes.sm, color: colors.textPrimary },
  expenseBarTrack: {
    height: 7,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  expenseBarFill: { height: '100%', borderRadius: radii.full },
  saveTag: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: colors.success,
  },
  recCard: {
    backgroundColor: colors.primaryLight,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    gap: spacing.sm,
  },
  recHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  recTitle: { fontSize: typography.sizes.lg, color: colors.primary },
  recBody: { fontSize: typography.sizes.sm, color: colors.textPrimary, lineHeight: 20 },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    marginTop: spacing.xs,
  },
  acceptBtnText: { fontSize: typography.sizes.md, color: colors.onPrimary },
});
