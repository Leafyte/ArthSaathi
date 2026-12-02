import { desc, eq, isNull } from 'drizzle-orm';
import * as Crypto from 'expo-crypto';
import { getDb } from './client';
import {
  BillRow,
  bills,
  EarningGoalRow,
  earningGoals,
  SettingsRow,
  settings,
  TransactionRow,
  transactions,
  UserRow,
  users,
  wallets,
} from './schema';
import {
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
    const db = getDb();
    const rows = await db.select().from(settings).where(eq(settings.id, 1));
    if (rows[0]) return rows[0];
    const fallback: SettingsRow = {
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
    await db.insert(settings).values(fallback);
    return fallback;
  },

  async updateSettings(patch: Partial<Omit<SettingsRow, 'id'>>): Promise<SettingsRow> {
    const db = getDb();
    await db.update(settings).set(patch).where(eq(settings.id, 1));
    return this.getSettings();
  },

  async getUser(): Promise<UserRow | null> {
    const db = getDb();
    const rows = await db.select().from(users).limit(1);
    return rows[0] ?? null;
  },

  async upsertUser(data: {
    id?: string;
    phone: string;
    name?: string;
    occupation: OccupationType | string;
    payoutFrequency: PayoutFrequency;
    language: LanguageCode;
  }): Promise<UserRow> {
    const db = getDb();
    const now = new Date().toISOString();
    const existing = await this.getUser();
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
    await db
      .insert(users)
      .values(row)
      .onConflictDoUpdate({
        target: users.id,
        set: {
          phone: row.phone,
          name: row.name,
          occupation: row.occupation,
          payoutFrequency: row.payoutFrequency,
          language: row.language,
          updatedAt: now,
        },
      });
    return row;
  },

  async getWallets(): Promise<WalletBalances> {
    const db = getDb();
    const rows = await db.select().from(wallets);
    let cashPaise = 0;
    let digitalPaise = 0;
    for (const r of rows) {
      if (r.id === 'cash') cashPaise = r.balancePaise;
      if (r.id === 'digital') digitalPaise = r.balancePaise;
    }
    return { cashPaise, digitalPaise };
  },

  async setWallets(balances: WalletBalances): Promise<WalletBalances> {
    const db = getDb();
    const now = new Date().toISOString();
    await db
      .update(wallets)
      .set({ balancePaise: Math.trunc(balances.cashPaise), updatedAt: now })
      .where(eq(wallets.id, 'cash'));
    await db
      .update(wallets)
      .set({ balancePaise: Math.trunc(balances.digitalPaise), updatedAt: now })
      .where(eq(wallets.id, 'digital'));
    return this.getWallets();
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
    const db = getDb();
    return db
      .select()
      .from(transactions)
      .where(isNull(transactions.deletedAt))
      .orderBy(desc(transactions.occurredAt));
  },

  async listUnsyncedTransactions(): Promise<TransactionRow[]> {
    const db = getDb();
    return db.select().from(transactions).where(eq(transactions.synced, 0));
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
    const db = getDb();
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
    await db.insert(transactions).values(row);

    if (!input.skipWalletUpdate) {
      const delta = row.type === 'income' ? row.amountPaise : -row.amountPaise;
      await this.adjustWallet(input.paymentMode, delta);
    }
    return row;
  },

  async softDeleteTransaction(id: string): Promise<void> {
    const db = getDb();
    const existing = await db.select().from(transactions).where(eq(transactions.id, id));
    const tx = existing[0];
    if (!tx || tx.deletedAt) return;

    const now = new Date().toISOString();
    await db
      .update(transactions)
      .set({ deletedAt: now, updatedAt: now, synced: 0 })
      .where(eq(transactions.id, id));

    // Reverse wallet impact (clamped to >= 0)
    const reverseDelta = tx.type === 'income' ? -tx.amountPaise : tx.amountPaise;
    const current = await this.getWallets();
    const next: WalletBalances =
      tx.paymentMode === 'cash'
        ? { ...current, cashPaise: Math.max(0, current.cashPaise + Math.trunc(reverseDelta)) }
        : { ...current, digitalPaise: Math.max(0, current.digitalPaise + Math.trunc(reverseDelta)) };
    await this.setWallets(next);
  },

  async markTransactionsSynced(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = getDb();
    for (const id of ids) {
      await db.update(transactions).set({ synced: 1 }).where(eq(transactions.id, id));
    }
  },

  async listBills(): Promise<BillRow[]> {
    const db = getDb();
    return db
      .select()
      .from(bills)
      .where(isNull(bills.deletedAt))
      .orderBy(bills.dueDate);
  },

  async listUnsyncedBills(): Promise<BillRow[]> {
    const db = getDb();
    return db.select().from(bills).where(eq(bills.synced, 0));
  },

  async createBill(input: {
    id?: string;
    title: string;
    amountPaise: number;
    dueDate: string;
    recurrence: BillRecurrence;
    reservedPaise?: number;
  }): Promise<BillRow> {
    const db = getDb();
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
    await db.insert(bills).values(row);
    return row;
  },

  async lockBillReserve(id: string, addPaise: number): Promise<BillRow | null> {
    const db = getDb();
    const existing = await db.select().from(bills).where(eq(bills.id, id));
    const bill = existing[0];
    if (!bill) return null;

    const nextReserved = Math.min(bill.amountPaise, bill.reservedPaise + Math.max(0, Math.trunc(addPaise)));
    const now = new Date().toISOString();
    await db
      .update(bills)
      .set({ reservedPaise: nextReserved, updatedAt: now, synced: 0 })
      .where(eq(bills.id, id));

    const updated = await db.select().from(bills).where(eq(bills.id, id));
    return updated[0] ?? null;
  },

  async markBillPaid(id: string, paymentMode: PaymentMode = 'upi'): Promise<void> {
    const db = getDb();
    const existing = await db.select().from(bills).where(eq(bills.id, id));
    const bill = existing[0];
    if (!bill || bill.status === 'paid') return;

    const now = new Date().toISOString();
    await db
      .update(bills)
      .set({ status: 'paid', reservedPaise: bill.amountPaise, updatedAt: now, synced: 0 })
      .where(eq(bills.id, id));

    // Also record the bill payment as a ledger expense and deduct from wallet
    await this.createTransaction({
      type: 'expense',
      amountPaise: bill.amountPaise,
      category: /rent/i.test(bill.title) ? 'rent' : /emi/i.test(bill.title) ? 'emi' : 'utilities',
      paymentMode,
      note: bill.title,
      source: 'manual',
      occurredAt: now,
    });
  },

  async softDeleteBill(id: string): Promise<void> {
    const db = getDb();
    const now = new Date().toISOString();
    await db
      .update(bills)
      .set({ deletedAt: now, updatedAt: now, synced: 0 })
      .where(eq(bills.id, id));
  },

  async markBillsSynced(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = getDb();
    for (const id of ids) {
      await db.update(bills).set({ synced: 1 }).where(eq(bills.id, id));
    }
  },

  async listEarningGoals(): Promise<EarningGoalRow[]> {
    const db = getDb();
    return db
      .select()
      .from(earningGoals)
      .where(isNull(earningGoals.deletedAt))
      .orderBy(earningGoals.targetDate, earningGoals.targetTime);
  },

  async createEarningGoal(input: {
    id?: string;
    title: string;
    targetPaise: number;
    earnedPaise?: number;
    targetDate: string;
    targetTime: string;
  }): Promise<EarningGoalRow> {
    const db = getDb();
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
    await db.insert(earningGoals).values(row);
    return row;
  },

  async addEarningGoalProgress(id: string, addPaise: number): Promise<EarningGoalRow | null> {
    const db = getDb();
    const existing = await db.select().from(earningGoals).where(eq(earningGoals.id, id));
    const goal = existing[0];
    if (!goal) return null;

    const nextEarned = Math.min(
      goal.targetPaise,
      goal.earnedPaise + Math.max(0, Math.trunc(addPaise)),
    );
    const nextStatus = nextEarned >= goal.targetPaise ? 'completed' : 'active';
    const now = new Date().toISOString();
    await db
      .update(earningGoals)
      .set({ earnedPaise: nextEarned, status: nextStatus, updatedAt: now, synced: 0 })
      .where(eq(earningGoals.id, id));

    const updated = await db.select().from(earningGoals).where(eq(earningGoals.id, id));
    return updated[0] ?? null;
  },

  async markEarningGoalCompleted(id: string): Promise<void> {
    const db = getDb();
    const existing = await db.select().from(earningGoals).where(eq(earningGoals.id, id));
    const goal = existing[0];
    if (!goal) return;
    const now = new Date().toISOString();
    await db
      .update(earningGoals)
      .set({ earnedPaise: goal.targetPaise, status: 'completed', updatedAt: now, synced: 0 })
      .where(eq(earningGoals.id, id));
  },

  async softDeleteEarningGoal(id: string): Promise<void> {
    const db = getDb();
    const now = new Date().toISOString();
    await db
      .update(earningGoals)
      .set({ deletedAt: now, updatedAt: now, synced: 0 })
      .where(eq(earningGoals.id, id));
  },
};
