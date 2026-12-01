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
): Promise<{ granted: boolean; scheduledCount: number }> {
  return { granted: false, scheduledCount: 0 };
}

export async function sendTestNotification(_lang: 'en' | 'kn'): Promise<boolean> {
  return false;
}

export async function notifySafeToSpendBreach(
  _deficitPaise: number,
  _lang: 'en' | 'kn',
): Promise<void> {
  // Local scheduled notifications are native Android/iOS only
}
