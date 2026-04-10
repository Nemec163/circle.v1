import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { PushPlatform } from '@circle/contracts';

import { mobileApiClient } from './circle-api-client';
import {
  arePushNotificationsDisabled,
  getPushNotificationsDisabledMessage,
} from './push-notifications-config';

const DEFAULT_ANDROID_CHANNEL_ID = 'circle-updates';

export type PushRegistrationResult =
  | {
      expoPushToken: string;
      message: string;
      status: 'registered';
    }
  | {
      message: string;
      status: 'denied' | 'error' | 'unsupported';
    };

export async function registerSessionPushToken(): Promise<PushRegistrationResult> {
  if (arePushNotificationsDisabled()) {
    return {
      status: 'unsupported',
      message: getPushNotificationsDisabledMessage(),
    };
  }

  if (Platform.OS === 'web') {
    return {
      status: 'unsupported',
      message:
        'Push notifications are only available in the iOS and Android app.',
    };
  }

  if (!Device.isDevice) {
    return {
      status: 'unsupported',
      message:
        'Push notifications require a physical device or development build.',
    };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(
      DEFAULT_ANDROID_CHANNEL_ID,
      {
        name: 'Circle updates',
        importance: Notifications.AndroidImportance.DEFAULT,
      },
    );
  }

  const permissions = await Notifications.getPermissionsAsync();
  let permissionStatus = permissions.status;

  if (permissionStatus !== 'granted') {
    const requestedPermissions = await Notifications.requestPermissionsAsync();
    permissionStatus = requestedPermissions.status;
  }

  if (permissionStatus !== 'granted') {
    return {
      status: 'denied',
      message:
        'Allow notifications if you want Circle to tell you when your upload changes state.',
    };
  }

  const projectId = resolveExpoProjectId({
    easProjectId: Constants.easConfig?.projectId,
    expoProjectId: Constants.expoConfig?.extra?.eas?.projectId,
  });

  if (!projectId) {
    return {
      status: 'error',
      message: 'Push notifications are not configured for this build yet.',
    };
  }

  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    await mobileApiClient.registerPushToken({
      expoPushToken: token.data,
      platform: getPushPlatform(),
    });

    return {
      status: 'registered',
      expoPushToken: token.data,
      message: 'Circle will now send upload updates to this device.',
    };
  } catch (error) {
    return {
      status: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'Circle could not finish push registration.',
    };
  }
}

export function resolveExpoProjectId(projectIdSources: {
  easProjectId?: string | null;
  expoProjectId?: string | null;
}): string | null {
  return (
    projectIdSources.easProjectId ?? projectIdSources.expoProjectId ?? null
  );
}

export function extractNotificationDeepLink(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const deepLink = (data as { deepLink?: unknown }).deepLink;
  return typeof deepLink === 'string' && deepLink.length > 0 ? deepLink : null;
}

export function extractNotificationId(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const notificationId = (data as { notificationId?: unknown }).notificationId;
  return typeof notificationId === 'string' && notificationId.length > 0
    ? notificationId
    : null;
}

function getPushPlatform(): PushPlatform {
  return Platform.OS === 'android' ? 'android' : 'ios';
}
