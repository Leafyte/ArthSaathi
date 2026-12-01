import { runResilienceSimulation } from '@/src/core/simulator';

describe('runResilienceSimulation', () => {
  const baseInput = {
    liquidBalancePaise: 450_000, // Rs 4,500
    avgDailyExpensePaise: 35_000, // Rs 350/day
    avgDailyIncomePaise: 90_000, // Rs 900/day
    upcomingBills30dPaise: 930_000, // Rs 9,300/mo -> Rs 310/day pro-rated
    workLossDays: 5,
    dailyMicroSavingsPaise: 5_000, // Rs 50/day
    expenseReductionPct: 15,
    todayIso: '2026-12-01',
  };

  it('computes survival runway, zero-balance date, and shortfall deterministically', () => {
    const result = runResilienceSimulation(baseInput);
    // totalDailyBurn = 35,000 + 31,000 = 66,000 -> floor(450,000 / 66,000) = 6 days
    expect(result.currentRunwayDays).toBe(6);
    expect(result.adjustedRunwayDays).toBeGreaterThanOrEqual(result.currentRunwayDays);
    expect(result.zeroBalanceDateIso).toMatch(/^2026-12-\d{2}$/);
    expect(result.projectedShortfallPaise).toBeGreaterThan(0);
  });

  it('computes 30/60/90 day micro-savings runway extensions', () => {
    const result = runResilienceSimulation(baseInput);
    expect(result.microSavings30dPaise).toBe(150_000);
    expect(result.microSavings60dPaise).toBe(300_000);
    expect(result.microSavings90dPaise).toBe(450_000);
    expect(result.runwayExtension30dDays).toBeGreaterThan(0);
    expect(result.runwayExtension60dDays).toBeGreaterThan(result.runwayExtension30dDays);
    expect(result.runwayExtension90dDays).toBeGreaterThan(result.runwayExtension60dDays);
  });

  it('computes expense reduction bridge and recommended daily savings target', () => {
    const result = runResilienceSimulation(baseInput);
    // 15% of Rs 350 * 30 = Rs 1,575 = 157,500 paise
    expect(result.expenseReductionMonthlyPaise).toBe(157_500);
    expect(result.shortfallBridgedPct).toBeGreaterThan(0);
    expect(result.shortfallBridgedPct).toBeLessThanOrEqual(100);
    expect(result.recommendedDailySavePaise).toBeGreaterThanOrEqual(2_000);
    expect(result.recommendedDailySavePaise).toBeLessThanOrEqual(20_000);
    expect(result.recommendedDailySavePaise % 1000).toBe(0);
  });

  it('runs synchronously in well under 100ms', () => {
    const start = Date.now();
    for (let i = 0; i < 100; i++) {
      runResilienceSimulation({ ...baseInput, workLossDays: i % 16 });
    }
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(100);
  });

  it('computes Financial Health Score (0-100) driven by expenses, bills, and sliders', () => {
    const lean = runResilienceSimulation({
      ...baseInput,
      avgDailyExpensePaise: 20_000, // low expenses (22% of income)
      workLossDays: 0,
      expenseReductionPct: 0,
    });
    const heavy = runResilienceSimulation({
      ...baseInput,
      avgDailyExpensePaise: 75_000, // high expenses (83% of income)
      workLossDays: 0,
      expenseReductionPct: 0,
    });

    expect(lean.healthScore).toBeGreaterThan(heavy.healthScore);
    expect(lean.healthScore).toBeLessThanOrEqual(100);
    expect(heavy.healthScore).toBeGreaterThanOrEqual(0);
    expect(heavy.expenseToIncomePct).toBeGreaterThan(lean.expenseToIncomePct);

    // Trimming expenses by 25% + micro-savings improves the projected score
    const improved = runResilienceSimulation({
      ...baseInput,
      avgDailyExpensePaise: 65_000,
      workLossDays: 0,
      dailyMicroSavingsPaise: 10_000,
      expenseReductionPct: 25,
    });
    expect(improved.projectedHealthScore).toBeGreaterThan(improved.healthScore);
    expect(improved.adjustedExpenseToIncomePct).toBeLessThan(improved.expenseToIncomePct);
  });
});
