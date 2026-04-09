import { Stack } from 'expo-router';

import { colors } from '@circle/design-tokens';

import { AppProviders } from '../src/providers/app-providers';
import { initializeMobileSentry, withMobileSentry } from '../src/lib/sentry';

initializeMobileSentry();

function RootLayout() {
  return (
    <AppProviders>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      />
    </AppProviders>
  );
}

export default withMobileSentry(RootLayout);
