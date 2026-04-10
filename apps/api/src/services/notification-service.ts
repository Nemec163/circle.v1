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

type StoredNotification = Notification & {
  dedupeKey: string | null;
  sessionId: string;
};

const DEFAULT_NOTIFICATION_LIST_LIMIT = 50;
const MAX_NOTIFICATION_LIST_LIMIT = 100;

type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  deep_link: string | null;
  created_at: string;
  read_at: string | null;
};

export type CreateNotificationInput = {
  body: string;
  deepLink?: string | null;
  dedupeKey?: string | null;
  sessionId: string;
  title: string;
  type: NotificationType;
};

export interface NotificationService {
  createForSession(input: CreateNotificationInput): Promise<void>;
  listForSession(sessionId: string, limit?: number): Promise<NotificationList>;
  markRead(
    sessionId: string,
    notificationId: string,
  ): Promise<Notification | null>;
}

type NotificationServiceOptions = {
  now?: () => Date;
  pushDispatcher?: PushDispatcher;
  pushTokens?: Pick<PushTokenService, 'listForSession'>;
};

export type NotificationQueryExecutor = {
  query<T>(queryText: string, values?: unknown[]): Promise<{ rows: T[] }>;
};

export function createNoopNotificationService(): NotificationService {
  return {
    async createForSession() {},
    async listForSession() {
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
      };

      notificationsBySession.set(input.sessionId, [notification, ...existing]);
      await deliverPushNotification(
        notification.id,
        input,
        pushTokens,
        pushDispatcher,
      );
    },
    async listForSession(sessionId, limit) {
      const items = (notificationsBySession.get(sessionId) ?? []).slice(
        0,
        normalizeNotificationListLimit(limit),
      );

      return {
        items: items.map(stripStoredNotificationFields),
        unreadCount: countUnreadNotifications(items),
      };
    },
    async markRead(sessionId, notificationId) {
      const items = notificationsBySession.get(sessionId) ?? [];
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
    async listForSession(sessionId, limit) {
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
          where device_session_id = $1
            and channel = 'in_app'
          order by created_at desc
          limit $2
        `,
        [sessionId, normalizedLimit],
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
    async markRead(sessionId, notificationId) {
      const timestamp = now().toISOString();
      const result = await executor.query<NotificationRow>(
        `
          update notification
          set
            read_at = coalesce(read_at, $3::timestamptz),
            updated_at = $3::timestamptz
          where id = $1
            and device_session_id = $2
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
        [notificationId, sessionId, timestamp],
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
      values ($1, 'in_app', $2, $3, $4, $5, $6, $7::jsonb, $8::timestamptz, $8::timestamptz)
      on conflict (device_session_id, dedupe_key)
        where dedupe_key is not null
      do nothing
      returning id
    `,
    [
      input.sessionId,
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

function createNoopPushTokenLookup(): Pick<PushTokenService, 'listForSession'> {
  return {
    async listForSession() {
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

async function deliverPushNotification(
  notificationId: string,
  input: CreateNotificationInput,
  pushTokens: Pick<PushTokenService, 'listForSession'>,
  pushDispatcher: PushDispatcher,
) {
  const targets = await pushTokens.listForSession(input.sessionId);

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
    });
  }
}
