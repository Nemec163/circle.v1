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

export const moderationRunStatus = pgEnum('moderation_run_status', [
  'queued',
  'running',
  'completed',
  'failed',
]);

export const moderationOutcome = pgEnum('moderation_outcome', [
  'green',
  'gray',
  'red',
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

export const authProvider = pgEnum('auth_provider', [
  'apple',
  'google',
  'password',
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
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    replacedBySessionId: uuid('replaced_by_session_id'),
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
    userProfileLookupIndex: index('device_session_user_profile_lookup_idx').on(
      table.userProfileId,
      table.revokedAt,
      table.expiresAt,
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

export const authIdentities = pgTable(
  'auth_identity',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userProfileId: uuid('user_profile_id')
      .notNull()
      .references(() => userProfiles.id, {
        onDelete: 'cascade',
      }),
    provider: authProvider('provider').notNull(),
    providerSubject: text('provider_subject').notNull(),
    email: text('email'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    displayNameSnapshot: varchar('display_name_snapshot', { length: 80 }),
    avatarUrlSnapshot: text('avatar_url_snapshot'),
    lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    ...timestamps,
  },
  (table) => ({
    providerSubjectIndex: uniqueIndex('auth_identity_provider_subject_idx').on(
      table.provider,
      table.providerSubject,
    ),
    userProviderIndex: uniqueIndex('auth_identity_user_provider_idx').on(
      table.userProfileId,
      table.provider,
    ),
    userProfileProviderLookupIndex: index(
      'auth_identity_user_profile_provider_idx',
    ).on(table.userProfileId, table.provider),
  }),
);

export const passwordCredentials = pgTable(
  'auth_password_credential',
  {
    authIdentityId: uuid('auth_identity_id')
      .primaryKey()
      .references(() => authIdentities.id, {
        onDelete: 'cascade',
      }),
    passwordHash: text('password_hash').notNull(),
    hashScheme: varchar('hash_scheme', { length: 32 })
      .default('scrypt-v1')
      .notNull(),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
    failedAttemptCount: integer('failed_attempt_count').default(0).notNull(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastFailedAt: timestamp('last_failed_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    lockoutLookupIndex: index('auth_password_credential_lockout_idx').on(
      table.lockedUntil,
    ),
  }),
);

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
    userProfileUpdatedIndex: index('upload_intent_user_profile_updated_idx').on(
      table.userProfileId,
      table.updatedAt,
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
    autoModerationOutcome: moderationOutcome('auto_moderation_outcome'),
    autoModerationCompletedAt: timestamp('auto_moderation_completed_at', {
      withTimezone: true,
    }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    uploadIntentIndex: index('video_asset_upload_intent_idx').on(
      table.uploadIntentId,
    ),
    userProfileStatusIndex: index('video_asset_user_profile_status_idx').on(
      table.userProfileId,
      table.status,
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
    userProfileChannelCreatedIndex: index(
      'notification_user_profile_channel_created_idx',
    ).on(table.userProfileId, table.channel, table.createdAt),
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
    userProfileLookupIndex: index('push_token_user_profile_lookup_idx').on(
      table.userProfileId,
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

export const viewerHiddenCreators = pgTable(
  'viewer_hidden_creator',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    viewerDeviceSessionId: uuid('viewer_device_session_id')
      .notNull()
      .references(() => deviceSessions.id, {
        onDelete: 'cascade',
      }),
    hiddenCreatorId: uuid('hidden_creator_id').notNull(),
    ...timestamps,
  },
  (table) => ({
    uniqueViewerCreatorIndex: uniqueIndex(
      'viewer_hidden_creator_unique_idx',
    ).on(table.viewerDeviceSessionId, table.hiddenCreatorId),
    viewerLookupIndex: index('viewer_hidden_creator_viewer_idx').on(
      table.viewerDeviceSessionId,
    ),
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

export const moderationRuns = pgTable(
  'moderation_run',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    videoAssetId: uuid('video_asset_id')
      .notNull()
      .references(() => videoAssets.id, { onDelete: 'cascade' }),
    uploadIntentId: uuid('upload_intent_id')
      .notNull()
      .references(() => uploadIntents.id, { onDelete: 'cascade' }),
    policyVersion: text('policy_version').notNull(),
    status: moderationRunStatus('status').default('queued').notNull(),
    outcome: moderationOutcome('outcome'),
    visualSummaryJson: jsonb('visual_summary_json').$type<
      Record<string, unknown>
    >(),
    transcriptSummaryJson: jsonb('transcript_summary_json').$type<
      Record<string, unknown>
    >(),
    riskSummaryJson:
      jsonb('risk_summary_json').$type<Record<string, unknown>>(),
    vendorVersionsJson: jsonb('vendor_versions_json').$type<
      Record<string, unknown>
    >(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => ({
    assetCreatedIndex: index('moderation_run_asset_created_idx').on(
      table.videoAssetId,
      table.createdAt,
    ),
    statusCreatedIndex: index('moderation_run_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    outcomeCompletedIndex: index('moderation_run_outcome_completed_idx').on(
      table.outcome,
      table.completedAt,
    ),
    uploadCreatedIndex: index('moderation_run_upload_created_idx').on(
      table.uploadIntentId,
      table.createdAt,
    ),
  }),
);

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
    replacedBySession: one(deviceSessions, {
      fields: [deviceSessions.replacedBySessionId],
      references: [deviceSessions.id],
      relationName: 'device_session_replacement',
    }),
    userProfile: one(userProfiles, {
      fields: [deviceSessions.userProfileId],
      references: [userProfiles.id],
    }),
    uploadIntents: many(uploadIntents),
    videoAssets: many(videoAssets),
    notifications: many(notifications),
    pushTokens: many(pushTokens),
    reports: many(reports),
    hiddenCreators: many(viewerHiddenCreators),
  }),
);

export const userProfileRelations = relations(userProfiles, ({ many }) => ({
  authIdentities: many(authIdentities),
  deviceSessions: many(deviceSessions),
  notifications: many(notifications),
  pushTokens: many(pushTokens),
  uploadIntents: many(uploadIntents),
  videoAssets: many(videoAssets),
}));

export const authIdentityRelations = relations(authIdentities, ({ one }) => ({
  userProfile: one(userProfiles, {
    fields: [authIdentities.userProfileId],
    references: [userProfiles.id],
  }),
  passwordCredential: one(passwordCredentials, {
    fields: [authIdentities.id],
    references: [passwordCredentials.authIdentityId],
  }),
}));

export const passwordCredentialRelations = relations(
  passwordCredentials,
  ({ one }) => ({
    authIdentity: one(authIdentities, {
      fields: [passwordCredentials.authIdentityId],
      references: [authIdentities.id],
    }),
  }),
);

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

export const videoAssetRelations = relations(videoAssets, ({ many, one }) => ({
  uploadIntent: one(uploadIntents, {
    fields: [videoAssets.uploadIntentId],
    references: [uploadIntents.id],
  }),
  visibility: one(videoVisibilities, {
    fields: [videoAssets.id],
    references: [videoVisibilities.videoAssetId],
  }),
  moderationRuns: many(moderationRuns),
}));

export const moderationRunRelations = relations(moderationRuns, ({ one }) => ({
  uploadIntent: one(uploadIntents, {
    fields: [moderationRuns.uploadIntentId],
    references: [uploadIntents.id],
  }),
  videoAsset: one(videoAssets, {
    fields: [moderationRuns.videoAssetId],
    references: [videoAssets.id],
  }),
}));

export const viewerHiddenCreatorRelations = relations(
  viewerHiddenCreators,
  ({ one }) => ({
    viewerDeviceSession: one(deviceSessions, {
      fields: [viewerHiddenCreators.viewerDeviceSessionId],
      references: [deviceSessions.id],
    }),
  }),
);
