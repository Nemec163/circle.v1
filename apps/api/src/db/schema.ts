import { relations } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
};

export const videoAssetStatus = pgEnum('video_asset_status', [
  'created',
  'uploading',
  'processing',
  'ready',
  'failed',
  'hidden',
  'deleted',
]);

export const videoVisibilityState = pgEnum('video_visibility_state', [
  'shadow',
  'eligible',
  'hidden',
  'banned',
  'deleted',
]);

export const uploadIntentStatus = pgEnum('upload_intent_status', [
  'created',
  'uploading',
  'client_complete',
  'processing',
  'ready',
  'failed',
  'expired',
]);

export const reportStatus = pgEnum('report_status', [
  'open',
  'reviewing',
  'resolved',
  'dismissed',
]);

export const notificationChannel = pgEnum('notification_channel', [
  'in_app',
  'push',
]);

export const deviceSessions = pgTable(
  'device_session',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    installId: text('install_id').notNull(),
    userProfileId: uuid('user_profile_id'),
    banReason: text('ban_reason'),
    bannedAt: timestamp('banned_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    ...timestamps,
  },
  (table) => ({
    activeLookupIndex: index('device_session_active_lookup_idx').on(
      table.bannedAt,
      table.expiresAt,
      table.id,
    ),
  }),
);

export const userProfiles = pgTable('user_profile', {
  id: uuid('id').defaultRandom().primaryKey(),
  handle: varchar('handle', { length: 32 }).unique(),
  displayName: varchar('display_name', { length: 80 }),
  avatarUrl: text('avatar_url'),
  ...timestamps,
});

export const uploadIntents = pgTable(
  'upload_intent',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    deviceSessionId: uuid('device_session_id').references(
      () => deviceSessions.id,
      {
        onDelete: 'set null',
      },
    ),
    userProfileId: uuid('user_profile_id').references(() => userProfiles.id, {
      onDelete: 'set null',
    }),
    muxUploadId: text('mux_upload_id'),
    localObjectKey: text('local_object_key'),
    status: uploadIntentStatus('status').default('created').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    clientCompletedAt: timestamp('client_completed_at', { withTimezone: true }),
    failureCode: text('failure_code'),
    failureMessage: text('failure_message'),
    ...timestamps,
  },
  (table) => ({
    muxUploadIdIndex: uniqueIndex('upload_intent_mux_upload_id_idx').on(
      table.muxUploadId,
    ),
    sessionStatusIndex: index('upload_intent_session_status_idx').on(
      table.deviceSessionId,
      table.status,
      table.updatedAt,
    ),
    statusExpiryIndex: index('upload_intent_status_expiry_idx').on(
      table.status,
      table.expiresAt,
    ),
  }),
);

export const videoAssets = pgTable(
  'video_asset',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uploadIntentId: uuid('upload_intent_id')
      .notNull()
      .references(() => uploadIntents.id, { onDelete: 'cascade' }),
    deviceSessionId: uuid('device_session_id').references(
      () => deviceSessions.id,
      {
        onDelete: 'set null',
      },
    ),
    userProfileId: uuid('user_profile_id').references(() => userProfiles.id, {
      onDelete: 'set null',
    }),
    muxAssetId: text('mux_asset_id').unique(),
    muxPlaybackId: text('mux_playback_id').unique(),
    status: videoAssetStatus('status').default('created').notNull(),
    durationSeconds: integer('duration_seconds'),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    uploadIntentIndex: index('video_asset_upload_intent_idx').on(
      table.uploadIntentId,
    ),
    sessionStatusIndex: index('video_asset_session_status_idx').on(
      table.deviceSessionId,
      table.status,
    ),
    feedReadyIndex: index('video_asset_feed_ready_idx').on(
      table.status,
      table.readyAt,
      table.createdAt,
    ),
  }),
);

export const videoVisibilities = pgTable(
  'video_visibility',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    videoAssetId: uuid('video_asset_id')
      .notNull()
      .references(() => videoAssets.id, { onDelete: 'cascade' })
      .unique(),
    state: videoVisibilityState('state').default('shadow').notNull(),
    hiddenReason: text('hidden_reason'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    statePublishedIndex: index('video_visibility_state_published_idx').on(
      table.state,
      table.publishedAt,
    ),
  }),
);

