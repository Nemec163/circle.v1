import { Link, usePathname } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

const navItems = [
  { href: '/', icon: '◉' },
  { href: '/record', icon: '●' },
  { href: '/profile', icon: '◎' },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <View style={styles.container}>
      {navItems.map((item, index) => {
        const active = pathname === item.href;
        const isRecord = index === 1;

        return (
          <Link
            href={item.href}
            key={item.href}
            style={[styles.link, isRecord && styles.recordLink]}
          >
            <Text
              style={[
                styles.icon,
                active ? styles.iconActive : styles.iconInactive,
                isRecord && styles.recordIcon,
              ]}
            >
              {item.icon}
            </Text>
          </Link>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 24,
    left: 24,
    right: 24,
    height: shape.tabBarHeight,
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 18,
  },
  link: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 56,
    height: 56,
    borderRadius: shape.buttonRadius,
  },
  recordLink: {
    backgroundColor: colors.textPrimary,
  },
  icon: {
    fontSize: 24,
    textAlign: 'center',
  },
  iconActive: {
    color: colors.textPrimary,
  },
  iconInactive: {
    color: colors.textSecondary,
  },
  recordIcon: {
    color: colors.background,
  },
});
