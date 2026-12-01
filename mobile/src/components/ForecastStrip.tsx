import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { ForecastResult, formatINR } from '../core';
import { brutal, getFontFamily, headingCaps, spacing, typography } from '../theme';
import { BrutalCard } from './Brutal';

const DAY_LABELS_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_LABELS_KN = ['ಭಾ', 'ಸೋ', 'ಮಂ', 'ಬು', 'ಗು', 'ಶು', 'ಶ'];

interface ForecastStripProps {
  forecast: ForecastResult;
}

export function ForecastStrip({ forecast }: ForecastStripProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;

  if (forecast.status === 'insufficient_data') {
    return (
      <BrutalCard bg={brutal.card} contentStyle={styles.cardInner}>
        <View style={styles.headerStrip}>
          <Text
            style={[
              styles.title,
              { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
            ]}
          >
            {t('home.forecastTitle')}
          </Text>
        </View>
        <View style={styles.bodyPad}>
          <Text style={[styles.emptyText, { fontFamily: getFontFamily(lang, 'medium') }]}>
            {t('home.forecastNotEnough', { count: forecast.daysOfData })}
          </Text>
        </View>
      </BrutalCard>
    );
  }

  const maxDaily = Math.max(1, ...forecast.daily.map((d) => d.maxPaise));
  const confKey =
    forecast.confidence === 'high'
      ? 'home.confidenceHigh'
      : forecast.confidence === 'medium'
        ? 'home.confidenceMedium'
        : 'home.confidenceLow';

  const dayLabels = lang === 'kn' ? DAY_LABELS_KN : DAY_LABELS_EN;
  const barColors = [brutal.sky, brutal.mint, brutal.teal, brutal.yellow, brutal.coral, brutal.lilac, brutal.mint];

  return (
    <BrutalCard bg={brutal.card} contentStyle={styles.cardInner}>
      <View style={styles.headerStrip}>
        <Text
          style={[
            styles.title,
            { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
          ]}
        >
          {t('home.forecastTitle')}
        </Text>
        <View style={styles.confBadge}>
          <Text
            style={[
              styles.confText,
              { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
            ]}
          >
            {t(confKey)}
          </Text>
        </View>
      </View>

      <View style={styles.bodyPad}>
        <View style={styles.summaryRow}>
          <View style={styles.metricCol}>
            <Text
              style={[
                styles.metricLabel,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('home.forecastMin')}
            </Text>
            <Text style={styles.metricValue}>{formatINR(forecast.totalMinPaise)}</Text>
          </View>
          <View style={[styles.metricCol, styles.metricColHighlight]}>
            <Text
              style={[
                styles.metricLabel,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('home.forecastExpected')}
            </Text>
            <Text style={[styles.metricValue, styles.expectedValue]}>
              {formatINR(forecast.totalExpectedPaise)}
            </Text>
          </View>
          <View style={styles.metricCol}>
            <Text
              style={[
                styles.metricLabel,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('home.forecastMax')}
            </Text>
            <Text style={styles.metricValue}>{formatINR(forecast.totalMaxPaise)}</Text>
          </View>
        </View>

        <View style={styles.barsRow}>
          {forecast.daily.map((pt, idx) => {
            const h = Math.max(10, Math.round((pt.expectedPaise / maxDaily) * 44));
            return (
              <View key={pt.dateIso} style={styles.barCol}>
                <Svg width={26} height={50}>
                  <Rect
                    x={3}
                    y={49 - h}
                    width={18}
                    height={h}
                    rx={7}
                    fill={barColors[idx % barColors.length]}
                    stroke={brutal.ink}
                    strokeWidth={2}
                  />
                </Svg>
                <Text style={[styles.dayLabel, { fontFamily: getFontFamily(lang, 'bold') }]}>
                  {dayLabels[pt.dayOfWeek]}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </BrutalCard>
  );
}

const styles = StyleSheet.create({
  cardInner: {
    overflow: 'hidden',
  },
  headerStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: brutal.sky,
    borderBottomWidth: 2.5,
    borderBottomColor: brutal.ink,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  bodyPad: {
    padding: spacing.md,
  },
  title: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
    letterSpacing: 0.3,
    flex: 1,
  },
  confBadge: {
    backgroundColor: brutal.yellow,
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
  },
  confText: {
    fontSize: 10,
    color: brutal.ink,
  },
  emptyText: {
    fontSize: typography.sizes.sm,
    color: '#27272A',
    lineHeight: 20,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  metricCol: {
    alignItems: 'center',
    flex: 1,
    paddingVertical: 8,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 14,
    backgroundColor: brutal.canvas,
  },
  metricColHighlight: {
    backgroundColor: brutal.yellow,
  },
  metricLabel: {
    fontSize: 10,
    color: '#27272A',
    marginBottom: 2,
  },
  metricValue: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontBold,
    color: brutal.ink,
  },
  expectedValue: {
    fontSize: typography.sizes.md,
  },
  barsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: spacing.xs,
  },
  barCol: {
    alignItems: 'center',
    flex: 1,
  },
  dayLabel: {
    fontSize: typography.sizes.xs,
    color: brutal.ink,
    marginTop: 4,
  },
});
