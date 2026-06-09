import type { PushPlatform } from '@circle/contracts';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { useMobileShellStore } from '../store/mobile-shell-store';
import { asyncKeyValueStorage } from './async-key-value-storage';
import { mobileApiClient } from './circle-api-client';
import { sessionStorage } from './session-storage';

type NotificationRegistrationRuntime = {
  getExpoPushTokenAsync?: unknown;
  getPermissionsAsync?: unknown;
  requestPermissionsAsync?: unknown;
};

type PermissionResponseLike = {
  granted?: boolean;
  status?: string;
};

type PushTokenResponseLike = {
  data?: unknown;
};

type PushRegistrationRecord = {
  expoPushToken: string;
  platform: PushPlatform;
  sessionToken: string;
};

const LAST_REGISTERED_PUSH_TOKEN_KEY =
  'circle.last-registered-push-token-record';

function arePushNotificationsEnabled() {
  return process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS !== 'true';
}

function getPushPlatform(platformOs: string): PushPlatform | null {
  if (platformOs === 'ios' || platformOs === 'android') {
    return platformOs;
  }

  return null;
}

function supportsPushNotificationRegistration(
  platformOs: string,
  runtime: NotificationRegistrationRuntime,
) {
  return (
    arePushNotificationsEnabled() &&
    getPushPlatform(platformOs) !== null &&
    typeof runtime.getPermissionsAsync === 'function' &&
    typeof runtime.getExpoPushTokenAsync === 'function'
  );
}

function isPermissionGranted(permission: PermissionResponseLike) {
  return permission.granted === true || permission.status === 'granted';
}

function extractExpoPushToken(response: unknown): string | null {
  if (typeof response === 'string' && response.length > 0) {
    return response;
  }

  if (!response || typeof response !== 'object') {
    return null;
  }

  const token = (response as PushTokenResponseLike).data;
  return typeof token === 'string' && token.length > 0 ? token : null;
}

async function getLastRegisteredRecord() {
  const raw = await asyncKeyValueStorage.getItem(
    LAST_REGISTERED_PUSH_TOKEN_KEY,
  );

  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PushRegistrationRecord>;

    if (
      typeof parsed.expoPushToken === 'string' &&
      getPushPlatform(parsed.platform ?? '') === parsed.platform &&
      typeof parsed.sessionToken === 'string'
    ) {
      return parsed as PushRegistrationRecord;
    }
  } catch {
    return null;
  }

  return null;
}

async function setLastRegisteredRecord(record: PushRegistrationRecord) {
  await asyncKeyValueStorage.setItem(
    LAST_REGISTERED_PUSH_TOKEN_KEY,
    JSON.stringify(record),
  );
}

async function hasPromptedForPushPermission() {
  return sessionStorage.getPushPermissionPrompted();
}

async function setPromptedForPushPermission() {
  await sessionStorage.setPushPermissionPrompted(true);
}

function warnPushNotificationFailure(message: string, error: unknown) {
  console.warn('[push-notifications]', {
    message,
    error: error instanceof Error ? error.message : error,
  });
}

async function registerGrantedPushToken(options: {
  platform: PushPlatform;
  sessionToken: string;
}) {
  const tokenResponse = await Notifications.getExpoPushTokenAsync({
    projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID,
  });
  const expoPushToken = extractExpoPushToken(tokenResponse);

  if (!expoPushToken) {
    return;
  }

  const lastRegisteredRecord = await getLastRegisteredRecord();
  const nextRecord = {
    expoPushToken,
    platform: options.platform,
    sessionToken: options.sessionToken,
  };

  if (
    lastRegisteredRecord?.expoPushToken === nextRecord.expoPushToken &&
    lastRegisteredRecord.platform === nextRecord.platform &&
    lastRegisteredRecord.sessionToken === nextRecord.sessionToken
  ) {
    return;
  }

  await mobileApiClient.registerPushToken({
    expoPushToken,
    platform: options.platform,
  });
  await setLastRegisteredRecord(nextRecord);
}

export async function ensurePushNotificationsRegistered(options: {
  promptIfNeeded: boolean;
}) {
  try {
    if (!supportsPushNotificationRegistration(Platform.OS, Notifications)) {
      return;
    }

    const sessionToken = useMobileShellStore.getState().sessionToken;

    if (!sessionToken) {
      return;
    }

    const platform = getPushPlatform(Platform.OS);

    if (!platform) {
      return;
    }

    const permission = await Notifications.getPermissionsAsync();

    if (isPermissionGranted(permission)) {
      await registerGrantedPushToken({ platform, sessionToken });
      return;
    }

    if (!options.promptIfNeeded) {
      return;
    }

    if (await hasPromptedForPushPermission()) {
      return;
    }

    if (typeof Notifications.requestPermissionsAsync !== 'function') {
      return;
    }

    await setPromptedForPushPermission();
    const requestedPermission = await Notifications.requestPermissionsAsync();

    if (isPermissionGranted(requestedPermission)) {
      await registerGrantedPushToken({ platform, sessionToken });
    }
  } catch (error) {
    warnPushNotificationFailure(
      'Failed to register push notifications.',
      error,
    );
  }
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
