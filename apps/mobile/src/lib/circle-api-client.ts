import { createApiClient } from '@circle/api-client';

import { useMobileShellStore } from '../store/mobile-shell-store';

const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3001';

export const mobileApiClient = createApiClient({
  baseUrl: apiBaseUrl,
  getSessionToken: () => useMobileShellStore.getState().sessionToken,
});

export const mobileApiClientMeta = {
  apiBaseUrl,
  packageName: '@circle/api-client',
} as const;
