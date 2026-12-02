import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { create } from 'zustand';
import {
  calculateSafeToSpend,
  CoreBill,
  CoreEarningGoal,
  CoreTransaction,
  forecastIncomeOnDevice,
  ForecastResult,
  SafeToSpendResult,
  BillRecurrence,
  CategoryId,
  EarningGoalStatus,
  LanguageCode,
  OccupationType,
  PaymentMode,
  PayoutFrequency,
  TransactionSource,
  TransactionType,
  WalletBalances,
} from '../core';
import { initDatabase, wipeDatabaseCompletely } from '../db/client';
import { dbRepo } from '../db/repositories';
import { BillRow, EarningGoalRow, SettingsRow, TransactionRow, UserRow } from '../db/schema';
import { DemoPersona, seedDemoPersona } from '../db/seedDemo';
import { setAppLanguage } from '../i18n';
import { clearAuthToken, getAuthProvider, getStoredAuthToken, saveAuthToken } from '../services/auth';
import { runSyncQueue, setForecastListener } from '../services/sync';
import {
  notifyBillSet,
  notifyEarningGoalAchieved,
  notifyEarningGoalSet,
  notifyTransactionLogged,
  scheduleArthSaathiReminders,
} from '../services/notifications';

function mapTx(row: TransactionRow): CoreTransaction {
  return {
    id: row.id,
    type: row.type as TransactionType,
    amountPaise: row.amountPaise,
    category: row.category as CategoryId,
    paymentMode: row.paymentMode as PaymentMode,
    note: row.note,
    source: row.source as TransactionSource,
    occurredAt: row.occurredAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  };
}

function mapBill(row: BillRow): CoreBill {
  return {
    id: row.id,
    title: row.title,
    amountPaise: row.amountPaise,
    dueDate: row.dueDate,
    recurrence: row.recurrence as BillRecurrence,
    reservedPaise: row.reservedPaise,
    status: row.status as 'unpaid' | 'paid',
  };
}

function mapEarningGoal(row: EarningGoalRow): CoreEarningGoal {
  return {
    id: row.id,
    title: row.title,
    targetPaise: row.targetPaise,
    earnedPaise: row.earnedPaise,
    targetDate: row.targetDate,
    targetTime: row.targetTime,
    status: row.status as EarningGoalStatus,
  };
}

interface FinanceState {
  ready: boolean;
  isAuthenticated: boolean;
  isTrialMode: boolean;
  user: UserRow | null;
  settings: SettingsRow;
  wallets: WalletBalances;
  transactions: CoreTransaction[];
  bills: CoreBill[];
  earningGoals: CoreEarningGoal[];
  unsyncedCount: number;
  isLocked: boolean;
  backendForecast: ForecastResult | null;

  hydrate: () => Promise<void>;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  toggleLanguage: () => Promise<void>;
  loginUser: (params: { name: string; phone: string; language: LanguageCode }) => Promise<{
    onboardingDone: boolean;
  }>;
  completeOnboarding: (params: {
    phone: string;
    name?: string;
    occupation: OccupationType | string;
    payoutFrequency: PayoutFrequency;
    language: LanguageCode;
    cashPaise: number;
    digitalPaise: number;
    firstBill?: { title: string; amountPaise: number; dueDate: string } | null;
  }) => Promise<void>;
  setWallets: (balances: WalletBalances) => Promise<void>;
  addTransaction: (input: {
    type: TransactionType;
    amountPaise: number;
    category: CategoryId;
    paymentMode: PaymentMode;
    note?: string | null;
    source: TransactionSource;
    occurredAt?: string;
  }) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  addBill: (input: {
    title: string;
    amountPaise: number;
    dueDate: string;
    recurrence: BillRecurrence;
    reservedPaise?: number;
  }) => Promise<void>;
  lockBillReserve: (id: string, addPaise: number) => Promise<void>;
  markBillPaid: (id: string, paymentMode?: PaymentMode) => Promise<void>;
  deleteBill: (id: string) => Promise<void>;
  addEarningGoal: (input: {
    title: string;
    targetPaise: number;
    earnedPaise?: number;
    targetDate: string;
    targetTime: string;
  }) => Promise<void>;
  addEarningGoalProgress: (id: string, addPaise: number) => Promise<void>;
  markEarningGoalCompleted: (id: string) => Promise<void>;
  deleteEarningGoal: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<Omit<SettingsRow, 'id'>>) => Promise<void>;
  setUnlocked: () => void;
  setLocked: () => void;
  setBackendForecast: (forecast: ForecastResult | null) => void;
  loadDemoData: (persona: DemoPersona) => Promise<void>;
  startTrialMode: (lang: LanguageCode) => Promise<void>;
  logout: () => Promise<void>;
  deleteAllData: () => Promise<void>;
}

