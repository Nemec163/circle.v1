import Feather from '@expo/vector-icons/Feather';
import { usePathname, useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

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

const tabIconNames: Record<
  TabIconName,
  ComponentProps<typeof Feather>['name']
> = {
  add: 'plus',
  home: 'home',
  notifications: 'bell',
  profile: 'user',
  search: 'search',
};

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
    <View style={[styles.safeArea, { paddingBottom: insets.bottom }]}>
      <View style={styles.bar}>
        {mobileTabItems.map((item) => {
          const active = activeTab === item.key;
          const unreadCount =
            item.key === 'notifications' ? unreadNotificationCount : null;
          const badgeLabel = formatNotificationBadgeCount(unreadCount);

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
                color={
                  item.center
                    ? colors.background
                    : active
                      ? colors.textPrimary
                      : colors.textSecondary
                }
                filled={active && !item.center}
                name={item.icon}
                size={item.center ? 27 : 28}
              />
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
      </View>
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
    <Feather
      color={color}
      name={tabIconNames[name]}
      size={size}
      style={{ opacity: filled ? 1 : 0.96 }}
    />
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.glassNav,
    borderTopColor: colors.glassBorder,
    borderTopWidth: StyleSheet.hairlineWidth,
    elevation: 30,
    marginTop: 'auto',
    zIndex: 100,
  },
  bar: {
    alignItems: 'center',
    backgroundColor: colors.glassNav,
    flexDirection: 'row',
    justifyContent: 'space-around',
    minHeight: shape.tabBarHeight,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  link: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    flex: 1,
    height: 52,
    justifyContent: 'center',
  },
  linkPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  recordLink: {
    alignSelf: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: 18,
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
    borderColor: colors.background,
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
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
    textAlign: 'center',
  },
});
