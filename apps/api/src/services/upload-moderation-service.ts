import type { ApiEnv } from '@circle/config';
import type {
  UploadPreflightRequest,
  UploadPreflightResult,
} from '@circle/contracts';

import {
  aggregateVisualModeration,
  AUTO_MODERATION_POLICY_VERSION,
  AUTO_MODERATION_PRIMARY_VENDOR,
  mapOutcomeToPreflightDecision,
} from '../../../shared/auto-moderation.js';
import { moderateWithOpenAI } from '../../../shared/openai-safety.js';
import type { RuntimeConfigService } from './runtime-config-service.js';

export interface UploadModerationService {
  preflightUpload(
    input: UploadPreflightRequest,
  ): Promise<UploadPreflightResult>;
}

type UploadModerationServiceOptions = {
  fetchImpl?: typeof fetch;
};

export function createUploadModerationService(
  env: ApiEnv,
  runtimeConfig: Pick<RuntimeConfigService, 'getConfig'>,
  options: UploadModerationServiceOptions = {},
): UploadModerationService {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async preflightUpload(input) {
      const config = await runtimeConfig.getConfig();

      if (
        !config.moderation.moderationEnabled ||
        !config.moderation.preflightEnabled
      ) {
        return {
          decision: 'manual_allow',
          flaggedFrameCount: 0,
          outcome: 'gray',
          policyVersion: AUTO_MODERATION_POLICY_VERSION,
          reasonCodes: ['preflight_disabled'],
        };
      }

      if (!env.OPENAI_API_KEY) {
        return {
          decision: 'manual_allow',
          flaggedFrameCount: 0,
          outcome: 'gray',
          policyVersion: AUTO_MODERATION_POLICY_VERSION,
          reasonCodes: ['visual_vendor_unavailable'],
        };
      }

      try {
        const frames = await Promise.all(
          input.frames.map(async (frame) => {
            const [result] = await moderateWithOpenAI(
              env.OPENAI_API_KEY,
              [
                {
                  type: 'image_url',
                  url: `data:${frame.mimeType};base64,${frame.imageBase64}`,
                },
              ],
              fetchImpl,
            );

            return {
              actualTimeSeconds: null,
              categories: result?.categories ?? [],
              requestedTimeSeconds: frame.requestedTimeSeconds,
              thumbnailUrl: null,
            };
          }),
        );
        const visualSummary = aggregateVisualModeration({
          frames,
          reviewedAt: new Date().toISOString(),
          vendor: AUTO_MODERATION_PRIMARY_VENDOR,
        });

        return {
          decision: mapOutcomeToPreflightDecision(visualSummary.outcome),
          flaggedFrameCount: visualSummary.flaggedFrameCount,
          outcome: visualSummary.outcome,
          policyVersion: AUTO_MODERATION_POLICY_VERSION,
          reasonCodes: visualSummary.reasons,
        };
      } catch (error) {
        console.warn('Preflight moderation fell back to manual allow.', error);

        return {
          decision: 'manual_allow',
          flaggedFrameCount: 0,
          outcome: 'gray',
          policyVersion: AUTO_MODERATION_POLICY_VERSION,
          reasonCodes: ['visual_vendor_error'],
        };
      }
    },
  };
}
