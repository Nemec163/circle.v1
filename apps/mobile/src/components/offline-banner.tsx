import { useSyncExternalStore } from 'react';

import { onlineManager } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, shape, spacing } from '@circle/design-tokens';

export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const isOnline = useSyncExternalStore(
    (onStoreChange) => onlineManager.subscribe(onStoreChange),
    () => onlineManager.isOnline(),
    () => true,
  );

  if (isOnline) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={[styles.container, { top: insets.top + shape.topNavHeight + 8 }]}
    >
      <View style={styles.banner}>
        <Text style={styles.text}>
          You're offline. Some things may not load.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: spacing.navHorizontal,
    right: spacing.navHorizontal,
    zIndex: 100,
    elevation: 16,
  },
  banner: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
  },
  text: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    textAlign: 'center',
  },
});
