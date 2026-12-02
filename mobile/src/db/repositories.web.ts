import * as Crypto from 'expo-crypto';
import { readWebState, writeWebState } from './client.web';
import type { BillRow, EarningGoalRow, SettingsRow, TransactionRow, UserRow } from './schema';
import type {
  BillRecurrence,
  CategoryId,
  LanguageCode,
  OccupationType,
  PaymentMode,
  PayoutFrequency,
  TransactionSource,
  TransactionType,
  WalletBalances,
} from '../core/types';

export function generateUuid(): string {
  return Crypto.randomUUID();
}

export const dbRepo = {
  async getSettings(): Promise<SettingsRow> {
    return readWebState().settings;
  },

  async updateSettings(patch: Partial<Omit<SettingsRow, 'id'>>): Promise<SettingsRow> {
    const state = readWebState();
    const updated: SettingsRow = { ...state.settings, ...patch };
    writeWebState({ ...state, settings: updated });
    return updated;
  },

  async getUser(): Promise<UserRow | null> {
    return readWebState().user;
  },

  async upsertUser(data: {
    id?: string;
    phone: string;
    name?: string;
    occupation: OccupationType | string;
    payoutFrequency: PayoutFrequency;
    language: LanguageCode;
  }): Promise<UserRow> {
    const state = readWebState();
    const now = new Date().toISOString();
    const existing = state.user;
    const row: UserRow = {
      id: existing?.id ?? data.id ?? generateUuid(),
      phone: data.phone,
      name: data.name ?? existing?.name ?? '',
      occupation: data.occupation,
      payoutFrequency: data.payoutFrequency,
      language: data.language,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    writeWebState({ ...state, user: row });
    return row;
  },

  async getWallets(): Promise<WalletBalances> {
    return { ...readWebState().wallets };
  },

  async setWallets(balances: WalletBalances): Promise<WalletBalances> {
    const state = readWebState();
    const next: WalletBalances = {
      cashPaise: Math.trunc(balances.cashPaise),
      digitalPaise: Math.trunc(balances.digitalPaise),
    };
    writeWebState({ ...state, wallets: next });
    return next;
  },

  async adjustWallet(paymentMode: PaymentMode, deltaPaise: number): Promise<WalletBalances> {
    const current = await this.getWallets();
    const next: WalletBalances =
      paymentMode === 'cash'
        ? { ...current, cashPaise: current.cashPaise + Math.trunc(deltaPaise) }
        : { ...current, digitalPaise: current.digitalPaise + Math.trunc(deltaPaise) };
    return this.setWallets(next);
  },

  async listTransactions(): Promise<TransactionRow[]> {
    return readWebState()
      .transactions.filter((t) => t.deletedAt === null)
      .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1));
  },

  async listUnsyncedTransactions(): Promise<TransactionRow[]> {
    return readWebState().transactions.filter((t) => t.synced === 0);
  },

  async createTransaction(input: {
    id?: string;
    type: TransactionType;
    amountPaise: number;
    category: CategoryId;
    paymentMode: PaymentMode;
    note?: string | null;
    source: TransactionSource;
    occurredAt?: string;
    skipWalletUpdate?: boolean;
  }): Promise<TransactionRow> {
    const state = readWebState();
    const now = new Date().toISOString();
    const row: TransactionRow = {
      id: input.id ?? generateUuid(),
      type: input.type,
      amountPaise: Math.max(0, Math.trunc(input.amountPaise)),
      category: input.category,
      paymentMode: input.paymentMode,
      note: input.note ?? null,
      source: input.source,
      occurredAt: input.occurredAt ?? now,
      updatedAt: now,
      deletedAt: null,
      synced: 0,
    };
    writeWebState({ ...state, transactions: [row, ...state.transactions] });
    if (!input.skipWalletUpdate) {
      const delta = row.type === 'income' ? row.amountPaise : -row.amountPaise;
      await this.adjustWallet(input.paymentMode, delta);
    }
    return row;
  },

  async softDeleteTransaction(id: string): Promise<void> {
    const state = readWebState();
    const target = state.transactions.find((t) => t.id === id);
    if (!target || target.deletedAt) return;
    const now = new Date().toISOString();
    const nextTxs = state.transactions.map((t) =>
      t.id === id ? { ...t, deletedAt: now, updatedAt: now, synced: 0 } : t,
    );
    writeWebState({ ...state, transactions: nextTxs });
    const reverseDelta = target.type === 'income' ? -target.amountPaise : target.amountPaise;
    const current = await this.getWallets();
    const next: WalletBalances =
      target.paymentMode === 'cash'
        ? { ...current, cashPaise: Math.max(0, current.cashPaise + Math.trunc(reverseDelta)) }
        : { ...current, digitalPaise: Math.max(0, current.digitalPaise + Math.trunc(reverseDelta)) };
    await this.setWallets(next);
  },

  async markTransactionsSynced(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const state = readWebState();
    const nextTxs = state.transactions.map((t) => (idSet.has(t.id) ? { ...t, synced: 1 } : t));
    writeWebState({ ...state, transactions: nextTxs });
  },

  async listBills(): Promise<BillRow[]> {
    return readWebState()
      .bills.filter((b) => b.deletedAt === null)
      .sort((a, b) => (a.dueDate > b.dueDate ? 1 : -1));
  },

  async listUnsyncedBills(): Promise<BillRow[]> {
    return readWebState().bills.filter((b) => b.synced === 0);
  },

  async createBill(input: {
    id?: string;
    title: string;
    amountPaise: number;
    dueDate: string;
    recurrence: BillRecurrence;
    reservedPaise?: number;
  }): Promise<BillRow> {
    const state = readWebState();
    const now = new Date().toISOString();
    const row: BillRow = {
      id: input.id ?? generateUuid(),
      title: input.title.trim(),
      amountPaise: Math.max(0, Math.trunc(input.amountPaise)),
      dueDate: input.dueDate,
      recurrence: input.recurrence,
      reservedPaise: Math.max(0, Math.trunc(input.reservedPaise ?? 0)),
      status: 'unpaid',
      updatedAt: now,
      deletedAt: null,
      synced: 0,
    };
    writeWebState({ ...state, bills: [...state.bills, row] });
    return row;
  },

  async lockBillReserve(id: string, addPaise: number): Promise<BillRow | null> {
    const state = readWebState();
    const target = state.bills.find((b) => b.id === id);
    if (!target) return null;
    const nextReserved = Math.min(
      target.amountPaise,
      target.reservedPaise + Math.max(0, Math.trunc(addPaise)),
    );
    const now = new Date().toISOString();
    const updated: BillRow = { ...target, reservedPaise: nextReserved, updatedAt: now, synced: 0 };
    writeWebState({
      ...state,
      bills: state.bills.map((b) => (b.id === id ? updated : b)),
    });
    return updated;
  },

  async markBillPaid(id: string, paymentMode: PaymentMode = 'upi'): Promise<void> {
    const state = readWebState();
    const target = state.bills.find((b) => b.id === id);
    if (!target || target.status === 'paid') return;
    const now = new Date().toISOString();
    const updated: BillRow = {
      ...target,
      status: 'paid',
      reservedPaise: target.amountPaise,
      updatedAt: now,
      synced: 0,
    };
    writeWebState({
      ...state,
      bills: state.bills.map((b) => (b.id === id ? updated : b)),
    });
    await this.createTransaction({
      type: 'expense',
      amountPaise: target.amountPaise,
      category: /rent/i.test(target.title)
        ? 'rent'
        : /emi/i.test(target.title)
          ? 'emi'
          : 'utilities',
      paymentMode,
      note: target.title,
      source: 'manual',
      occurredAt: now,
    });
  },

  async softDeleteBill(id: string): Promise<void> {
    const state = readWebState();
    const now = new Date().toISOString();
    writeWebState({
      ...state,
      bills: state.bills.map((b) =>
        b.id === id ? { ...b, deletedAt: now, updatedAt: now, synced: 0 } : b,
      ),
    });
  },

  async markBillsSynced(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const state = readWebState();
    writeWebState({
      ...state,
      bills: state.bills.map((b) => (idSet.has(b.id) ? { ...b, synced: 1 } : b)),
    });
  },

  async listEarningGoals(): Promise<EarningGoalRow[]> {
    return (readWebState().earningGoals ?? [])
      .filter((g) => g.deletedAt === null)
      .sort((a, b) =>
        `${a.targetDate} ${a.targetTime}` > `${b.targetDate} ${b.targetTime}` ? 1 : -1,
      );
  },

  async createEarningGoal(input: {
    id?: string;
    title: string;
    targetPaise: number;
    earnedPaise?: number;
    targetDate: string;
    targetTime: string;
  }): Promise<EarningGoalRow> {
    const state = readWebState();
    const now = new Date().toISOString();
    const target = Math.max(0, Math.trunc(input.targetPaise));
    const earned = Math.max(0, Math.min(target, Math.trunc(input.earnedPaise ?? 0)));
    const row: EarningGoalRow = {
      id: input.id ?? generateUuid(),
      title: input.title.trim(),
      targetPaise: target,
      earnedPaise: earned,
      targetDate: input.targetDate,
      targetTime: input.targetTime,
      status: earned >= target && target > 0 ? 'completed' : 'active',
      updatedAt: now,
      deletedAt: null,
      synced: 0,
    };
    writeWebState({ ...state, earningGoals: [...(state.earningGoals ?? []), row] });
    return row;
  },

  async addEarningGoalProgress(id: string, addPaise: number): Promise<EarningGoalRow | null> {
    const state = readWebState();
    const list = state.earningGoals ?? [];
    const target = list.find((g) => g.id === id);
    if (!target) return null;
    const nextEarned = Math.min(
      target.targetPaise,
      target.earnedPaise + Math.max(0, Math.trunc(addPaise)),
    );
    const now = new Date().toISOString();
    const updated: EarningGoalRow = {
      ...target,
      earnedPaise: nextEarned,
      status: nextEarned >= target.targetPaise ? 'completed' : 'active',
      updatedAt: now,
      synced: 0,
    };
    writeWebState({
      ...state,
      earningGoals: list.map((g) => (g.id === id ? updated : g)),
    });
    return updated;
  },

  async markEarningGoalCompleted(id: string): Promise<void> {
    const state = readWebState();
    const list = state.earningGoals ?? [];
    const now = new Date().toISOString();
    writeWebState({
      ...state,
      earningGoals: list.map((g) =>
        g.id === id
          ? { ...g, earnedPaise: g.targetPaise, status: 'completed', updatedAt: now, synced: 0 }
          : g,
      ),
    });
  },

  async softDeleteEarningGoal(id: string): Promise<void> {
    const state = readWebState();
    const list = state.earningGoals ?? [];
    const now = new Date().toISOString();
    writeWebState({
      ...state,
      earningGoals: list.map((g) =>
        g.id === id ? { ...g, deletedAt: now, updatedAt: now, synced: 0 } : g,
      ),
    });
  },
};
