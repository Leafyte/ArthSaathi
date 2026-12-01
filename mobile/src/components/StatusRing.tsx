import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { formatINR, SafeToSpendStatus } from '../core';
import { brutal, getFontFamily, headingCaps, spacing, typography } from '../theme';

interface StatusRingProps {
  safeToSpendPaise: number;
  liquidBalancePaise: number;
  status: SafeToSpendStatus;
  statusLabel: string;
  caption: string;
  language: string;
  size?: number;
}

export function StatusRing({
  safeToSpendPaise,
  liquidBalancePaise,
  status,
  statusLabel,
  caption,
  language,
  size = 238,
}: StatusRingProps) {
  const strokeWidth = 18;
  const radius = (size - strokeWidth - 6) / 2;
  const innerRadius = radius - strokeWidth / 2 - 2;
  const innerTextMaxWidth = Math.round(innerRadius * 1.52);
  const circumference = 2 * Math.PI * radius;

  const targetRef = Math.max(50_000, Math.min(100_000, liquidBalancePaise || 50_000));
  const progress =
    status === 'red'
      ? 0.16
      : Math.max(0.24, Math.min(1, safeToSpendPaise / targetRef));
  const strokeDashoffset = circumference * (1 - progress);

  const ringColor =
    status === 'green'
      ? brutal.mint
      : status === 'amber'
        ? brutal.yellow
        : brutal.coral;

  return (
    <View
      style={styles.wrapper}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${caption} ${formatINR(safeToSpendPaise)}, ${statusLabel}`}
    >
      <View style={[styles.ringContainer, { width: size, height: size }]}>
        <Svg width={size} height={size}>
          {/* Crisp Neo-Brutalist outer black frame */}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius + strokeWidth / 2 + 1}
            stroke={brutal.ink}
            strokeWidth={3}
            fill={brutal.card}
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={brutal.muted}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={ringColor}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="butt"
            rotation="-90"
            origin={`${size / 2}, ${size / 2}`}
          />
          {/* Crisp inner black outline */}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius - strokeWidth / 2 - 1}
            stroke={brutal.ink}
            strokeWidth={3}
            fill={brutal.card}
          />
        </Svg>

        <View style={[styles.centerContent, { width: innerTextMaxWidth }]}>
          <Text
            style={[
              styles.caption,
              {
                fontFamily: getFontFamily(language, 'bold'),
                textTransform: headingCaps(language),
              },
            ]}
            numberOfLines={2}
          >
            {caption}
          </Text>
          <Text
            style={[styles.amount, { fontFamily: typography.fontBold }]}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
            numberOfLines={1}
          >
            {formatINR(safeToSpendPaise)}
          </Text>
          <View style={styles.badgeWrap}>
            <View style={styles.badgeShadow} />
            <View style={[styles.statusBadge, { backgroundColor: ringColor }]}>
              <Text
                style={[
                  styles.statusText,
                  {
                    fontFamily: getFontFamily(language, 'bold'),
                    textTransform: headingCaps(language),
                  },
                ]}
              >
                {statusLabel}
              </Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  ringContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerContent: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  caption: {
    fontSize: 11,
    lineHeight: 15,
    color: '#27272A',
    textAlign: 'center',
    letterSpacing: 0.3,
    width: '100%',
  },
  amount: {
    fontSize: 32,
    color: brutal.ink,
    letterSpacing: -0.8,
    textAlign: 'center',
    width: '100%',
    marginBottom: 4,
  },
  badgeWrap: {
    paddingRight: 2,
    paddingBottom: 2,
  },
  badgeShadow: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: brutal.ink,
  },
  statusBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: brutal.ink,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    color: brutal.ink,
    letterSpacing: 0.4,
  },
});
