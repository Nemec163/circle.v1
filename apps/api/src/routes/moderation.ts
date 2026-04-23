import type { FastifyInstance } from 'fastify';

import { ModerationActionRequestSchema } from '@circle/contracts';

import { requireAdmin } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { readUuidParam } from '../lib/request-validation.js';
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
