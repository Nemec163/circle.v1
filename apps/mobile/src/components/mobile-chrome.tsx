import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';

import Feather from '@expo/vector-icons/Feather';
import { Link, type Href } from 'expo-router';
import {
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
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

import { BottomNav } from './bottom-nav';

type MobileScreenProps = PropsWithChildren<{
  scroll?: boolean;
  withBottomNav?: boolean;
}>;

type TopNavProps = {
  left?: ReactNode;
  right?: ReactNode;
  title?: string;
  wordmark?: string;
};

type ActionProps = {
  accessibilityLabel: string;
  href?: Href;
  icon: string;
  onPress?: () => void;
  testID?: string;
};

type IconProps = {
  color?: string;
  filled?: boolean;
  name: string;
  size?: number;
  style?: StyleProp<TextStyle>;
};

type GlassPillProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
}>;

type CircleMediaFrameProps = PropsWithChildren<{
  size: number;
  style?: StyleProp<ViewStyle>;
}>;

const iconNames: Record<string, ComponentProps<typeof Feather>['name']> = {
  add: 'plus',
  arrow_back: 'arrow-left',
  arrow_upward: 'arrow-up',
  auto_fix_high: 'zap',
  bolt: 'zap',
  cameraswitch: 'refresh-cw',
  check: 'check',
  check_circle: 'check-circle',
  chevronDown: 'chevron-down',
  chevron_right: 'chevron-right',
  close: 'x',
  done_all: 'check-circle',
  edit: 'edit-3',
  expand_more: 'chevron-down',
  favorite: 'heart',
  file_text: 'file-text',
  grid_view: 'grid',
  heart: 'heart',
  help_outline: 'help-circle',
  home: 'home',
  hourglass_empty: 'clock',
  ios_share: 'share-2',
  lock: 'lock',
  location_on: 'map-pin',
  more: 'more-horizontal',
  more_horiz: 'more-horizontal',
  notifications: 'bell',
  person: 'user',
  photo_library: 'image',
  profile: 'user',
  public: 'globe',
  schedule: 'clock',
  search: 'search',
  settings: 'settings',
  share: 'share-2',
  shield: 'shield',
  timer: 'clock',
  thumbs_down: 'thumbs-down',
  thumbs_up: 'thumbs-up',
  tune: 'sliders',
  video: 'video',
  videocam: 'video',
  visibility: 'eye',
  watch: 'eye',
};

export function MobileScreen({
  children,
  scroll = false,
  withBottomNav = true,
}: MobileScreenProps) {
  if (scroll) {
    return (
      <SafeAreaView edges={['left', 'right']} style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            withBottomNav && styles.contentWithTabs,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
        {withBottomNav ? <BottomNav /> : null}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.safeArea}>
      <View style={[styles.content, withBottomNav && styles.contentWithTabs]}>
        {children}
      </View>
      {withBottomNav ? <BottomNav /> : null}
    </SafeAreaView>
  );
}

export function TopNav({ left, right, title, wordmark }: TopNavProps) {
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={styles.topNavSafeArea}
    >
      <View style={styles.topNav}>
        <View style={styles.topSlot}>{left}</View>
        <View style={styles.topCenter}>
          <Text style={wordmark ? styles.wordmark : styles.topTitle}>
            {wordmark ?? title}
          </Text>
        </View>
        <View style={[styles.topSlot, styles.topSlotRight]}>{right}</View>
      </View>
    </SafeAreaView>
  );
}

export function Icon({
  color,
  filled = false,
  name,
  size = 22,
  style,
}: IconProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  const iconColor =
    color ??
    (typeof flattenedStyle?.color === 'string'
      ? flattenedStyle.color
      : colors.textPrimary);
  const iconSize =
    typeof flattenedStyle?.fontSize === 'number'
      ? flattenedStyle.fontSize
      : size;
  const featherName = iconNames[name];

  if (featherName) {
    return (
      <View
        style={[
          styles.vectorIcon,
          { height: iconSize, pointerEvents: 'none', width: iconSize },
          style as StyleProp<ViewStyle>,
        ]}
      >
        <Feather
          color={iconColor}
          name={featherName}
          size={iconSize}
          style={{ opacity: filled ? 1 : 0.96 }}
        />
      </View>
    );
  }

  return (
    <Text
      style={[
        styles.icon,
        {
          color: iconColor,
          fontSize: iconSize,
          opacity: filled ? 1 : 0.96,
        },
        style,
      ]}
    >
      {name}
    </Text>
  );
}

