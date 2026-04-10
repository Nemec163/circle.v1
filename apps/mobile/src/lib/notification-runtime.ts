type NotificationRuntime = {
  addNotificationResponseReceivedListener?: unknown;
  clearLastNotificationResponseAsync?: unknown;
  getLastNotificationResponseAsync?: unknown;
  setNotificationHandler?: unknown;
};

export function areNotificationResponsesEnabled() {
  return process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS !== 'true';
}

export function supportsNotificationHandler(
  platformOs: string,
  runtime: NotificationRuntime,
) {
  return (
    areNotificationResponsesEnabled() &&
    platformOs !== 'web' &&
    typeof runtime.setNotificationHandler === 'function'
  );
}

export function supportsNotificationResponseBridge(
  platformOs: string,
  runtime: NotificationRuntime,
) {
  return (
    areNotificationResponsesEnabled() &&
    platformOs !== 'web' &&
    typeof runtime.getLastNotificationResponseAsync === 'function' &&
    typeof runtime.addNotificationResponseReceivedListener === 'function' &&
    typeof runtime.clearLastNotificationResponseAsync === 'function'
  );
}
