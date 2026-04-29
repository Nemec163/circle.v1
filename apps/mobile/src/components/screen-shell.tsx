import type { PropsWithChildren } from 'react';

import { Link, type Href } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { BottomNav } from './bottom-nav';

type ScreenShellProps = PropsWithChildren<{
  eyebrow: string;
  title: string;
  description: string;
  ctaHref?: Href;
  ctaLabel?: string;
  withBottomNav?: boolean;
}>;

export function ScreenShell({
  children,
  eyebrow,
  title,
  description,
  ctaHref,
  ctaLabel,
  withBottomNav = true,
}: ScreenShellProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.description}>{description}</Text>
          {ctaHref && ctaLabel ? (
            <Link href={ctaHref} style={styles.cta}>
              {ctaLabel}
            </Link>
          ) : null}
        </View>
        {children}
      </ScrollView>
      {withBottomNav ? <BottomNav /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: 20,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 128,
  },
  hero: {
    gap: 12,
  },
  eyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 1.1,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 34,
    fontWeight: '600',
  },
  description: {
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
  },
  cta: {
    marginTop: 4,
    alignSelf: 'flex-start',
    backgroundColor: colors.textPrimary,
    color: colors.background,
    borderRadius: shape.buttonRadius,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
    fontWeight: '600',
  },
});
