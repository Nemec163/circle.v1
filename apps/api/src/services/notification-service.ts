import { randomUUID } from 'node:crypto';
import type {
  Notification,
  NotificationList,
  NotificationType,
} from '@circle/contracts';
import { NotificationTypeSchema } from '@circle/contracts';

import {
  createNoopPushDispatcher,
  type PushDispatcher,
} from './push-dispatcher.js';
import type { PushTokenService } from './push-token-service.js';
import type { SessionViewer } from './session-store.js';

type StoredNotification = Notification & {
  dedupeKey: string | null;
  sessionId: string;
  userProfileId: string | null;
};

const DEFAULT_NOTIFICATION_LIST_LIMIT = 50;
const MAX_NOTIFICATION_LIST_LIMIT = 100;

type NotificationRow = {
  body: string;
  created_at: string;
  deep_link: string | null;
  id: string;
  kind: string;
  read_at: string | null;
  title: string;
};

export type CreateNotificationInput = {
  body: string;
  deepLink?: string | null;
  dedupeKey?: string | null;
  sessionId: string;
  title: string;
  type: NotificationType;
  userProfileId?: string | null;
};

export interface NotificationService {
  createForSession(input: CreateNotificationInput): Promise<void>;
  listForViewer(
    viewer: SessionViewer,
    limit?: number,
  ): Promise<NotificationList>;
  markRead(
    viewer: SessionViewer,
    notificationId: string,
  ): Promise<Notification | null>;
}

type NotificationServiceOptions = {
  now?: () => Date;
  pushDispatcher?: PushDispatcher;
  pushTokens?: Pick<PushTokenService, 'listForSession' | 'listForUser'>;
};

export type NotificationQueryExecutor = {
  query<T>(queryText: string, values?: unknown[]): Promise<{ rows: T[] }>;
};

export function createNoopNotificationService(): NotificationService {
  return {
    async createForSession() {},
    async listForViewer() {
      return {
        items: [],
        unreadCount: 0,
      };
    },
    async markRead() {
      return null;
    },
  };
}

export function createInMemoryNotificationService(
  options: NotificationServiceOptions = {},
): NotificationService {
  const now = options.now ?? (() => new Date());
  const notificationsBySession = new Map<string, StoredNotification[]>();
  const pushDispatcher = options.pushDispatcher ?? createNoopPushDispatcher();
  const pushTokens = options.pushTokens ?? createNoopPushTokenLookup();

  return {
    async createForSession(input) {
      const existing = notificationsBySession.get(input.sessionId) ?? [];

      if (
        input.dedupeKey &&
        existing.some(
          (notification) => notification.dedupeKey === input.dedupeKey,
        )
      ) {
        return;
      }

      const notification: StoredNotification = {
        id: randomUUID(),
        type: input.type,
        title: input.title,
        body: input.body,
        deepLink: input.deepLink ?? null,
        createdAt: now().toISOString(),
        readAt: null,
        dedupeKey: input.dedupeKey ?? null,
        sessionId: input.sessionId,
        userProfileId: input.userProfileId ?? null,
      };

      notificationsBySession.set(input.sessionId, [notification, ...existing]);
      await deliverPushNotification(
        notification.id,
        input,
        pushTokens,
        pushDispatcher,
      );
    },
    async listForViewer(viewer, limit) {
      const items = filterNotificationsForViewer(
        notificationsBySession,
        viewer,
      ).slice(0, normalizeNotificationListLimit(limit));

      return {
        items: items.map(stripStoredNotificationFields),
        unreadCount: countUnreadNotifications(items),
      };
    },
    async markRead(viewer, notificationId) {
      const items = filterNotificationsForViewer(
        notificationsBySession,
        viewer,
      );
      const notification = items.find((item) => item.id === notificationId);

      if (!notification) {
        return null;
      }

      notification.readAt ??= now().toISOString();

      return stripStoredNotificationFields(notification);
    },
  };
}

