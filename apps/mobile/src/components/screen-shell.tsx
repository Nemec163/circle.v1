import type { PropsWithChildren } from 'react';

import { Link, type Href } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, typography } from '@circle/design-tokens';

import { AppButton } from './app-button';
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
            <Link asChild href={ctaHref}>
              <AppButton
                label={ctaLabel}
                style={styles.cta}
                surface="solid"
                variant="primary"
              />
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
    ...typography.caption1,
    color: colors.textSecondary,
    letterSpacing: 1.1,
  },
  title: {
    ...typography.largeTitle,
    color: colors.textPrimary,
  },
  description: {
    ...typography.body,
    color: colors.textSecondary,
  },
  cta: {
    alignSelf: 'flex-start',
    marginTop: 4,
  },
});
