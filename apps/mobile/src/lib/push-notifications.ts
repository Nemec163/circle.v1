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
