import type { BillRow, EarningGoalRow, SettingsRow, TransactionRow, UserRow } from './schema';

const STORAGE_KEY = 'arthsaathi_web_db_v1';

export interface WebDbState {
  user: UserRow | null;
  wallets: { cashPaise: number; digitalPaise: number };
  transactions: TransactionRow[];
  bills: BillRow[];
  earningGoals: EarningGoalRow[];
  settings: SettingsRow;
}

const DEFAULT_WEB_STATE = (): WebDbState => ({
  user: null,
  wallets: { cashPaise: 0, digitalPaise: 0 },
  transactions: [],
  bills: [],
  earningGoals: [],
  settings: {
    id: 1,
    language: 'en',
    emergencyGoalPaise: 200_000,
    lookaheadDays: 14,
    appLock: 0,
    onboardingDone: 0,
    micConsent: 0,
    smsConsent: 0,
    lastSyncedAt: null,
  },
});

let memoryState: WebDbState = DEFAULT_WEB_STATE();

export function readWebState(): WebDbState {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WebDbState>;
        memoryState = {
          ...DEFAULT_WEB_STATE(),
          ...parsed,
          settings: {
            ...DEFAULT_WEB_STATE().settings,
            ...(parsed.settings ?? {}),
          },
          wallets: {
            ...DEFAULT_WEB_STATE().wallets,
            ...(parsed.wallets ?? {}),
          },
        };
      }
    }
  } catch {
    // Fallback to in-memory state if localStorage is restricted
  }
  return memoryState;
}

export function writeWebState(next: WebDbState): void {
  memoryState = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function initDatabase(): Promise<WebDbState> {
  return readWebState();
}

export function getDb(): WebDbState {
  return readWebState();
}

export async function wipeDatabaseCompletely(): Promise<void> {
  const fresh = DEFAULT_WEB_STATE();
  memoryState = fresh;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  writeWebState(fresh);
}
