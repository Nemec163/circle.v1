import type { ApiEnv } from '@circle/config';
import type { Pool } from 'pg';

import { buildRuntimeConfig } from '@circle/config';
import {
  ConfigSchema as ContractConfigSchema,
  RuntimeConfigPatchSchema,
  type Config,
  type RuntimeConfigPatch,
} from '@circle/contracts';

type RuntimeConfigRow = {
  key: string;
  value: Record<string, unknown>;
};

const RUNTIME_CONFIG_KEY = 'app.runtime';

export interface RuntimeConfigService {
  getConfig(): Promise<Config>;
  updateConfig(patch: RuntimeConfigPatch): Promise<Config>;
}

export function createInMemoryRuntimeConfigService(
  env: ApiEnv,
): RuntimeConfigService {
  let current = buildRuntimeConfig(env);

  return {
    async getConfig() {
      return current;
    },
    async updateConfig(patch) {
      const validated = RuntimeConfigPatchSchema.parse(patch);
      current = applyRuntimeConfigPatch(current, validated);
      return current;
    },
  };
}

export function createPostgresRuntimeConfigService(
  executor: Pick<Pool, 'query'>,
  env: ApiEnv,
): RuntimeConfigService {
  const baseConfig = buildRuntimeConfig(env);

  return {
    async getConfig() {
      const { rows } = await executor.query<RuntimeConfigRow>(
        `
          select
            key,
            value
          from runtime_config
          where key = $1
          limit 1
        `,
        [RUNTIME_CONFIG_KEY],
      );

      if (!rows[0]) {
        return baseConfig;
      }

      return applyRuntimeConfigPatch(
        baseConfig,
        mapStoredRuntimeConfig(rows[0].value),
      );
    },
    async updateConfig(patch) {
      const validated = RuntimeConfigPatchSchema.parse(patch);
      const current = await this.getConfig();
      const next = applyRuntimeConfigPatch(current, validated);

      await executor.query(
        `
          insert into runtime_config (key, value)
          values ($1, $2::jsonb)
          on conflict (key)
          do update set
            value = excluded.value,
            updated_at = now()
        `,
        [
          RUNTIME_CONFIG_KEY,
          JSON.stringify({
            uploadsEnabled: next.features.uploadsEnabled,
            feedEnabled: next.features.feedEnabled,
            shadowPublishMode: next.moderation.shadowPublishMode,
            playbackFallbackPolicy: next.feed.playbackFallbackPolicy,
            maintenanceMessage: next.copy.maintenanceMessage,
          }),
        ],
      );

      return ContractConfigSchema.parse(next);
    },
  };
}

function applyRuntimeConfigPatch(
  base: Config,
  patch: RuntimeConfigPatch,
): Config {
  const next: Config = {
    ...base,
    recording: {
      ...base.recording,
    },
    feed: {
      ...base.feed,
      playbackFallbackPolicy:
        patch.playbackFallbackPolicy ?? base.feed.playbackFallbackPolicy,
    },
    features: {
      ...base.features,
      uploadsEnabled: patch.uploadsEnabled ?? base.features.uploadsEnabled,
      feedEnabled: patch.feedEnabled ?? base.features.feedEnabled,
    },
    moderation: {
      ...base.moderation,
      shadowPublishMode:
        patch.shadowPublishMode ?? base.moderation.shadowPublishMode,
    },
    copy: {
      ...base.copy,
      maintenanceMessage:
        patch.maintenanceMessage === undefined
          ? base.copy.maintenanceMessage
          : patch.maintenanceMessage,
    },
    minimumAppVersion: base.minimumAppVersion,
    updatedAt: new Date().toISOString(),
  };

  return ContractConfigSchema.parse(next);
}

function mapStoredRuntimeConfig(
  value: Record<string, unknown>,
): RuntimeConfigPatch {
  return {
    uploadsEnabled:
      typeof value.uploadsEnabled === 'boolean'
        ? value.uploadsEnabled
        : undefined,
    feedEnabled:
      typeof value.feedEnabled === 'boolean' ? value.feedEnabled : undefined,
    shadowPublishMode:
      typeof value.shadowPublishMode === 'string'
        ? value.shadowPublishMode
        : undefined,
    playbackFallbackPolicy:
      typeof value.playbackFallbackPolicy === 'string'
        ? value.playbackFallbackPolicy
        : undefined,
    maintenanceMessage:
      value.maintenanceMessage === null ||
      typeof value.maintenanceMessage === 'string'
        ? value.maintenanceMessage
        : undefined,
  };
}
