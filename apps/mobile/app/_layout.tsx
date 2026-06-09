import { useEffect } from 'react';

import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { OfflineBanner } from '../src/components/offline-banner';
import { AppProviders } from '../src/providers/app-providers';
import {
  captureMobileException,
  initializeMobileSentry,
  withMobileSentry,
} from '../src/lib/sentry';

initializeMobileSentry();

function RootLayout() {
  return (
    <AppProviders>
      <StatusBar barStyle="light-content" />
      <Stack
        screenOptions={{
          animation: 'fade',
          animationDuration: 180,
          headerShown: false,
          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="search" options={{ animation: 'fade' }} />
        <Stack.Screen name="notifications" options={{ animation: 'fade' }} />
        <Stack.Screen name="profile" options={{ animation: 'fade' }} />
        <Stack.Screen name="settings" options={{ animation: 'fade' }} />
        <Stack.Screen name="uploads" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth" options={{ animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen
          name="record"
          options={{
            animation: 'fade_from_bottom',
            presentation: 'modal',
          }}
        />
        <Stack.Screen
          name="upload/[id]"
          options={{
            animation: 'fade_from_bottom',
            presentation: 'modal',
          }}
        />
      </Stack>
      <OfflineBanner />
    </AppProviders>
  );
}

export default withMobileSentry(RootLayout);

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    captureMobileException(error);
  }, [error]);

  return (
    <View style={styles.errorScreen} testID="screen.root-error">
      <View style={styles.errorMark}>
        <Text style={styles.errorMarkText}>!</Text>
      </View>
      <Text style={styles.errorTitle}>Circle could not start.</Text>
      <Text style={styles.errorBody}>
        {error.message || 'Close and reopen the app, or try again.'}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={({ pressed }) => [
          styles.retryButton,
          pressed && styles.retryButtonPressed,
        ]}
      >
        <Text style={styles.retryButtonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  errorScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    padding: 28,
    backgroundColor: colors.background,
  },
  errorMark: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.surface3,
    backgroundColor: colors.surface1,
  },
  errorMarkText: {
    color: colors.textPrimary,
    fontSize: 34,
    fontWeight: '700',
  },
  errorTitle: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    maxWidth: 320,
    textAlign: 'center',
  },
  retryButton: {
    minHeight: 52,
    minWidth: 144,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    paddingHorizontal: 22,
    backgroundColor: colors.textPrimary,
  },
  retryButtonPressed: {
    opacity: 0.82,
  },
  retryButtonText: {
    color: colors.background,
    fontSize: 16,
    fontWeight: '700',
  },
});
