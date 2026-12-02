import { ForecastResult } from '../core';
import { getApiUrl, getStoredAuthToken } from './auth';

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs?: number,
): Promise<T> {
  const token = await getStoredAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(`${getApiUrl()}${path}`, {
      ...init,
      headers,
      signal: controller ? controller.signal : init.signal,
    });
    if (!resp.ok) {
      throw new Error(`API ${resp.status}: ${path}`);
    }
    if (resp.status === 204) return undefined as T;
    return (await resp.json()) as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const apiClient = {
  health() {
    return requestJson<{ status: string }>('/health');
  },

  pushSync(payload: {
    idempotency_key: string;
    transactions: {
      id: string;
      type: string;
      amount_paise: number;
      category: string;
      payment_mode: string;
      note: string | null;
      source: string;
      occurred_at: string;
      updated_at: string;
      deleted_at: string | null;
    }[];
    bills: {
      id: string;
      title: string;
      amount_paise: number;
      due_date: string;
      recurrence: string;
      reserved_paise: number;
      status: string;
      updated_at: string;
      deleted_at: string | null;
    }[];
    wallets: { cash_paise: number; digital_paise: number; updated_at: string };
  }) {
    return requestJson<{
      accepted_transaction_ids: string[];
      accepted_bill_ids: string[];
      server_time: string;
    }>('/sync/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async fetchForecast(days = 7): Promise<ForecastResult> {
    const data = await requestJson<{
      status: 'ok' | 'insufficient_data';
      days_of_data: number;
      total_min_paise: number;
      total_expected_paise: number;
      total_max_paise: number;
      confidence: 'low' | 'medium' | 'high';
      source: 'on_device_dow' | 'backend_ml';
      daily: {
        date_iso: string;
        day_of_week: number;
        min_paise: number;
        expected_paise: number;
        max_paise: number;
      }[];
    }>(`/forecast?days=${days}`);

    return {
      status: data.status,
      daysOfData: data.days_of_data,
      totalMinPaise: data.total_min_paise,
      totalExpectedPaise: data.total_expected_paise,
      totalMaxPaise: data.total_max_paise,
      confidence: data.confidence,
      source: data.source,
      daily: data.daily.map((d) => ({
        dateIso: d.date_iso,
        dayOfWeek: d.day_of_week,
        minPaise: d.min_paise,
        expectedPaise: d.expected_paise,
        maxPaise: d.max_paise,
      })),
    };
  },

  deleteAccount() {
    return requestJson<void>('/me', { method: 'DELETE' }, 6000);
  },
};
