import NetInfo from '@react-native-community/netinfo';
import type { ForecastResult } from '../core';
import { dbRepo, generateUuid } from '../db/repositories';
import { apiClient } from './api';

let syncInFlight = false;

type ForecastListener = (forecast: ForecastResult) => void;
let forecastListener: ForecastListener | null = null;

/** Lets the store receive the server-side ML (GBDT) income forecast after each sync. */
export function setForecastListener(listener: ForecastListener | null): void {
  forecastListener = listener;
}

export async function refreshBackendForecast(): Promise<void> {
  if (process.env.EXPO_PUBLIC_USE_MOCKS !== 'false' || !forecastListener) return;
  try {
    const forecast = await apiClient.fetchForecast(7);
    forecastListener(forecast);
  } catch {
    // On-device forecaster remains the fallback.
  }
}

/**
 * Idempotent offline-first sync queue runner.
 * Skips network calls when EXPO_PUBLIC_USE_MOCKS=true or device is offline.
 */
export async function runSyncQueue(): Promise<{ synced: boolean; count: number }> {
  if (syncInFlight) return { synced: false, count: 0 };
  const useMocks = process.env.EXPO_PUBLIC_USE_MOCKS !== 'false';
  if (useMocks) {
    return { synced: true, count: 0 };
  }

  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    return { synced: false, count: 0 };
  }

  syncInFlight = true;
  try {
    const [unsyncedTx, unsyncedBills, wallets] = await Promise.all([
      dbRepo.listUnsyncedTransactions(),
      dbRepo.listUnsyncedBills(),
      dbRepo.getWallets(),
    ]);

    if (unsyncedTx.length === 0 && unsyncedBills.length === 0) {
      void refreshBackendForecast();
      return { synced: true, count: 0 };
    }

    const res = await apiClient.pushSync({
      idempotency_key: generateUuid(),
      transactions: unsyncedTx.map((t) => ({
        id: t.id,
        type: t.type,
        amount_paise: t.amountPaise,
        category: t.category,
        payment_mode: t.paymentMode,
        note: t.note,
        source: t.source,
        occurred_at: t.occurredAt,
        updated_at: t.updatedAt,
        deleted_at: t.deletedAt,
      })),
      bills: unsyncedBills.map((b) => ({
        id: b.id,
        title: b.title,
        amount_paise: b.amountPaise,
        due_date: b.dueDate,
        recurrence: b.recurrence,
        reserved_paise: b.reservedPaise,
        status: b.status,
        updated_at: b.updatedAt,
        deleted_at: b.deletedAt,
      })),
      wallets: {
        cash_paise: wallets.cashPaise,
        digital_paise: wallets.digitalPaise,
        updated_at: new Date().toISOString(),
      },
    });

    await dbRepo.markTransactionsSynced(res.accepted_transaction_ids);
    await dbRepo.markBillsSynced(res.accepted_bill_ids);
    await dbRepo.updateSettings({ lastSyncedAt: res.server_time });
    void refreshBackendForecast();

    return {
      synced: true,
      count: res.accepted_transaction_ids.length + res.accepted_bill_ids.length,
    };
  } catch {
    return { synced: false, count: 0 };
  } finally {
    syncInFlight = false;
  }
}

export function subscribeAutoSync(onSynced?: () => void): () => void {
  return NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      void runSyncQueue().then((res) => {
        if (res.synced && res.count > 0) onSynced?.();
      });
    }
  });
}
