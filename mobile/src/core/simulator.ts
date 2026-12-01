import { CORE_CONFIG } from './config';
import { getTodayIso } from './safeToSpend';
import { HealthGrade, HealthScoreBreakdown, SimulationInput, SimulationResult } from './types';

function gradeFromScore(score: number): HealthGrade {
  if (score >= 75) return 'strong';
  if (score >= 55) return 'stable';
  if (score >= 35) return 'caution';
  return 'critical';
}

function computeHealthBreakdown(params: {
  dailyExpensePaise: number;
  dailyIncomePaise: number;
  effectiveLiquidPaise: number;
  upcomingBills30dPaise: number;
  runwayDays: number;
}): { score: number; breakdown: HealthScoreBreakdown; expenseRatioPct: number } {
  const safeIncome = Math.max(1, params.dailyIncomePaise);
  const ratio = params.dailyExpensePaise / safeIncome;
  const expenseRatioPct = Math.min(200, Math.round(ratio * 100));

  // Pillar 1: Expense Control (0-35) — <=25% of income gets full 35; >=95% gets 0
  const expenseControlScore = Math.max(
    0,
    Math.min(35, Math.round(35 * (1 - Math.max(0, ratio - 0.25) / 0.7))),
  );

  // Pillar 2: Bill Coverage (0-35) — liquid >= 1.25x upcoming 30d bills gets full 35
  const billCoverageScore =
    params.upcomingBills30dPaise <= 0
      ? 35
      : Math.max(
          0,
          Math.min(
            35,
            Math.round((params.effectiveLiquidPaise / (params.upcomingBills30dPaise * 1.25)) * 35),
          ),
        );

  // Pillar 3: Safety Buffer Runway (0-30) — 15+ days runway gets full 30
  const bufferRunwayScore = Math.max(
    0,
    Math.min(30, Math.round((Math.max(0, params.runwayDays) / 15) * 30)),
  );

  const score = Math.max(
    0,
    Math.min(100, expenseControlScore + billCoverageScore + bufferRunwayScore),
  );

  return {
    score,
    breakdown: { expenseControlScore, billCoverageScore, bufferRunwayScore },
    expenseRatioPct,
  };
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + Math.max(0, Math.trunc(days))));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Deterministic, synchronous, on-device Resilience Simulator (<5 ms).
 * Answers:
 * 1. Unplanned work loss (0-15 days): survival runway, exact zero-balance date, shortfall.
 * 2. Daily micro-savings (Rs 10-200/day): runway extension at 30 / 60 / 90 days.
 * 3. Expense reduction (5-30%): how much of the upcoming bill/work-loss shortfall it bridges.
 * 4. Actionable recommended daily savings target (rounded to nearest Rs 10).
 */