const DEFAULT_SETTINGS: SettingsRow = {
  id: 1,
  language: 'en',
  emergencyGoalPaise: 200_000,
  lookaheadDays: 14,
  appLock: 0,
  onboardingDone: 0,
  micConsent: 0,
  smsConsent: 0,
  lastSyncedAt: null,
};

async function reloadSnapshot() {
  const [user, settingsRow, wallets, txRows, billRows, goalRows, unsyncedTx, unsyncedBills] =
    await Promise.all([
      dbRepo.getUser(),
      dbRepo.getSettings(),
      dbRepo.getWallets(),
      dbRepo.listTransactions(),
      dbRepo.listBills(),
      dbRepo.listEarningGoals(),
      dbRepo.listUnsyncedTransactions(),
      dbRepo.listUnsyncedBills(),
    ]);

  return {
    user,
    settings: settingsRow,
    wallets,
    transactions: txRows.map(mapTx),
    bills: billRows.map(mapBill),
    earningGoals: goalRows.map(mapEarningGoal),
    unsyncedCount: unsyncedTx.length + unsyncedBills.length,
  };
}

export const useFinanceStore = create<FinanceState>((set, get) => ({
  ready: false,
  isAuthenticated: false,
  isTrialMode: false,
  user: null,
  settings: DEFAULT_SETTINGS,
  wallets: { cashPaise: 0, digitalPaise: 0 },
  transactions: [],
  bills: [],
  earningGoals: [],
  unsyncedCount: 0,
  isLocked: false,
  backendForecast: null,

  hydrate: async () => {
    await initDatabase();
    const [snap, token] = await Promise.all([reloadSnapshot(), getStoredAuthToken()]);
    const lang = (snap.settings.language === 'kn' ? 'kn' : 'en') as LanguageCode;
    await setAppLanguage(lang);
    const hasSession = Boolean(token && snap.user?.name?.trim());
    const isTrial = Boolean(token?.startsWith('trial_jwt_'));
    set({
      ...snap,
      ready: true,
      isAuthenticated: hasSession,
      isTrialMode: hasSession && isTrial,
      isLocked: hasSession && !isTrial && snap.settings.appLock === 1 && snap.settings.onboardingDone === 1,
    });
  },

  setLanguage: async (lang) => {
    await setAppLanguage(lang);
    const updated = await dbRepo.updateSettings({ language: lang });
    set({ settings: updated });
  },

  toggleLanguage: async () => {
    const current = get().settings.language === 'kn' ? 'kn' : 'en';
    const next: LanguageCode = current === 'kn' ? 'en' : 'kn';
    await get().setLanguage(next);
  },

  loginUser: async ({ name, phone, language }) => {
    const existing = await dbRepo.getUser();
    await dbRepo.upsertUser({
      phone,
      name: name.trim(),
      occupation: (existing?.occupation as OccupationType | undefined) ?? 'delivery_rider',
      payoutFrequency: (existing?.payoutFrequency as PayoutFrequency | undefined) ?? 'weekly',
      language,
    });
    const snap = await reloadSnapshot();
    set({ ...snap, isAuthenticated: true, isTrialMode: false, isLocked: false });
    return { onboardingDone: snap.settings.onboardingDone === 1 };
  },

  completeOnboarding: async (params) => {
    await dbRepo.upsertUser({
      phone: params.phone,
      name: params.name ?? '',
      occupation: params.occupation,
      payoutFrequency: params.payoutFrequency,
      language: params.language,
    });
    await dbRepo.setWallets({
      cashPaise: params.cashPaise,
      digitalPaise: params.digitalPaise,
    });
    if (params.firstBill && params.firstBill.title && params.firstBill.amountPaise > 0) {
      await dbRepo.createBill({
        title: params.firstBill.title,
        amountPaise: params.firstBill.amountPaise,
        dueDate: params.firstBill.dueDate,
        recurrence: 'monthly',
      });
    }
    await dbRepo.updateSettings({
      language: params.language,
      onboardingDone: 1,
    });
    await setAppLanguage(params.language);
    const snap = await reloadSnapshot();
    set({ ...snap, ready: true, isAuthenticated: true, isTrialMode: false });
    void runSyncQueue();
  },

  setWallets: async (balances) => {
    await dbRepo.setWallets({
      cashPaise: Math.max(0, Math.trunc(balances.cashPaise)),
      digitalPaise: Math.max(0, Math.trunc(balances.digitalPaise)),
    });
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
  },

  addTransaction: async (input) => {
    await dbRepo.createTransaction(input);
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
    const nextSafe = selectSafeToSpend(get());
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    void notifyTransactionLogged({
      type: input.type,
      amountPaise: input.amountPaise,
      safeToSpendPaise: nextSafe.safeToSpendPaise,
      billDeficitPaise: nextSafe.billDeficitPaise,
      lang,
    });
  },

  deleteTransaction: async (id) => {
    await dbRepo.softDeleteTransaction(id);
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
  },

  addBill: async (input) => {
    await dbRepo.createBill(input);
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    void notifyBillSet({
      title: input.title,
      amountPaise: input.amountPaise,
      dueDate: input.dueDate,
      lang,
    });
    void scheduleArthSaathiReminders(snap.bills, snap.earningGoals, lang, {
      requestPermission: false,
    });
  },

  lockBillReserve: async (id, addPaise) => {
    await dbRepo.lockBillReserve(id, addPaise);
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
  },

  markBillPaid: async (id, paymentMode = 'upi') => {
    await dbRepo.markBillPaid(id, paymentMode);
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    void scheduleArthSaathiReminders(snap.bills, snap.earningGoals, lang, {
      requestPermission: false,
    });
  },

  deleteBill: async (id) => {
    await dbRepo.softDeleteBill(id);
    const snap = await reloadSnapshot();
    set(snap);
    if (!get().isTrialMode) {
      void runSyncQueue();
    }
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    void scheduleArthSaathiReminders(snap.bills, snap.earningGoals, lang, {
      requestPermission: false,
    });
  },

  addEarningGoal: async (input) => {
    await dbRepo.createEarningGoal(input);
    const snap = await reloadSnapshot();
    set(snap);
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    void scheduleArthSaathiReminders(snap.bills, snap.earningGoals, lang, {
      requestPermission: true,
    }).then(() =>
      notifyEarningGoalSet({
        title: input.title,
        targetPaise: input.targetPaise,
        targetDate: input.targetDate,
        targetTime: input.targetTime,
        lang,
      }),
    );
  },

  addEarningGoalProgress: async (id, addPaise) => {
    const prev = get().earningGoals.find((g) => g.id === id);
    const updated = await dbRepo.addEarningGoalProgress(id, addPaise);
    const snap = await reloadSnapshot();
    set(snap);
    if (prev && prev.status !== 'completed' && updated?.status === 'completed') {
      const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
      void notifyEarningGoalAchieved({
        title: updated.title,
        targetPaise: updated.targetPaise,
        lang,
      });
    }
  },

  markEarningGoalCompleted: async (id) => {
    const prev = get().earningGoals.find((g) => g.id === id);
    await dbRepo.markEarningGoalCompleted(id);
    const snap = await reloadSnapshot();
    set(snap);
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    if (prev) {
      void notifyEarningGoalAchieved({
        title: prev.title,
        targetPaise: prev.targetPaise,
        lang,
      });
    }
    void scheduleArthSaathiReminders(snap.bills, snap.earningGoals, lang, {
      requestPermission: false,
    });
  },

  deleteEarningGoal: async (id) => {
    await dbRepo.softDeleteEarningGoal(id);
    const snap = await reloadSnapshot();
    set(snap);
    const lang: LanguageCode = snap.settings.language === 'kn' ? 'kn' : 'en';
    void scheduleArthSaathiReminders(snap.bills, snap.earningGoals, lang, {
      requestPermission: false,
    });
  },

  updateSettings: async (patch) => {
    const updated = await dbRepo.updateSettings(patch);
    if (patch.language) {
      await setAppLanguage(patch.language === 'kn' ? 'kn' : 'en');
    }
    set({ settings: updated });
  },

  setUnlocked: () => set({ isLocked: false }),
  setLocked: () => {
    if (get().settings.appLock === 1) {
      set({ isLocked: true });
    }
  },
  setBackendForecast: (forecast) => set({ backendForecast: forecast }),

  loadDemoData: async (persona) => {
    await seedDemoPersona(persona);
    // Keep a real backend session token if one exists (needed for cloud sync).
    const existingToken = await getStoredAuthToken();
    if (!existingToken || existingToken.startsWith('trial_jwt_')) {
      await saveAuthToken(`demo_jwt_${persona}_${Date.now()}`);
    }
    void runSyncQueue();
    const snap = await reloadSnapshot();
    const lang = (snap.settings.language === 'kn' ? 'kn' : 'en') as LanguageCode;
    await setAppLanguage(lang);
    set({ ...snap, ready: true, isAuthenticated: true, isTrialMode: false, isLocked: false });
  },

  startTrialMode: async (lang) => {
    const persona: DemoPersona = lang === 'kn' ? 'lakshmi' : 'ramesh';
    await seedDemoPersona(persona);
    await dbRepo.updateSettings({ language: lang, onboardingDone: 1 });
    await saveAuthToken(`trial_jwt_${persona}_${Date.now()}`);
    await setAppLanguage(lang);
    const snap = await reloadSnapshot();
    set({ ...snap, ready: true, isAuthenticated: true, isTrialMode: true, isLocked: false });
  },

  logout: async () => {
    await getAuthProvider().signOut();
    set({ isAuthenticated: false, isTrialMode: false, isLocked: false });
  },

  deleteAllData: async () => {
    await clearAuthToken();
    if (Platform.OS !== 'web') {
      try {
        await Notifications.cancelAllScheduledNotificationsAsync();
      } catch {
        // ignore if notifications unavailable
      }
    }
    await wipeDatabaseCompletely();
    const snap = await reloadSnapshot();
    await setAppLanguage('en');
    set({
      ...snap,
      ready: true,
      isAuthenticated: false,
      isTrialMode: false,
      isLocked: false,
      backendForecast: null,
    });
  },
}));

/**
 * Pure Zustand selectors for derived state (Safe-to-Spend & 7-day Forecast).
 */
export function selectSafeToSpend(state: FinanceState): SafeToSpendResult {
  return calculateSafeToSpend({
    wallets: state.wallets,
    bills: state.bills,
    emergencyGoalPaise: state.settings.emergencyGoalPaise,
    lookaheadDays: state.settings.lookaheadDays,
  });
}

export function selectForecast(state: FinanceState): ForecastResult {
  if (state.backendForecast && state.backendForecast.status === 'ok') {
    return state.backendForecast;
  }
  return forecastIncomeOnDevice(state.transactions, { horizonDays: 7 });
}

setForecastListener((forecast) => useFinanceStore.setState({ backendForecast: forecast }));
