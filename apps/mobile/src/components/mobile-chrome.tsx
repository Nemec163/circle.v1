import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';

import Feather from '@expo/vector-icons/Feather';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Link, type Href } from 'expo-router';
import {
  Platform,
  Pressable,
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

type FeatherIconName = ComponentProps<typeof Feather>['name'];
type IconAlias = {
  feather: FeatherIconName;
  sfSymbol: SFSymbol;
  sfSymbolFilled?: SFSymbol;
};

export const iconAliases = {
  add: { feather: 'plus', sfSymbol: 'plus' },
  arrow_back: { feather: 'arrow-left', sfSymbol: 'arrow.left' },
  arrow_upward: { feather: 'arrow-up', sfSymbol: 'arrow.up' },
  auto_fix_high: { feather: 'zap', sfSymbol: 'wand.and.sparkles' },
  bolt: { feather: 'zap', sfSymbol: 'bolt', sfSymbolFilled: 'bolt.fill' },
  cameraswitch: { feather: 'refresh-cw', sfSymbol: 'camera.rotate' },
  check: { feather: 'check', sfSymbol: 'checkmark' },
  check_circle: {
    feather: 'check-circle',
    sfSymbol: 'checkmark.circle',
    sfSymbolFilled: 'checkmark.circle.fill',
  },
  chevronDown: { feather: 'chevron-down', sfSymbol: 'chevron.down' },
  chevron_left: { feather: 'chevron-left', sfSymbol: 'chevron.left' },
  chevron_right: { feather: 'chevron-right', sfSymbol: 'chevron.right' },
  close: { feather: 'x', sfSymbol: 'xmark' },
  done_all: {
    feather: 'check-circle',
    sfSymbol: 'checkmark.circle',
    sfSymbolFilled: 'checkmark.circle.fill',
  },
  edit: { feather: 'edit-3', sfSymbol: 'pencil' },
  expand_more: { feather: 'chevron-down', sfSymbol: 'chevron.down' },
  favorite: {
    feather: 'heart',
    sfSymbol: 'heart',
    sfSymbolFilled: 'heart.fill',
  },
  file_text: {
    feather: 'file-text',
    sfSymbol: 'doc.text',
    sfSymbolFilled: 'doc.text.fill',
  },
  grid_view: { feather: 'grid', sfSymbol: 'grid' },
  heart: { feather: 'heart', sfSymbol: 'heart', sfSymbolFilled: 'heart.fill' },
  help_outline: {
    feather: 'help-circle',
    sfSymbol: 'questionmark.circle',
    sfSymbolFilled: 'questionmark.circle.fill',
  },
  home: { feather: 'home', sfSymbol: 'house', sfSymbolFilled: 'house.fill' },
  hourglass_empty: { feather: 'clock', sfSymbol: 'hourglass' },
  ios_share: { feather: 'share-2', sfSymbol: 'square.and.arrow.up' },
  lock: { feather: 'lock', sfSymbol: 'lock', sfSymbolFilled: 'lock.fill' },
  location_on: { feather: 'map-pin', sfSymbol: 'mappin' },
  more: { feather: 'more-horizontal', sfSymbol: 'ellipsis' },
  more_horiz: { feather: 'more-horizontal', sfSymbol: 'ellipsis' },
  notifications: {
    feather: 'bell',
    sfSymbol: 'bell',
    sfSymbolFilled: 'bell.fill',
  },
  person: {
    feather: 'user',
    sfSymbol: 'person',
    sfSymbolFilled: 'person.fill',
  },
  person_remove: {
    feather: 'user-x',
    sfSymbol: 'person.badge.minus',
    sfSymbolFilled: 'person.badge.minus.fill',
  },
  photo_library: {
    feather: 'image',
    sfSymbol: 'photo',
    sfSymbolFilled: 'photo.fill',
  },
  profile: {
    feather: 'user',
    sfSymbol: 'person',
    sfSymbolFilled: 'person.fill',
  },
  public: { feather: 'globe', sfSymbol: 'globe', sfSymbolFilled: 'globe.fill' },
  refresh: { feather: 'refresh-cw', sfSymbol: 'arrow.clockwise' },
  schedule: {
    feather: 'clock',
    sfSymbol: 'clock',
    sfSymbolFilled: 'clock.fill',
  },
  search: { feather: 'search', sfSymbol: 'magnifyingglass' },
  settings: {
    feather: 'settings',
    sfSymbol: 'gearshape',
    sfSymbolFilled: 'gearshape.fill',
  },
  share: { feather: 'share-2', sfSymbol: 'square.and.arrow.up' },
  shield: {
    feather: 'shield',
    sfSymbol: 'shield',
    sfSymbolFilled: 'shield.fill',
  },
  timer: { feather: 'clock', sfSymbol: 'timer' },
  thumbs_down: {
    feather: 'thumbs-down',
    sfSymbol: 'hand.thumbsdown',
    sfSymbolFilled: 'hand.thumbsdown.fill',
  },
  thumbs_up: {
    feather: 'thumbs-up',
    sfSymbol: 'hand.thumbsup',
    sfSymbolFilled: 'hand.thumbsup.fill',
  },
  tune: { feather: 'sliders', sfSymbol: 'slider.horizontal.3' },
  video: { feather: 'video', sfSymbol: 'video', sfSymbolFilled: 'video.fill' },
  videocam: {
    feather: 'video',
    sfSymbol: 'video',
    sfSymbolFilled: 'video.fill',
  },
  visibility: { feather: 'eye', sfSymbol: 'eye', sfSymbolFilled: 'eye.fill' },
  volume_2: {
    feather: 'volume-2',
    sfSymbol: 'speaker.wave.2',
    sfSymbolFilled: 'speaker.wave.2.fill',
  },
  volume_x: {
    feather: 'volume-x',
    sfSymbol: 'speaker.slash',
    sfSymbolFilled: 'speaker.slash.fill',
  },
  watch: { feather: 'eye', sfSymbol: 'eye', sfSymbolFilled: 'eye.fill' },
} satisfies Record<string, IconAlias>;

const iconAliasLookup: Record<string, IconAlias> = iconAliases;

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
  const iconAlias = iconAliasLookup[name];

  if (iconAlias) {
    if (Platform.OS === 'ios') {
      return (
        <View
          style={[
            styles.vectorIcon,
            { height: iconSize, pointerEvents: 'none', width: iconSize },
            style as StyleProp<ViewStyle>,
          ]}
        >
          <SymbolView
            colors={iconColor}
            name={
              filled
                ? (iconAlias.sfSymbolFilled ?? iconAlias.sfSymbol)
                : iconAlias.sfSymbol
            }
            resizeMode="scaleAspectFit"
            size={iconSize}
            tintColor={iconColor}
            type="monochrome"
            weight={filled ? 'semibold' : 'regular'}
          />
        </View>
      );
    }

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
          name={iconAlias.feather}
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
