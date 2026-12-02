import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CoreTransaction, formatINR, getCategoryMeta } from '../core';
import { brutal, colors, getFontFamily, headingCaps, spacing, typography } from '../theme';
import { BrutalCard } from './Brutal';

interface TransactionRowProps {
  item: CoreTransaction;
  onDelete: (id: string) => void;
}

export const TransactionRow = memo(function TransactionRow({
  item,
  onDelete,
}: TransactionRowProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const meta = getCategoryMeta(item.category);
  const isIncome = item.type === 'income';

  const sourceLabel =
    item.source === 'voice'
      ? t('ledger.sourceVoice')
      : item.source === 'sms'
        ? t('ledger.sourceSms')
        : t('ledger.sourceManual');

  return (
    <BrutalCard offset={3} borderWidth={2.5} radius={20} bg={brutal.card} contentStyle={styles.row}>
      <View
        style={[
          styles.iconSquare,
          { backgroundColor: isIncome ? brutal.mint : brutal.coral },
        ]}
      >
        <MaterialCommunityIcons name={meta.icon as never} size={22} color={brutal.ink} />
      </View>

      <View style={styles.body}>
        <Text
          style={[
            styles.categoryTitle,
            { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
          ]}
          numberOfLines={1}
        >
          {t(meta.i18nKey)}
        </Text>
        <View style={styles.metaRow}>
          <View style={styles.modeTag}>
            <Text style={[styles.metaTagText, { fontFamily: getFontFamily(lang, 'bold') }]}>
              {item.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
            </Text>
          </View>
          <Text style={[styles.sourceText, { fontFamily: getFontFamily(lang, 'medium') }]}>
            {sourceLabel}
          </Text>
          {item.note ? (
            <Text
              style={[styles.noteText, { fontFamily: getFontFamily(lang, 'medium') }]}
              numberOfLines={1}
            >
              • {item.note}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.right}>
        <Text
          style={[
            styles.amount,
            { color: isIncome ? colors.success : colors.danger },
          ]}
        >
          {formatINR(isIncome ? item.amountPaise : -item.amountPaise, { showSign: true })}
        </Text>
        <Pressable
          onPress={() => onDelete(item.id)}
          style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={t('common.delete')}
          hitSlop={10}
        >
          <MaterialCommunityIcons name="trash-can-outline" size={17} color={brutal.ink} />
        </Pressable>
      </View>
    </BrutalCard>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    gap: spacing.md,
  },
  iconSquare: {
    width: 44,
    height: 44,
    borderRadius: 999,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 4,
  },
  categoryTitle: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
    letterSpacing: 0.2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'nowrap',
  },
  modeTag: {
    backgroundColor: brutal.yellow,
    borderWidth: 1.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  metaTagText: {
    fontSize: 10,
    color: brutal.ink,
  },
  sourceText: {
    fontSize: typography.sizes.xs,
    color: '#27272A',
  },
  noteText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    color: '#52525B',
  },
  right: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontBold,
  },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: '#FFE4E0',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
