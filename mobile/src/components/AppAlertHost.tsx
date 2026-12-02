import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { brutal, getFontFamily, MIN_TOUCH_TARGET, spacing, typography } from '../theme';
import { AppAlertButton, useAppAlertStore } from '../utils/appAlert';
import { BrutalButton, BrutalCard } from './Brutal';

export function AppAlertHost() {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'kn' ? 'kn' : 'en';
  const current = useAppAlertStore((s) => s.current);
  const dismiss = useAppAlertStore((s) => s.dismiss);

  if (!current) return null;

  const cancelBtn = current.buttons.find((b) => b.style === 'cancel');
  const isTwoButtons = current.buttons.length === 2;

  const handlePress = (btn: AppAlertButton) => {
    dismiss();
    if (btn.onPress) {
      btn.onPress();
    }
  };

  const handleBackdropDismiss = () => {
    if (cancelBtn) {
      handlePress(cancelBtn);
    } else if (current.buttons.length === 1) {
      handlePress(current.buttons[0]);
    } else {
      dismiss();
    }
  };

  const buttonBg = (btn: AppAlertButton, index: number): string => {
    if (btn.style === 'destructive') return brutal.coral;
    if (btn.style === 'cancel') return brutal.canvas;
    return index === current.buttons.length - 1 ? brutal.mint : brutal.yellow;
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={handleBackdropDismiss}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleBackdropDismiss}
          accessibilityLabel="Close dialog"
        />
        <BrutalCard
          offset={5}
          radius={26}
          bg={brutal.card}
          style={styles.cardWrap}
          contentStyle={styles.cardContent}
        >
          <Text
            style={[
              styles.title,
              { fontFamily: getFontFamily(lang, 'bold') },
            ]}
          >
            {current.title}
          </Text>
          {current.message ? (
            <Text
              style={[
                styles.message,
                { fontFamily: getFontFamily(lang, 'medium') },
              ]}
            >
              {current.message}
            </Text>
          ) : null}

          <View style={isTwoButtons ? styles.rowActions : styles.stackActions}>
            {current.buttons.map((btn, idx) => (
              <BrutalButton
                key={`${btn.text}-${idx}`}
                bg={buttonBg(btn, idx)}
                offset={2}
                style={isTwoButtons ? styles.flexBtn : undefined}
                contentStyle={styles.actionBtn}
                onPress={() => handlePress(btn)}
                accessibilityLabel={btn.text}
              >
                <Text
                  style={[
                    styles.actionText,
                    { fontFamily: getFontFamily(lang, 'bold') },
                  ]}
                  numberOfLines={2}
                >
                  {btn.text}
                </Text>
              </BrutalButton>
            ))}
          </View>
        </BrutalCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 10, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 400,
  },
  cardContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    fontSize: typography.sizes.lg,
    color: brutal.ink,
    lineHeight: 26,
  },
  message: {
    fontSize: typography.sizes.sm,
    color: '#27272A',
    lineHeight: 21,
  },
  rowActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  stackActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  flexBtn: {
    flex: 1,
  },
  actionBtn: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  actionText: {
    fontSize: typography.sizes.sm,
    color: brutal.ink,
    textAlign: 'center',
  },
});
