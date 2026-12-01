import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationPriority } from 'expo-notifications';
import { CoreBill, CoreEarningGoal, formatINR } from '../core';

// v2 channel ID with MAX importance so Android shows heads-up dropdown banners
const CHANNEL_ID = 'arthsaathi_reminders_v2';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'ArthSaathi Alerts',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#0D5C63',
      enableVibrate: true,
      showBadge: true,
    });
  } catch {
    // Channel setup failure must never block permission check or delivery
  }
}

function isPermGranted(perm: Notifications.NotificationPermissionsStatus): boolean {
  return perm.granted === true || perm.status === 'granted';
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    await ensureAndroidChannel();
    const existing = await Notifications.getPermissionsAsync();
    if (isPermGranted(existing)) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return isPermGranted(requested);
  } catch {
    return false;
  }
}

export async function hasNotificationPermission(): Promise<boolean> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    return isPermGranted(existing);
  } catch {
    return false;
  }
}

function buildLocalDate(dateIso: string, hour: number, minute: number): Date | null {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}

function parseTimeHHMM(hhmm: string): { hour: number; minute: number } {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return { hour: 20, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number.parseInt(m[1], 10)));
  const minute = Math.max(0, Math.min(59, Number.parseInt(m[2], 10)));
  return { hour, minute };
}

/**
 * Schedules 100% free, offline local notifications on Android/iOS:
 * 1. Daily evening logging reminder (8:00 PM)
 * 2. Bill reminders: 3 days before due date (9:00 AM) + due day morning (9:00 AM)
 * 3. Earning Goal reminders: 1 hour before + exact target Date & Time
 */
