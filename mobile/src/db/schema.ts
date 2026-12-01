import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  phone: text('phone').notNull(),
  name: text('name').notNull().default(''),
  occupation: text('occupation').notNull().default('delivery_rider'),
  payoutFrequency: text('payout_frequency').notNull().default('weekly'),
  language: text('language').notNull().default('en'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const wallets = sqliteTable('wallets', {
  id: text('id').primaryKey(), // 'cash' | 'digital'
  balancePaise: integer('balance_paise').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

export const transactions = sqliteTable('transactions', {
  id: text('id').primaryKey(),
  type: text('type').notNull(), // 'income' | 'expense'
  amountPaise: integer('amount_paise').notNull(),
  category: text('category').notNull(),
  paymentMode: text('payment_mode').notNull(), // 'cash' | 'upi'
  note: text('note'),
  source: text('source').notNull().default('manual'), // 'manual' | 'voice' | 'sms'
  occurredAt: text('occurred_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
  synced: integer('synced').notNull().default(0), // 0 = unsynced, 1 = synced
});

export const bills = sqliteTable('bills', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  dueDate: text('due_date').notNull(), // YYYY-MM-DD
  recurrence: text('recurrence').notNull().default('monthly'), // 'none' | 'weekly' | 'monthly'
  reservedPaise: integer('reserved_paise').notNull().default(0),
  status: text('status').notNull().default('unpaid'), // 'unpaid' | 'paid'
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
  synced: integer('synced').notNull().default(0),
});

export const earningGoals = sqliteTable('earning_goals', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  targetPaise: integer('target_paise').notNull(),
  earnedPaise: integer('earned_paise').notNull().default(0),
  targetDate: text('target_date').notNull(), // YYYY-MM-DD
  targetTime: text('target_time').notNull().default('20:00'), // HH:MM
  status: text('status').notNull().default('active'), // 'active' | 'completed'
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
  synced: integer('synced').notNull().default(0),
});

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(), // singleton row id = 1
  language: text('language').notNull().default('en'),
  emergencyGoalPaise: integer('emergency_goal_paise').notNull().default(200_000), // Rs 2,000
  lookaheadDays: integer('lookahead_days').notNull().default(14),
  appLock: integer('app_lock').notNull().default(0),
  onboardingDone: integer('onboarding_done').notNull().default(0),
  micConsent: integer('mic_consent').notNull().default(0),
  smsConsent: integer('sms_consent').notNull().default(0),
  lastSyncedAt: text('last_synced_at'),
});

export type UserRow = typeof users.$inferSelect;
export type WalletRow = typeof wallets.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type BillRow = typeof bills.$inferSelect;
export type EarningGoalRow = typeof earningGoals.$inferSelect;
export type SettingsRow = typeof settings.$inferSelect;
