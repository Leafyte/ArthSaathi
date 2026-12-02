import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { drizzle, ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

const DB_NAME = 'arthsaathi.db';
const DB_KEY_STORAGE = 'arthsaathi_sqlcipher_key_v1';

let sqliteDb: SQLite.SQLiteDatabase | null = null;
let drizzleDb: ExpoSQLiteDatabase<typeof schema> | null = null;
let initialized = false;

async function getOrCreateEncryptionKey(): Promise<string> {
  try {
    const existing = await SecureStore.getItemAsync(DB_KEY_STORAGE);
    if (existing) return existing;
    const randomBytes = await Crypto.getRandomBytesAsync(32);
    const hexKey = Array.from(randomBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    await SecureStore.setItemAsync(DB_KEY_STORAGE, hexKey, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
    return hexKey;
  } catch {
    // Fallback for test/web environments where SecureStore is unavailable
    return 'dev_fallback_key_not_for_prod';
  }
}

const MIGRATION_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    phone TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    occupation TEXT NOT NULL DEFAULT 'delivery_rider',
    payout_frequency TEXT NOT NULL DEFAULT 'weekly',
    language TEXT NOT NULL DEFAULT 'en',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wallets (
    id TEXT PRIMARY KEY NOT NULL,
    balance_paise INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    category TEXT NOT NULL,
    payment_mode TEXT NOT NULL,
    note TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    occurred_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    synced INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at ON transactions (occurred_at);
  CREATE INDEX IF NOT EXISTS idx_transactions_synced ON transactions (synced);

  CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    recurrence TEXT NOT NULL DEFAULT 'monthly',
    reserved_paise INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'unpaid',
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    synced INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_bills_due_date ON bills (due_date);

  CREATE TABLE IF NOT EXISTS earning_goals (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    target_paise INTEGER NOT NULL,
    earned_paise INTEGER NOT NULL DEFAULT 0,
    target_date TEXT NOT NULL,
    target_time TEXT NOT NULL DEFAULT '20:00',
    status TEXT NOT NULL DEFAULT 'active',
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    synced INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_earning_goals_target_date ON earning_goals (target_date);

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    emergency_goal_paise INTEGER NOT NULL DEFAULT 200000,
    lookahead_days INTEGER NOT NULL DEFAULT 14,
    app_lock INTEGER NOT NULL DEFAULT 0,
    onboarding_done INTEGER NOT NULL DEFAULT 0,
    mic_consent INTEGER NOT NULL DEFAULT 0,
    sms_consent INTEGER NOT NULL DEFAULT 0,
    last_synced_at TEXT
  );
`;

export async function initDatabase(): Promise<ExpoSQLiteDatabase<typeof schema>> {
  if (initialized && drizzleDb) return drizzleDb;

  const key = await getOrCreateEncryptionKey();
  sqliteDb = await SQLite.openDatabaseAsync(DB_NAME);

  // Enable SQLCipher encryption when compiled in native dev/preview/production builds.
  // In Expo Go (unencrypted SQLite), PRAGMA key is safely ignored.
  try {
    await sqliteDb.execAsync(`PRAGMA key = "x'${key}'";`);
  } catch {
    // Expected in Expo Go where SQLCipher is not linked
  }

  await sqliteDb.execAsync('PRAGMA journal_mode = WAL;');
  await sqliteDb.execAsync(MIGRATION_SQL);

  // Seed singleton rows if missing
  const now = new Date().toISOString();
  await sqliteDb.runAsync(
    `INSERT OR IGNORE INTO wallets (id, balance_paise, updated_at) VALUES ('cash', 0, ?)`,
    now,
  );
  await sqliteDb.runAsync(
    `INSERT OR IGNORE INTO wallets (id, balance_paise, updated_at) VALUES ('digital', 0, ?)`,
    now,
  );
  await sqliteDb.runAsync(
    `INSERT OR IGNORE INTO settings (id, language, emergency_goal_paise, lookahead_days, app_lock, onboarding_done, mic_consent, sms_consent) VALUES (1, 'en', 200000, 14, 0, 0, 0, 0)`,
  );

  drizzleDb = drizzle(sqliteDb, { schema });
  initialized = true;
  return drizzleDb;
}

export function getDb(): ExpoSQLiteDatabase<typeof schema> {
  if (!drizzleDb) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return drizzleDb;
}

export async function wipeDatabaseCompletely(): Promise<void> {
  if (!sqliteDb) {
    await initDatabase();
  }
  if (!sqliteDb) return;
  await sqliteDb.execAsync(`
    DELETE FROM transactions;
    DELETE FROM bills;
    DELETE FROM earning_goals;
    DELETE FROM users;
    UPDATE wallets SET balance_paise = 0, updated_at = '${new Date().toISOString()}';
    UPDATE settings SET
      language = 'en',
      emergency_goal_paise = 200000,
      lookahead_days = 14,
      app_lock = 0,
      onboarding_done = 0,
      mic_consent = 0,
      sms_consent = 0,
      last_synced_at = NULL
    WHERE id = 1;
  `);
}
