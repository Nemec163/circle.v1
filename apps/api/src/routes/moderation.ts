import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  ModerationActionRequestSchema,
  ReportResolutionRequestSchema,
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
  app.get('/feed-health', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const [liveInventory, queue] = await Promise.all([
      app.services.feed.getLiveInventory(),
      app.services.uploads.listModerationQueue(),
    ]);

    return {
      liveInventoryCount: liveInventory.length,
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

  app.get('/queue', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    return app.services.uploads.listModerationQueue();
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

    try {
      return await app.services.reports.listOpenReports({
        cursor,
        limit,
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
