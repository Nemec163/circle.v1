import type { Pool } from 'pg';

import type { PushPlatform } from '@circle/contracts';

export type PushTarget = {
  expoPushToken: string;
  platform: PushPlatform;
};

export interface PushTokenService {
  register(sessionId: string, target: PushTarget): Promise<void>;
  listForSession(sessionId: string): Promise<PushTarget[]>;
}

type StoredPushTarget = PushTarget & {
  sessionId: string;
};

type PushTokenRow = {
  expo_push_token: string;
  platform: PushPlatform;
};

export type PushTokenQueryExecutor = Pick<Pool, 'query'>;

export function createInMemoryPushTokenService(): PushTokenService {
  const targetsByToken = new Map<string, StoredPushTarget>();

  return {
    async register(sessionId, target) {
      targetsByToken.set(target.expoPushToken, {
        ...target,
        sessionId,
      });
    },
    async listForSession(sessionId) {
      return [...targetsByToken.values()]
        .filter((target) => target.sessionId === sessionId)
        .map(({ expoPushToken, platform }) => ({
          expoPushToken,
          platform,
        }));
    },
  };
}

export function createPostgresPushTokenService(
  executor: PushTokenQueryExecutor,
): PushTokenService {
  return {
    async register(sessionId, target) {
      const timestamp = new Date().toISOString();
      await executor.query(
        `
          insert into push_token (
            device_session_id,
            expo_push_token,
            platform,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4::timestamptz, $4::timestamptz)
          on conflict (expo_push_token)
          do update
          set
            device_session_id = excluded.device_session_id,
            platform = excluded.platform,
            updated_at = excluded.updated_at
        `,
        [sessionId, target.expoPushToken, target.platform, timestamp],
      );
    },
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
  };
}
