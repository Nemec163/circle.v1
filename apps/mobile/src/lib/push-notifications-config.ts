const PUSH_NOTIFICATIONS_DISABLED_MESSAGE =
  'Push notifications are disabled for this build.';

export function arePushNotificationsDisabled() {
  return process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS === 'true';
}

export function getPushNotificationsDisabledMessage() {
  return PUSH_NOTIFICATIONS_DISABLED_MESSAGE;
}
