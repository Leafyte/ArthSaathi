import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  CATEGORIES,
  CategoryId,
  CoreTransaction,
  formatINR,
  parseRupeeInputToPaise,
  PaymentMode,
  TransactionType,
} from '@/src/core';
import { EditBalanceModal } from '@/src/components/EditBalanceModal';
import { ExportPdfModal } from '@/src/components/ExportPdfModal';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { TransactionRow } from '@/src/components/TransactionRow';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '@/src/theme';

interface DayGroup {
  dateIso: string;
  netPaise: number;
  items: CoreTransaction[];
}

export default function LedgerScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const params = useLocalSearchParams<{ quickType?: string }>();

  const wallets = useFinanceStore((s) => s.wallets);
  const transactions = useFinanceStore((s) => s.transactions);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);

  const [lastParam, setLastParam] = useState<string | undefined>(params.quickType);
  const [type, setType] = useState<TransactionType>(
    params.quickType === 'income' ? 'income' : 'expense',
  );
  const [category, setCategory] = useState<CategoryId>(
    params.quickType === 'income' ? 'daily_earning' : 'fuel',
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  if (params.quickType && params.quickType !== lastParam) {
    setLastParam(params.quickType);
    if (params.quickType === 'income') {
      setType('income');
      setCategory('daily_earning');
    } else if (params.quickType === 'expense') {
      setType('expense');
      setCategory('fuel');
    }
  }

  const filteredCategories = useMemo(
    () => CATEGORIES.filter((c) => c.type === type),
    [type],
  );

  const handleSwitchType = (next: TransactionType) => {
    setType(next);
    const first = CATEGORIES.find((c) => c.type === next);
    if (first) setCategory(first.id);
  };

  const handleSave = async () => {
    const amountPaise = parseRupeeInputToPaise(amountText);
    if (!amountPaise || amountPaise <= 0) return;
    await addTransaction({
      type,
      amountPaise,
      category,
      paymentMode,
      note: note.trim() || null,
      source: 'manual',
    });
    setAmountText('');
    setNote('');
  };

  const handleDelete = useCallback(
    (id: string) => {
      Alert.alert(t('ledger.deleteConfirm'), undefined, [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            void deleteTransaction(id);
          },
        },
      ]);
    },
    [deleteTransaction, t],
  );

  // Group transactions by YYYY-MM-DD with daily net
  const groupedDays = useMemo<DayGroup[]>(() => {
    const map = new Map<string, DayGroup>();
    for (const tx of transactions) {
      const dateIso = tx.occurredAt.slice(0, 10);
      const group = map.get(dateIso) ?? { dateIso, netPaise: 0, items: [] };
      group.items.push(tx);
      group.netPaise += tx.type === 'income' ? tx.amountPaise : -tx.amountPaise;
      map.set(dateIso, group);
    }
    return Array.from(map.values());
  }, [transactions]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <FlatList
        data={groupedDays}
        keyExtractor={(g) => g.dateIso}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerContainer}>
            <View style={styles.topRow}>
              <Text style={[styles.screenTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('ledger.title')}
              </Text>
              <View style={styles.topActions}>
                <Pressable
                  style={styles.pdfBtn}
                  onPress={() => setPdfModalOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('pdf.title')}
                >
                  <MaterialCommunityIcons name="file-pdf-box" size={22} color={colors.primary} />
                </Pressable>
                <LanguageToggle />
              </View>
            </View>

            {/* Dual Wallet Cards (tap either card to edit balances) */}
            <View style={styles.walletRow}>
              <Pressable
                style={styles.walletCard}
                onPress={() => setBalanceModalOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t('home.editBalance')}
              >
                <View style={styles.walletHeaderRow}>
                  <MaterialCommunityIcons name="cash" size={20} color={colors.success} />
                  <MaterialCommunityIcons name="pencil-outline" size={16} color={colors.textMuted} />
                </View>
                <Text style={[styles.walletLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                  {t('ledger.walletCash')}
                </Text>
                <Text style={styles.walletAmt}>{formatINR(wallets.cashPaise)}</Text>
              </Pressable>
              <Pressable
                style={styles.walletCard}
                onPress={() => setBalanceModalOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t('home.editBalance')}
              >
                <View style={styles.walletHeaderRow}>
                  <MaterialCommunityIcons name="cellphone-nfc" size={20} color={colors.primary} />
                  <MaterialCommunityIcons name="pencil-outline" size={16} color={colors.textMuted} />
                </View>
                <Text style={[styles.walletLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
                  {t('ledger.walletUpi')}
                </Text>
                <Text style={styles.walletAmt}>{formatINR(wallets.digitalPaise)}</Text>
              </Pressable>
            </View>

            {/* Quick Add Form */}
            <View style={styles.quickCard}>
              <View style={styles.segmentRow}>
                <Pressable
                  style={[styles.segmentBtn, type === 'income' && styles.segmentIncome]}
                  onPress={() => handleSwitchType('income')}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      type === 'income' && styles.segmentTextActive,
                      { fontFamily: getFontFamily(lang, 'bold') },
                    ]}
                  >
                    {t('home.addEarning')}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.segmentBtn, type === 'expense' && styles.segmentExpense]}
                  onPress={() => handleSwitchType('expense')}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      type === 'expense' && styles.segmentTextActive,
                      { fontFamily: getFontFamily(lang, 'bold') },
                    ]}
                  >
                    {t('home.addExpense')}
                  </Text>
                </Pressable>
              </View>

              {/* Category Icon Grid */}
              <View style={styles.catGrid}>
                {filteredCategories.map((c) => {
                  const selected = category === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setCategory(c.id)}
                      style={[styles.catChip, selected && styles.catChipSelected]}
                    >
                      <MaterialCommunityIcons
                        name={c.icon as never}
                        size={18}
                        color={selected ? colors.onPrimary : c.color}
                      />
                      <Text
                        style={[
                          styles.catText,
                          selected && styles.catTextSelected,
                          { fontFamily: getFontFamily(lang, 'semibold') },
                        ]}
                        numberOfLines={1}
                      >
                        {t(c.i18nKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, styles.amountInput]}
                  keyboardType="numeric"
                  placeholder={t('ledger.amountLabel')}
                  placeholderTextColor={colors.textMuted}
                  value={amountText}
                  onChangeText={setAmountText}
                />
                <View style={styles.modeToggle}>
                  <Pressable
                    style={[styles.modeBtn, paymentMode === 'cash' && styles.modeBtnActive]}
                    onPress={() => setPaymentMode('cash')}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        paymentMode === 'cash' && styles.modeTextActive,
                      ]}
                    >
                      {t('common.cash')}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.modeBtn, paymentMode === 'upi' && styles.modeBtnActive]}
                    onPress={() => setPaymentMode('upi')}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        paymentMode === 'upi' && styles.modeTextActive,
                      ]}
                    >
                      UPI
                    </Text>
                  </Pressable>
                </View>
              </View>

              <TextInput
                style={styles.input}
                placeholder={t('ledger.notePlaceholder')}
                placeholderTextColor={colors.textMuted}
                value={note}
                onChangeText={setNote}
              />

              <Pressable
                style={styles.saveBtn}
                onPress={() => void handleSave()}
                accessibilityRole="button"
              >
                <MaterialCommunityIcons name="check" size={20} color={colors.onPrimary} />
                <Text style={[styles.saveBtnText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {t('ledger.addEntry')}
                </Text>
              </Pressable>
            </View>
          </View>
        }
        renderItem={({ item: group }) => (
          <View style={styles.dayGroup}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayDate}>{group.dateIso}</Text>
              <Text
                style={[
                  styles.dayNet,
                  { color: group.netPaise >= 0 ? colors.success : colors.danger },
                ]}
              >
                {t('ledger.dayNet')}: {formatINR(group.netPaise, { showSign: true })}
              </Text>
            </View>
            <View style={styles.dayItems}>
              {group.items.map((tx) => (
                <TransactionRow key={tx.id} item={tx} onDelete={handleDelete} />
              ))}
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons name="notebook-outline" size={44} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('ledger.emptyTitle')}
            </Text>
            <Text style={[styles.emptySub, { fontFamily: getFontFamily(lang, 'regular') }]}>
              {t('ledger.emptySub')}
            </Text>
          </View>
        }
      />
      <EditBalanceModal
        visible={balanceModalOpen}
        onClose={() => setBalanceModalOpen(false)}
      />
      <ExportPdfModal
        visible={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  listContent: { padding: spacing.lg, paddingBottom: 100, gap: spacing.lg },
  headerContainer: { gap: spacing.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pdfBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenTitle: { fontSize: typography.sizes.xl, color: colors.textPrimary },
  walletRow: { flexDirection: 'row', gap: spacing.sm },
  walletCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  walletHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletLabel: { fontSize: typography.sizes.xs, color: colors.textSecondary },
  walletAmt: { fontSize: typography.sizes.lg, fontFamily: typography.fontBold, color: colors.textPrimary },
  quickCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  segmentRow: { flexDirection: 'row', gap: spacing.sm },
  segmentBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentIncome: { backgroundColor: colors.success },
  segmentExpense: { backgroundColor: colors.danger },
  segmentText: { fontSize: typography.sizes.sm, color: colors.textPrimary },
  segmentTextActive: { color: colors.onPrimary },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    backgroundColor: colors.background,
  },
  catChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  catText: { fontSize: typography.sizes.xs, color: colors.textPrimary },
  catTextSelected: { color: colors.onPrimary },
  inputRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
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
  amountInput: { flex: 1 },
  modeToggle: { flexDirection: 'row', gap: 4 },
  modeBtn: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  modeBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  modeText: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold, color: colors.textPrimary },
  modeTextActive: { color: colors.onPrimary },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    minHeight: 50,
    borderRadius: radii.md,
  },
  saveBtnText: { fontSize: typography.sizes.md, color: colors.onPrimary },
  dayGroup: { gap: spacing.sm },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  dayDate: { fontSize: typography.sizes.sm, fontFamily: typography.fontBold, color: colors.textSecondary },
  dayNet: { fontSize: typography.sizes.sm, fontFamily: typography.fontBold },
  dayItems: { gap: spacing.sm },
  emptyBox: {
    alignItems: 'center',
    padding: spacing.xxxl,
    gap: spacing.sm,
  },
  emptyTitle: { fontSize: typography.sizes.lg, color: colors.textPrimary },
  emptySub: { fontSize: typography.sizes.sm, color: colors.textSecondary, textAlign: 'center' },
});
