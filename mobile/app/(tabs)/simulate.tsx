import React, { useMemo, useState } from 'react';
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

export default function SimulateScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const wallets = useFinanceStore((s) => s.wallets);
  const transactions = useFinanceStore((s) => s.transactions);
  const bills = useFinanceStore((s) => s.bills);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [workLossDays, setWorkLossDays] = useState(3);
  const [dailyMicroSavingsRs, setDailyMicroSavingsRs] = useState(50);
  const [expenseReductionPct, setExpenseReductionPct] = useState(10);

  // Derive historical averages & category expense breakdown from trailing 30-day ledger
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

  // Financial Health Score gauge geometry
  const ringSize = 112;
  const strokeW = 10;
  const radius = (ringSize - strokeW) / 2;
  const circumference = 2 * Math.PI * radius;
  const scoreDashOffset = circumference * (1 - sim.projectedHealthScore / 100);
  const scorePalette = healthColors(sim.projectedHealthGrade);
  const scoreDelta = sim.projectedHealthScore - sim.healthScore;
  const deltaText = scoreDelta > 0 ? `+${scoreDelta}` : String(scoreDelta);

  const gradeLabelKey =
    sim.projectedHealthGrade === 'strong'
      ? 'simulate.gradeStrong'
      : sim.projectedHealthGrade === 'stable'
        ? 'simulate.gradeStable'
        : sim.projectedHealthGrade === 'caution'
          ? 'simulate.gradeCaution'
          : 'simulate.gradeCritical';

  const gaugeRatio = Math.min(1, sim.currentRunwayDays / 30);
  const gaugeColor =
    sim.currentRunwayDays >= 14
      ? colors.success
      : sim.currentRunwayDays >= 7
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
        <View style={styles.topRow}>
          <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('simulate.title')}
          </Text>
          <LanguageToggle />
        </View>

        {/* Financial Health Score Card */}
        <View style={styles.healthCard}>
          <View style={styles.healthHeader}>
            <Text style={[styles.healthTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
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
            {/* SVG Circular Health Gauge */}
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

            {/* 3-Pillar Breakdown */}
            <View style={styles.pillarsCol}>
              {[
                {
                  label: t('simulate.pillarExpense'),
                  val: sim.projectedHealthBreakdown.expenseControlScore,
                  max: 35,
                  color: colors.primary,
                },
                {
                  label: t('simulate.pillarBills'),
                  val: sim.projectedHealthBreakdown.billCoverageScore,
                  max: 35,
                  color: colors.success,
                },
                {
                  label: t('simulate.pillarBuffer'),
                  val: sim.projectedHealthBreakdown.bufferRunwayScore,
                  max: 30,
                  color: colors.amberRing,
                },
              ].map((p) => (
                <View key={p.label} style={styles.pillarItem}>
                  <View style={styles.pillarTop}>
                    <Text
                      style={[styles.pillarLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}
                    >
                      {p.label}
                    </Text>
                    <Text style={styles.pillarScore}>
                      {p.val}/{p.max}
                    </Text>
                  </View>
                  <View style={styles.pillarTrack}>
                    <View
                      style={[
                        styles.pillarFill,
                        {
                          width: `${Math.round((p.val / p.max) * 100)}%`,
                          backgroundColor: p.color,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.healthFooter}>
            <Text style={[styles.deltaBadge, { color: scoreDelta >= 0 ? colors.success : colors.danger }]}>
              {t('simulate.healthSimulated', {
                score: sim.projectedHealthScore,
                delta: deltaText,
              })}
            </Text>
            <Text style={[styles.ratioHint, { fontFamily: getFontFamily(lang, 'medium') }]}>
              {t('simulate.expenseRatioHint', {
                current: sim.expenseToIncomePct,
                after: sim.adjustedExpenseToIncomePct,
                pct: expenseReductionPct,
              })}
            </Text>
          </View>
        </View>

        {/* Runway Gauge Card */}
        <View style={styles.gaugeCard}>
          <Text style={[styles.bufferHeadline, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('simulate.currentBuffer', { days: sim.currentRunwayDays })}
          </Text>

          <Svg width="100%" height={18} viewBox="0 0 300 18">
            <Rect x={0} y={2} width={300} height={14} rx={7} fill={colors.surfaceAlt} />
            <Rect
              x={0}
              y={2}
              width={Math.max(12, Math.round(300 * gaugeRatio))}
              height={14}
              rx={7}
              fill={gaugeColor}
            />
          </Svg>

          <View style={styles.metaRow}>
            <MaterialCommunityIcons name="calendar-alert" size={18} color={colors.textSecondary} />
            <Text style={[styles.metaText, { fontFamily: getFontFamily(lang, 'medium') }]}>
              {t('simulate.zeroDate', { date: sim.zeroBalanceDateIso })}
            </Text>
          </View>

          <View
            style={[
              styles.shortfallPill,
              {
                backgroundColor:
                  sim.projectedShortfallPaise > 0 ? colors.dangerLight : colors.successLight,
              },
            ]}
          >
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
                ? t('simulate.projectedShortfall', {
                    amount: formatINR(sim.projectedShortfallPaise),
                  })
                : t('simulate.noShortfall')}
            </Text>
          </View>
        </View>

        {/* Slider 1: Unplanned Work Loss (0-15 days) */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <Text style={[styles.sliderLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.workLossLabel')}
            </Text>
            <Text style={styles.sliderValue}>
              {t('simulate.workLossValue', { days: workLossDays })}
            </Text>
          </View>
          <Slider
            minimumValue={0}
            maximumValue={15}
            step={1}
            value={workLossDays}
            onValueChange={setWorkLossDays}
            minimumTrackTintColor={colors.dangerRing}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.danger}
          />
        </View>

        {/* Slider 2: Daily Micro-Savings (Rs 10-200/day) */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <Text style={[styles.sliderLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.microSavingsLabel')}
            </Text>
            <Text style={[styles.sliderValue, { color: colors.success }]}>
              {t('simulate.microSavingsValue', { amount: formatINR(dailyMicroSavingsRs * 100) })}
            </Text>
          </View>
          <Slider
            minimumValue={10}
            maximumValue={200}
            step={10}
            value={dailyMicroSavingsRs}
            onValueChange={setDailyMicroSavingsRs}
            minimumTrackTintColor={colors.success}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.success}
          />
          <Text style={[styles.helperText, { fontFamily: getFontFamily(lang, 'medium') }]}>
            {t('simulate.runwayExtension', {
              d30: sim.runwayExtension30dDays,
              d60: sim.runwayExtension60dDays,
              d90: sim.runwayExtension90dDays,
            })}
          </Text>
        </View>

        {/* Slider 3: Expense Reduction (5%-30%) */}
        <View style={styles.sliderCard}>
          <View style={styles.sliderHeader}>
            <Text style={[styles.sliderLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('simulate.expenseCutLabel')}
            </Text>
            <Text style={[styles.sliderValue, { color: colors.primary }]}>
              {t('simulate.expenseCutValue', { pct: expenseReductionPct })}
            </Text>
          </View>
          <Slider
            minimumValue={5}
            maximumValue={30}
            step={5}
            value={expenseReductionPct}
            onValueChange={setExpenseReductionPct}
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.primary}
          />
          <Text style={[styles.helperText, { fontFamily: getFontFamily(lang, 'medium') }]}>
            {t('simulate.expenseBridge', {
              amount: formatINR(sim.expenseReductionMonthlyPaise),
              pct: sim.shortfallBridgedPct,
            })}
          </Text>
        </View>

        {/* Top Expenses Impact Showcase */}
        <View style={styles.expenseCard}>
          <Text style={[styles.healthTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('simulate.expenseShowcaseTitle')}
          </Text>
          <Text style={[styles.helperText, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('simulate.expenseShowcaseSub', {
              pct: expenseReductionPct,
              amount: formatINR(sim.expenseReductionMonthlyPaise),
            })}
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
                          {t(meta.i18nKey)} ({sharePct}%)
                        </Text>
                        <Text style={styles.expenseSpent}>{formatINR(item.totalPaise)}</Text>
                      </View>
                      <View style={styles.expenseBarTrack}>
                        <View
                          style={[
                            styles.expenseBarFill,
                            { width: `${Math.max(8, sharePct)}%`, backgroundColor: meta.color },
                          ]}
                        />
                      </View>
                      <Text style={styles.saveTag}>
                        {t('simulate.monthlySaveTag', { amount: formatINR(savedPaise) })}
                      </Text>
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
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: typography.sizes.xl, color: colors.textPrimary },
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
  healthTitle: { fontSize: typography.sizes.lg, color: colors.textPrimary },
  gradeBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  gradeText: { fontSize: typography.sizes.xs },
  healthBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  ringWrap: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNum: {
    fontSize: 30,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
    lineHeight: 34,
  },
  scoreDenom: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontSemiBold,
    color: colors.textSecondary,
  },
  pillarsCol: {
    flex: 1,
    gap: spacing.sm,
  },
  pillarItem: { gap: 4 },
  pillarTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pillarLabel: { fontSize: typography.sizes.xs, color: colors.textPrimary },
  pillarScore: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: colors.textSecondary,
  },
  pillarTrack: {
    height: 7,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  pillarFill: { height: '100%', borderRadius: radii.full },
  healthFooter: {
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  deltaBadge: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
  },
  ratioHint: {
    fontSize: typography.sizes.xs,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  gaugeCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  bufferHeadline: { fontSize: typography.sizes.xl, color: colors.textPrimary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 4 },
  metaText: { fontSize: typography.sizes.sm, color: colors.textSecondary },
  shortfallPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    marginTop: 4,
  },
  shortfallText: { fontSize: typography.sizes.sm },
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
  },
  sliderLabel: { fontSize: typography.sizes.md, color: colors.textPrimary },
  sliderValue: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontBold,
    color: colors.danger,
  },
  helperText: { fontSize: typography.sizes.xs, color: colors.textSecondary, lineHeight: 18 },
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
  expenseSpent: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
  },
  expenseBarTrack: {
    height: 6,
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
