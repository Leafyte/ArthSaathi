import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  authenticateWithBiometrics,
  hasBiometricHardware,
  verifyAppPin,
} from '@/src/services/appLock';
import { BrutalButton, BrutalCard, BrutalSticker } from '@/src/components/Brutal';
import { useFinanceStore } from '@/src/store/useFinanceStore';
import {
  brutal,
  colors,
  getFontFamily,
  headingCaps,
  MIN_TOUCH_TARGET,
  spacing,
  typography,
} from '@/src/theme';

export default function LockScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const setUnlocked = useFinanceStore((s) => s.setUnlocked);

  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => {
    void hasBiometricHardware().then((ok) => {
      setBioAvailable(ok);
      if (ok) {
        void authenticateWithBiometrics(t('lock.title')).then((passed) => {
          if (passed) setUnlocked();
        });
      }
    });
  }, [setUnlocked, t]);

  const handleBiometric = async () => {
    const passed = await authenticateWithBiometrics(t('lock.title'));
    if (passed) setUnlocked();
  };

  const handlePinVerify = async () => {
    setError(false);
    const ok = await verifyAppPin(pin);
    if (ok) {
      setUnlocked();
    } else {
      setError(true);
      setPin('');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <BrutalCard offset={6} bg={brutal.card} contentStyle={styles.cardInner}>
          <View style={styles.logoFrame}>
            <Image
              source={require('@/assets/images/logo.png')}
              style={styles.logo}
              accessibilityLabel={t('app.name')}
            />
          </View>

          <View style={styles.stickerCenter}>
            <BrutalSticker text={t('app.name')} lang={lang} bg={brutal.yellow} rotate="-2deg" />
          </View>

          <Text
            style={[
              styles.title,
              { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
            ]}
          >
            {t('lock.title')}
          </Text>

          {bioAvailable && (
            <BrutalButton
              bg={brutal.teal}
              offset={3}
              contentStyle={styles.bioBtn}
              onPress={() => void handleBiometric()}
            >
              <MaterialCommunityIcons name="fingerprint" size={24} color={brutal.ink} />
              <Text
                style={[
                  styles.bioText,
                  { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
                ]}
              >
                {t('lock.biometricBtn')}
              </Text>
            </BrutalButton>
          )}

          <Text style={[styles.sub, { fontFamily: getFontFamily(lang, 'semibold') }]}>
            {t('lock.enterPin')}
          </Text>

          <TextInput
            style={styles.pinInput}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            value={pin}
            onChangeText={setPin}
            placeholder="••••"
            placeholderTextColor={colors.textMuted}
          />

          {error && <Text style={styles.errText}>{t('lock.wrongPin')}</Text>}

          <BrutalButton
            bg={brutal.mint}
            offset={3}
            contentStyle={styles.unlockBtn}
            onPress={() => void handlePinVerify()}
          >
            <Text
              style={[
                styles.bioText,
                { fontFamily: getFontFamily(lang, 'bold'), textTransform: headingCaps(lang) },
              ]}
            >
              {t('lock.unlock')}
            </Text>
          </BrutalButton>
        </BrutalCard>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: brutal.canvas },
  container: { flex: 1, padding: spacing.xl, justifyContent: 'center' },
  cardInner: { padding: spacing.xl, gap: spacing.md },
  logoFrame: {
    alignSelf: 'center',
    borderWidth: 3,
    borderColor: brutal.ink,
    borderRadius: 20,
    backgroundColor: brutal.yellow,
    padding: 4,
    overflow: 'hidden',
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 14,
  },
  stickerCenter: {
    alignItems: 'center',
  },
  title: { fontSize: typography.sizes.xl, color: brutal.ink, textAlign: 'center' },
  sub: { fontSize: typography.sizes.sm, color: '#27272A', textAlign: 'center' },
  bioBtn: { minHeight: 52 },
  bioText: { fontSize: typography.sizes.md, color: brutal.ink, letterSpacing: 0.4 },
  pinInput: {
    borderWidth: 2.5,
    borderColor: brutal.ink,
    borderRadius: 999,
    minHeight: 54,
    textAlign: 'center',
    fontSize: typography.sizes.xxl,
    letterSpacing: 12,
    backgroundColor: brutal.canvas,
    color: brutal.ink,
    fontFamily: typography.fontBold,
  },
  errText: {
    color: colors.danger,
    textAlign: 'center',
    fontFamily: typography.fontBold,
    fontSize: typography.sizes.sm,
  },
  unlockBtn: { minHeight: MIN_TOUCH_TARGET + 4 },
});
