import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CoreEarningGoal, diffDaysIso, formatINR, getTodayIso } from '../core';
import { brutal, colors, getFontFamily, MIN_TOUCH_TARGET, spacing, typography } from '../theme';
import { brutalShadow } from './Brutal';

interface EarningGoalCardProps {
  goal: CoreEarningGoal;
  onAddProgress: (id: string, addPaise: number) => void;
  onMarkCompleted: (id: string) => void;
  onDelete: (id: string) => void;
}

function format12HourTime(hhmm: string): string {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm;
  const h = Number.parseInt(match[1], 10);
  const m = match[2];
  if (!Number.isFinite(h) || h < 0 || h > 23) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${suffix}`;
}

export const EarningGoalCard = memo(function EarningGoalCard({
  goal,
  onAddProgress,
  onMarkCompleted,
  onDelete,
}: EarningGoalCardProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  const daysUntil = diffDaysIso(getTodayIso(), goal.targetDate);
  const progress =
    goal.targetPaise > 0 ? Math.min(1, goal.earnedPaise / goal.targetPaise) : 0;
  const isCompleted = goal.status === 'completed';
  const isUrgent = !isCompleted && daysUntil <= 1;

  const countdownLabel = isCompleted
    ? t('bills.achievedBadge')
    : daysUntil < 0
      ? t('bills.overdue', { days: Math.abs(daysUntil) })
      : daysUntil === 0
        ? t('bills.dueToday')
        : t('bills.dueIn', { days: daysUntil });

  const formattedTime = format12HourTime(goal.targetTime);

  return (
    <View style={[styles.card, isCompleted && styles.cardDone]}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { fontFamily: getFontFamily(lang, 'bold') }]}>
            {goal.title}
          </Text>
          <View style={styles.badgesRow}>
            <View
              style={[
                styles.countdownBadge,
                isCompleted
                  ? styles.badgeDone
                  : isUrgent
                    ? styles.badgeUrgent
                    : styles.badgeNormal,
              ]}
            >
              <Text
                style={[
                  styles.countdownText,
                  {
                    color: isCompleted
                      ? colors.success
                      : isUrgent
                        ? colors.amber
                        : colors.primary,
                    fontFamily: getFontFamily(lang, 'bold'),
                  },
                ]}
              >
                {countdownLabel}
              </Text>
            </View>
            <View style={styles.dateTimeChip}>
              <MaterialCommunityIcons name="clock-outline" size={13} color={colors.textSecondary} />
              <Text style={styles.dateTimeText}>
                {t('bills.targetBy', { date: goal.targetDate, time: formattedTime })}
              </Text>
            </View>
          </View>
        </View>
        <Text style={styles.amount}>{formatINR(goal.targetPaise)}</Text>
      </View>

      {/* Progress bar */}
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: colors.success,
            },
          ]}
        />
      </View>

      <View style={styles.progressMeta}>
        <Text style={[styles.earnedText, { fontFamily: getFontFamily(lang, 'medium') }]}>
          {t('bills.earnedOf', {
            earned: formatINR(goal.earnedPaise),
            total: formatINR(goal.targetPaise),
          })}
        </Text>
        <Text style={styles.pctText}>{Math.round(progress * 100)}%</Text>
      </View>

      {!isCompleted ? (
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.actionBtn, styles.progressBtn]}
            onPress={() => onAddProgress(goal.id, 10_000)} // +Rs 100
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="cash-plus" size={18} color={colors.primary} />
            <Text
              style={[
                styles.actionText,
                { color: colors.primary, fontFamily: getFontFamily(lang, 'bold') },
              ]}
            >
              {t('bills.addProgress')}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.actionBtn, styles.doneBtn]}
            onPress={() => onMarkCompleted(goal.id)}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="trophy-outline" size={18} color={colors.onSuccess} />
            <Text
              style={[
                styles.actionText,
                { color: colors.onSuccess, fontFamily: getFontFamily(lang, 'bold') },
              ]}
            >
              {t('bills.markAchieved')}
            </Text>
          </Pressable>

          <Pressable
            style={styles.deleteBtn}
            onPress={() => onDelete(goal.id)}
            accessibilityRole="button"
            accessibilityLabel={t('common.delete')}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={brutal.ink} />
          </Pressable>
        </View>
      ) : (
        <View style={[styles.actionsRow, { justifyContent: 'flex-end' }]}>
          <Pressable
            style={styles.deleteBtn}
            onPress={() => onDelete(goal.id)}
            accessibilityRole="button"
            accessibilityLabel={t('common.delete')}
          >
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={brutal.ink} />
          </Pressable>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: brutal.card,
    borderRadius: 22,
    padding: spacing.lg,
    borderWidth: 3,
    borderColor: brutal.ink,
    gap: spacing.sm,
    ...brutalShadow(4),
  },
  cardDone: {
    opacity: 0.78,
    backgroundColor: '#E9FCEB',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  titleWrap: { flex: 1, gap: 6 },
  title: { fontSize: typography.sizes.lg, color: brutal.ink },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  countdownBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
  },
  badgeNormal: { backgroundColor: brutal.sky },
  badgeUrgent: { backgroundColor: brutal.yellow },
  badgeDone: { backgroundColor: brutal.mint },
  countdownText: { fontSize: typography.sizes.xs },
  dateTimeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: brutal.canvas,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: brutal.ink,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  dateTimeText: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    fontFamily: typography.fontBold,
  },
  amount: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  progressTrack: {
    height: 14,
    backgroundColor: brutal.muted,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  progressFill: { height: '100%', borderRadius: 999 },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  earnedText: { fontSize: typography.sizes.xs, color: '#27272A' },
  pctText: { fontSize: typography.sizes.xs, fontFamily: typography.fontBold, color: colors.success },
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
    minHeight: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    paddingHorizontal: spacing.sm,
    ...brutalShadow(2),
  },
  progressBtn: {
    backgroundColor: brutal.yellow,
  },
  doneBtn: { backgroundColor: colors.success },
  actionText: { fontSize: typography.sizes.xs },
  deleteBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: brutal.ink,
    backgroundColor: brutal.coral,
  },
});
