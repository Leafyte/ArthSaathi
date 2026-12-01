import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { brutal, getFontFamily, headingCaps, spacing, typography } from '../theme';

/**
 * Zero-blur solid offset shadow helper supported across Android (RN New Arch), iOS, and Web.
 */
export function brutalShadow(offset: number = brutal.shadow, color: string = brutal.ink): ViewStyle {
  return {
    boxShadow: `${offset}px ${offset}px 0px 0px ${color}`,
  };
}

interface BrutalCardProps {
  children: React.ReactNode;
  bg?: string;
  borderColor?: string;
  shadowColor?: string;
  offset?: number;
  borderWidth?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Cross-platform rounded Neo-Brutalist card with a crisp zero-blur solid offset shadow.
 */
export function BrutalCard({
  children,
  bg = brutal.card,
  borderColor = brutal.ink,
  shadowColor = brutal.ink,
  offset = brutal.shadow,
  borderWidth = brutal.borderThick,
  radius = brutal.radiusCard,
  style,
  contentStyle,
}: BrutalCardProps) {
  return (
    <View style={[styles.wrap, { paddingRight: offset, paddingBottom: offset }, style]}>
      <View
        pointerEvents="none"
        style={[
          styles.shadowBackplate,
          {
            top: offset,
            left: offset,
            right: 0,
            bottom: 0,
            backgroundColor: shadowColor,
            borderRadius: radius,
          },
        ]}
      />
      <View
        style={[
          styles.cardFace,
          {
            backgroundColor: bg,
            borderColor,
            borderWidth,
            borderRadius: radius,
          },
          contentStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

interface BrutalButtonProps {
  children: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  bg?: string;
  borderColor?: string;
  shadowColor?: string;
  offset?: number;
  borderWidth?: number;
  radius?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Physical Neo-Brutalist pill button: shifts (+offset, +offset) into its solid black shadow when pressed!
 */
export function BrutalButton({
  children,
  onPress,
  onLongPress,
  bg = brutal.mint,
  borderColor = brutal.ink,
  shadowColor = brutal.ink,
  offset = 3,
  borderWidth = brutal.border,
  radius = brutal.radiusPill,
  disabled = false,
  accessibilityLabel,
  style,
  contentStyle,
}: BrutalButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[styles.wrap, { paddingRight: offset, paddingBottom: offset }, style]}
    >
      {({ pressed }) => (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.shadowBackplate,
              {
                top: offset,
                left: offset,
                right: 0,
                bottom: 0,
                backgroundColor: shadowColor,
                borderRadius: radius,
              },
            ]}
          />
          <View
            style={[
              styles.btnFace,
              {
                backgroundColor: bg,
                borderColor,
                borderWidth,
                borderRadius: radius,
                opacity: disabled ? 0.55 : 1,
                transform: pressed
                  ? [{ translateX: offset }, { translateY: offset }]
                  : [{ translateX: 0 }, { translateY: 0 }],
              },
              contentStyle,
            ]}
          >
            {children}
          </View>
        </>
      )}
    </Pressable>
  );
}

interface BrutalStickerProps {
  text: string;
  lang?: string;
  bg?: string;
  textColor?: string;
  borderColor?: string;
  rotate?: string;
}

/**
 * Playful Neo-Brutalist pill sticker label (e.g. "-2deg").
 */
export function BrutalSticker({
  text,
  lang = 'en',
  bg = brutal.yellow,
  textColor = brutal.ink,
  borderColor = brutal.ink,
  rotate = '-2deg',
}: BrutalStickerProps) {
  return (
    <View style={[styles.stickerWrap, { transform: [{ rotate }] }]}>
      <View style={styles.stickerShadow} />
      <View style={[styles.stickerFace, { backgroundColor: bg, borderColor }]}>
        <Text
          style={[
            styles.stickerText,
            {
              color: textColor,
              fontFamily: getFontFamily(lang, 'bold'),
              textTransform: headingCaps(lang),
            },
          ]}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

export function BrutalBar({ color = brutal.mint, width = 76 }: { color?: string; width?: number }) {
  return (
    <View style={[styles.barWrap, { width: width + 2 }]}>
      <View style={[styles.barShadow, { width }]} />
      <View style={[styles.barFace, { width, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
  shadowBackplate: {
    position: 'absolute',
  },
  cardFace: {
    width: '100%',
  },
  btnFace: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  stickerWrap: {
    alignSelf: 'flex-start',
    paddingRight: 3,
    paddingBottom: 3,
  },
  stickerShadow: {
    position: 'absolute',
    top: 3,
    left: 3,
    right: 0,
    bottom: 0,
    backgroundColor: brutal.ink,
    borderRadius: brutal.radiusPill,
  },
  stickerFace: {
    borderWidth: 2.5,
    borderRadius: brutal.radiusPill,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  stickerText: {
    fontSize: typography.sizes.xs,
    letterSpacing: 0.6,
  },
  barWrap: {
    height: 10,
    position: 'relative',
  },
  barShadow: {
    position: 'absolute',
    top: 2,
    left: 2,
    height: 8,
    borderRadius: brutal.radiusPill,
    backgroundColor: brutal.ink,
  },
  barFace: {
    height: 8,
    borderRadius: brutal.radiusPill,
    borderWidth: 2,
    borderColor: brutal.ink,
  },
});
