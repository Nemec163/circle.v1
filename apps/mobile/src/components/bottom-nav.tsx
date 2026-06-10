import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, shape, typography } from '@circle/design-tokens';

import { useNotificationsList } from '../hooks/use-notifications-list';
import { useRuntimeConfig } from '../hooks/use-runtime-config';
import {
  buildNotificationTabAccessibilityLabel,
  formatNotificationBadgeCount,
} from '../lib/notification-inbox-ui';
import {
  mobileTabItems,
  type MobileTabItem,
  resolveActiveMobileTab,
} from '../lib/mobile-tab-routes';
import { GlassSurface } from './glass-surface';
import { Icon } from './mobile-chrome';

type TabIconName = (typeof mobileTabItems)[number]['icon'];
type BottomNavTabRoute = {
  key: string;
  name: string;
  params?: object;
};
type BottomNavProps = {
  onTabNavigate?: (route: BottomNavTabRoute) => void;
  tabBarState?: {
    index: number;
    routes: BottomNavTabRoute[];
  };
};

export const BOTTOM_NAV_BAR_HEIGHT = 64;
export const BOTTOM_NAV_BOTTOM_GAP = 8;
export const BOTTOM_NAV_CONTENT_GAP = 18;
export const BOTTOM_NAV_HORIZONTAL_MARGIN = 16;

export function getBottomNavBottomOffset(safeAreaBottom: number) {
  return Math.max(safeAreaBottom, 8) + BOTTOM_NAV_BOTTOM_GAP;
}

export function getBottomNavContentInset(safeAreaBottom: number) {
  return (
    getBottomNavBottomOffset(safeAreaBottom) +
    BOTTOM_NAV_BAR_HEIGHT +
    BOTTOM_NAV_CONTENT_GAP
  );
}

const tabRouteNames = {
  feed: 'index',
  notifications: 'notifications',
  profile: 'profile',
  search: 'search',
} satisfies Partial<Record<MobileTabItem['key'], string>>;

export function BottomNav({ onTabNavigate, tabBarState }: BottomNavProps = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const activeTab = resolveActiveMobileTab(pathname);
  const configQuery = useRuntimeConfig(true);
  const notificationsEnabled =
    configQuery.data?.features.notificationsEnabled !== false;
  const notificationsQuery = useNotificationsList(notificationsEnabled);
  const unreadNotificationCount = notificationsQuery.isError
    ? null
    : notificationsQuery.data?.unreadCount;

  function handleTabPress(item: (typeof mobileTabItems)[number]) {
    if (activeTab === item.key) {
      return;
    }

    if (item.key === 'record') {
      router.push('/record');
      return;
    }

    const tabRouteName = tabRouteNames[item.key];
    const tabRoute = tabRouteName
      ? tabBarState?.routes.find((route) => route.name === tabRouteName)
      : null;

    if (tabRoute && onTabNavigate) {
      onTabNavigate(tabRoute);
      return;
    }

    switch (item.key) {
      case 'search':
      case 'notifications':
      case 'profile':
        router.replace(item.href);
        return;
      case 'feed':
      default:
        router.replace('/');
    }
  }

  return (
    <View pointerEvents="box-none" style={styles.navOverlay}>
      <GlassSurface
        shape="capsule"
        style={[
          styles.bar,
          { marginBottom: getBottomNavBottomOffset(insets.bottom) },
        ]}
        variant="regular"
      >
        {mobileTabItems.map((item) => {
          const active = activeTab === item.key;
          const unreadCount =
            item.key === 'notifications' ? unreadNotificationCount : null;
          const badgeLabel = formatNotificationBadgeCount(unreadCount);
          const tabColor = item.center
            ? colors.backgroundMedia
            : active
              ? colors.textPrimary
              : colors.textTertiary;

          return (
            <Pressable
              accessibilityLabel={
                item.key === 'notifications'
                  ? buildNotificationTabAccessibilityLabel(
                      item.label,
                      unreadCount,
                    )
                  : item.label
              }
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessible
              collapsable={false}
              key={String(item.href)}
              onPress={() => handleTabPress(item)}
              style={({ pressed }) => [
                styles.link,
                pressed && styles.linkPressed,
                item.center && styles.recordLink,
              ]}
              testID={`tab.${item.key}`}
            >
              <TabIcon
                color={tabColor}
                filled={active && !item.center}
                name={item.icon}
                size={item.center ? 27 : 24}
              />
              {!item.center ? (
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[styles.label, { color: tabColor }]}
                >
                  {item.label}
                </Text>
              ) : null}
              {badgeLabel ? (
                <View
                  pointerEvents="none"
                  style={styles.badge}
                  testID="tab.notifications.badge"
                >
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={styles.badgeText}
                  >
                    {badgeLabel}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </GlassSurface>
    </View>
  );
}

function TabIcon({
  color,
  filled,
  name,
  size,
}: {
  color: string;
  filled: boolean;
  name: TabIconName;
  size: number;
}) {
  return (
    <Icon
      color={color}
      filled={filled}
      name={name}
      size={size}
      style={{ opacity: filled ? 1 : 0.96 }}
    />
  );
}

const styles = StyleSheet.create({
  navOverlay: {
    bottom: 0,
    left: 0,
    pointerEvents: 'box-none',
    position: 'absolute',
    right: 0,
    zIndex: 100,
  },
  bar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-around',
    height: BOTTOM_NAV_BAR_HEIGHT,
    marginHorizontal: BOTTOM_NAV_HORIZONTAL_MARGIN,
    paddingHorizontal: 10,
    shadowColor: '#000',
    shadowOffset: { height: 14, width: 0 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
  },
  link: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    gap: 2,
    flex: 1,
    height: 56,
    justifyContent: 'center',
  },
  label: {
    ...typography.caption2,
    textAlign: 'center',
  },
  linkPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  recordLink: {
    alignSelf: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.pillRadius,
    flex: 0,
    flexBasis: shape.tabBarActionSize,
    height: shape.tabBarActionSize,
    minWidth: shape.tabBarActionSize,
    shadowColor: '#000',
    shadowOffset: { height: 10, width: 0 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    width: shape.tabBarActionSize,
  },
  badge: {
    alignItems: 'center',
    backgroundColor: colors.recording,
    borderColor: colors.backgroundMedia,
    borderRadius: 9,
    borderWidth: 1,
    height: 18,
    justifyContent: 'center',
    left: '50%',
    marginLeft: 8,
    minWidth: 18,
    paddingHorizontal: 4,
    position: 'absolute',
    top: 8,
  },
  badgeText: {
    ...typography.caption2,
    color: colors.textPrimary,
    textAlign: 'center',
  },
});
