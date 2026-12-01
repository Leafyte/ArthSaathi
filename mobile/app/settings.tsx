import React, { useState } from 'react';
import {
  Alert,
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
import {
  scheduleArthSaathiReminders,
  sendTestNotification,
} from '@/src/services/notifications';
import { runSyncQueue } from '@/src/services/sync';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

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

  const handleSaveGoal = async () => {
    const paise = parseRupeeInputToPaise(goalText);
    if (paise === null) return;
    await updateSettings({ emergencyGoalPaise: paise });
    Alert.alert(t('common.done'));
  };

  const handleToggleLock = async (enabled: boolean) => {
    if (enabled && pinText.trim().length !== 4) {
      Alert.alert(t('settings.setPin'), t('settings.pinPlaceholder'));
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
    Alert.alert(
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
    Alert.alert(
      t('settings.testNotification'),
      res.ok
        ? t('settings.testNotificationSent')
        : res.error
          ? `${t('settings.remindersDenied')}\n\n${res.error}`
          : t('settings.remindersDenied'),
    );
  };

  const handleSync = async () => {
    const res = await runSyncQueue();
    Alert.alert(t('settings.syncNow'), res.synced ? t('common.synced') : t('common.offline'));
  };

  const handleDeleteAll = () => {
    Alert.alert(t('settings.deleteConfirmTitle'), t('settings.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              if (process.env.EXPO_PUBLIC_USE_MOCKS === 'false') {
                await apiClient.deleteAccount();
              }
            } catch {
              // Offline fallback: still wipe local DB immediately
            }
            await clearAppPin();
            await deleteAllData();
            router.replace('/login' as never);
          })();
        },
      },
    ]);
  };

  const handleLongPressVersion = () => {
    Alert.alert(t('settings.demoPickerTitle'), undefined, [
      {
        text: t('settings.demoRamesh'),
        onPress: () => {
          void loadDemoData('ramesh').then(() => {
            Alert.alert(t('settings.demoLoaded', { persona: 'Ramesh' }));
            router.replace('/(tabs)' as never);
          });
        },
      },
      {
        text: t('settings.demoLakshmi'),
        onPress: () => {
          void loadDemoData('lakshmi').then(() => {
            Alert.alert(t('settings.demoLoaded', { persona: 'Lakshmi' }));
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

        {/* Action Cards: SMS Import, PDF Export, Reminders, Sync */}
        <Pressable style={styles.actionCard} onPress={() => router.push('/sms-modal' as never)}>
          <MaterialCommunityIcons name="message-processing-outline" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.smsParser')}
            </Text>
            <Text style={styles.rowSub}>{t('settings.smsParserSub')}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
        </Pressable>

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

        <Pressable style={styles.actionCard} onPress={() => void handleSync()}>
          <MaterialCommunityIcons name="cloud-sync-outline" size={24} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('settings.syncNow')}
            </Text>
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
        <Pressable style={[styles.actionCard, styles.dangerCard]} onPress={handleDeleteAll}>
          <MaterialCommunityIcons name="delete-forever-outline" size={24} color={colors.danger} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, { color: colors.danger, fontFamily: getFontFamily(lang, 'bold') }]}>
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
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: 48 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: typography.sizes.xl, color: colors.textPrimary },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  rowLabel: { fontSize: typography.sizes.md, color: colors.textPrimary },
  rowSub: { fontSize: typography.sizes.xs, color: colors.textSecondary, marginTop: 2 },
  inlineRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    fontSize: typography.sizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    fontFamily: typography.fontSemiBold,
  },
  smallBtn: {
    backgroundColor: colors.primary,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { color: colors.onPrimary, fontFamily: typography.fontBold },
  windowChip: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  windowChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  windowText: { fontSize: typography.sizes.sm, fontFamily: typography.fontBold, color: colors.textPrimary },
  windowTextActive: { color: colors.onPrimary },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    minHeight: 64,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dangerCard: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerLight,
  },
  versionWrap: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  versionText: {
    fontSize: typography.sizes.xs,
    color: colors.textMuted,
    fontFamily: typography.fontMedium,
  },
});
