import React, { useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CATEGORIES, CategoryId, formatINR, PaymentMode } from '../core';
import { useFinanceStore } from '../store/useFinanceStore';
import { brutal, colors, getFontFamily, MIN_TOUCH_TARGET, spacing, typography } from '../theme';
import { brutalShadow } from './Brutal';

interface EditBalanceModalProps {
  visible: boolean;
  onClose: () => void;
}

type ModalMode = 'expense' | 'income' | 'transfer' | 'set_balance';
type CalcOp = '+' | '-' | '×' | '÷';

const QUICK_AMOUNTS = [50, 100, 200, 500, 1000];
const OPS: CalcOp[] = ['+', '-', '×', '÷'];

function isOp(ch: string): ch is CalcOp {
  return ch === '+' || ch === '-' || ch === '×' || ch === '÷';
}

/**
 * Pure, safe arithmetic evaluator supporting +, -, ×, ÷ with standard precedence.
 * Returns null if expression is empty or invalid (e.g. division by zero).
 */
function evaluateExpression(expr: string): number | null {
  const cleaned = expr.replace(/\s+/g, '');
  if (!cleaned) return 0;

  // Tokenize numbers and operators
  const tokens: (number | CalcOp)[] = [];
  let numBuf = '';
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      numBuf += ch;
    } else if (isOp(ch)) {
      if (numBuf !== '') {
        const parsed = Number(numBuf);
        if (!Number.isFinite(parsed)) return null;
        tokens.push(parsed);
        numBuf = '';
      }
      // Ignore trailing or duplicate operator
      if (tokens.length > 0 && typeof tokens[tokens.length - 1] === 'number') {
        tokens.push(ch);
      }
    }
  }
  if (numBuf !== '') {
    const parsed = Number(numBuf);
    if (!Number.isFinite(parsed)) return null;
    tokens.push(parsed);
  }
  if (tokens.length === 0) return 0;
  if (typeof tokens[tokens.length - 1] !== 'number') {
    tokens.pop();
  }
  if (tokens.length === 0) return 0;

  // First pass: × and ÷
  const addSub: (number | '+' | '-')[] = [tokens[0] as number];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i] as CalcOp;
    const rhs = tokens[i + 1] as number;
    if (op === '×') {
      addSub[addSub.length - 1] = (addSub[addSub.length - 1] as number) * rhs;
    } else if (op === '÷') {
      if (rhs === 0) return null;
      addSub[addSub.length - 1] = (addSub[addSub.length - 1] as number) / rhs;
    } else {
      addSub.push(op, rhs);
    }
  }

  // Second pass: + and -
  let total = addSub[0] as number;
  for (let i = 1; i < addSub.length; i += 2) {
    const op = addSub[i] as '+' | '-';
    const rhs = addSub[i + 1] as number;
    total = op === '+' ? total + rhs : total - rhs;
  }

  if (!Number.isFinite(total)) return null;
  return Math.round(total * 100) / 100;
}

