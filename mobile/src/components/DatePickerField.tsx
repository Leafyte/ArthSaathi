import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getTodayIso } from '../core';
import { brutal, colors, getFontFamily, MIN_TOUCH_TARGET, spacing, typography } from '../theme';
import { brutalShadow } from './Brutal';

interface DatePickerFieldProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (nextIso: string) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseIso(iso: string): { year: number; month: number; day: number } {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return {
      year: Number.parseInt(m[1], 10),
      month: Number.parseInt(m[2], 10) - 1,
      day: Number.parseInt(m[3], 10),
    };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isoOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toIso(d.getFullYear(), d.getMonth(), d.getDate());
}

export function DatePickerField({ label, value, onChange }: DatePickerFieldProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const todayIso = getTodayIso();

  const [open, setOpen] = useState(false);
  const initial = parseIso(value);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);

  const openPicker = () => {
    const parsed = parseIso(value);
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    setOpen(true);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const handleSelectDay = (day: number) => {
    onChange(toIso(viewYear, viewMonth, day));
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={[styles.label, { fontFamily: getFontFamily(lang, 'semibold') }]}>{label}</Text>
      ) : null}

      <Pressable
        style={styles.trigger}
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={label ?? 'Choose date'}
      >
        <MaterialCommunityIcons name="calendar-month-outline" size={20} color={colors.primary} />
        <Text style={styles.triggerValue}>{value}</Text>
        <MaterialCommunityIcons name="chevron-down" size={20} color={colors.textSecondary} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <View style={styles.monthHeader}>
              <Pressable onPress={prevMonth} style={styles.navBtn} accessibilityRole="button">
                <MaterialCommunityIcons name="chevron-left" size={24} color={colors.primary} />
              </Pressable>
              <Text style={styles.monthTitle}>
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <Pressable onPress={nextMonth} style={styles.navBtn} accessibilityRole="button">
                <MaterialCommunityIcons name="chevron-right" size={24} color={colors.primary} />
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS.map((wd) => (
                <Text key={wd} style={styles.weekDay}>
                  {wd}
                </Text>
              ))}
            </View>

            <View style={styles.grid}>
              {calendarCells.map((day, idx) => {
                if (day === null) {
                  return <View key={`empty-${idx}`} style={styles.dayCell} />;
                }
                const cellIso = toIso(viewYear, viewMonth, day);
                const isSelected = cellIso === value;
                const isToday = cellIso === todayIso;
                return (
                  <Pressable
                    key={cellIso}
                    style={[
                      styles.dayCell,
                      isToday && !isSelected && styles.dayToday,
                      isSelected && styles.daySelected,
                    ]}
                    onPress={() => handleSelectDay(day)}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.dayText,
                        isToday && !isSelected && styles.dayTodayText,
                        isSelected && styles.daySelectedText,
                      ]}
                    >
                      {day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Quick jump chips */}
            <View style={styles.quickRow}>
              {[
                { label: t('common.today'), days: 0 },
                { label: '+3d', days: 3 },
                { label: '+7d', days: 7 },
                { label: '+15d', days: 15 },
                { label: '+30d', days: 30 },
              ].map((q) => (
                <Pressable
                  key={q.days}
                  style={styles.quickChip}
                  onPress={() => {
                    onChange(isoOffset(q.days));
                    setOpen(false);
                  }}
                >
                  <Text style={styles.quickChipText}>{q.label}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={styles.closeBtn} onPress={() => setOpen(false)}>
              <Text style={styles.closeText}>{t('common.cancel')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontSize: typography.sizes.xs, color: brutal.ink },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    minHeight: MIN_TOUCH_TARGET,
    backgroundColor: brutal.canvas,
    gap: spacing.sm,
  },
  triggerValue: {
    flex: 1,
    fontSize: typography.sizes.md,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 10, 0.65)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  dialog: {
    backgroundColor: brutal.card,
    borderRadius: 24,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 3,
    borderColor: brutal.ink,
    ...brutalShadow(6),
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: MIN_TOUCH_TARGET - 4,
    height: MIN_TOUCH_TARGET - 4,
    borderRadius: 999,
    backgroundColor: brutal.yellow,
    borderWidth: 2,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontSize: typography.sizes.lg,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekDay: {
    flex: 1,
    textAlign: 'center',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: '#27272A',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    height: 42,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayToday: {
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: brutal.yellow,
  },
  daySelected: {
    backgroundColor: brutal.ink,
  },
  dayText: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  dayTodayText: {
    color: brutal.ink,
    fontFamily: typography.fontBold,
  },
  daySelectedText: {
    color: brutal.yellow,
    fontFamily: typography.fontBold,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 6,
  },
  quickChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: brutal.ink,
    backgroundColor: brutal.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  closeBtn: {
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: 999,
    backgroundColor: brutal.canvas,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
});
