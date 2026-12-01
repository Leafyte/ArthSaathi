import type { CoreBill, CoreEarningGoal } from '../core';

export async function requestNotificationPermission(): Promise<boolean> {
  return false;
}

export async function hasNotificationPermission(): Promise<boolean> {
  return false;
}

export async function scheduleArthSaathiReminders(
  _bills: CoreBill[],
  _earningGoals: CoreEarningGoal[],
  _lang: 'en' | 'kn',
  _options?: { requestPermission?: boolean },
): Promise<{ granted: boolean; scheduledCount: number; error?: string }> {
  return { granted: false, scheduledCount: 0 };
}

export async function sendTestNotification(
  _lang: 'en' | 'kn',
): Promise<{ ok: boolean; error?: string }> {
  return { ok: false, error: 'Local notifications are supported on Android & iOS devices.' };
}

export async function notifySafeToSpendBreach(
  _deficitPaise: number,
  _lang: 'en' | 'kn',
): Promise<void> {}

export async function notifyTransactionLogged(_params: {
  type: 'income' | 'expense';
  amountPaise: number;
  safeToSpendPaise: number;
  billDeficitPaise: number;
  lang: 'en' | 'kn';
}): Promise<void> {}

export async function notifyEarningGoalSet(_params: {
  title: string;
  targetPaise: number;
  targetDate: string;
  targetTime: string;
  lang: 'en' | 'kn';
}): Promise<void> {}

export async function notifyEarningGoalAchieved(_params: {
  title: string;
  targetPaise: number;
  lang: 'en' | 'kn';
}): Promise<void> {}

export async function notifyBillSet(_params: {
  title: string;
  amountPaise: number;
  dueDate: string;
  lang: 'en' | 'kn';
}): Promise<void> {}
