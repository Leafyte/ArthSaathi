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
import { DatePickerField } from '@/src/components/DatePickerField';
import { EarningGoalCard } from '@/src/components/EarningGoalCard';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { brutal, colors, getFontFamily, MIN_TOUCH_TARGET, spacing, typography } from '@/src/theme';
import { brutalShadow } from '@/src/components/Brutal';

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
            color={brutal.ink}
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
            color={brutal.ink}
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
              color={brutal.ink}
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
              <DatePickerField
                label={t('bills.dueDate')}
                value={dueDate}
                onChange={setDueDate}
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
            style={[styles.addBtn, { backgroundColor: brutal.sky }]}
            onPress={() => setShowGoalForm((v) => !v)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons
              name={showGoalForm ? 'close' : 'target'}
              size={22}
              color={brutal.ink}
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

              {/* Target Date calendar picker + 1-tap date presets */}
              <DatePickerField
                label={t('bills.goalDateLabel')}
                value={goalDate}
                onChange={setGoalDate}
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
  title: { fontSize: typography.sizes.xl, color: brutal.ink },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: brutal.card,
    borderRadius: 999,
    padding: 4,
    borderWidth: 3,
    borderColor: brutal.ink,
    gap: 4,
    ...brutalShadow(4),
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  segmentActive: {
    backgroundColor: brutal.yellow,
    borderColor: brutal.ink,
  },
  segmentText: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
  },
  segmentTextActive: {
    color: brutal.ink,
  },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  summaryCard: {
    flex: 1,
    backgroundColor: brutal.card,
    borderRadius: 20,
    padding: spacing.md,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    ...brutalShadow(4),
  },
  summaryLabel: { fontSize: typography.sizes.xs, color: '#27272A' },
  summaryValue: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontBold,
    color: brutal.ink,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: brutal.mint,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    minHeight: 52,
    ...brutalShadow(4),
  },
  addBtnText: { color: brutal.ink, fontSize: typography.sizes.md },
  formCard: {
    backgroundColor: brutal.card,
    borderRadius: 22,
    padding: spacing.lg,
    borderWidth: 3,
    borderColor: brutal.ink,
    gap: spacing.sm,
    ...brutalShadow(4),
  },
  fieldLabel: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    marginTop: 2,
  },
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
  recRow: { flexDirection: 'row', gap: spacing.xs },
  recChip: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brutal.card,
  },
  recChipActive: { backgroundColor: brutal.yellow },
  recText: { fontSize: typography.sizes.xs, color: brutal.ink },
  recTextActive: { color: brutal.ink },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  presetChip: {
    flex: 1,
    minWidth: 70,
    minHeight: 38,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: brutal.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  presetChipActive: {
    backgroundColor: brutal.teal,
  },
  presetText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  presetTextActive: {
    color: brutal.ink,
  },
  saveBtn: {
    backgroundColor: brutal.mint,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
    ...brutalShadow(3),
  },
  emptyBox: {
    alignItems: 'center',
    padding: spacing.xxl,
    gap: spacing.sm,
    backgroundColor: brutal.card,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: brutal.ink,
    ...brutalShadow(4),
  },
  emptyTitle: { fontSize: typography.sizes.lg, color: brutal.ink },
  emptySub: { fontSize: typography.sizes.sm, color: '#27272A', textAlign: 'center' },
});
