import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  NotoSansKannada_400Regular,
  NotoSansKannada_600SemiBold,
  NotoSansKannada_700Bold,
} from '@expo-google-fonts/noto-sans-kannada';
import '../src/i18n';
import { AppAlertHost } from '../src/components/AppAlertHost';
import { runSyncQueue, subscribeAutoSync } from '../src/services/sync';
import { useFinanceStore } from '../src/store/useFinanceStore';
import { colors } from '../src/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [startupError, setStartupError] = useState<string | null>(null);
  const router = useRouter();
  const segments = useSegments();

  const ready = useFinanceStore((s) => s.ready);
  const isAuthenticated = useFinanceStore((s) => s.isAuthenticated);
  const onboardingDone = useFinanceStore((s) => s.settings.onboardingDone);
  const isLocked = useFinanceStore((s) => s.isLocked);
  const hydrate = useFinanceStore((s) => s.hydrate);
  const setLocked = useFinanceStore((s) => s.setLocked);

  const [fontsLoaded, fontError] = useFonts({
    Nunito_400Regular: require('../assets/fonts/Nunito-Regular.ttf'),
    Nunito_500Medium: require('../assets/fonts/Nunito-Medium.ttf'),
    Nunito_600SemiBold: require('../assets/fonts/Nunito-SemiBold.ttf'),
    Nunito_700Bold: require('../assets/fonts/Nunito-Bold.ttf'),
    NotoSansKannada_400Regular,
    NotoSansKannada_600SemiBold,
    NotoSansKannada_700Bold,
  });

  useEffect(() => {
    void hydrate().catch((error: unknown) => {
      console.error('ArthSaathi startup hydration failed', error);
      setStartupError(error instanceof Error ? error.message : String(error));
    });
  }, [hydrate]);

  const appCanRender = (fontsLoaded || !!fontError) && ready;

  useEffect(() => {
    if (appCanRender || startupError) {
      void SplashScreen.hideAsync();
    }
  }, [appCanRender, startupError]);

  // Re-lock on background + trigger sync queue on foreground & NetInfo reconnect
  useEffect(() => {
    const unsubNet = subscribeAutoSync();
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background') {
        setLocked();
      } else if (nextState === 'active') {
        void runSyncQueue();
      }
    });
    return () => {
      unsubNet();
      sub.remove();
    };
  }, [setLocked]);

  // Route guard: login vs lock vs tabs
  useEffect(() => {
    if (!appCanRender) return;
    const firstSegment = segments[0] as string | undefined;
    const inLogin = firstSegment === 'login';
    const inLock = firstSegment === 'lock';
    const needsAuth = !isAuthenticated || onboardingDone === 0;

    if (needsAuth && !inLogin) {
      router.replace('/login' as never);
    } else if (!needsAuth && isLocked && !inLock) {
      router.replace('/lock' as never);
    } else if (!needsAuth && !isLocked && (inLogin || inLock)) {
      router.replace('/(tabs)' as never);
    }
  }, [appCanRender, isAuthenticated, onboardingDone, isLocked, segments, router]);

  if (startupError) {
    return (
      <View style={styles.startupState}>
        <Text style={styles.startupTitle}>ArthSaathi couldn’t start</Text>
        <Text style={styles.startupMessage}>{startupError}</Text>
        <Text style={styles.startupHint}>Reload the page to try again.</Text>
      </View>
    );
  }

  if (!appCanRender) {
    return (
      <View style={styles.startupState}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.startupHint}>Starting ArthSaathi…</Text>
      </View>
    );
  }

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="login" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="voice-modal"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="sms-modal"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="settings" />
        <Stack.Screen name="lock" options={{ gestureEnabled: false }} />
      </Stack>
      <AppAlertHost />
    </>
  );
}

const styles = StyleSheet.create({
  startupState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: colors.background,
  },
  startupTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  startupMessage: {
    color: colors.textPrimary,
    fontSize: 14,
    textAlign: 'center',
  },
  startupHint: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
});