export function createPostgresNotificationService(
  executor: NotificationQueryExecutor,
  options: NotificationServiceOptions = {},
): NotificationService {
  const now = options.now ?? (() => new Date());
  const pushDispatcher = options.pushDispatcher ?? createNoopPushDispatcher();
  const pushTokens = options.pushTokens ?? createNoopPushTokenLookup();

  return {
    async createForSession(input) {
      const notificationId = await insertNotificationRecord(
        executor,
        input,
        now,
      );

      if (!notificationId) {
        return;
      }

      await deliverPushNotification(
        notificationId,
        input,
        pushTokens,
        pushDispatcher,
      );
    },
    async listForViewer(viewer, limit) {
      const normalizedLimit = normalizeNotificationListLimit(limit);
      const result = await executor.query<NotificationRow>(
        `
          select
            id,
            kind,
            title,
            body,
            deep_link,
            created_at,
            read_at
          from notification
          where (
            ($1::uuid is not null and user_profile_id = $1::uuid)
            or device_session_id = $2
          )
            and channel = 'in_app'
          order by created_at desc
          limit $3
        `,
        [viewer.userProfileId ?? null, viewer.sessionId, normalizedLimit],
      );
      const items = result.rows.flatMap((row) => {
        const notification = tryMapNotificationRow(row);
        return notification ? [notification] : [];
      });

      return {
        items,
        unreadCount: countUnreadNotifications(items),
      };
    },
    async markRead(viewer, notificationId) {
      const timestamp = now().toISOString();
      const result = await executor.query<NotificationRow>(
        `
          update notification
          set
            read_at = coalesce(read_at, $3::timestamptz),
            updated_at = $3::timestamptz
          where id = $1
            and (
              ($2::uuid is not null and user_profile_id = $2::uuid)
              or device_session_id = $4
            )
            and channel = 'in_app'
          returning
            id,
            kind,
            title,
            body,
            deep_link,
            created_at,
            read_at
        `,
        [
          notificationId,
          viewer.userProfileId ?? null,
          timestamp,
          viewer.sessionId,
        ],
      );

      if (!result.rows[0]) {
        return null;
      }

      return tryMapNotificationRow(result.rows[0]);
    },
  };
}

export async function insertNotificationRecord(
  executor: NotificationQueryExecutor,
  input: CreateNotificationInput,
  now: () => Date = () => new Date(),
): Promise<string | null> {
  const timestamp = now().toISOString();
  const result = await executor.query<{ id: string }>(
    `
      insert into notification (
        device_session_id,
        user_profile_id,
        channel,
        kind,
        title,
        body,
        deep_link,
        dedupe_key,
        payload,
        created_at,
        updated_at
      )
      values ($1, $2, 'in_app', $3, $4, $5, $6, $7, $8::jsonb, $9::timestamptz, $9::timestamptz)
      on conflict (device_session_id, dedupe_key)
        where dedupe_key is not null
      do nothing
      returning id
    `,
    [
      input.sessionId,
      input.userProfileId ?? null,
      input.type,
      input.title,
      input.body,
      input.deepLink ?? null,
      input.dedupeKey ?? null,
      JSON.stringify(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
      timestamp,
    ],
  );

  return result.rows[0]?.id ?? null;
}

function tryMapNotificationRow(row: NotificationRow): Notification | null {
  const type = NotificationTypeSchema.safeParse(
    normalizeNotificationKind(row.kind),
  );

  if (!type.success) {
    return null;
  }

  return {
    id: row.id,
    type: type.data,
    title: row.title,
    body: row.body,
    deepLink: row.deep_link,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}

function stripStoredNotificationFields(
  notification: StoredNotification,
): Notification {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    deepLink: notification.deepLink,
    createdAt: notification.createdAt,
    readAt: notification.readAt,
  };
}

function countUnreadNotifications(
  items: Array<Pick<Notification, 'readAt'>>,
): number {
  return items.filter((item) => item.readAt === null).length;
}

function normalizeNotificationKind(kind: string): string {
  switch (kind) {
    case 'asset_ready':
      return 'upload_update';
    case 'moderation_update':
      return 'moderation_action';
    case 'system':
      return 'product_broadcast';
    default:
      return kind;
  }
}

function createNoopPushTokenLookup(): Pick<
  PushTokenService,
  'listForSession' | 'listForUser'
> {
  return {
    async listForSession() {
      return [];
    },
    async listForUser() {
      return [];
    },
  };
}

function normalizeNotificationListLimit(limit?: number) {
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 1) {
    return DEFAULT_NOTIFICATION_LIST_LIMIT;
  }

  return Math.min(Math.trunc(limit), MAX_NOTIFICATION_LIST_LIMIT);
}

function filterNotificationsForViewer(
  notificationsBySession: Map<string, StoredNotification[]>,
  viewer: SessionViewer,
) {
  return [...notificationsBySession.values()]
    .flat()
    .filter((notification) =>
      viewer.userProfileId
        ? notification.userProfileId === viewer.userProfileId ||
          notification.sessionId === viewer.sessionId
        : notification.sessionId === viewer.sessionId,
    )
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

async function deliverPushNotification(
  notificationId: string,
  input: CreateNotificationInput,
  pushTokens: Pick<PushTokenService, 'listForSession' | 'listForUser'>,
  pushDispatcher: PushDispatcher,
) {
  const targets = input.userProfileId
    ? await pushTokens.listForUser(input.userProfileId)
    : await pushTokens.listForSession(input.sessionId);

  if (targets.length === 0) {
    return;
  }

  try {
    await pushDispatcher.sendNotification({
      body: input.body,
      deepLink: input.deepLink ?? null,
      notificationId,
      targets,
      title: input.title,
      type: input.type,
    });
  } catch (error) {
    console.warn('[notification-push-delivery]', {
      message:
        error instanceof Error
          ? error.message
          : 'Push notification delivery failed.',
      sessionId: input.sessionId,
      userProfileId: input.userProfileId ?? null,
    });
  }
}