export const notifications = pgTable(
  'notification',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    deviceSessionId: uuid('device_session_id').references(
      () => deviceSessions.id,
      {
        onDelete: 'set null',
      },
    ),
    userProfileId: uuid('user_profile_id').references(() => userProfiles.id, {
      onDelete: 'set null',
    }),
    channel: notificationChannel('channel').default('in_app').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    deepLink: text('deep_link'),
    dedupeKey: text('dedupe_key'),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    readAt: timestamp('read_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    sessionDedupeIndex: uniqueIndex('notification_session_dedupe_idx').on(
      table.deviceSessionId,
      table.dedupeKey,
    ),
    sessionChannelCreatedIndex: index(
      'notification_session_channel_created_idx',
    ).on(table.deviceSessionId, table.channel, table.createdAt),
  }),
);

export const pushTokens = pgTable(
  'push_token',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    deviceSessionId: uuid('device_session_id').references(
      () => deviceSessions.id,
      {
        onDelete: 'cascade',
      },
    ),
    userProfileId: uuid('user_profile_id').references(() => userProfiles.id, {
      onDelete: 'set null',
    }),
    expoPushToken: text('expo_push_token').notNull().unique(),
    platform: varchar('platform', { length: 16 }).notNull(),
    ...timestamps,
  },
  (table) => ({
    sessionLookupIndex: index('push_token_session_lookup_idx').on(
      table.deviceSessionId,
    ),
  }),
);

export const reports = pgTable(
  'report',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    deviceSessionId: uuid('device_session_id').references(
      () => deviceSessions.id,
      {
        onDelete: 'set null',
      },
    ),
    videoAssetId: uuid('video_asset_id').references(() => videoAssets.id, {
      onDelete: 'set null',
    }),
    reason: text('reason').notNull(),
    details: text('details'),
    status: reportStatus('status').default('open').notNull(),
    ...timestamps,
  },
  (table) => ({
    videoAssetStatusCreatedIndex: index(
      'report_video_asset_status_created_idx',
    ).on(table.videoAssetId, table.status, table.createdAt),
  }),
);

export const runtimeConfigs = pgTable('runtime_config', {
  key: text('key').primaryKey(),
  description: text('description'),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const moderationAuditLogs = pgTable('moderation_audit_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorId: text('actor_id').notNull(),
  targetEntityType: text('target_entity_type').notNull(),
  targetEntityId: text('target_entity_id').notNull(),
  action: text('action').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const deviceSessionRelations = relations(
  deviceSessions,
  ({ many, one }) => ({
    userProfile: one(userProfiles, {
      fields: [deviceSessions.userProfileId],
      references: [userProfiles.id],
    }),
    uploadIntents: many(uploadIntents),
    videoAssets: many(videoAssets),
    notifications: many(notifications),
    pushTokens: many(pushTokens),
    reports: many(reports),
  }),
);

export const userProfileRelations = relations(userProfiles, ({ many }) => ({
  deviceSessions: many(deviceSessions),
  uploadIntents: many(uploadIntents),
  videoAssets: many(videoAssets),
  notifications: many(notifications),
  pushTokens: many(pushTokens),
}));

export const uploadIntentRelations = relations(uploadIntents, ({ one }) => ({
  deviceSession: one(deviceSessions, {
    fields: [uploadIntents.deviceSessionId],
    references: [deviceSessions.id],
  }),
  userProfile: one(userProfiles, {
    fields: [uploadIntents.userProfileId],
    references: [userProfiles.id],
  }),
  videoAsset: one(videoAssets, {
    fields: [uploadIntents.id],
    references: [videoAssets.uploadIntentId],
  }),
}));

export const videoAssetRelations = relations(videoAssets, ({ one }) => ({
  uploadIntent: one(uploadIntents, {
    fields: [videoAssets.uploadIntentId],
    references: [uploadIntents.id],
  }),
  visibility: one(videoVisibilities, {
    fields: [videoAssets.id],
    references: [videoVisibilities.videoAssetId],
  }),
}));
