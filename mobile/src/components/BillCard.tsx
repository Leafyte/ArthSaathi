import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CoreBill, diffDaysIso, formatINR, getTodayIso, parseRupeeInputToPaise } from '../core';
import {
  brutal,
  colors,
  getFontFamily,
  headingCaps,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
} from '../theme';
import { BrutalButton, BrutalCard } from './Brutal';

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

  const badgeBg = isPaid ? brutal.mint : isUrgent ? brutal.coral : brutal.yellow;

  return (
    <BrutalCard
      bg={brutal.card}
      style={isPaid ? styles.cardPaid : undefined}
      contentStyle={styles.cardContent}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text
            style={[
              styles.title,
              { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
            ]}
          >
            {bill.title}
          </Text>
          <View style={[styles.countdownBadge, { backgroundColor: badgeBg }]}>
            <Text
              style={[
                styles.countdownText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {countdownLabel}
            </Text>
          </View>
        </View>
        <Text style={styles.amount}>{formatINR(bill.amountPaise)}</Text>
      </View>

      {/* Thick Neo-Brutalist Progress Bar */}
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: isPaid || progress >= 1 ? brutal.mint : brutal.teal,
            },
          ]}
        />
      </View>

      <View style={styles.progressMeta}>
        <Text style={[styles.reservedText, { fontFamily: getFontFamily(lang, 'bold') }]}>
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
            <BrutalButton
              onPress={handleConfirmLock}
              bg={brutal.mint}
              offset={2}
              contentStyle={styles.lockConfirmBtn}
            >
              <Text
                style={[
                  styles.lockConfirmText,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {t('bills.lockConfirm')}
              </Text>
            </BrutalButton>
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
                style={[styles.quickAmtChip, { backgroundColor: brutal.yellow }]}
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

      {!isPaid ? (
        <View style={styles.actionsRow}>
          <BrutalButton
            bg={brutal.yellow}
            offset={2}
            style={styles.flexBtn}
            contentStyle={styles.actionBtn}
            onPress={() => setShowLockInput((v) => !v)}
          >
            <MaterialCommunityIcons
              name={showLockInput ? 'close' : 'lock-plus-outline'}
              size={18}
              color={brutal.ink}
            />
            <Text
              style={[
                styles.actionText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {showLockInput ? t('common.cancel') : t('bills.lockCustom')}
            </Text>
          </BrutalButton>

          <BrutalButton
            bg={brutal.mint}
            offset={2}
            style={styles.flexBtn}
            contentStyle={styles.actionBtn}
            onPress={() => onMarkPaid(bill.id)}
          >
            <MaterialCommunityIcons name="check-circle-outline" size={18} color={brutal.ink} />
            <Text
              style={[
                styles.actionText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('bills.markPaid')}
            </Text>
          </BrutalButton>

          <BrutalButton
            bg={brutal.coral}
            offset={2}
            contentStyle={styles.deleteBtn}
            onPress={() => onDelete(bill.id)}
            accessibilityLabel={t('common.delete')}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={brutal.ink} />
          </BrutalButton>
        </View>
      ) : (
        <View style={[styles.actionsRow, { justifyContent: 'flex-end' }]}>
          <BrutalButton
            bg={brutal.coral}
            offset={2}
            contentStyle={styles.deleteBtn}
            onPress={() => onDelete(bill.id)}
            accessibilityLabel={t('common.delete')}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={brutal.ink} />
          </BrutalButton>
        </View>
      )}
    </BrutalCard>
  );
});

const styles = StyleSheet.create({
  cardContent: {
    padding: spacing.lg,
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
    color: brutal.ink,
  },
  countdownBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
  },
  countdownText: {
    fontSize: 11,
    color: brutal.ink,
  },
  amount: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  progressTrack: {
    height: 14,
    backgroundColor: brutal.muted,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reservedText: {
    fontSize: typography.sizes.xs,
    color: '#27272A',
  },
  dueDateText: {
    fontSize: typography.sizes.xs,
    color: '#52525B',
    fontFamily: typography.fontBold,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  flexBtn: {
    flex: 1,
  },
  actionBtn: {
    minHeight: MIN_TOUCH_TARGET - 4,
    paddingHorizontal: spacing.sm,
  },
  actionText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  deleteBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
  },
  lockBox: {
    backgroundColor: brutal.canvas,
    padding: spacing.sm,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 18,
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
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET - 4,
    fontSize: typography.sizes.md,
    color: brutal.ink,
    backgroundColor: brutal.card,
    fontFamily: typography.fontBold,
  },
  lockConfirmBtn: {
    minHeight: MIN_TOUCH_TARGET - 4,
    paddingHorizontal: spacing.md,
  },
  lockConfirmText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
  },
  quickAmtRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  quickAmtChip: {
    flex: 1,
    minHeight: 34,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
    backgroundColor: brutal.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickAmtText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
});
