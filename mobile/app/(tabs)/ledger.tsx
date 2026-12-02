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
import { BrutalBar, BrutalButton, BrutalCard } from '@/src/components/Brutal';
import { EditBalanceModal } from '@/src/components/EditBalanceModal';
import { ExportPdfModal } from '@/src/components/ExportPdfModal';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { TransactionRow } from '@/src/components/TransactionRow';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import { appAlert } from '@/src/utils/appAlert';
import {
  brutal,
  colors,
  getFontFamily,
  headingCaps,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
} from '@/src/theme';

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
      appAlert(t('ledger.deleteConfirm'), undefined, [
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
              <View style={styles.titleWrap}>
                <Text
                  style={[
                    styles.screenTitle,
                    { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                  ]}
                >
                  {t('ledger.title')}
                </Text>
                <BrutalBar color={brutal.mint} width={64} />
              </View>
              <View style={styles.topActions}>
                <BrutalButton
                  bg={brutal.coral}
                  offset={2}
                  contentStyle={styles.pdfBtn}
                  onPress={() => setPdfModalOpen(true)}
                  accessibilityLabel={t('pdf.title')}
                >
                  <MaterialCommunityIcons name="file-pdf-box" size={22} color={brutal.ink} />
                </BrutalButton>
                <LanguageToggle />
              </View>
            </View>

            {/* Dual Wallet Cards (tap either card to open Calculator Modal) */}
            <View style={styles.walletRow}>
              <BrutalButton
                bg={brutal.mint}
                offset={3}
                radius={20}
                style={styles.walletFlex}
                contentStyle={styles.walletCard}
                onPress={() => setBalanceModalOpen(true)}
                accessibilityLabel={t('home.editBalance')}
              >
                <View style={styles.walletInner}>
                  <View style={styles.walletHeaderRow}>
                    <MaterialCommunityIcons name="cash" size={20} color={brutal.ink} />
                    <MaterialCommunityIcons name="pencil-outline" size={16} color={brutal.ink} />
                  </View>
                  <Text
                    style={[
                      styles.walletLabel,
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                    ]}
                  >
                    {t('ledger.walletCash')}
                  </Text>
                  <Text style={styles.walletAmt}>{formatINR(wallets.cashPaise)}</Text>
                </View>
              </BrutalButton>

              <BrutalButton
                bg={brutal.sky}
                offset={3}
                radius={20}
                style={styles.walletFlex}
                contentStyle={styles.walletCard}
                onPress={() => setBalanceModalOpen(true)}
                accessibilityLabel={t('home.editBalance')}
              >
                <View style={styles.walletInner}>
                  <View style={styles.walletHeaderRow}>
                    <MaterialCommunityIcons name="cellphone-nfc" size={20} color={brutal.ink} />
                    <MaterialCommunityIcons name="pencil-outline" size={16} color={brutal.ink} />
                  </View>
                  <Text
                    style={[
                      styles.walletLabel,
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                    ]}
                  >
                    {t('ledger.walletUpi')}
                  </Text>
                  <Text style={styles.walletAmt}>{formatINR(wallets.digitalPaise)}</Text>
                </View>
              </BrutalButton>
            </View>

            {/* Quick Add Form */}
            <BrutalCard offset={4} bg={brutal.card} contentStyle={styles.quickCard}>
              <View style={styles.segmentRow}>
                <Pressable
                  style={[styles.segmentBtn, type === 'income' && styles.segmentIncome]}
                  onPress={() => handleSwitchType('income')}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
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
                      { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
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
                        size={17}
                        color={brutal.ink}
                      />
                      <Text
                        style={[
                          styles.catText,
                          { fontFamily: getFontFamily(lang, 'bold') },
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

              <BrutalButton
                bg={type === 'income' ? brutal.mint : brutal.yellow}
                offset={3}
                contentStyle={styles.saveBtn}
                onPress={() => void handleSave()}
              >
                <MaterialCommunityIcons name="check" size={20} color={brutal.ink} />
                <Text
                  style={[
                    styles.saveBtnText,
                    { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                  ]}
                >
                  {t('ledger.addEntry')}
                </Text>
              </BrutalButton>
            </BrutalCard>
          </View>
        }
        renderItem={({ item: group }) => (
          <View style={styles.dayGroup}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayDate}>{group.dateIso}</Text>
              <Text
                style={[
                  styles.dayNet,
                  { color: group.netPaise >= 0 ? brutal.mint : brutal.coral },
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
          <BrutalCard offset={4} bg={brutal.card} contentStyle={styles.emptyBox}>
            <MaterialCommunityIcons name="notebook-outline" size={44} color={brutal.ink} />
            <Text
              style={[
                styles.emptyTitle,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('ledger.emptyTitle')}
            </Text>
            <Text style={[styles.emptySub, { fontFamily: getFontFamily(lang, 'medium') }]}>
              {t('ledger.emptySub')}
            </Text>
          </BrutalCard>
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
  safe: { flex: 1, backgroundColor: brutal.canvas },
  listContent: { padding: spacing.lg, paddingBottom: 100, gap: spacing.lg },
  headerContainer: { gap: spacing.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleWrap: { gap: 4 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pdfBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
  },
  screenTitle: { fontSize: typography.sizes.xl, color: brutal.ink, letterSpacing: -0.3 },
  walletRow: { flexDirection: 'row', gap: spacing.sm },
  walletFlex: { flex: 1 },
  walletCard: {
    padding: spacing.md,
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  walletInner: { gap: 4 },
  walletHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletLabel: { fontSize: 10, color: brutal.ink, letterSpacing: 0.4 },
  walletAmt: { fontSize: typography.sizes.lg, fontFamily: typography.fontBold, color: brutal.ink },
  quickCard: {
    padding: spacing.md,
    gap: spacing.md,
  },
  segmentRow: { flexDirection: 'row', gap: spacing.sm },
  segmentBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    backgroundColor: brutal.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentIncome: { backgroundColor: brutal.mint },
  segmentExpense: { backgroundColor: brutal.coral },
  segmentText: { fontSize: typography.sizes.xs, color: brutal.ink, letterSpacing: 0.4 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    backgroundColor: brutal.card,
  },
  catChipSelected: { backgroundColor: brutal.yellow },
  catText: { fontSize: typography.sizes.xs, color: brutal.ink },
  inputRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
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
  amountInput: { flex: 1 },
  modeToggle: { flexDirection: 'row', gap: 4 },
  modeBtn: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brutal.card,
  },
  modeBtnActive: { backgroundColor: brutal.ink },
  modeText: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold, color: brutal.ink },
  modeTextActive: { color: brutal.yellow },
  saveBtn: { minHeight: 50 },
  saveBtnText: { fontSize: typography.sizes.sm, color: brutal.ink, letterSpacing: 0.5 },
  dayGroup: { gap: spacing.sm },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: brutal.dark,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: spacing.lg,
    paddingVertical: 7,
  },
  dayDate: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold, color: '#FFFFFF' },
  dayNet: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold },
  dayItems: { gap: spacing.sm },
  emptyBox: {
    alignItems: 'center',
    padding: spacing.xxl,
    gap: spacing.sm,
  },
  emptyTitle: { fontSize: typography.sizes.lg, color: brutal.ink },
  emptySub: { fontSize: typography.sizes.sm, color: '#27272A', textAlign: 'center' },
});
