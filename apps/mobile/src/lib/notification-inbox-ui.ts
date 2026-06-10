import type { Notification, NotificationType } from '@circle/contracts';

export type NotificationGroupLabel = 'Today' | 'Yesterday' | 'Earlier';

type NotificationInboxItem = Notification & {
  groupLabel: NotificationGroupLabel;
  relativeTimeLabel: string;
  typeLabel: string;
};

export type NotificationInboxGroup = {
  label: NotificationGroupLabel;
  items: NotificationInboxItem[];
};

export type NotificationInboxSummary = {
  totalCount: number;
  unreadCount: number;
};

const GROUP_ORDER: NotificationGroupLabel[] = ['Today', 'Yesterday', 'Earlier'];
const MAX_BADGE_COUNT = 9;

export function buildNotificationInboxGroups(
  items: Notification[],
  now = new Date(),
): NotificationInboxGroup[] {
  const groupedItems = new Map<NotificationGroupLabel, NotificationInboxItem[]>(
    GROUP_ORDER.map((label) => [label, []]),
  );

  const sortedItems = [...items].sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );

  for (const item of sortedItems) {
    const groupLabel = getNotificationGroupLabel(item.createdAt, now);
    groupedItems.get(groupLabel)?.push({
      ...item,
      groupLabel,
      relativeTimeLabel: formatNotificationRelativeTime(item.createdAt, now),
      typeLabel: getNotificationTypeLabel(item.type),
    });
  }

  return GROUP_ORDER.map((label) => ({
    label,
    items: groupedItems.get(label) ?? [],
  })).filter((group) => group.items.length > 0);
}

export function formatNotificationRelativeTime(
  createdAt: string,
  now = new Date(),
) {
  const createdDate = new Date(createdAt);
  const differenceMs = Math.max(now.getTime() - createdDate.getTime(), 0);
  const differenceMinutes = Math.floor(differenceMs / 60_000);

  if (differenceMinutes < 1) {
    return 'now';
  }

  if (differenceMinutes < 60) {
    return `${differenceMinutes}m`;
  }

  if (isSameLocalDay(createdDate, now)) {
    return `${Math.floor(differenceMinutes / 60)}h`;
  }

  if (getNotificationGroupLabel(createdAt, now) === 'Yesterday') {
    return 'Yesterday';
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(createdDate);
}

function getNotificationTypeLabel(type: NotificationType) {
  switch (type) {
    case 'upload_update':
      return 'Upload update';
    case 'video_live':
      return 'Video live';
    case 'moderation_action':
      return 'Moderation update';
    case 'product_broadcast':
      return 'Circle update';
    default:
      return 'Update';
  }
}

export function getNotificationInboxSummary(
  items: Pick<Notification, 'readAt'>[],
): NotificationInboxSummary {
  return {
    totalCount: items.length,
    unreadCount: items.filter((item) => !item.readAt).length,
  };
}

export function formatNotificationBadgeCount(
  unreadCount: number | null | undefined,
) {
  const normalizedCount = normalizeUnreadCount(unreadCount);

  if (normalizedCount <= 0) {
    return null;
  }

  if (normalizedCount > MAX_BADGE_COUNT) {
    return `${MAX_BADGE_COUNT}+`;
  }

  return String(normalizedCount);
}

export function buildNotificationTabAccessibilityLabel(
  label: string,
  unreadCount: number | null | undefined,
) {
  const normalizedCount = normalizeUnreadCount(unreadCount);

  if (normalizedCount <= 0) {
    return label;
  }

  return `${label}, ${normalizedCount} unread`;
}

export function getNotificationActionLabel(
  item: Pick<Notification, 'deepLink'>,
) {
  return item.deepLink ? 'Open update' : 'No linked destination';
}

function normalizeUnreadCount(unreadCount: number | null | undefined) {
  if (typeof unreadCount !== 'number' || !Number.isFinite(unreadCount)) {
    return 0;
  }

  return Math.max(Math.floor(unreadCount), 0);
}

function getNotificationGroupLabel(
  createdAt: string,
  now: Date,
): NotificationGroupLabel {
  const createdDate = new Date(createdAt);

  if (isSameLocalDay(createdDate, now)) {
    return 'Today';
  }

  const yesterday = new Date(now);
  yesterday.setHours(0, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);

  if (isSameLocalDay(createdDate, yesterday)) {
    return 'Yesterday';
  }

  return 'Earlier';
}

function isSameLocalDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}