function formatRupeeNumber(value: number): string {
  const safe = Math.max(0, value);
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

function paiseToInitialExpr(paise: number): string {
  const safe = Math.max(0, Math.trunc(paise));
  if (safe === 0) return '';
  if (safe % 100 === 0) return String(safe / 100);
  return (safe / 100).toFixed(2);
}

export function EditBalanceModal({ visible, onClose }: EditBalanceModalProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language === 'kn' ? 'kn' : 'en';

  const wallets = useFinanceStore((s) => s.wallets);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const setWallets = useFinanceStore((s) => s.setWallets);

  const [wasVisible, setWasVisible] = useState(false);
  const [mode, setMode] = useState<ModalMode>('expense');
  const [expr, setExpr] = useState('');
  const [category, setCategory] = useState<CategoryId>('fuel');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [dayOffset, setDayOffset] = useState<0 | -1>(0);
  const [note, setNote] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [transferDir, setTransferDir] = useState<'cash_to_upi' | 'upi_to_cash'>('cash_to_upi');
  const [editWalletKind, setEditWalletKind] = useState<'cash' | 'upi'>('cash');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setShowNoteInput(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (visible && !wasVisible) {
    setWasVisible(true);
    setMode('expense');
    setExpr('');
    setCategory('fuel');
    setPaymentMode('upi');
    setDayOffset(0);
    setNote('');
    setShowNoteInput(false);
    setShowCategories(false);
    setTransferDir('cash_to_upi');
    setEditWalletKind('cash');
    setError(null);
  } else if (!visible && wasVisible) {
    setWasVisible(false);
  }

  const filteredCategories = useMemo(
    () => CATEGORIES.filter((c) => c.type === (mode === 'income' ? 'income' : 'expense')),
    [mode],
  );

  const activeCategoryObj = useMemo(
    () => CATEGORIES.find((c) => c.id === category) ?? filteredCategories[0],
    [category, filteredCategories],
  );

  const evaluated = useMemo(() => evaluateExpression(expr), [expr]);
  const hasOperator = useMemo(() => OPS.some((op) => expr.includes(op)), [expr]);
  const effectiveRupees = evaluated !== null && evaluated > 0 ? evaluated : 0;
  const effectivePaise = Math.round(effectiveRupees * 100);

  const handleModeChange = (next: ModalMode) => {
    setMode(next);
    setError(null);
    setShowCategories(false);
    if (next === 'expense') {
      setCategory('fuel');
      setExpr('');
    } else if (next === 'income') {
      setCategory('daily_earning');
      setExpr('');
    } else if (next === 'transfer') {
      setExpr('');
    } else if (next === 'set_balance') {
      const targetPaise = editWalletKind === 'cash' ? wallets.cashPaise : wallets.digitalPaise;
      setExpr(paiseToInitialExpr(targetPaise));
    }
  };

  const handleSwitchEditWallet = (kind: 'cash' | 'upi') => {
    setEditWalletKind(kind);
    setError(null);
    const targetPaise = kind === 'cash' ? wallets.cashPaise : wallets.digitalPaise;
    setExpr(paiseToInitialExpr(targetPaise));
  };

  const handleDigit = (digit: string) => {
    setError(null);
    setExpr((prev) => {
      if (prev.length >= 24) return prev;
      // Find the current number segment after the last operator
      const lastOpIdx = Math.max(
        prev.lastIndexOf('+'),
        prev.lastIndexOf('-'),
        prev.lastIndexOf('×'),
        prev.lastIndexOf('÷'),
      );
      const currentNum = prev.slice(lastOpIdx + 1);
      if (digit === '.') {
        if (currentNum.includes('.')) return prev;
        return currentNum === '' ? `${prev}0.` : `${prev}.`;
      }
      // Limit to 2 decimal places
      const dotIdx = currentNum.indexOf('.');
      if (dotIdx !== -1 && currentNum.length - dotIdx > 2) return prev;
      // Avoid leading double zeros like "00"
      if (currentNum === '0') {
        return `${prev.slice(0, lastOpIdx + 1)}${digit}`;
      }
      return `${prev}${digit}`;
    });
  };

  const handleOperator = (op: CalcOp) => {
    setError(null);
    setExpr((prev) => {
      if (!prev) return '';
      const last = prev[prev.length - 1];
      if (isOp(last)) {
        return `${prev.slice(0, -1)}${op}`;
      }
      if (last === '.') {
        return `${prev.slice(0, -1)}${op}`;
      }
      return `${prev}${op}`;
    });
  };

  const handleBackspace = () => {
    setError(null);
    setExpr((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setError(null);
    setExpr('');
  };

  const handleQuickChip = (rupees: number) => {
    setError(null);
    setExpr((prev) => {
      if (!prev) return String(rupees);
      const last = prev[prev.length - 1];
      if (isOp(last)) return `${prev}${rupees}`;
      const cur = evaluateExpression(prev);
      if (cur === null || cur < 0) return String(rupees);
      const summed = Math.round((cur + rupees) * 100) / 100;
      return String(summed);
    });
  };

  const handleSave = async () => {
    setError(null);
    if (evaluated === null || evaluated < 0) {
      setError(t('home.invalidBalance'));
      return;
    }

    if (mode === 'set_balance') {
      const nextPaise = Math.round(evaluated * 100);
      await setWallets({
        cashPaise: editWalletKind === 'cash' ? nextPaise : wallets.cashPaise,
        digitalPaise: editWalletKind === 'upi' ? nextPaise : wallets.digitalPaise,
      });
      onClose();
      return;
    }

    if (effectivePaise <= 0) {
      setError(t('balanceModal.enterAmount'));
      return;
    }

    if (mode === 'transfer') {
      if (transferDir === 'cash_to_upi') {
        if (effectivePaise > wallets.cashPaise) {
          setError(t('balanceModal.insufficientSource'));
          return;
        }
        await setWallets({
          cashPaise: wallets.cashPaise - effectivePaise,
          digitalPaise: wallets.digitalPaise + effectivePaise,
        });
      } else {
        if (effectivePaise > wallets.digitalPaise) {
          setError(t('balanceModal.insufficientSource'));
          return;
        }
        await setWallets({
          cashPaise: wallets.cashPaise + effectivePaise,
          digitalPaise: wallets.digitalPaise - effectivePaise,
        });
      }
      onClose();
      return;
    }

    const occurredDate = new Date();
    if (dayOffset === -1) {
      occurredDate.setDate(occurredDate.getDate() - 1);
    }

    await addTransaction({
      type: mode,
      amountPaise: effectivePaise,
      category,
      paymentMode,
      note: note.trim() || null,
      source: 'manual',
      occurredAt: occurredDate.toISOString(),
    });
    onClose();
  };

  const displayAmountText = useMemo(() => {
    if (!expr) return '₹0';
    if (hasOperator) return `₹${expr}`;
    // Preserve trailing decimal point or trailing decimal zero while typing
    if (expr.endsWith('.') || /\.\d*0$/.test(expr)) {
      return `₹${expr}`;
    }
    const val = Number(expr);
    if (Number.isFinite(val)) return `₹${formatRupeeNumber(val)}`;
    return `₹${expr}`;
  }, [expr, hasOperator]);

  const closeNoteEditor = () => {
    Keyboard.dismiss();
    setShowNoteInput(false);
  };

  const canSave = mode === 'set_balance' ? evaluated !== null && evaluated >= 0 : effectivePaise > 0;
  const totalLiquidPaise = wallets.cashPaise + wallets.digitalPaise;
  const hideKeypad = showNoteInput || keyboardVisible;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
        {/* Top Bar: Back + Title + Mic */}
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            style={styles.headerIconBtn}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={SAGE.textDark} />
          </Pressable>

          <Text style={[styles.headerTitle, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {t('home.totalBalance')}
          </Text>

          <Pressable
            onPress={() => {
              onClose();
              router.push('/voice-modal' as never);
            }}
            style={styles.headerIconBtn}
            accessibilityRole="button"
            accessibilityLabel={t('home.voiceLog')}
          >
            <MaterialCommunityIcons name="microphone-outline" size={24} color={SAGE.textDark} />
          </Pressable>
        </View>

        {/* Top Segmented Pill Tabs */}
        <View style={styles.modeTabsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.modeTabsRow}
          >
            {(
              [
                { id: 'expense', icon: 'arrow-up', label: t('common.expense') },
                { id: 'income', icon: 'arrow-down', label: t('common.income') },
                { id: 'transfer', icon: 'swap-horizontal', label: t('balanceModal.transfer') },
                { id: 'set_balance', icon: 'pencil-outline', label: t('balanceModal.setBalance') },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => handleModeChange(tab.id)}
                  style={[styles.modePill, active && styles.modePillActive]}
                  accessibilityRole="button"
                >
                  <MaterialCommunityIcons
                    name={tab.icon}
                    size={16}
                    color={active ? SAGE.accent : SAGE.textDark}
                  />
                  <Text
                    style={[
                      styles.modePillText,
                      active && styles.modePillTextActive,
                      { fontFamily: getFontFamily(lang, 'semibold') },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Center Display + Quick Chips + Metadata */}
        <ScrollView
          style={styles.centerScroll}
          contentContainerStyle={styles.centerStage}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={styles.heroAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
          >
            {displayAmountText}
          </Text>

          {hasOperator && evaluated !== null ? (
            <Text style={styles.calcPreviewText}>= ₹{formatRupeeNumber(evaluated)}</Text>
          ) : (
            <Text style={[styles.balanceSubtle, { fontFamily: getFontFamily(lang, 'medium') }]}>
              {t('home.totalBalance')}: {formatINR(totalLiquidPaise)} •{' '}
              {t('home.walletsSplit', {
                cash: formatINR(wallets.cashPaise),
                upi: formatINR(wallets.digitalPaise),
              })}
            </Text>
          )}

          {/* Quick Amount Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickRow}
            style={styles.quickScroll}
          >
            {QUICK_AMOUNTS.map((amt) => (
              <Pressable
                key={amt}
                onPress={() => handleQuickChip(amt)}
                style={({ pressed }) => [styles.quickChip, pressed && styles.quickChipPressed]}
                accessibilityRole="button"
              >
                <Text style={styles.quickChipText}>₹{amt.toLocaleString('en-IN')}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Contextual Metadata Strip */}
          {(mode === 'expense' || mode === 'income') && (
            <View style={styles.metaBlock}>
              <View style={styles.metaRow}>
                <Pressable
                  style={styles.metaItem}
                  onPress={() => setShowCategories((v) => !v)}
                  accessibilityRole="button"
                >
                  <MaterialCommunityIcons
                    name={(activeCategoryObj?.icon ?? 'shape-outline') as never}
                    size={16}
                    color={showCategories ? SAGE.accent : SAGE.muted}
                  />
                  <Text
                    style={[
                      styles.metaText,
                      showCategories && styles.metaTextStrong,
                      { fontFamily: getFontFamily(lang, 'medium') },
                    ]}
                  >
                    {activeCategoryObj ? t(activeCategoryObj.i18nKey) : t('balanceModal.category')}
                  </Text>
                </Pressable>

                <Text style={styles.metaDot}>•</Text>

                <Pressable
                  style={styles.metaItem}
                  onPress={() => setPaymentMode((m) => (m === 'cash' ? 'upi' : 'cash'))}
                  accessibilityRole="button"
                >
                  <MaterialCommunityIcons
                    name={paymentMode === 'cash' ? 'cash' : 'wallet-outline'}
                    size={16}
                    color={SAGE.muted}
                  />
                  <Text style={[styles.metaText, { fontFamily: getFontFamily(lang, 'medium') }]}>
                    {paymentMode === 'cash' ? t('common.cash') : 'UPI'}
                  </Text>
                </Pressable>

                <Text style={styles.metaDot}>•</Text>

                <Pressable
                  style={styles.metaItem}
                  onPress={() => setDayOffset((d) => (d === 0 ? -1 : 0))}
                  accessibilityRole="button"
                >
                  <MaterialCommunityIcons name="calendar-blank-outline" size={16} color={SAGE.accent} />
                  <Text
                    style={[
                      styles.metaText,
                      styles.metaTextStrong,
                      { fontFamily: getFontFamily(lang, 'semibold') },
                    ]}
                  >
                    {dayOffset === 0 ? t('balanceModal.today') : t('balanceModal.yesterday')}
                  </Text>
                </Pressable>
              </View>

              {showCategories && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.catChipRow}
                >
                  {filteredCategories.map((c) => {
                    const active = category === c.id;
                    return (
                      <Pressable
                        key={c.id}
                        style={[styles.catChip, active && styles.catChipActive]}
                        onPress={() => {
                          setCategory(c.id);
                          setShowCategories(false);
                        }}
                      >
                        <MaterialCommunityIcons
                          name={c.icon as never}
                          size={15}
                          color={active ? SAGE.accent : c.color}
                        />
                        <Text
                          style={[
                            styles.catChipText,
                            active && styles.catChipTextActive,
                            { fontFamily: getFontFamily(lang, 'semibold') },
                          ]}
                        >
                          {t(c.i18nKey)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}

              {showNoteInput ? (
                <View style={styles.noteInputWrap}>
                  <MaterialCommunityIcons name="text-short" size={16} color={SAGE.accent} />
                  <TextInput
                    style={styles.noteInput}
                    value={note}
                    onChangeText={setNote}
                    placeholder={t('balanceModal.notePlaceholder')}
                    placeholderTextColor={SAGE.muted}
                    autoFocus={Platform.OS !== 'web'}
                    returnKeyType="done"
                    onSubmitEditing={closeNoteEditor}
                  />
                  <Pressable onPress={closeNoteEditor} hitSlop={8}>
                    <MaterialCommunityIcons name="check" size={18} color={SAGE.accent} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  style={styles.noteTrigger}
                  onPress={() => setShowNoteInput(true)}
                  accessibilityRole="button"
                >
                  <Text style={styles.metaDot}>•</Text>
                  <MaterialCommunityIcons name="text-short" size={16} color={SAGE.muted} />
                  <Text style={[styles.metaText, { fontFamily: getFontFamily(lang, 'medium') }]}>
                    {note.trim() || t('balanceModal.addNote')}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {mode === 'transfer' && (
            <View style={styles.metaBlock}>
              <Pressable
                style={styles.transferPill}
                onPress={() =>
                  setTransferDir((d) => (d === 'cash_to_upi' ? 'upi_to_cash' : 'cash_to_upi'))
                }
                accessibilityRole="button"
              >
                <MaterialCommunityIcons name="swap-horizontal" size={18} color={SAGE.accent} />
                <Text
                  style={[styles.transferPillText, { fontFamily: getFontFamily(lang, 'bold') }]}
                >
                  {transferDir === 'cash_to_upi'
                    ? t('balanceModal.cashToUpi')
                    : t('balanceModal.upiToCash')}
                </Text>
                <Text style={styles.transferHint}>({t('balanceModal.tapToFlip')})</Text>
              </Pressable>
            </View>
          )}

          {mode === 'set_balance' && (
            <View style={styles.metaBlock}>
              <View style={styles.walletToggleRow}>
                <Pressable
                  style={[
                    styles.walletToggleBtn,
                    editWalletKind === 'cash' && styles.walletToggleBtnActive,
                  ]}
                  onPress={() => handleSwitchEditWallet('cash')}
                >
                  <MaterialCommunityIcons
                    name="cash"
                    size={16}
                    color={editWalletKind === 'cash' ? SAGE.accent : SAGE.muted}
                  />
                  <Text
                    style={[
                      styles.walletToggleText,
                      editWalletKind === 'cash' && styles.walletToggleTextActive,
                      { fontFamily: getFontFamily(lang, 'semibold') },
                    ]}
                  >
                    {t('common.cash')} ({formatINR(wallets.cashPaise)})
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.walletToggleBtn,
                    editWalletKind === 'upi' && styles.walletToggleBtnActive,
                  ]}
                  onPress={() => handleSwitchEditWallet('upi')}
                >
                  <MaterialCommunityIcons
                    name="bank-outline"
                    size={16}
                    color={editWalletKind === 'upi' ? SAGE.accent : SAGE.muted}
                  />
                  <Text
                    style={[
                      styles.walletToggleText,
                      editWalletKind === 'upi' && styles.walletToggleTextActive,
                      { fontFamily: getFontFamily(lang, 'semibold') },
                    ]}
                  >
                    UPI ({formatINR(wallets.digitalPaise)})
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </ScrollView>

        {/* Built-in Calculator Keypad (hidden while system keyboard / note input is open) */}
        {!hideKeypad && (
        <View style={styles.keypad}>
          {[
            ['7', '8', '9', '+'],
            ['4', '5', '6', '-'],
            ['1', '2', '3', '×'],
            ['.', '0', 'BACK', '÷'],
          ].map((row, rIdx) => (
            <View key={rIdx} style={styles.keypadRow}>
              {row.map((key) => {
                if (isOp(key)) {
                  return (
                    <Pressable
                      key={key}
                      onPress={() => handleOperator(key)}
                      style={({ pressed }) => [styles.opKey, pressed && styles.keyPressed]}
                      accessibilityRole="button"
                      accessibilityLabel={key}
                    >
                      <Text style={styles.opKeyText}>{key === '-' ? '−' : key}</Text>
                    </Pressable>
                  );
                }
                if (key === 'BACK') {
                  return (
                    <Pressable
                      key={key}
                      onPress={handleBackspace}
                      onLongPress={handleClear}
                      style={({ pressed }) => [styles.digitKey, pressed && styles.keyPressed]}
                      accessibilityRole="button"
                      accessibilityLabel="Backspace"
                    >
                      <MaterialCommunityIcons
                        name="backspace-outline"
                        size={26}
                        color={SAGE.textDark}
                      />
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={key}
                    onPress={() => handleDigit(key)}
                    style={({ pressed }) => [styles.digitKey, pressed && styles.keyPressed]}
                    accessibilityRole="button"
                    accessibilityLabel={key}
                  >
                    <Text style={styles.digitKeyText}>{key}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        )}

        {/* Bottom Action Row: Collapse Chevron + Wide Pill Save */}
        <View style={styles.bottomBar}>
          <Pressable
            onPress={hideKeypad ? closeNoteEditor : onClose}
            style={({ pressed }) => [styles.dismissCircle, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
          >
            <MaterialCommunityIcons name="chevron-down" size={26} color={SAGE.textDark} />
          </Pressable>

          <Pressable
            onPress={() => void handleSave()}
            style={({ pressed }) => [
              styles.savePill,
              canSave && styles.savePillReady,
              pressed && { opacity: 0.9 },
            ]}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="check" size={20} color={brutal.ink} />
            <Text style={[styles.savePillText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
              {t('common.save')}
            </Text>
          </Pressable>
        </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const SAGE = {
  bg: brutal.canvas,
  card: brutal.card,
  pillActive: brutal.yellow,
  opBg: brutal.teal,
  accent: brutal.ink,
  saveMuted: brutal.muted,
  saveReady: brutal.mint,
  textDark: brutal.ink,
  muted: '#52525B',
  border: brutal.ink,
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: SAGE.bg,
  },
  flex: {
    flex: 1,
  },
  centerScroll: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: brutal.card,
    borderBottomWidth: 3,
    borderBottomColor: brutal.ink,
  },
  headerIconBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    backgroundColor: brutal.yellow,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(2),
  },
  headerTitle: {
    flex: 1,
    fontSize: 19,
    color: brutal.ink,
    marginLeft: spacing.sm,
    letterSpacing: -0.3,
  },
  modeTabsWrap: {
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  modeTabsRow: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    alignItems: 'center',
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: brutal.card,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: 16,
    height: 42,
    ...brutalShadow(3),
  },
  modePillActive: {
    backgroundColor: brutal.yellow,
  },
  modePillText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    letterSpacing: 0.3,
  },
  modePillTextActive: {
    color: brutal.ink,
  },
  centerStage: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  heroAmount: {
    fontSize: 52,
    fontFamily: typography.fontBold,
    color: brutal.ink,
    letterSpacing: -1,
    textAlign: 'center',
  },
  calcPreviewText: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontBold,
    color: brutal.ink,
    backgroundColor: brutal.mint,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    paddingHorizontal: 14,
    paddingVertical: 3,
    marginTop: -4,
  },
  balanceSubtle: {
    fontSize: typography.sizes.xs,
    color: '#27272A',
    textAlign: 'center',
  },
  quickScroll: {
    flexGrow: 0,
    marginTop: spacing.xs,
  },
  quickRow: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
  },
  quickChip: {
    backgroundColor: brutal.card,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(2),
  },
  quickChipPressed: {
    backgroundColor: brutal.mint,
  },
  quickChipText: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  metaBlock: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: brutal.card,
  },
  metaText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  metaTextStrong: {
    color: brutal.ink,
  },
  metaDot: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
  },
  catChipRow: {
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: brutal.card,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    paddingHorizontal: 14,
    height: 36,
  },
  catChipActive: {
    backgroundColor: brutal.yellow,
  },
  catChipText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  catChipTextActive: {
    color: brutal.ink,
  },
  noteTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: brutal.card,
  },
  noteInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: brutal.card,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: 16,
    height: 44,
    width: '92%',
    maxWidth: 340,
    ...brutalShadow(3),
  },
  noteInput: {
    flex: 1,
    fontSize: typography.sizes.sm,
    color: brutal.ink,
    fontFamily: typography.fontBold,
    paddingVertical: 0,
  },
  transferPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: brutal.sky,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: 18,
    height: 44,
    ...brutalShadow(3),
  },
  transferPillText: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
  },
  transferHint: {
    fontSize: typography.sizes.xs,
    color: '#18181B',
  },
  walletToggleRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  walletToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: brutal.card,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: 16,
    height: 42,
  },
  walletToggleBtnActive: {
    backgroundColor: brutal.mint,
  },
  walletToggleText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  walletToggleTextActive: {
    color: brutal.ink,
  },
  errorText: {
    color: colors.danger,
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    textAlign: 'center',
  },
  keypad: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: 8,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 8,
  },
  digitKey: {
    flex: 1,
    height: 56,
    borderRadius: 20,
    backgroundColor: brutal.card,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(2),
  },
  digitKeyText: {
    fontSize: 26,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  opKey: {
    flex: 1,
    height: 56,
    borderRadius: 20,
    backgroundColor: brutal.teal,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(2),
  },
  opKeyText: {
    fontSize: 26,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  keyPressed: {
    backgroundColor: brutal.yellow,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
  },
  dismissCircle: {
    width: 54,
    height: 54,
    borderRadius: 999,
    backgroundColor: brutal.coral,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...brutalShadow(3),
  },
  savePill: {
    flex: 1,
    height: 54,
    borderRadius: 999,
    backgroundColor: brutal.muted,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...brutalShadow(3),
  },
  savePillReady: {
    backgroundColor: brutal.mint,
  },
  savePillText: {
    fontSize: typography.sizes.md,
    color: brutal.ink,
  },
});
