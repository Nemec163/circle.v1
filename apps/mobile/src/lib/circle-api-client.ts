import Constants from 'expo-constants';
import { createApiClient } from '@circle/api-client';

import { useMobileShellStore } from '../store/mobile-shell-store';
import { resolveMobileApiBaseUrl } from './mobile-app-config';
import { createMobileApiTransport } from './mobile-api-transport';

const apiBaseUrl = resolveMobileApiBaseUrl({
  expoConfigApiBaseUrl: Constants.expoConfig?.extra?.apiBaseUrl,
  envApiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL,
});

export const mobileApiClient = createApiClient({
  baseUrl: apiBaseUrl,
  getSessionToken: () => useMobileShellStore.getState().sessionToken,
  transport: createMobileApiTransport({
    baseUrl: apiBaseUrl,
    getSessionToken: () => useMobileShellStore.getState().sessionToken,
  }),
});

export const mobileApiClientMeta = {
  apiBaseUrl,
  packageName: '@circle/api-client',
} as const;
