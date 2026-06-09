import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  asyncKeyValueStorage,
  mobileApiClient,
  notifications,
  platform,
  shellState,
  storageValues,
} = vi.hoisted(() => {
  const values = new Map<string, string>();

  return {
    asyncKeyValueStorage: {
      deleteItem: vi.fn(async (key: string) => {
        values.delete(key);
      }),
      getItem: vi.fn(async (key: string) => values.get(key) ?? null),
      setItem: vi.fn(async (key: string, value: string) => {
        values.set(key, value);
      }),
    },
    mobileApiClient: {
      registerPushToken: vi.fn(async () => ({ registered: true })),
    },
    notifications: {
      getExpoPushTokenAsync: vi.fn(),
      getPermissionsAsync: vi.fn(),
      requestPermissionsAsync: vi.fn(),
    },
    platform: {
      OS: 'ios',
    },
    shellState: {
      sessionToken: 'session-token',
    },
    storageValues: values,
  };
});

vi.mock('expo-notifications', () => notifications);

vi.mock('react-native', () => ({
  Platform: platform,
}));

vi.mock('../store/mobile-shell-store', () => ({
  useMobileShellStore: {
    getState: () => shellState,
  },
}));

vi.mock('./async-key-value-storage', () => ({
  asyncKeyValueStorage,
}));

vi.mock('./circle-api-client', () => ({
  mobileApiClient,
}));

import { ensurePushNotificationsRegistered } from './push-notifications';

describe('push notification registration', () => {
  beforeEach(() => {
    storageValues.clear();
    vi.clearAllMocks();

    platform.OS = 'ios';
    shellState.sessionToken = 'session-token';
    delete process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS;
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID = 'project-id';

    notifications.getPermissionsAsync.mockResolvedValue({ granted: true });
    notifications.getExpoPushTokenAsync.mockResolvedValue({
      data: 'ExponentPushToken[test-token]',
    });
    notifications.requestPermissionsAsync.mockResolvedValue({ granted: true });
  });

  it('bails out when push notifications are disabled by env', async () => {
    process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS = 'true';

    await ensurePushNotificationsRegistered({ promptIfNeeded: false });

    expect(notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(mobileApiClient.registerPushToken).not.toHaveBeenCalled();
  });

  it('registers an Expo push token when permission is already granted', async () => {
    await ensurePushNotificationsRegistered({ promptIfNeeded: false });

    expect(notifications.getPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: 'project-id',
    });
    expect(mobileApiClient.registerPushToken).toHaveBeenCalledWith({
      expoPushToken: 'ExponentPushToken[test-token]',
      platform: 'ios',
    });
  });

  it('skips repeat POSTs when the token was already registered for the session', async () => {
    await ensurePushNotificationsRegistered({ promptIfNeeded: false });
    await ensurePushNotificationsRegistered({ promptIfNeeded: false });

    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(2);
    expect(mobileApiClient.registerPushToken).toHaveBeenCalledTimes(1);
  });

  it('does not request permission when prompting is disabled', async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ granted: false });

    await ensurePushNotificationsRegistered({ promptIfNeeded: false });

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(mobileApiClient.registerPushToken).not.toHaveBeenCalled();
  });

  it('persists the prompted flag and never prompts twice from this flow', async () => {
    notifications.getPermissionsAsync.mockResolvedValue({ granted: false });
    notifications.requestPermissionsAsync.mockResolvedValue({ granted: false });

    await ensurePushNotificationsRegistered({ promptIfNeeded: true });
    await ensurePushNotificationsRegistered({ promptIfNeeded: true });

    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(asyncKeyValueStorage.setItem).toHaveBeenCalledWith(
      'circle.push-permission-prompted',
      'true',
    );
    expect(mobileApiClient.registerPushToken).not.toHaveBeenCalled();
  });
});
