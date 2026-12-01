import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { BillRecurrence, formatINR, parseRupeeInputToPaise } from '@/src/core';
import { BillCard } from '@/src/components/BillCard';
import { EarningGoalCard } from '@/src/components/EarningGoalCard';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

function isoDateFromOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const TIME_PRESETS = [
  { value: '09:00', label: '9:00 AM' },
  { value: '14:00', label: '2:00 PM' },
  { value: '18:00', label: '6:00 PM' },
  { value: '21:00', label: '9:00 PM' },
] as const;

export default function BillsScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const bills = useFinanceStore((s) => s.bills);
  const earningGoals = useFinanceStore((s) => s.earningGoals);
  const addBill = useFinanceStore((s) => s.addBill);
  const lockBillReserve = useFinanceStore((s) => s.lockBillReserve);
  const markBillPaid = useFinanceStore((s) => s.markBillPaid);
  const deleteBill = useFinanceStore((s) => s.deleteBill);
  const addEarningGoal = useFinanceStore((s) => s.addEarningGoal);
  const addEarningGoalProgress = useFinanceStore((s) => s.addEarningGoalProgress);
  const markEarningGoalCompleted = useFinanceStore((s) => s.markEarningGoalCompleted);
  const deleteEarningGoal = useFinanceStore((s) => s.deleteEarningGoal);

  const [section, setSection] = useState<'bills' | 'goals'>('bills');

  // Bill form state
  const [showBillForm, setShowBillForm] = useState(false);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [dueDate, setDueDate] = useState(() => isoDateFromOffset(10));
  const [recurrence, setRecurrence] = useState<BillRecurrence>('monthly');

  // Earning Goal form state (with date + time)
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalAmountText, setGoalAmountText] = useState('');
  const [goalDate, setGoalDate] = useState(() => isoDateFromOffset(3));
  const [goalTime, setGoalTime] = useState('21:00');

  const billTotals = useMemo(() => {
    let upcomingPaise = 0;
    let reservedPaise = 0;
    for (const b of bills) {
      if (b.status === 'paid') continue;
      upcomingPaise += b.amountPaise;
      reservedPaise += b.reservedPaise;
    }
    return { upcomingPaise, reservedPaise };
  }, [bills]);

  const goalTotals = useMemo(() => {
    let targetPaise = 0;
    let earnedPaise = 0;
    for (const g of earningGoals) {
      targetPaise += g.targetPaise;
      earnedPaise += g.earnedPaise;
    }
    return { targetPaise, earnedPaise };
  }, [earningGoals]);

  const handleCreateBill = async () => {
    const amountPaise = parseRupeeInputToPaise(amountText);
    if (!title.trim() || !amountPaise || amountPaise <= 0) return;
    await addBill({
      title: title.trim(),
      amountPaise,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim()) ? dueDate.trim() : isoDateFromOffset(10),
      recurrence,
    });
    setTitle('');
    setAmountText('');
    setShowBillForm(false);
  };

  const handleCreateGoal = async () => {
    const targetPaise = parseRupeeInputToPaise(goalAmountText);
    if (!goalTitle.trim() || !targetPaise || targetPaise <= 0) return;
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(goalDate.trim())
      ? goalDate.trim()
      : isoDateFromOffset(3);
    const validTime = /^([01]?\d|2[0-3]):[0-5]\d$/.test(goalTime.trim())
      ? goalTime.trim().padStart(5, '0')
      : '20:00';

    await addEarningGoal({
      title: goalTitle.trim(),
      targetPaise,
      targetDate: validDate,
      targetTime: validTime,
    });
    setGoalTitle('');
    setGoalAmountText('');
    setShowGoalForm(false);
  };

  const handleLock = useCallback(
    (id: string, addPaise: number) => {
      void lockBillReserve(id, addPaise);
    },
    [lockBillReserve],
  );

  const handlePaid = useCallback(
    (id: string) => {
      void markBillPaid(id);
    },
    [markBillPaid],
  );

  const handleDeleteBill = useCallback(
    (id: string) => {
      void deleteBill(id);
    },
    [deleteBill],
  );

  const handleGoalProgress = useCallback(
    (id: string, addPaise: number) => {
      void addEarningGoalProgress(id, addPaise);
    },
    [addEarningGoalProgress],
  );

  const handleGoalDone = useCallback(
    (id: string) => {
      void markEarningGoalCompleted(id);
    },
    [markEarningGoalCompleted],
  );

  const handleDeleteGoal = useCallback(
    (id: string) => {
      void deleteEarningGoal(id);
    },
    [deleteEarningGoal],
  );

  const headerComponent = (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
          {t('bills.title')}
        </Text>
        <LanguageToggle />
      </View>

      {/* Section Switcher: Bills | Earning Goals */}
      <View style={styles.segmentRow}>
        <Pressable
          style={[styles.segmentBtn, section === 'bills' && styles.segmentActive]}
          onPress={() => setSection('bills')}
          accessibilityRole="tab"
          accessibilityState={{ selected: section === 'bills' }}
        >
          <MaterialCommunityIcons
            name="calendar-check-outline"
            size={18}
            color={section === 'bills' ? colors.onPrimary : colors.textPrimary}
          />
          <Text
            style={[
              styles.segmentText,
              section === 'bills' && styles.segmentTextActive,
              { fontFamily: getFontFamily(lang, 'bold') },
            ]}
          >
            {t('bills.tabBills')} ({bills.length})
          </Text>
        </Pressable>

        <Pressable
          style={[styles.segmentBtn, section === 'goals' && styles.segmentActive]}
          onPress={() => setSection('goals')}
          accessibilityRole="tab"
          accessibilityState={{ selected: section === 'goals' }}
        >
          <MaterialCommunityIcons
            name="target"
            size={18}
            color={section === 'goals' ? colors.onPrimary : colors.textPrimary}
          />
          <Text
            style={[
              styles.segmentText,
              section === 'goals' && styles.segmentTextActive,
              { fontFamily: getFontFamily(lang, 'bold') },
            ]}
          >
            {t('bills.tabGoals')} ({earningGoals.length})
          </Text>
        </Pressable>
      </View>

      {section === 'bills' ? (
        <>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={[styles.summaryLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {t('bills.totalUpcoming')}
              </Text>
              <Text style={styles.summaryValue}>{formatINR(billTotals.upcomingPaise)}</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={[styles.summaryLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {t('bills.totalReserved')}
              </Text>
              <Text style={[styles.summaryValue, { color: colors.success }]}>
                {formatINR(billTotals.reservedPaise)}
              </Text>
            </View>
          </View>

          <Pressable
            style={styles.addBtn}
            onPress={() => setShowBillForm((v) => !v)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons
              name={showBillForm ? 'close' : 'plus-circle-outline'}
              size={22}
              color={colors.onPrimary}
            />
            <Text style={[styles.addBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {showBillForm ? t('common.cancel') : t('bills.addBill')}
            </Text>
          </Pressable>

          {showBillForm && (
            <View style={styles.formCard}>
              <TextInput
                style={styles.input}
                placeholder={t('bills.billTitle')}
                placeholderTextColor={colors.textMuted}
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                placeholder={t('bills.billAmount')}
                placeholderTextColor={colors.textMuted}
                value={amountText}
                onChangeText={setAmountText}
              />
              <TextInput
                style={styles.input}
                placeholder={t('bills.dueDate')}
                placeholderTextColor={colors.textMuted}
                value={dueDate}
                onChangeText={setDueDate}
              />
              <View style={styles.recRow}>
                {(['none', 'weekly', 'monthly'] as BillRecurrence[]).map((rec) => {
                  const key =
                    rec === 'none'
                      ? 'bills.recurrenceNone'
                      : rec === 'weekly'
                        ? 'bills.recurrenceWeekly'
                        : 'bills.recurrenceMonthly';
                  const active = recurrence === rec;
                  return (
                    <Pressable
                      key={rec}
                      onPress={() => setRecurrence(rec)}
                      style={[styles.recChip, active && styles.recChipActive]}
                    >
                      <Text
                        style={[
                          styles.recText,
                          active && styles.recTextActive,
                          { fontFamily: getFontFamily(lang, 'semibold') },
                        ]}
                      >
                        {t(key)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable style={styles.saveBtn} onPress={() => void handleCreateBill()}>
                <Text style={[styles.addBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('common.save')}
                </Text>
              </Pressable>
            </View>
          )}
        </>
      ) : (
        <>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={[styles.summaryLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {t('bills.totalGoalTarget')}
              </Text>
              <Text style={styles.summaryValue}>{formatINR(goalTotals.targetPaise)}</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={[styles.summaryLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                {t('bills.totalGoalEarned')}
              </Text>
              <Text style={[styles.summaryValue, { color: colors.success }]}>
                {formatINR(goalTotals.earnedPaise)}
              </Text>
            </View>
          </View>

          <Pressable
            style={[styles.addBtn, { backgroundColor: colors.success }]}
            onPress={() => setShowGoalForm((v) => !v)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons
              name={showGoalForm ? 'close' : 'target'}
              size={22}
              color={colors.onSuccess}
            />
            <Text style={[styles.addBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {showGoalForm ? t('common.cancel') : t('bills.addGoal')}
            </Text>
          </Pressable>

          {showGoalForm && (
            <View style={styles.formCard}>
              <TextInput
                style={styles.input}
                placeholder={t('bills.goalTitle')}
                placeholderTextColor={colors.textMuted}
                value={goalTitle}
                onChangeText={setGoalTitle}
              />
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                placeholder={t('bills.goalAmount')}
                placeholderTextColor={colors.textMuted}
                value={goalAmountText}
                onChangeText={setGoalAmountText}
              />

              {/* Target Date input + 1-tap date presets */}
              <Text style={[styles.fieldLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {t('bills.goalDateLabel')}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                value={goalDate}
                onChangeText={setGoalDate}
              />
              <View style={styles.presetRow}>
                {[
                  { offset: 0, label: t('bills.quickToday') },
                  { offset: 1, label: t('bills.quickTomorrow') },
                  { offset: 3, label: t('bills.quick3Days') },
                  { offset: 7, label: t('bills.quick7Days') },
                ].map((d) => {
                  const val = isoDateFromOffset(d.offset);
                  const active = goalDate === val;
                  return (
                    <Pressable
                      key={d.offset}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                      onPress={() => setGoalDate(val)}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          active && styles.presetTextActive,
                          { fontFamily: getFontFamily(lang, 'semibold') },
                        ]}
                      >
                        {d.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Target Time input + 1-tap time presets */}
              <Text style={[styles.fieldLabel, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                {t('bills.goalTimeLabel')}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="HH:MM (e.g. 21:00)"
                placeholderTextColor={colors.textMuted}
                value={goalTime}
                onChangeText={setGoalTime}
              />
              <View style={styles.presetRow}>
                {TIME_PRESETS.map((tp) => {
                  const active = goalTime === tp.value;
                  return (
                    <Pressable
                      key={tp.value}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                      onPress={() => setGoalTime(tp.value)}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          active && styles.presetTextActive,
                        ]}
                      >
                        {tp.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable style={styles.saveBtn} onPress={() => void handleCreateGoal()}>
                <Text style={[styles.addBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('common.save')}
                </Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </View>
  );

  if (section === 'goals') {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <FlatList
          data={earningGoals}
          keyExtractor={(g) => g.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={headerComponent}
          renderItem={({ item }) => (
            <EarningGoalCard
              goal={item}
              onAddProgress={handleGoalProgress}
              onMarkCompleted={handleGoalDone}
              onDelete={handleDeleteGoal}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="target" size={44} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('bills.emptyGoalsTitle')}
              </Text>
              <Text style={[styles.emptySub, { fontFamily: getFontFamily(lang, 'regular') }]}>
                {t('bills.emptyGoalsSub')}
              </Text>
            </View>
          }
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={bills}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={headerComponent}
        renderItem={({ item }) => (
          <BillCard
            bill={item}
            onLockReserve={handleLock}
            onMarkPaid={handlePaid}
            onDelete={handleDeleteBill}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons name="calendar-check-outline" size={44} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('bills.emptyTitle')}
            </Text>
            <Text style={[styles.emptySub, { fontFamily: getFontFamily(lang, 'regular') }]}>
              {t('bills.emptySub')}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  listContent: { padding: spacing.lg, paddingBottom: 100, gap: spacing.md },
  header: { gap: spacing.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: typography.sizes.xl, color: colors.textPrimary },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
  },
  segmentActive: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    fontSize: typography.sizes.sm,
    color: colors.textPrimary,
  },
  segmentTextActive: {
    color: colors.onPrimary,
  },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryLabel: { fontSize: typography.sizes.xs, color: colors.textSecondary },
  summaryValue: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    minHeight: 50,
    borderRadius: radii.md,
  },
  addBtnText: { color: colors.onPrimary, fontSize: typography.sizes.md },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  fieldLabel: {
    fontSize: typography.sizes.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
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
  recRow: { flexDirection: 'row', gap: spacing.xs },
  recChip: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  recChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  recText: { fontSize: typography.sizes.xs, color: colors.textPrimary },
  recTextActive: { color: colors.onPrimary },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  presetChip: {
    flex: 1,
    minWidth: 70,
    minHeight: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  presetChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  presetText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontSemiBold,
    color: colors.textPrimary,
  },
  presetTextActive: {
    color: colors.onPrimary,
  },
  saveBtn: {
    backgroundColor: colors.success,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  emptyBox: { alignItems: 'center', padding: spacing.xxxl, gap: spacing.sm },
  emptyTitle: { fontSize: typography.sizes.lg, color: colors.textPrimary },
  emptySub: { fontSize: typography.sizes.sm, color: colors.textSecondary, textAlign: 'center' },
});