export function IconButton({
  accessibilityLabel,
  href,
  icon,
  onPress,
  testID,
}: ActionProps) {
  const button = (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
      testID={testID}
    >
      <Icon name={icon} size={22} />
    </Pressable>
  );

  return href ? (
    <Link asChild href={href}>
      {button}
    </Link>
  ) : (
    button
  );
}

export function PrimaryButton({
  children,
  href,
  onPress,
}: PropsWithChildren<{ href?: Href; onPress?: () => void }>) {
  const button = (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
    >
      <Text style={styles.primaryButtonText}>{children}</Text>
    </Pressable>
  );

  return href ? (
    <Link asChild href={href}>
      {button}
    </Link>
  ) : (
    button
  );
}

export function GhostButton({
  children,
  href,
  onPress,
}: PropsWithChildren<{ href?: Href; onPress?: () => void }>) {
  const button = (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
    >
      <Text style={styles.ghostButtonText}>{children}</Text>
    </Pressable>
  );

  return href ? (
    <Link asChild href={href}>
      {button}
    </Link>
  ) : (
    button
  );
}

export function GlassPill({ children, style }: GlassPillProps) {
  return <View style={[styles.glassPill, style]}>{children}</View>;
}

export function CircleMediaFrame({
  children,
  size,
  style,
}: CircleMediaFrameProps) {
  return (
    <View
      style={[
        styles.circleFrame,
        {
          borderRadius: size / 2,
          height: size,
          width: size,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.circleFrameInner,
          {
            borderRadius: size / 2,
          },
        ]}
      >
        {children}
      </View>
      <View
        style={[
          styles.circleFrameBorder,
          {
            borderRadius: size / 2,
            pointerEvents: 'none',
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  contentWithTabs: {
    paddingBottom: shape.tabBarHeight + 24,
  },
  topNavSafeArea: {
    backgroundColor: colors.glassNav,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },
  topNav: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: shape.topNavHeight,
    paddingHorizontal: spacing.navHorizontal,
  },
  topSlot: {
    alignItems: 'center',
    flexDirection: 'row',
    minWidth: 40,
  },
  topSlotRight: {
    justifyContent: 'flex-end',
  },
  topCenter: {
    alignItems: 'center',
    flex: 1,
  },
  wordmark: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.7,
    textTransform: 'lowercase',
  },
  topTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '600',
  },
  iconButton: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    height: shape.iconButton,
    justifyContent: 'center',
    width: shape.iconButton,
  },
  icon: {
    color: colors.textPrimary,
    fontFamily: typography.family,
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  vectorIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconStroke: {
    borderRadius: 99,
    position: 'absolute',
  },
  iconDiagonalForward: {
    transform: [{ rotate: '45deg' }],
  },
  iconDiagonalBack: {
    transform: [{ rotate: '-45deg' }],
  },
  searchHandle: {
    transform: [{ rotate: '45deg' }],
  },
  pressed: {
    opacity: 0.68,
    transform: [{ scale: motion.pressScale }],
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '700',
  },
  ghostButton: {
    alignItems: 'center',
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  ghostButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  glassPill: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorder,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  circleFrame: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { height: 20, width: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 36,
  },
  circleFrameInner: {
    alignSelf: 'stretch',
    backgroundColor: colors.surface2,
    flex: 1,
    overflow: 'hidden',
  },
  circleFrameBorder: {
    ...StyleSheet.absoluteFillObject,
    borderColor: colors.glassBorderStrong,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
