import React, { useMemo, useState } from 'react';
import {
  Alert,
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
import { exportIncomeStatementPdf } from '../services/pdfExport';
import { useFinanceStore } from '../store/useFinanceStore';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '../theme';

interface ExportPdfModalProps {
  visible: boolean;
  onClose: () => void;
}

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function ExportPdfModal({ visible, onClose }: ExportPdfModalProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const user = useFinanceStore((s) => s.user);
  const wallets = useFinanceStore((s) => s.wallets);
  const transactions = useFinanceStore((s) => s.transactions);
  const bills = useFinanceStore((s) => s.bills);
  const earningGoals = useFinanceStore((s) => s.earningGoals);

  const [fromDate, setFromDate] = useState(() => isoDateOffset(-30));
  const [toDate, setToDate] = useState(() => isoDateOffset(0));
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const matchedCount = useMemo(() => {
    const f = fromDate.trim();
    const to = toDate.trim();
    if (!DATE_RE.test(f) || !DATE_RE.test(to) || f > to) return 0;
    return transactions.filter((tx) => {
      const d = tx.occurredAt.slice(0, 10);
      return d >= f && d <= to;
    }).length;
  }, [transactions, fromDate, toDate]);

  const applyPreset = (daysBack: number) => {
    setError(null);
    setFromDate(isoDateOffset(-daysBack));
    setToDate(isoDateOffset(0));
  };

  const handleExport = async () => {
    setError(null);
    const f = fromDate.trim();
    const to = toDate.trim();

    if (!DATE_RE.test(f) || !DATE_RE.test(to)) {
      setError(t('pdf.invalidDateFormat'));
      return;
    }
    if (f > to) {
      setError(t('pdf.invalidDateOrder'));
      return;
    }

    setExporting(true);
    const payload = {
      userName: user?.name || 'ArthSaathi User',
      phone: user?.phone || '',
      occupation: user?.occupation || 'delivery_rider',
      fromDate: f,
      toDate: to,
      wallets,
      transactions,
      bills,
      earningGoals,
    };

    // Close the modal BEFORE launching Android's native Print/Share Activity to avoid window-focus errors
    onClose();
    setExporting(false);

    setTimeout(() => {
      void exportIncomeStatementPdf(payload).catch((err: unknown) => {
        const detail = err instanceof Error ? err.message : String(err);
        Alert.alert(t('pdf.title'), `${t('pdf.exportFailed')}\n\n${detail}`);
      });
    }, 250);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {t('pdf.title')}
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
            {t('pdf.subtitle')}
          </Text>

          {/* 1-Tap Quick Range Presets */}
          <View style={styles.presetRow}>
            {[
              { days: 7, label: t('pdf.preset7d') },
              { days: 30, label: t('pdf.preset30d') },
              { days: 90, label: t('pdf.preset3m') },
              { days: 180, label: t('pdf.preset6m') },
            ].map((p) => (
              <Pressable
                key={p.days}
                style={styles.presetChip}
                onPress={() => applyPreset(p.days)}
                accessibilityRole="button"
              >
                <Text style={[styles.presetText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('pdf.fromDate')}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
            value={fromDate}
            onChangeText={(v) => {
              setFromDate(v);
              if (error) setError(null);
            }}
          />

          <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('pdf.toDate')}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
            value={toDate}
            onChangeText={(v) => {
              setToDate(v);
              if (error) setError(null);
            }}
          />

          <View style={styles.summaryPill}>
            <MaterialCommunityIcons name="file-document-outline" size={18} color={colors.primary} />
            <Text style={[styles.summaryText, { fontFamily: getFontFamily(lang, 'semibold') }]}>
              {t('pdf.entriesPreview', {
                txCount: matchedCount,
                billCount: bills.length,
                goalCount: earningGoals.length,
              })}
            </Text>
          </View>

          {error && <Text style={styles.errorText}>{error}</Text>}

          <View style={styles.actionsRow}>
            <Pressable style={styles.cancelBtn} onPress={onClose} accessibilityRole="button">
              <Text style={[styles.cancelText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('common.cancel')}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.exportBtn, exporting && { opacity: 0.7 }]}
              disabled={exporting}
              onPress={() => void handleExport()}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name="file-pdf-box" size={20} color={colors.onPrimary} />
              <Text style={[styles.exportText, { fontFamily: getFontFamily(lang, 'bold') }]}>
                {t('pdf.generateBtn')}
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
  title: { fontSize: typography.sizes.lg, color: colors.textPrimary, flex: 1 },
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
  presetRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  presetChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  presetText: {
    fontSize: typography.sizes.xs,
    color: colors.primary,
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
    fontSize: typography.sizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    fontFamily: typography.fontBold,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    color: colors.textPrimary,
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
  cancelText: { fontSize: typography.sizes.sm, color: colors.textSecondary },
  exportBtn: {
    flex: 1.5,
    flexDirection: 'row',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportText: { fontSize: typography.sizes.sm, color: colors.onPrimary },
});
