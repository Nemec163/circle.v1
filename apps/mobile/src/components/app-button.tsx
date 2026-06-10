import type { ReactNode } from 'react';

import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, motion, shape, typography } from '@circle/design-tokens';

import { GlassSurface } from './glass-surface';

type AppButtonVariant = 'primary' | 'secondary' | 'destructive';
type AppButtonSize = 'large' | 'compact';
type AppButtonSurface = 'glass' | 'solid';

export type AppButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  children?: ReactNode;
  label: string;
  loading?: boolean;
  size?: AppButtonSize;
  style?: StyleProp<ViewStyle>;
  surface?: AppButtonSurface;
  textStyle?: StyleProp<TextStyle>;
  variant?: AppButtonVariant;
};

export function AppButton({
  accessibilityLabel,
  accessibilityState,
  children,
  disabled = false,
  label,
  loading = false,
  size = 'large',
  style,
  surface = 'glass',
  textStyle,
  variant = 'primary',
  ...pressableProps
}: AppButtonProps) {
  const isDisabled = disabled || loading;
  const textColor = getTextColor(variant);
  const indicatorColor =
    variant === 'primary' ? colors.backgroundMedia : textColor;
  const useGlassSurface = variant === 'secondary' && surface === 'glass';

  return (
    <Pressable
      {...pressableProps}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ ...accessibilityState, disabled: isDisabled }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        styles[size],
        variant !== 'secondary' && styles[variant],
        variant === 'secondary' && surface === 'solid' && styles.secondarySolid,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {useGlassSurface ? (
        <GlassSurface
          pointerEvents="none"
          shape="capsule"
          style={StyleSheet.absoluteFill}
          variant="regular"
        />
      ) : null}
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={indicatorColor} size="small" />
        ) : null}
        {children}
        <Text
          numberOfLines={1}
          style={[styles.label, { color: textColor }, textStyle]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function getTextColor(variant: AppButtonVariant) {
  switch (variant) {
    case 'primary':
      return colors.backgroundMedia;
    case 'destructive':
      return colors.destructive;
    case 'secondary':
    default:
      return colors.textPrimary;
  }
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    justifyContent: 'center',
    minHeight: 44,
    overflow: 'hidden',
    paddingHorizontal: 20,
    position: 'relative',
  },
  large: {
    height: 52,
  },
  compact: {
    height: 44,
  },
  primary: {
    backgroundColor: colors.textPrimary,
  },
  secondarySolid: {
    backgroundColor: colors.surface2,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
  },
  destructive: {
    backgroundColor: 'rgba(255, 107, 107, 0.16)',
    borderColor: 'rgba(255, 107, 107, 0.36)',
    borderWidth: StyleSheet.hairlineWidth,
  },
  content: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 44,
  },
  label: {
    ...typography.headline,
    textAlign: 'center',
  },
  pressed: {
    transform: [{ scale: motion.pressScale }],
  },
  disabled: {
    opacity: 0.48,
  },
});
