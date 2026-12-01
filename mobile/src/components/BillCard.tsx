import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CoreBill, diffDaysIso, formatINR, getTodayIso, parseRupeeInputToPaise } from '../core';
import { colors, getFontFamily, MIN_TOUCH_TARGET, radii, spacing, typography } from '../theme';

interface BillCardProps {
  bill: CoreBill;
  onLockReserve: (id: string, addPaise: number) => void;
  onMarkPaid: (id: string) => void;
  onDelete: (id: string) => void;
}

export const BillCard = memo(function BillCard({
  bill,
  onLockReserve,
  onMarkPaid,
  onDelete,
}: BillCardProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [showLockInput, setShowLockInput] = useState(false);
  const [lockAmountText, setLockAmountText] = useState('');

  const daysUntil = diffDaysIso(getTodayIso(), bill.dueDate);
  const remainingPaise = Math.max(0, bill.amountPaise - bill.reservedPaise);
  const progress =
    bill.amountPaise > 0 ? Math.min(1, bill.reservedPaise / bill.amountPaise) : 0;
  const isPaid = bill.status === 'paid';
  const isUrgent = !isPaid && daysUntil <= 3;

  const handleConfirmLock = () => {
    const parsed = parseRupeeInputToPaise(lockAmountText);
    if (!parsed || parsed <= 0) return;
    onLockReserve(bill.id, parsed);
    setLockAmountText('');
    setShowLockInput(false);
  };

  const countdownLabel = isPaid
    ? t('bills.paidBadge')
    : daysUntil < 0
      ? t('bills.overdue', { days: Math.abs(daysUntil) })
      : daysUntil === 0
        ? t('bills.dueToday')
        : t('bills.dueIn', { days: daysUntil });

  return (
    <View style={[styles.card, isPaid && styles.cardPaid]}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {bill.title}
          </Text>
          <View
            style={[
              styles.countdownBadge,
              isPaid
                ? styles.badgePaid
                : isUrgent
                  ? styles.badgeUrgent
                  : styles.badgeNormal,
            ]}
          >
            <Text
              style={[
                styles.countdownText,
                {
                  color: isPaid
                    ? colors.success
                    : isUrgent
                      ? colors.danger
                      : colors.primary,
                  fontFamily: getFontFamily(lang, 'bold'),
                },
              ]}
            >
              {countdownLabel}
            </Text>
          </View>
        </View>
        <Text style={styles.amount}>{formatINR(bill.amountPaise)}</Text>
      </View>

      {/* Progress bar of reserved amount */}
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: isPaid || progress >= 1 ? colors.success : colors.primary,
            },
          ]}
        />
      </View>

      <View style={styles.progressMeta}>
        <Text style={[styles.reservedText, { fontFamily: getFontFamily(lang, 'medium') }]}>
          {t('bills.reservedOf', {
            reserved: formatINR(bill.reservedPaise),
            total: formatINR(bill.amountPaise),
          })}
        </Text>
        <Text style={styles.dueDateText}>{bill.dueDate}</Text>
      </View>

      {!isPaid && showLockInput && (
        <View style={styles.lockBox}>
          <View style={styles.lockInputRow}>
            <TextInput
              style={styles.lockInput}
              keyboardType="numeric"
              placeholder={t('bills.lockInputPlaceholder', {
                remaining: formatINR(remainingPaise),
              })}
              placeholderTextColor={colors.textMuted}
              value={lockAmountText}
              onChangeText={setLockAmountText}
            />
            <Pressable
              style={styles.lockConfirmBtn}
              onPress={handleConfirmLock}
              accessibilityRole="button"
            >
              <Text
                style={[
                  styles.lockConfirmText,
                  { fontFamily: getFontFamily(lang, 'bold') },
                ]}
              >
                {t('bills.lockConfirm')}
              </Text>
            </Pressable>
          </View>
          <View style={styles.quickAmtRow}>
            {[100, 500, 1000].map((rs) => (
              <Pressable
                key={rs}
                style={styles.quickAmtChip}
                onPress={() => setLockAmountText(String(rs))}
              >
                <Text style={styles.quickAmtText}>+₹{rs}</Text>
              </Pressable>
            ))}
            {remainingPaise > 0 && (
              <Pressable
                style={styles.quickAmtChip}
                onPress={() =>
                  setLockAmountText(
                    remainingPaise % 100 === 0
                      ? String(remainingPaise / 100)
                      : (remainingPaise / 100).toFixed(2),
                  )
                }
              >
                <Text style={styles.quickAmtText}>{t('bills.lockFullRemaining')}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      {!isPaid && (
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.actionBtn, styles.lockBtn]}
            onPress={() => setShowLockInput((v) => !v)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons
              name={showLockInput ? 'close' : 'lock-plus-outline'}
              size={18}
              color={colors.primary}
            />
            <Text
              style={[
                styles.actionText,
                { color: colors.primary, fontFamily: getFontFamily(lang, 'bold') },
              ]}
            >
              {showLockInput ? t('common.cancel') : t('bills.lockCustom')}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.actionBtn, styles.paidBtn]}
            onPress={() => onMarkPaid(bill.id)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="check-circle-outline" size={18} color={colors.onSuccess} />
            <Text
              style={[
                styles.actionText,
                { color: colors.onSuccess, fontFamily: getFontFamily(lang, 'bold') },
              ]}
            >
              {t('bills.markPaid')}
            </Text>
          </Pressable>

          <Pressable
            style={styles.deleteBtn}
            onPress={() => onDelete(bill.id)}
            accessibilityRole="button"
            accessibilityLabel={t('common.delete')}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  cardPaid: {
    opacity: 0.72,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  titleWrap: {
    flex: 1,
    gap: 6,
  },
  title: {
    fontSize: typography.sizes.lg,
    color: colors.textPrimary,
  },
  countdownBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  badgeNormal: { backgroundColor: colors.primaryLight },
  badgeUrgent: { backgroundColor: colors.dangerLight },
  badgePaid: { backgroundColor: colors.successLight },
  countdownText: {
    fontSize: typography.sizes.xs,
  },
  amount: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontBold,
    color: colors.textPrimary,
  },
  progressTrack: {
    height: 10,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reservedText: {
    fontSize: typography.sizes.xs,
    color: colors.textSecondary,
  },
  dueDateText: {
    fontSize: typography.sizes.xs,
    color: colors.textMuted,
    fontFamily: typography.fontMedium,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
  },
  lockBtn: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  paidBtn: {
    backgroundColor: colors.success,
  },
  actionText: {
    fontSize: typography.sizes.xs,
  },
  deleteBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  lockBox: {
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  lockInputRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
  },
  lockInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    fontSize: typography.sizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    fontFamily: typography.fontBold,
  },
  lockConfirmBtn: {
    backgroundColor: colors.primary,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockConfirmText: {
    fontSize: typography.sizes.sm,
    color: colors.onPrimary,
  },
  quickAmtRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  quickAmtChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickAmtText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: colors.primary,
  },
});
