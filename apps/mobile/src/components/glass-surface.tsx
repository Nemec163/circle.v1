import type { PropsWithChildren } from 'react';

import { GlassView } from 'expo-glass-effect';
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { colors, shape as shapeTokens } from '@circle/design-tokens';

import { useLiquidGlassAvailable } from '../lib/glass-availability';

type GlassSurfaceShape = 'capsule' | number;

export type GlassSurfaceProps = PropsWithChildren<
  Omit<ViewProps, 'style'> & {
    dimUnderlay?: boolean;
    shape?: GlassSurfaceShape;
    style?: StyleProp<ViewStyle>;
    variant?: 'regular' | 'clear';
  }
>;

export function GlassSurface({
  children,
  dimUnderlay = false,
  shape = 'capsule',
  style,
  variant = 'regular',
  ...viewProps
}: GlassSurfaceProps) {
  const useNativeGlass = useLiquidGlassAvailable();
  const radiusStyle =
    shape === 'capsule'
      ? styles.capsule
      : ({ borderRadius: shape } satisfies ViewStyle);

  if (useNativeGlass) {
    return (
      <GlassView
        {...viewProps}
        colorScheme="dark"
        glassEffectStyle={variant}
        style={[styles.surface, radiusStyle, style]}
      >
        {dimUnderlay ? (
          <View pointerEvents="none" style={styles.dimUnderlay} />
        ) : null}
        {children}
      </GlassView>
    );
  }

  return (
    <View
      {...viewProps}
      style={[styles.surface, styles.fallback, radiusStyle, style]}
    >
      {dimUnderlay ? (
        <View pointerEvents="none" style={styles.dimUnderlay} />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    overflow: 'hidden',
    position: 'relative',
  },
  fallback: {
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorderStrong,
    borderWidth: StyleSheet.hairlineWidth,
  },
  capsule: {
    borderRadius: shapeTokens.pillRadius,
  },
  dimUnderlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
});
