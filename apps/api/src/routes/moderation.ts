import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  AutoModerationOutcomeSchema,
  ModerationActionRequestSchema,
  ReportResolutionRequestSchema,
  ReportStatusSchema,
  type AutoModerationOutcome,
  type ModerationReadiness,
  type ReportStatus,
  type UploadLifecycleStatus,
  UploadLifecycleStatusSchema,
} from '@circle/contracts';

import { requireAdmin } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import {
  readPositiveIntegerQuery,
  readUuidParam,
} from '../lib/request-validation.js';
import { ReportServiceError } from '../services/report-service.js';
import { UploadServiceError } from '../services/upload-service.js';

export async function registerModerationRoutes(app: FastifyInstance) {
  app.get('/readiness', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    return buildModerationReadiness(app);
  });

  app.get('/feed-health', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const [liveInventoryCount, liveInventory, queue] = await Promise.all([
      app.services.feed.getLiveInventoryCount(),
      app.services.feed.getLiveInventory(),
      app.services.uploads.listModerationQueue({ limit: 100 }),
    ]);

    return {
      liveInventoryCount,
      liveInventory: liveInventory.map((item) => ({
        id: item.id,
        playbackId: item.playbackId,
        publishedAt: item.publishedAt,
      })),
      moderation: {
        queueCount: queue.items.length,
        processingCount: queue.items.filter(
          (item) => item.status === 'processing',
        ).length,
        readyPublishedCount: queue.items.filter(
          (item) =>
            item.status === 'ready' && item.moderationStatus === 'published',
        ).length,
        readyUnderReviewCount: queue.items.filter(
          (item) =>
            item.status === 'ready' && item.moderationStatus === 'under_review',
        ).length,
        readyRejectedCount: queue.items.filter(
          (item) =>
            item.status === 'ready' && item.moderationStatus === 'rejected',
        ).length,
        readyWithoutPlaybackCount: queue.items.filter(
          (item) => item.status === 'ready' && item.playbackUrl === null,
        ).length,
      },
    };
  });

  app.get('/stats', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const days = readPositiveIntegerQuery(request, reply, 'days', {
      errorCode: 'MODERATION_STATS_DAYS_INVALID',
      max: 90,
      message: 'Moderation stats days must be between 1 and 90.',
      min: 1,
    });

    if (days === null) {
      return reply;
    }

    return app.services.uploads.getModerationStats({ days });
  });

  app.get('/calibration-runs', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const days = readPositiveIntegerQuery(request, reply, 'days', {
      errorCode: 'MODERATION_CALIBRATION_DAYS_INVALID',
      max: 90,
      message: 'Moderation calibration days must be between 1 and 90.',
      min: 1,
    });

    if (days === null) {
      return reply;
    }

    const limit = readPositiveIntegerQuery(request, reply, 'limit', {
      errorCode: 'MODERATION_CALIBRATION_LIMIT_INVALID',
      max: 100,
      message: 'Moderation calibration limit must be between 1 and 100.',
      min: 1,
    });

    if (limit === null) {
      return reply;
    }

    const cursor = readModerationCalibrationCursorQuery(request, reply);

    if (cursor === null) {
      return reply;
    }

    try {
      return await app.services.uploads.listModerationCalibrationRuns({
        cursor,
        days,
        limit,
      });
    } catch (error) {
      return sendUploadError(request, reply, error);
    }
  });

  app.get('/queue', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const limit = readPositiveIntegerQuery(request, reply, 'limit', {
      errorCode: 'MODERATION_QUEUE_LIMIT_INVALID',
      max: 100,
      message: 'Moderation queue limit must be between 1 and 100.',
      min: 1,
    });

    if (limit === null) {
      return reply;
    }

    const cursor = readModerationQueueCursorQuery(request, reply);

    if (cursor === null) {
      return reply;
    }

    const outcome = readModerationQueueOutcomeQuery(request, reply);

    if (outcome === null) {
      return reply;
    }

    const hasReports = readBooleanQuery(request, reply, 'hasReports', {
      errorCode: 'MODERATION_QUEUE_HAS_REPORTS_INVALID',
      message: 'Moderation queue hasReports filter must be true or false.',
    });

    if (hasReports === null) {
      return reply;
    }

    const search = readModerationQueueSearchQuery(request, reply);

    if (search === null) {
      return reply;
    }

    const status = readModerationQueueStatusQuery(request, reply);

    if (status === null) {
      return reply;
    }

    try {
      return await app.services.uploads.listModerationQueue({
        cursor,
        hasReports,
        limit,
        outcome,
        search,
        status,
      });
    } catch (error) {
      return sendUploadError(request, reply, error);
    }
  });

  app.get('/reports', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const limit = readPositiveIntegerQuery(request, reply, 'limit', {
      errorCode: 'REPORT_LIMIT_INVALID',
      max: 100,
      message: 'Report limit must be between 1 and 100.',
      min: 1,
    });

    if (limit === null) {
      return reply;
    }

    const cursor = readReportCursorQuery(request, reply);

    if (cursor === null) {
      return reply;
    }

    const reason = readReportReasonQuery(request, reply);

    if (reason === null) {
      return reply;
    }

    const search = readReportSearchQuery(request, reply);

    if (search === null) {
      return reply;
    }

    const status = readReportStatusQuery(request, reply);

    if (status === null) {
      return reply;
    }

    try {
      return await app.services.reports.listOpenReports({
        cursor,
        limit,
        reason,
        search,
        status,
      });
    } catch (error) {
      return sendReportError(request, reply, error);
    }
  });

  app.post('/reports/:id/resolve', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);
    const reportId = readUuidParam(
      request,
      reply,
      'id',
      'REPORT_ID_INVALID',
      'Report id must be a valid UUID.',
    );

    if (!admin || !reportId) {
      return reply;
    }

    const parsedBody = ReportResolutionRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'REPORT_RESOLUTION_INVALID',
          'Report resolution payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const report = await app.services.reports.resolveReport(reportId, {
        actorId: admin.actorId,
        status: parsedBody.data.status,
      });

      if (!report) {
        return reply.status(404).send(
          createErrorEnvelope(
            'REPORT_NOT_FOUND',
            'Report was not found.',
            undefined,
            {
              requestId: getRequestId(request),
            },
          ),
        );
      }

      return reply.status(200).send(report);
    } catch (error) {
      return sendReportError(request, reply, error);
    }
  });

  app.get('/uploads/:id', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);
    const uploadId = readUuidParam(
      request,
      reply,
      'id',
      'UPLOAD_ID_INVALID',
      'Upload id must be a valid UUID.',
    );

    if (!admin || !uploadId) {
      return reply;
    }

    const detail =
      await app.services.uploads.getModerationUploadDetail(uploadId);

    if (!detail) {
      return reply.status(404).send(
        createErrorEnvelope(
          'UPLOAD_NOT_FOUND',
          'Upload was not found in the moderation queue.',
          undefined,
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    return detail;
  });

  app.post('/uploads/:id/action', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);
    const uploadId = readUuidParam(
      request,
      reply,
      'id',
      'UPLOAD_ID_INVALID',
      'Upload id must be a valid UUID.',
    );

    if (!admin || !uploadId) {
      return reply;
    }

    const parsedBody = ModerationActionRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'MODERATION_ACTION_INVALID',
          'Moderation action payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const item = await app.services.uploads.moderateUpload(
        admin.actorId,
        uploadId,
        parsedBody.data.action,
      );

      if (!item) {
        return reply.status(404).send(
          createErrorEnvelope(
            'UPLOAD_NOT_FOUND',
            'Upload was not found in the moderation queue.',
            undefined,
            {
              requestId: getRequestId(request),
            },
          ),
        );
      }

      await app.services.feed.invalidateInventory();

      return reply.status(200).send(item);
    } catch (error) {
      if (error instanceof UploadServiceError) {
        return reply.status(error.statusCode).send(
          createErrorEnvelope(
            error.code,
            error.message,
            {
              retryable: error.retryable,
            },
            {
              requestId: getRequestId(request),
            },
          ),
        );
      }

      throw error;
    }
  });

  app.post('/sessions/:id/ban', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);
    const sessionId = readUuidParam(
      request,
      reply,
      'id',
      'SESSION_ID_INVALID',
      'Session id must be a valid UUID.',
    );

    if (!admin || !sessionId) {
      return reply;
    }

    const banned = await app.services.sessions.banSession(
      sessionId,
      'moderator_ban',
    );

    if (!banned) {
      return reply.status(404).send(
        createErrorEnvelope(
          'SESSION_NOT_FOUND',
          'Session was not found.',
          undefined,
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    await app.services.uploads.banSession(admin.actorId, sessionId);
    await app.services.feed.invalidateInventory();

    return reply.status(202).send({
      sessionId,
      banned: true,
    });
  });
}

