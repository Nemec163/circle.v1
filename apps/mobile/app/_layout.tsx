import { Stack } from 'expo-router';
import { StatusBar } from 'react-native';

import { colors } from '@circle/design-tokens';

import { AppProviders } from '../src/providers/app-providers';
import { initializeMobileSentry, withMobileSentry } from '../src/lib/sentry';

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
    </AppProviders>
  );
}

export default withMobileSentry(RootLayout);