export async function scheduleArthSaathiReminders(
  bills: CoreBill[],
  earningGoals: CoreEarningGoal[],
  lang: 'en' | 'kn',
  options: { requestPermission?: boolean } = { requestPermission: true },
): Promise<{ granted: boolean; scheduledCount: number; error?: string }> {
  const granted = options.requestPermission
    ? await requestNotificationPermission()
    : await hasNotificationPermission();
  if (!granted) return { granted: false, scheduledCount: 0 };

  try {
    await ensureAndroidChannel();
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      // ignore cancel errors
    }

    let scheduledCount = 0;
    const nowMs = Date.now();

    const safeSchedule = async (
      req: Notifications.NotificationRequestInput,
    ): Promise<boolean> => {
      try {
        await Notifications.scheduleNotificationAsync(req);
        scheduledCount += 1;
        return true;
      } catch {
        return false;
      }
    };

    // 1. Daily evening reminder at 20:00
    await safeSchedule({
      content: {
        title: lang === 'kn' ? 'ಅರ್ಥಸಾಥಿ — ಇಂದಿನ ಲೆಕ್ಕ' : 'ArthSaathi — Evening Log',
        body:
          lang === 'kn'
            ? 'ಇಂದಿನ ಸಂಪಾದನೆ ಮತ್ತು ಖರ್ಚನ್ನು 10 ಸೆಕೆಂಡ್‌ನಲ್ಲಿ ಧ್ವನಿ ಮೂಲಕ ದಾಖಲಿಸಿ.'
            : 'Take 10 seconds to voice-log today’s earnings and expenses.',
        sound: true,
        priority: AndroidNotificationPriority.MAX,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: 20,
        minute: 0,
        channelId: CHANNEL_ID,
      },
    });

    // 2. Upcoming Bill reminders (3 days before & due day at 9:00 AM)
    for (const bill of bills) {
      if (bill.status === 'paid') continue;
      const remaining = Math.max(0, bill.amountPaise - bill.reservedPaise);

      const dueMorning = buildLocalDate(bill.dueDate, 9, 0);
      if (dueMorning) {
        const threeDaysBefore = new Date(dueMorning.getTime() - 3 * 86_400_000);
        if (threeDaysBefore.getTime() > nowMs + 30_000) {
          await safeSchedule({
            content: {
              title:
                lang === 'kn'
                  ? `ಬಿಲ್ ಎಚ್ಚರಿಕೆ: ${bill.title}`
                  : `Bill Due in 3 Days: ${bill.title}`,
              body:
                lang === 'kn'
                  ? `${bill.title} (${formatINR(bill.amountPaise)}) 3 ದಿನಗಳಲ್ಲಿ ಕಟ್ಟಬೇಕು. ಬಾಕಿ: ${formatINR(remaining)}.`
                  : `${bill.title} (${formatINR(bill.amountPaise)}) is due in 3 days. Remaining to save: ${formatINR(remaining)}.`,
              sound: true,
              priority: AndroidNotificationPriority.MAX,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: threeDaysBefore,
              channelId: CHANNEL_ID,
            },
          });
        }

        if (dueMorning.getTime() > nowMs + 30_000) {
          await safeSchedule({
            content: {
              title:
                lang === 'kn'
                  ? `ಇಂದು ಬಿಲ್ ದಿನಾಂಕ: ${bill.title}`
                  : `Bill Due Today: ${bill.title}`,
              body:
                lang === 'kn'
                  ? `${bill.title} (${formatINR(bill.amountPaise)}) ಇಂದೇ ಪಾವತಿಸಬೇಕು.`
                  : `${bill.title} (${formatINR(bill.amountPaise)}) is due today.`,
              sound: true,
              priority: AndroidNotificationPriority.MAX,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: dueMorning,
              channelId: CHANNEL_ID,
            },
          });
        }
      }
    }

    // 3. Earning Goal reminders (1 hour before + exact target Date & Time)
    for (const goal of earningGoals) {
      if (goal.status === 'completed') continue;
      const { hour, minute } = parseTimeHHMM(goal.targetTime);
      const targetDt = buildLocalDate(goal.targetDate, hour, minute);
      if (!targetDt) continue;

      const remaining = Math.max(0, goal.targetPaise - goal.earnedPaise);
      const oneHourBefore = new Date(targetDt.getTime() - 3_600_000);

      if (oneHourBefore.getTime() > nowMs + 30_000) {
        await safeSchedule({
          content: {
            title:
              lang === 'kn'
                ? `ಗುರಿ ಜ್ಞಾಪನೆ (1 ಗಂಟೆ ಬಾಕಿ): ${goal.title}`
                : `Earning Goal (1 hr left): ${goal.title}`,
            body:
              lang === 'kn'
                ? `${formatINR(goal.targetPaise)} ಗುರಿಗೆ ಇನ್ನೂ ${formatINR(remaining)} ಬಾಕಿ ಇದೆ.`
                : `${formatINR(remaining)} left to reach your ${formatINR(goal.targetPaise)} target!`,
            sound: true,
            priority: AndroidNotificationPriority.MAX,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: oneHourBefore,
            channelId: CHANNEL_ID,
          },
        });
      }

      if (targetDt.getTime() > nowMs + 15_000) {
        await safeSchedule({
          content: {
            title:
              lang === 'kn'
                ? `ಸಂಪಾದನೆ ಗುರಿ ಸಮಯ: ${goal.title}`
                : `Earning Goal Deadline: ${goal.title}`,
            body:
              lang === 'kn'
                ? `ನಿಮ್ಮ ${formatINR(goal.targetPaise)} ಗುರಿಯ ಸಮಯ ಮುಗಿಯಿತು. ಇದುವರೆಗೆ ಗಳಿಸಿದ್ದು: ${formatINR(goal.earnedPaise)}.`
                : `Target time reached for ${goal.title}! Earned ${formatINR(goal.earnedPaise)} of ${formatINR(goal.targetPaise)}.`,
            sound: true,
            priority: AndroidNotificationPriority.MAX,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: targetDt,
            channelId: CHANNEL_ID,
          },
        });
      }
    }

    return { granted: true, scheduledCount };
  } catch (err: unknown) {
    return {
      granted: true,
      scheduledCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Fires an immediate local notification (bypasses Android AlarmManager delays)
 * so the user sees a heads-up notification right away on Android & iOS.
 */
export async function sendTestNotification(
  lang: 'en' | 'kn',
): Promise<{ ok: boolean; error?: string }> {
  const granted = await requestNotificationPermission();
  if (!granted) {
    return {
      ok: false,
      error: 'Permission denied. Enable Notifications for Expo Go in Android Settings.',
    };
  }
  try {
    await ensureAndroidChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: lang === 'kn' ? 'ಅರ್ಥಸಾಥಿ ಜ್ಞಾಪನೆ ಸಕ್ರಿಯವಾಗಿದೆ!' : 'ArthSaathi Reminders Active!',
        body:
          lang === 'kn'
            ? 'ಬಿಲ್‌ಗಳು ಮತ್ತು ಸಂಪಾದನೆ ಗುರಿಗಳಿಗೆ ನಿಮಗೆ ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ಎಚ್ಚರಿಕೆ ಬರುತ್ತದೆ.'
            : 'You will receive offline alerts for upcoming bills, earning goals, and Safe-to-Spend risks.',
        sound: true,
        priority: AndroidNotificationPriority.MAX,
      },
      // Immediate delivery via channel trigger on Android (avoids AlarmManager throttling)
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function notifySafeToSpendBreach(
  deficitPaise: number,
  lang: 'en' | 'kn',
): Promise<void> {
  if (deficitPaise <= 0) return;
  try {
    const granted = await hasNotificationPermission();
    if (!granted) return;
    await ensureAndroidChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: lang === 'kn' ? 'ಬಿಲ್ ಅಪಾಯ ಎಚ್ಚರಿಕೆ' : 'Safe-to-Spend Alert',
        body:
          lang === 'kn'
            ? `ಮುಂದಿನ ಬಿಲ್‌ಗಳಿಗೆ ${formatINR(deficitPaise)} ಕೊರತೆಯಿದೆ. ಅನಗತ್ಯ ಖರ್ಚು ನಿಲ್ಲಿಸಿ.`
            : `Upcoming bills are short by ${formatINR(deficitPaise)}. Pause non-essential spend.`,
        sound: true,
        priority: AndroidNotificationPriority.MAX,
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch {
    // ignore if notifications unavailable
  }
}

async function sendImmediateLocalNotification(title: string, body: string): Promise<void> {
  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;
    await ensureAndroidChannel();
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: AndroidNotificationPriority.MAX,
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch {
    // ignore if notifications unavailable
  }
}

export async function notifyTransactionLogged(params: {
  type: 'income' | 'expense';
  amountPaise: number;
  safeToSpendPaise: number;
  billDeficitPaise: number;
  lang: 'en' | 'kn';
}): Promise<void> {
  const { type, amountPaise, safeToSpendPaise, billDeficitPaise, lang } = params;
  const amt = formatINR(amountPaise);
  const safe = formatINR(safeToSpendPaise);

  if (type === 'expense' && billDeficitPaise > 0) {
    const title =
      lang === 'kn' ? `ಖರ್ಚು ದಾಖಲಾಗಿದೆ (${amt}) • ಬಿಲ್ ಎಚ್ಚರಿಕೆ` : `Expense Logged (${amt}) • Bill Risk`;
    const body =
      lang === 'kn'
        ? `ಮುಂದಿನ ಬಿಲ್‌ಗಳಿಗೆ ${formatINR(billDeficitPaise)} ಕೊರತೆಯಿದೆ. ಅನಗತ್ಯ ಖರ್ಚು ನಿಲ್ಲಿಸಿ.`
        : `Upcoming bills are short by ${formatINR(billDeficitPaise)}. Pause non-essential spend.`;
    await sendImmediateLocalNotification(title, body);
    return;
  }

  if (type === 'income') {
    const title = lang === 'kn' ? `ಸಂಪಾದನೆ ಸೇರಿಸಲಾಗಿದೆ: +${amt}` : `Earning Logged: +${amt}`;
    const body =
      lang === 'kn'
        ? `ಇಂದು ಸುರಕ್ಷಿತವಾಗಿ ಖರ್ಚು ಮಾಡಬಹುದು: ${safe}`
        : `Updated Safe-to-Spend today: ${safe}`;
    await sendImmediateLocalNotification(title, body);
  } else {
    const title = lang === 'kn' ? `ಖರ್ಚು ದಾಖಲಾಗಿದೆ: -${amt}` : `Expense Logged: -${amt}`;
    const body =
      lang === 'kn'
        ? `ಇಂದು ಉಳಿದ ಸುರಕ್ಷಿತ ಖರ್ಚು: ${safe}`
        : `Remaining Safe-to-Spend today: ${safe}`;
    await sendImmediateLocalNotification(title, body);
  }
}

export async function notifyEarningGoalSet(params: {
  title: string;
  targetPaise: number;
  targetDate: string;
  targetTime: string;
  lang: 'en' | 'kn';
}): Promise<void> {
  const amt = formatINR(params.targetPaise);
  const title =
    params.lang === 'kn'
      ? `ಸಂಪಾದನೆ ಗುರಿ ಹೊಂದಿಸಲಾಗಿದೆ: ${params.title}`
      : `Earning Goal Set: ${params.title}`;
  const body =
    params.lang === 'kn'
      ? `ಗುರಿ: ${amt} • ${params.targetDate} ${params.targetTime} ಕ್ಕೆ ಜ್ಞಾಪನೆ ಬರುತ್ತದೆ.`
      : `Target ${amt} by ${params.targetDate} at ${params.targetTime}. Reminder scheduled!`;
  await sendImmediateLocalNotification(title, body);
}

export async function notifyEarningGoalAchieved(params: {
  title: string;
  targetPaise: number;
  lang: 'en' | 'kn';
}): Promise<void> {
  const amt = formatINR(params.targetPaise);
  const title =
    params.lang === 'kn' ? `ಗುರಿ ಸಾಧಿಸಲಾಗಿದೆ! 🎉` : `Earning Goal Achieved! 🎉`;
  const body =
    params.lang === 'kn'
      ? `${params.title} (${amt}) ಪೂರ್ಣಗೊಂಡಿದೆ!`
      : `You reached your ${params.title} target of ${amt}!`;
  await sendImmediateLocalNotification(title, body);
}

export async function notifyBillSet(params: {
  title: string;
  amountPaise: number;
  dueDate: string;
  lang: 'en' | 'kn';
}): Promise<void> {
  const amt = formatINR(params.amountPaise);
  const title =
    params.lang === 'kn'
      ? `ಬಿಲ್ ಜ್ಞಾಪನೆ ಹೊಂದಿಸಲಾಗಿದೆ: ${params.title}`
      : `Bill Reminder Set: ${params.title}`;
  const body =
    params.lang === 'kn'
      ? `${amt} • ಕೊನೆಯ ದಿನಾಂಕ: ${params.dueDate}. 3 ದಿನ ಮುಂಚೆ ಎಚ್ಚರಿಕೆ ಬರುತ್ತದೆ.`
      : `${amt} due on ${params.dueDate}. You will get alerts 3 days before & on due day.`;
  await sendImmediateLocalNotification(title, body);
}
