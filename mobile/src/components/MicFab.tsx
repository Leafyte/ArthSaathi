import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { brutal } from '../theme';

interface MicFabProps {
  onPress: () => void;
  accessibilityLabel: string;
}

export function MicFab({ onPress, accessibilityLabel }: MicFabProps) {
  return (
    <View style={styles.container}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={styles.pressWrap}
      >
        {({ pressed }) => (
          <>
            <View style={styles.shadowBox} />
            <View
              style={[
                styles.fab,
                pressed && { transform: [{ translateX: 4 }, { translateY: 4 }] },
              ]}
            >
              <MaterialCommunityIcons name="microphone" size={28} color={brutal.ink} />
            </View>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    top: -16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pressWrap: {
    width: 62,
    height: 62,
    paddingRight: 4,
    paddingBottom: 4,
  },
  shadowBox: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 58,
    height: 58,
    borderRadius: 999,
    backgroundColor: brutal.ink,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 999,
    backgroundColor: brutal.yellow,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: brutal.ink,
  },
});
