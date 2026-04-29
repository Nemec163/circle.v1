import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import {
  mobileTabItems,
  resolveActiveMobileTab,
} from '../lib/mobile-tab-routes';
import { Icon } from './mobile-chrome';

export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const activeTab = resolveActiveMobileTab(pathname);

  function handleTabPress(item: (typeof mobileTabItems)[number]) {
    if (activeTab === item.key) {
      return;
    }

    switch (item.key) {
      case 'record':
        router.push('/record');
        return;
      case 'search':
        router.replace('/search');
        return;
      case 'notifications':
        router.replace('/notifications');
        return;
      case 'profile':
        router.replace('/profile');
        return;
      case 'feed':
      default:
        router.replace('/');
    }
  }

  function handleBarTouch(pageX: number) {
    const index = Math.min(
      mobileTabItems.length - 1,
      Math.max(
        0,
        Math.floor((pageX / Math.max(width, 1)) * mobileTabItems.length),
      ),
    );

    handleTabPress(mobileTabItems[index]);
  }

  return (
    <View
      onResponderRelease={(event) => handleBarTouch(event.nativeEvent.pageX)}
      onStartShouldSetResponder={() => true}
      style={[styles.safeArea, { paddingBottom: insets.bottom }]}
    >
      <View style={styles.bar}>
        {mobileTabItems.map((item) => {
          const active = activeTab === item.key;

          return (
            <Pressable
              accessibilityLabel={item.label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessible
              collapsable={false}
              key={String(item.href)}
              onPress={() => handleTabPress(item)}
              onResponderRelease={() => handleTabPress(item)}
              onStartShouldSetResponder={() => true}
              style={({ pressed }) => [
                styles.link,
                pressed && styles.linkPressed,
                item.center && styles.recordLink,
              ]}
              testID={`tab.${item.key}.visual`}
            >
              <Icon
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
            </Pressable>
          );
        })}
      </View>
    </View>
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
    height: shape.tabBarActionSize,
    shadowColor: '#000',
    shadowOffset: { height: 10, width: 0 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    width: shape.tabBarActionSize,
  },
});
