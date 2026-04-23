import type { Pool } from 'pg';

import type { PushPlatform } from '@circle/contracts';

import type { SessionViewer } from './session-store.js';

export type PushTarget = {
  expoPushToken: string;
  platform: PushPlatform;
};

export interface PushTokenService {
  listForSession(sessionId: string): Promise<PushTarget[]>;
  listForUser(userProfileId: string): Promise<PushTarget[]>;
  register(viewer: SessionViewer, target: PushTarget): Promise<void>;
}

type StoredPushTarget = PushTarget & {
  sessionId: string;
  userProfileId: string | null;
};

type PushTokenRow = {
  expo_push_token: string;
  platform: PushPlatform;
};

export type PushTokenQueryExecutor = Pick<Pool, 'query'>;

export function createInMemoryPushTokenService(): PushTokenService {
  const targetsByToken = new Map<string, StoredPushTarget>();

  return {
    async listForSession(sessionId) {
      return [...targetsByToken.values()]
        .filter((target) => target.sessionId === sessionId)
        .map(({ expoPushToken, platform }) => ({
          expoPushToken,
          platform,
        }));
    },
    async listForUser(userProfileId) {
      return [...targetsByToken.values()]
        .filter((target) => target.userProfileId === userProfileId)
        .map(({ expoPushToken, platform }) => ({
          expoPushToken,
          platform,
        }));
    },
    async register(viewer, target) {
      targetsByToken.set(target.expoPushToken, {
        ...target,
        sessionId: viewer.sessionId,
        userProfileId: viewer.userProfileId ?? null,
      });
    },
  };
}

export function createPostgresPushTokenService(
  executor: PushTokenQueryExecutor,
): PushTokenService {
  return {
    async listForSession(sessionId) {
      const result = await executor.query<PushTokenRow>(
        `
          select
            expo_push_token,
            platform
          from push_token
          where device_session_id = $1
          order by updated_at desc
        `,
        [sessionId],
      );

      return result.rows.map((row) => ({
        expoPushToken: row.expo_push_token,
        platform: row.platform,
      }));
    },
    async listForUser(userProfileId) {
      const result = await executor.query<PushTokenRow>(
        `
          select distinct on (expo_push_token)
            expo_push_token,
            platform
          from push_token
          where user_profile_id = $1
          order by expo_push_token asc, updated_at desc
        `,
        [userProfileId],
      );

      return result.rows.map((row) => ({
        expoPushToken: row.expo_push_token,
        platform: row.platform,
      }));
    },
    async register(viewer, target) {
      const timestamp = new Date().toISOString();
      await executor.query(
        `
          insert into push_token (
            device_session_id,
            user_profile_id,
            expo_push_token,
            platform,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5::timestamptz, $5::timestamptz)
          on conflict (expo_push_token)
          do update
          set
            device_session_id = excluded.device_session_id,
            user_profile_id = excluded.user_profile_id,
            platform = excluded.platform,
            updated_at = excluded.updated_at
        `,
        [
          viewer.sessionId,
          viewer.userProfileId ?? null,
          target.expoPushToken,
          target.platform,
          timestamp,
        ],
      );
    },
  };
}
