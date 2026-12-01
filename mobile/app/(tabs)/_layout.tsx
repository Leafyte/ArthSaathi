import React from 'react';
import { Tabs, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { MicFab } from '@/src/components/MicFab';
import { brutal, colors, typography } from '@/src/theme';

export default function TabsLayout() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isKn = i18n.language === 'kn';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: brutal.ink,
        tabBarInactiveTintColor: '#71717A',
        tabBarStyle: {
          height: 70,
          paddingBottom: 8,
          paddingTop: 6,
          backgroundColor: brutal.card,
          borderTopWidth: 3,
          borderTopColor: brutal.ink,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontFamily: typography.fontBold,
          textTransform: isKn ? 'none' : 'uppercase',
          letterSpacing: isKn ? 0 : 0.4,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="home-variant"
              size={size}
              color={typeof color === 'string' ? color : colors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="ledger"
        options={{
          title: t('tabs.ledger'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="notebook-outline"
              size={size}
              color={typeof color === 'string' ? color : colors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="voice-placeholder"
        options={{
          title: '',
          tabBarButton: () => (
            <MicFab
              onPress={() => router.push('/voice-modal' as never)}
              accessibilityLabel={t('home.voiceLog')}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="bills"
        options={{
          title: t('tabs.bills'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="calendar-check-outline"
              size={size}
              color={typeof color === 'string' ? color : colors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="simulate"
        options={{
          title: t('tabs.simulate'),
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons
              name="shield-half-full"
              size={size}
              color={typeof color === 'string' ? color : colors.textSecondary}
            />
          ),
        }}
      />
    </Tabs>
  );
}
