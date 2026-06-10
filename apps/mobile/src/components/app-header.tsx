import type { ReactNode } from 'react';

import { useRouter } from 'expo-router';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  colors,
  motion,
  shape,
  spacing,
  typography,
} from '@circle/design-tokens';

import { GlassSurface } from './glass-surface';
import { Icon } from './mobile-chrome';

type AppHeaderMode = 'large' | 'toolbar';

export type AppHeaderProps = {
  leadingAccessibilityHint?: string;
  leadingAccessibilityLabel?: string;
  leadingIcon?: string;
  leadingTestID?: string;
  mode: AppHeaderMode;
  onBack?: () => void;
  style?: StyleProp<ViewStyle>;
  title: string;
  trailing?: ReactNode;
};

export function AppHeader({
  leadingAccessibilityHint,
  leadingAccessibilityLabel = 'Go back',
  leadingIcon = 'chevron_left',
  leadingTestID,
  mode,
  onBack,
  style,
  title,
  trailing,
}: AppHeaderProps) {
  const router = useRouter();
  const handleBack = onBack ?? (() => router.back());

  if (mode === 'large') {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[styles.largeSafeArea, style]}
      >
        <View style={styles.largeRow}>
          <Text style={styles.largeTitle}>{title}</Text>
          {trailing ? (
            <View style={styles.largeTrailing}>{trailing}</View>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.toolbarSafeArea, style]}
    >
      <GlassSurface shape="capsule" style={styles.toolbar} variant="regular">
        <Pressable
          accessibilityHint={leadingAccessibilityHint}
          accessibilityLabel={leadingAccessibilityLabel}
          accessibilityRole="button"
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
          testID={leadingTestID}
        >
          <Icon name={leadingIcon} size={24} />
        </Pressable>
        <Text numberOfLines={1} style={styles.toolbarTitle}>
          {title}
        </Text>
        <View style={styles.trailingSlot}>{trailing}</View>
      </GlassSurface>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  largeSafeArea: {
    backgroundColor: colors.background,
    paddingBottom: 12,
    paddingHorizontal: spacing.screenHorizontal,
    paddingTop: 8,
  },
  largeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  largeTitle: {
    ...typography.largeTitle,
    color: colors.textPrimary,
    flex: 1,
  },
  largeTrailing: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
  },
  toolbarSafeArea: {
    paddingHorizontal: spacing.navHorizontal,
    paddingTop: 8,
  },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: shape.topNavHeight,
    paddingHorizontal: 4,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  toolbarTitle: {
    ...typography.headline,
    color: colors.textPrimary,
    flex: 1,
    textAlign: 'center',
  },
  trailingSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: motion.pressScale }],
  },
});
