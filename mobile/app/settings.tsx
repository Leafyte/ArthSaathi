import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CORE_CONFIG, parseRupeeInputToPaise } from '@/src/core';
import { ExportPdfModal } from '@/src/components/ExportPdfModal';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { apiClient } from '@/src/services/api';
import { clearAppPin, setAppPin } from '@/src/services/appLock';
import { getStoredAuthToken } from '@/src/services/auth';
import {
  scheduleArthSaathiReminders,
  sendTestNotification,
} from '@/src/services/notifications';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { brutal, colors, getFontFamily, MIN_TOUCH_TARGET, spacing, typography } from '@/src/theme';
import { brutalShadow } from '@/src/components/Brutal';
import { appAlert } from '@/src/utils/appAlert';

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language === 'kn' ? 'kn' : 'en';

  const settings = useFinanceStore((s) => s.settings);
  const bills = useFinanceStore((s) => s.bills);
  const earningGoals = useFinanceStore((s) => s.earningGoals);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const loadDemoData = useFinanceStore((s) => s.loadDemoData);
  const logout = useFinanceStore((s) => s.logout);
  const deleteAllData = useFinanceStore((s) => s.deleteAllData);

  const [goalText, setGoalText] = useState(String(Math.round(settings.emergencyGoalPaise / 100)));
  const [pinText, setPinText] = useState('');
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  const handleSaveGoal = async () => {
    const paise = parseRupeeInputToPaise(goalText);
    if (paise === null) return;
    await updateSettings({ emergencyGoalPaise: paise });
    appAlert(t('common.done'));
  };

  const handleToggleLock = async (enabled: boolean) => {
    if (enabled && pinText.trim().length !== 4) {
      appAlert(t('settings.setPin'), t('settings.pinPlaceholder'));
      return;
    }
    if (enabled) {
      await setAppPin(pinText.trim());
    } else {
      await clearAppPin();
    }
    await updateSettings({ appLock: enabled ? 1 : 0 });
  };

  const handleScheduleReminders = async () => {
    const res = await scheduleArthSaathiReminders(bills, earningGoals, lang, {
      requestPermission: true,
    });
    appAlert(
      t('settings.reminders'),
      res.granted
        ? t('settings.remindersScheduled', { count: res.scheduledCount })
        : res.error
          ? `${t('settings.remindersDenied')}\n\n${res.error}`
          : t('settings.remindersDenied'),
    );
  };

  const handleTestNotification = async () => {
    const res = await sendTestNotification(lang);
    appAlert(
      t('settings.testNotification'),
      res.ok
        ? t('settings.testNotificationSent')
        : res.error
          ? `${t('settings.remindersDenied')}\n\n${res.error}`
          : t('settings.remindersDenied'),
    );
  };

  const handleDeleteAll = () => {
    if (deletingAll) return;
    appAlert(t('settings.deleteConfirmTitle'), t('settings.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          setDeletingAll(true);
          void (async () => {
            try {
              const token = await getStoredAuthToken();
              const isRealBackendToken =
                Boolean(token) &&
                !token!.startsWith('trial_jwt_') &&
                !token!.startsWith('demo_jwt_') &&
                !token!.startsWith('mock_jwt_');
              if (process.env.EXPO_PUBLIC_USE_MOCKS === 'false' && isRealBackendToken) {
                await apiClient.deleteAccount();
              }
            } catch {
              // Offline or timeout fallback: still wipe local DB immediately
            }
            try {
              await clearAppPin();
              await deleteAllData();
            } finally {
              setDeletingAll(false);
            }
            router.replace('/login' as never);
          })();
        },
      },
    ]);
  };

  const handleLongPressVersion = () => {
    appAlert(t('settings.demoPickerTitle'), undefined, [
      {
        text: t('settings.demoRamesh'),
        onPress: () => {
          void loadDemoData('ramesh').then(() => {
            appAlert(t('settings.demoLoaded', { persona: 'Ramesh' }));
            router.replace('/(tabs)' as never);
          });
        },
      },
      {
        text: t('settings.demoLakshmi'),
        onPress: () => {
          void loadDemoData('lakshmi').then(() => {
            appAlert(t('settings.demoLoaded', { persona: 'Lakshmi' }));
            router.replace('/(tabs)' as never);
          });
        },
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('settings.title')}
          </Text>
          <View style={{ width: MIN_TOUCH_TARGET }} />
        </View>

        {/* Language */}
        <View style={styles.cardRow}>
          <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('settings.language')}
          </Text>
          <LanguageToggle />
        </View>

        {/* Emergency Goal */}
        <View style={styles.card}>
          <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('settings.emergencyGoal')}
          </Text>
          <View style={styles.inlineRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              keyboardType="numeric"
              value={goalText}
              onChangeText={setGoalText}
            />
            <Pressable style={styles.smallBtn} onPress={() => void handleSaveGoal()}>
              <Text style={styles.smallBtnText}>{t('common.save')}</Text>
            </Pressable>
          </View>
        </View>

        {/* Lookahead Window (7 / 14 / 30 days) */}
        <View style={styles.card}>
          <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('settings.lookaheadWindow')}
          </Text>
          <View style={styles.inlineRow}>
            {CORE_CONFIG.LOOKAHEAD_OPTIONS.map((days) => {
              const active = settings.lookaheadDays === days;
              return (
                <Pressable
                  key={days}
                  style={[styles.windowChip, active && styles.windowChipActive]}
                  onPress={() => void updateSettings({ lookaheadDays: days })}
                >
                  <Text style={[styles.windowText, active && styles.windowTextActive]}>
                    {days} {t('common.days')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* App Lock */}
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('settings.appLock')}
              </Text>
              <Text style={styles.rowSub}>{t('settings.appLockSub')}</Text>
            </View>
            <Switch
              value={settings.appLock === 1}
              onValueChange={(v) => void handleToggleLock(v)}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            placeholder={t('settings.pinPlaceholder')}
            placeholderTextColor={colors.textMuted}
            value={pinText}
            onChangeText={setPinText}
          />
        </View>

        {/* Action Cards: PDF Export, Reminders */}
        <Pressable style={styles.actionCard} onPress={() => setPdfModalOpen(true)}>
          <MaterialCommunityIcons name="file-pdf-box" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.exportPdf')}
            </Text>
            <Text style={styles.rowSub}>{t('settings.exportPdfSub')}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </Pressable>

        <Pressable style={styles.actionCard} onPress={() => void handleScheduleReminders()}>
          <MaterialCommunityIcons name="bell-ring-outline" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.reminders')}
            </Text>
            <Text style={styles.rowSub}>{t('settings.remindersSub')}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </Pressable>

        <Pressable style={styles.actionCard} onPress={() => void handleTestNotification()}>
          <MaterialCommunityIcons name="bell-check-outline" size={24} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.testNotification')}
            </Text>
            <Text style={styles.rowSub}>{t('settings.testNotificationSub')}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </Pressable>

        <Pressable
          style={styles.actionCard}
          onPress={() => {
            void logout().then(() => {
              router.replace('/login' as never);
            });
          }}
        >
          <MaterialCommunityIcons name="logout" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.logout')}
            </Text>
            <Text style={styles.rowSub}>{t('settings.logoutSub')}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </Pressable>

        {/* DPDP Act 2023 One-Tap Delete All Data */}
        <Pressable
          style={[styles.actionCard, styles.dangerCard, deletingAll && { opacity: 0.65 }]}
          onPress={handleDeleteAll}
          disabled={deletingAll}
          accessibilityRole="button"
        >
          {deletingAll ? (
            <ActivityIndicator size="small" color={brutal.ink} />
          ) : (
            <MaterialCommunityIcons name="delete-forever-outline" size={24} color={brutal.ink} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { color: brutal.ink, fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.deleteAll')}
            </Text>
            <Text style={styles.rowSub}>{t('settings.deleteAllSub')}</Text>
          </View>
        </Pressable>

        {/* Hidden Demo Data Trigger (long-press version text) */}
        <Pressable
          onLongPress={handleLongPressVersion}
          delayLongPress={500}
          style={styles.versionWrap}
          accessibilityRole="button"
          accessibilityHint="Long press to load demo data for Ramesh or Lakshmi"
        >
          <Text style={styles.versionText}>
            {t('app.name')} • {t('app.version')}
          </Text>
        </Pressable>
      </ScrollView>

      <ExportPdfModal visible={pdfModalOpen} onClose={() => setPdfModalOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: brutal.canvas },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 48 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: 3,
    borderBottomColor: brutal.ink,
  },
  backBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    backgroundColor: brutal.card,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(2),
  },
  title: { fontSize: typography.sizes.xl, color: brutal.ink },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: brutal.card,
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    ...brutalShadow(4),
  },
  card: {
    backgroundColor: brutal.card,
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    gap: spacing.sm,
    ...brutalShadow(4),
  },
  rowLabel: { fontSize: typography.sizes.md, color: brutal.ink },
  rowSub: { fontSize: typography.sizes.xs, color: '#27272A', marginTop: 2 },
  inlineRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  input: {
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    minHeight: MIN_TOUCH_TARGET,
    fontSize: typography.sizes.md,
    color: brutal.ink,
    backgroundColor: brutal.canvas,
    fontFamily: typography.fontBold,
  },
  smallBtn: {
    backgroundColor: brutal.mint,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(2),
  },
  smallBtnText: { color: brutal.ink, fontFamily: typography.fontBold },
  windowChip: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brutal.card,
  },
  windowChipActive: { backgroundColor: brutal.yellow },
  windowText: { fontSize: typography.sizes.sm, fontFamily: typography.fontBold, color: brutal.ink },
  windowTextActive: { color: brutal.ink },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: brutal.card,
    borderRadius: 20,
    padding: spacing.md,
    minHeight: 64,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    ...brutalShadow(4),
  },
  dangerCard: {
    borderColor: brutal.ink,
    backgroundColor: brutal.coral,
  },
  versionWrap: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  versionText: {
    fontSize: typography.sizes.xs,
    color: '#52525B',
    fontFamily: typography.fontBold,
  },
});
