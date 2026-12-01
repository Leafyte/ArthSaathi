import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { formatINR, parseRupeeInputToPaise } from '../core';
import { useFinanceStore } from '../store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '../theme';

interface EditBalanceModalProps {
  visible: boolean;
  onClose: () => void;
}

function paiseToEditableText(paise: number): string {
  const safe = Math.max(0, Math.trunc(paise));
  if (safe % 100 === 0) return String(safe / 100);
  return (safe / 100).toFixed(2);
}

export function EditBalanceModal({ visible, onClose }: EditBalanceModalProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const wallets = useFinanceStore((s) => s.wallets);
  const setWallets = useFinanceStore((s) => s.setWallets);

  const [wasVisible, setWasVisible] = useState(false);
  const [cashText, setCashText] = useState(() => paiseToEditableText(wallets.cashPaise));
  const [upiText, setUpiText] = useState(() => paiseToEditableText(wallets.digitalPaise));
  const [error, setError] = useState<string | null>(null);

  if (visible && !wasVisible) {
    setWasVisible(true);
    setCashText(paiseToEditableText(wallets.cashPaise));
    setUpiText(paiseToEditableText(wallets.digitalPaise));
    setError(null);
  } else if (!visible && wasVisible) {
    setWasVisible(false);
  }

  const previewCash = cashText.trim() === '' ? 0 : (parseRupeeInputToPaise(cashText) ?? 0);
  const previewUpi = upiText.trim() === '' ? 0 : (parseRupeeInputToPaise(upiText) ?? 0);
  const previewTotal = previewCash + previewUpi;

  const handleSave = async () => {
    setError(null);
    const parsedCash = cashText.trim() === '' ? 0 : parseRupeeInputToPaise(cashText);
    const parsedUpi = upiText.trim() === '' ? 0 : parseRupeeInputToPaise(upiText);
    if (parsedCash === null || parsedUpi === null) {
      setError(t('home.invalidBalance'));
      return;
    }
    await setWallets({ cashPaise: parsedCash, digitalPaise: parsedUpi });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('home.editBalanceTitle')}
            </Text>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.textPrimary} />
            </Pressable>
          </View>

          <Text style={[styles.sub, { fontFamily: getFontFamily(lang, 'regular') }]}>
            {t('home.editBalanceSub')}
          </Text>

          <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('onboarding.cashInHand')}
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={cashText}
            onChangeText={(val) => {
              setCashText(val);
              if (error) setError(null);
            }}
            placeholder="0"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('onboarding.upiBalance')}
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={upiText}
            onChangeText={(val) => {
              setUpiText(val);
              if (error) setError(null);
            }}
            placeholder="0"
            placeholderTextColor={colors.textMuted}
          />

          <View style={styles.previewBox}>
            <Text style={[styles.previewLabel, { fontFamily: getFontFamily(lang, 'medium') }]}>
              {t('home.newTotalBalance')}
            </Text>
            <Text style={styles.previewAmount}>{formatINR(previewTotal)}</Text>
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}

          <View style={styles.actionsRow}>
            <Pressable style={styles.cancelBtn} onPress={onClose} accessibilityRole="button">
              <Text style={[styles.cancelText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('common.cancel')}
              </Text>
            </Pressable>
            <Pressable
              style={styles.saveBtn}
              onPress={() => void handleSave()}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name="check" size={20} color={colors.onPrimary} />
              <Text style={[styles.saveText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('common.save')}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: typography.sizes.lg,
    color: colors.textPrimary,
    flex: 1,
  },
  closeBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sub: {
    fontSize: typography.sizes.sm,
    color: colors.textSecondary,
    lineHeight: 20,
    marginTop: -spacing.xs,
  },
  label: {
    fontSize: typography.sizes.sm,
    color: colors.textPrimary,
  },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    fontSize: typography.sizes.lg,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    fontFamily: typography.fontBold,
  },
  previewBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  previewLabel: {
    fontSize: typography.sizes.sm,
    color: colors.primary,
  },
  previewAmount: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontBold,
    color: colors.primary,
  },
  errorText: {
    color: colors.danger,
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontSemiBold,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  cancelBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  cancelText: {
    fontSize: typography.sizes.sm,
    color: colors.textSecondary,
  },
  saveBtn: {
    flex: 1.4,
    flexDirection: 'row',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontSize: typography.sizes.md,
    color: colors.onPrimary,
  },
});
