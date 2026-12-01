export type LanguageCode = 'en' | 'kn';

export type OccupationType =
  | 'delivery_rider'
  | 'auto_driver'
  | 'street_vendor'
  | 'daily_wage'
  | 'other';

export type PayoutFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type TransactionType = 'income' | 'expense';

export type PaymentMode = 'cash' | 'upi';

export type TransactionSource = 'manual' | 'voice' | 'sms';

export type CategoryId =
  | 'delivery_payout'
  | 'daily_earning'
  | 'tips'
  | 'other_income'
  | 'fuel'
  | 'food'
  | 'stock'
  | 'rent'
  | 'emi'
  | 'utilities'
  | 'medical'
  | 'maintenance'
  | 'family'
  | 'other_expense';

export type BillRecurrence = 'none' | 'weekly' | 'monthly';

export type BillStatus = 'unpaid' | 'paid';

export type EarningGoalStatus = 'active' | 'completed';

export interface CoreEarningGoal {
  id: string;
  title: string;
  targetPaise: number;
  earnedPaise: number;
  targetDate: string; // YYYY-MM-DD
  targetTime: string; // HH:MM (24-hour)
  status: EarningGoalStatus;
}

export interface WalletBalances {
  cashPaise: number;
  digitalPaise: number;
}

export interface CoreTransaction {
  id: string;
  type: TransactionType;
  amountPaise: number;
  category: CategoryId;
  paymentMode: PaymentMode;
  note?: string | null;
  source: TransactionSource;
  occurredAt: string; // ISO 8601 timestamp
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface CoreBill {
  id: string;
  title: string;
  amountPaise: number;
  dueDate: string; // YYYY-MM-DD
  recurrence: BillRecurrence;
  reservedPaise: number;
  status: BillStatus;
}

export type SafeToSpendStatus = 'green' | 'amber' | 'red';

export interface SafeToSpendInput {
  wallets: WalletBalances;
  bills: CoreBill[];
  emergencyGoalPaise: number;
  lookaheadDays: number;
  daysUntilNextPayout?: number | null;
  todayIso?: string; // YYYY-MM-DD (defaults to current UTC date)
}

export interface SafeToSpendResult {
  safeToSpendPaise: number;
  liquidBalancePaise: number;
  totalBillsInWindowPaise: number;
  ringFencedOutsideWindowPaise: number;
  totalCommittedBillsPaise: number;
  emergencyGoalPaise: number;
  horizonDays: number;
  status: SafeToSpendStatus;
  billDeficitPaise: number;
  dailyReserveNeededPaise: number;
  nextBillDue: {
    id: string;
    title: string;
    daysUntilDue: number;
    remainingPaise: number;
    dailySavePaise: number;
  } | null;
}

export interface SimulationInput {
  liquidBalancePaise: number;
  avgDailyExpensePaise: number;
  avgDailyIncomePaise: number;
  upcomingBills30dPaise: number;
  workLossDays: number; // 0-15
  dailyMicroSavingsPaise: number; // 1000-20000 (Rs 10-200)
  expenseReductionPct: number; // 0 or 5-30
  todayIso?: string;
}

export type HealthGrade = 'strong' | 'stable' | 'caution' | 'critical';

export interface HealthScoreBreakdown {
  expenseControlScore: number; // 0-35
  billCoverageScore: number; // 0-35
  bufferRunwayScore: number; // 0-30
}

export interface SimulationResult {
  currentRunwayDays: number;
  adjustedRunwayDays: number;
  zeroBalanceDateIso: string;
  projectedShortfallPaise: number;
  microSavings30dPaise: number;
  microSavings60dPaise: number;
  microSavings90dPaise: number;
  runwayExtension30dDays: number;
  runwayExtension60dDays: number;
  runwayExtension90dDays: number;
  expenseReductionMonthlyPaise: number;
  shortfallBridgedPaise: number;
  shortfallBridgedPct: number;
  recommendedDailySavePaise: number;
  healthScore: number; // 0-100 current
  projectedHealthScore: number; // 0-100 after slider changes
  healthGrade: HealthGrade;
  projectedHealthGrade: HealthGrade;
  expenseToIncomePct: number;
  adjustedExpenseToIncomePct: number;
  healthBreakdown: HealthScoreBreakdown;
  projectedHealthBreakdown: HealthScoreBreakdown;
}

export type ForecastConfidence = 'low' | 'medium' | 'high';

export interface DailyForecastPoint {
  dateIso: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  minPaise: number;
  expectedPaise: number;
  maxPaise: number;
}

export interface ForecastResult {
  status: 'ok' | 'insufficient_data';
  daysOfData: number;
  totalMinPaise: number;
  totalExpectedPaise: number;
  totalMaxPaise: number;
  confidence: ForecastConfidence;
  source: 'on_device_dow' | 'backend_ml';
  daily: DailyForecastPoint[];
}

export interface ParsedVoiceIntent {
  transcript: string;
  type: TransactionType;
  amountPaise: number | null;
  category: CategoryId;
  paymentMode: PaymentMode;
  confidence: number; // 0.0 to 1.0
  needsManualReview: boolean;
}

export interface ParsedSmsTransaction {
  type: TransactionType;
  amountPaise: number;
  category: CategoryId;
  paymentMode: PaymentMode;
  merchantOrSender: string;
  bankOrApp: string;
  confidence: number;
}