function readModerationQueueCursorQuery(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const value = (request.query as Record<string, unknown> | undefined)?.cursor;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    return value;
  }

  reply.status(400).send(
    createErrorEnvelope(
      'MODERATION_QUEUE_CURSOR_INVALID',
      'Moderation queue cursor is invalid.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readModerationCalibrationCursorQuery(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const value = (request.query as Record<string, unknown> | undefined)?.cursor;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    return value;
  }

  reply.status(400).send(
    createErrorEnvelope(
      'MODERATION_CALIBRATION_CURSOR_INVALID',
      'Moderation calibration cursor is invalid.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readModerationQueueOutcomeQuery(
  request: FastifyRequest,
  reply: FastifyReply,
): AutoModerationOutcome | 'unscored' | undefined | null {
  const value = (request.query as Record<string, unknown> | undefined)?.outcome;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    if (value === 'unscored') {
      return value;
    }

    const parsed = AutoModerationOutcomeSchema.safeParse(value);

    if (parsed.success) {
      return parsed.data;
    }
  }

  reply.status(400).send(
    createErrorEnvelope(
      'MODERATION_QUEUE_OUTCOME_INVALID',
      'Moderation queue outcome filter is invalid.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readModerationQueueStatusQuery(
  request: FastifyRequest,
  reply: FastifyReply,
): UploadLifecycleStatus | undefined | null {
  const value = (request.query as Record<string, unknown> | undefined)?.status;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    const parsed = UploadLifecycleStatusSchema.safeParse(value);

    if (parsed.success) {
      return parsed.data;
    }
  }

  reply.status(400).send(
    createErrorEnvelope(
      'MODERATION_QUEUE_STATUS_INVALID',
      'Moderation queue status filter is invalid.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readModerationQueueSearchQuery(
  request: FastifyRequest,
  reply: FastifyReply,
): string | undefined | null {
  const value = (request.query as Record<string, unknown> | undefined)?.search;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (trimmed.length === 0) {
      return undefined;
    }

    if (trimmed.length <= 100) {
      return trimmed;
    }
  }

  reply.status(400).send(
    createErrorEnvelope(
      'MODERATION_QUEUE_SEARCH_INVALID',
      'Moderation queue search must be a short upload or session id fragment.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readBooleanQuery(
  request: FastifyRequest,
  reply: FastifyReply,
  queryName: string,
  options: {
    errorCode: string;
    message: string;
  },
) {
  const value = (request.query as Record<string, unknown> | undefined)?.[
    queryName
  ];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  reply.status(400).send(
    createErrorEnvelope(options.errorCode, options.message, undefined, {
      requestId: getRequestId(request),
    }),
  );
  return null;
}

function readReportCursorQuery(request: FastifyRequest, reply: FastifyReply) {
  const value = (request.query as Record<string, unknown> | undefined)?.cursor;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    return value;
  }

  reply.status(400).send(
    createErrorEnvelope(
      'REPORT_CURSOR_INVALID',
      'Report cursor is invalid.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readReportReasonQuery(request: FastifyRequest, reply: FastifyReply) {
  const value = (request.query as Record<string, unknown> | undefined)?.reason;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (trimmed.length === 0) {
      return undefined;
    }

    if (trimmed.length <= 100) {
      return trimmed;
    }
  }

  reply.status(400).send(
    createErrorEnvelope(
      'REPORT_REASON_FILTER_INVALID',
      'Report reason filter must be a short reason value.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readReportSearchQuery(request: FastifyRequest, reply: FastifyReply) {
  const value = (request.query as Record<string, unknown> | undefined)?.search;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (trimmed.length === 0) {
      return undefined;
    }

    if (trimmed.length <= 100) {
      return trimmed;
    }
  }

  reply.status(400).send(
    createErrorEnvelope(
      'REPORT_SEARCH_INVALID',
      'Report search must be a short upload id fragment.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function readReportStatusQuery(
  request: FastifyRequest,
  reply: FastifyReply,
): ReportStatus | undefined | null {
  const value = (request.query as Record<string, unknown> | undefined)?.status;

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string') {
    const parsed = ReportStatusSchema.safeParse(value);

    if (parsed.success) {
      return parsed.data;
    }
  }

  reply.status(400).send(
    createErrorEnvelope(
      'REPORT_STATUS_INVALID',
      'Report status filter is invalid.',
      undefined,
      {
        requestId: getRequestId(request),
      },
    ),
  );
  return null;
}

function sendReportError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
) {
  if (error instanceof ReportServiceError) {
    return reply.status(error.statusCode).send(
      createErrorEnvelope(error.code, error.message, undefined, {
        requestId: getRequestId(request),
        retryable: error.retryable,
      }),
    );
  }

  throw error;
}

function buildModerationReadiness(app: FastifyInstance): ModerationReadiness {
  const runtimeConfig = app.env;
  const moderationEnabled = runtimeConfig.RUNTIME_MODERATION_ENABLED;
  const preflightEnabled = runtimeConfig.RUNTIME_MODERATION_PREFLIGHT_ENABLED;
  const transcriptEnabled = runtimeConfig.RUNTIME_MODERATION_TRANSCRIPT_ENABLED;
  const autoPublishGreenEnabled =
    runtimeConfig.RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED;
  const openaiConfigured = runtimeConfig.OPENAI_API_KEY.trim().length > 0;
  const muxCredentialsConfigured =
    runtimeConfig.MUX_TOKEN_ID.trim().length > 0 &&
    runtimeConfig.MUX_TOKEN_SECRET.trim().length > 0;
  const muxWebhookConfigured =
    runtimeConfig.MUX_WEBHOOK_SECRET.trim().length > 0;
  const blockers: string[] = [];

  if (!moderationEnabled) {
    blockers.push('moderation_disabled');
  }

  if (!preflightEnabled) {
    blockers.push('preflight_disabled');
  }

  if (!openaiConfigured) {
    blockers.push('openai_api_key_missing');
  }

  if (!muxCredentialsConfigured) {
    blockers.push('mux_credentials_missing');
  }

  if (!muxWebhookConfigured) {
    blockers.push('mux_webhook_secret_missing');
  }

  if (autoPublishGreenEnabled && blockers.length > 0) {
    blockers.push('auto_publish_green_requires_ready_ai_moderation');
  }

  const preflightImageModeration =
    moderationEnabled && preflightEnabled && openaiConfigured;
  const asyncEvidenceEnrichment =
    moderationEnabled && openaiConfigured && muxCredentialsConfigured;
  const transcriptModeration = asyncEvidenceEnrichment && transcriptEnabled;
  const status = !moderationEnabled
    ? 'disabled'
    : blockers.length === 0
      ? 'ready'
      : 'degraded';

  return {
    blockers,
    capabilities: {
      asyncEvidenceEnrichment,
      muxDirectUploads: muxCredentialsConfigured,
      muxWebhookIngestion: muxCredentialsConfigured && muxWebhookConfigured,
      preflightImageModeration,
      transcriptModeration,
    },
    checks: {
      autoPublishGreenEnabled,
      moderationEnabled,
      muxCredentialsConfigured,
      muxWebhookConfigured,
      openaiConfigured,
      preflightEnabled,
      transcriptEnabled,
    },
    status,
    uploadProvider: muxCredentialsConfigured ? 'mux' : 'stub',
  };
}

function sendUploadError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
) {
  if (error instanceof UploadServiceError) {
    return reply.status(error.statusCode).send(
      createErrorEnvelope(error.code, error.message, undefined, {
        requestId: getRequestId(request),
        retryable: error.retryable,
      }),
    );
  }

  throw error;
}