export function runResilienceSimulation(input: SimulationInput): SimulationResult {
  const todayIso = input.todayIso ?? getTodayIso();
  const liquidBalancePaise = Math.max(0, Math.trunc(input.liquidBalancePaise || 0));
  const avgDailyExpensePaise = Math.max(
    10_000, // guard against 0 division (min Rs 100/day baseline burn)
    Math.trunc(input.avgDailyExpensePaise || CORE_CONFIG.DEFAULT_DAILY_EXPENSE_PAISE),
  );
  const avgDailyIncomePaise = Math.max(
    0,
    Math.trunc(input.avgDailyIncomePaise || CORE_CONFIG.DEFAULT_DAILY_INCOME_PAISE),
  );
  const upcomingBills30dPaise = Math.max(0, Math.trunc(input.upcomingBills30dPaise || 0));

  const workLossDays = Math.max(0, Math.min(15, Math.trunc(input.workLossDays || 0)));
  const dailyMicroSavingsPaise = Math.max(
    0,
    Math.min(20_000, Math.trunc(input.dailyMicroSavingsPaise || 0)),
  );
  const expenseReductionPct = Math.max(0, Math.min(30, Math.trunc(input.expenseReductionPct || 0)));

  // Daily burn including pro-rated fixed bills over 30 days
  const dailyBillBurnPaise = Math.round(upcomingBills30dPaise / 30);
  const totalDailyBurnPaise = Math.max(1, avgDailyExpensePaise + dailyBillBurnPaise);

  // Current runway if income stops today
  const currentRunwayDays = Math.floor(liquidBalancePaise / totalDailyBurnPaise);

  // Impact of unplanned work loss days
  const lostIncomePaise = workLossDays * avgDailyIncomePaise;
  const reducedDailyExpensePaise = Math.round(
    (avgDailyExpensePaise * (100 - expenseReductionPct)) / 100,
  );
  const adjustedDailyBurnPaise = Math.max(1, reducedDailyExpensePaise + dailyBillBurnPaise);

  // During workLossDays, user earns 0 and burns adjustedDailyBurnPaise per day
  const balanceAfterWorkLossPaise = liquidBalancePaise - workLossDays * adjustedDailyBurnPaise;
  const adjustedRunwayDays = Math.floor(liquidBalancePaise / adjustedDailyBurnPaise);
  const zeroBalanceDateIso = addDaysIso(todayIso, adjustedRunwayDays);

  // Shortfall = deficit after work loss + any unpaid 30d bills beyond liquid balance
  const workLossDeficitPaise = Math.max(0, -balanceAfterWorkLossPaise);
  const billGapPaise = Math.max(
    0,
    upcomingBills30dPaise - Math.max(0, liquidBalancePaise - lostIncomePaise),
  );
  const projectedShortfallPaise = Math.max(workLossDeficitPaise, billGapPaise);

  // Micro-savings impact at 30 / 60 / 90 days
  const microSavings30dPaise = dailyMicroSavingsPaise * 30;
  const microSavings60dPaise = dailyMicroSavingsPaise * 60;
  const microSavings90dPaise = dailyMicroSavingsPaise * 90;

  const runwayExtension30dDays = Number((microSavings30dPaise / totalDailyBurnPaise).toFixed(1));
  const runwayExtension60dDays = Number((microSavings60dPaise / totalDailyBurnPaise).toFixed(1));
  const runwayExtension90dDays = Number((microSavings90dPaise / totalDailyBurnPaise).toFixed(1));

  // Expense reduction bridge over 30 days
  const expenseReductionMonthlyPaise = Math.round(
    ((avgDailyExpensePaise * expenseReductionPct) / 100) * 30,
  );

  // Base shortfall without expense reduction (for accurate bridge %)
  const baseWorkLossDeficit = Math.max(0, workLossDays * totalDailyBurnPaise - liquidBalancePaise);
  const baseShortfallPaise = Math.max(baseWorkLossDeficit, billGapPaise);

  const shortfallBridgedPaise =
    baseShortfallPaise > 0
      ? Math.min(baseShortfallPaise, expenseReductionMonthlyPaise)
      : expenseReductionMonthlyPaise;
  const shortfallBridgedPct =
    baseShortfallPaise > 0
      ? Math.min(100, Math.round((shortfallBridgedPaise / baseShortfallPaise) * 100))
      : expenseReductionPct > 0
        ? 100
        : 0;

  // Recommended daily savings target:
  // Enough to cover 30d bills or build a 10-day buffer over 30 days, clamped Rs 20-200, rounded to Rs 10
  const targetBufferPaise = Math.max(upcomingBills30dPaise, totalDailyBurnPaise * 10);
  const gapToTargetPaise = Math.max(0, targetBufferPaise - liquidBalancePaise);
  const rawDailySave =
    gapToTargetPaise > 0 ? Math.ceil(gapToTargetPaise / 30) : Math.ceil(avgDailyIncomePaise * 0.08);
  const roundedTo10RsPaise = Math.ceil(rawDailySave / 1000) * 1000;
  const recommendedDailySavePaise = Math.max(2_000, Math.min(20_000, roundedTo10RsPaise));

  // Financial Health Score (0-100): Current vs. Simulated (reflecting expense cuts, micro-savings, and work loss)
  const currentHealth = computeHealthBreakdown({
    dailyExpensePaise: avgDailyExpensePaise,
    dailyIncomePaise: avgDailyIncomePaise,
    effectiveLiquidPaise: liquidBalancePaise,
    upcomingBills30dPaise,
    runwayDays: currentRunwayDays,
  });

  // Projected balance after 30 days of micro-savings + expense cut savings minus work-loss impact
  const projectedLiquidPaise = Math.max(
    0,
    liquidBalancePaise + microSavings30dPaise + expenseReductionMonthlyPaise - workLossDays * adjustedDailyBurnPaise,
  );
  const projectedRunwayDays = Math.floor(projectedLiquidPaise / adjustedDailyBurnPaise);

  const projectedHealth = computeHealthBreakdown({
    dailyExpensePaise: reducedDailyExpensePaise,
    dailyIncomePaise: avgDailyIncomePaise,
    effectiveLiquidPaise: projectedLiquidPaise,
    upcomingBills30dPaise,
    runwayDays: projectedRunwayDays,
  });

  return {
    currentRunwayDays,
    adjustedRunwayDays,
    zeroBalanceDateIso,
    projectedShortfallPaise,
    microSavings30dPaise,
    microSavings60dPaise,
    microSavings90dPaise,
    runwayExtension30dDays,
    runwayExtension60dDays,
    runwayExtension90dDays,
    expenseReductionMonthlyPaise,
    shortfallBridgedPaise,
    shortfallBridgedPct,
    recommendedDailySavePaise,
    healthScore: currentHealth.score,
    projectedHealthScore: projectedHealth.score,
    healthGrade: gradeFromScore(currentHealth.score),
    projectedHealthGrade: gradeFromScore(projectedHealth.score),
    expenseToIncomePct: currentHealth.expenseRatioPct,
    adjustedExpenseToIncomePct: projectedHealth.expenseRatioPct,
    healthBreakdown: currentHealth.breakdown,
    projectedHealthBreakdown: projectedHealth.breakdown,
  };
}
