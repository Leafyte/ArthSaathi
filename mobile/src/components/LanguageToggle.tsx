import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFinanceStore } from '../store/useFinanceStore';
import { brutal, MIN_TOUCH_TARGET, spacing, typography } from '../theme';

export function LanguageToggle() {
  const { i18n } = useTranslation();
  const toggleLanguage = useFinanceStore((s) => s.toggleLanguage);
  const isKn = i18n.language === 'kn';

  return (
    <Pressable
      onPress={() => {
        void toggleLanguage();
      }}
      accessibilityRole="button"
      accessibilityLabel="Toggle language between Kannada and English"
      style={styles.wrap}
    >
      {({ pressed }) => (
        <>
          <View style={styles.shadow} />
          <View
            style={[
              styles.pill,
              pressed && { transform: [{ translateX: 2 }, { translateY: 2 }] },
            ]}
          >
            <Text style={[styles.label, isKn ? styles.active : styles.inactive]}>ಕನ್ನಡ</Text>
            <View style={styles.divider} />
            <Text style={[styles.label, !isKn ? styles.active : styles.inactive]}>EN</Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingRight: 2,
    paddingBottom: 2,
  },
  shadow: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: brutal.ink,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brutal.yellow,
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    minHeight: MIN_TOUCH_TARGET - 4,
    minWidth: 96,
    gap: spacing.xs,
  },
  label: {
    fontSize: typography.sizes.xs,
  },
  active: {
    color: brutal.ink,
    fontFamily: typography.fontBold,
  },
  inactive: {
    color: '#52525B',
    fontFamily: typography.fontMedium,
  },
  divider: {
    width: 2,
    height: 14,
    backgroundColor: brutal.ink,
  },
});
