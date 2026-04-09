import type { FastifyInstance } from 'fastify';

import { ModerationActionRequestSchema } from '@circle/contracts';

import { requireAdmin } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { UploadServiceError } from '../services/upload-service.js';

export async function registerModerationRoutes(app: FastifyInstance) {
  app.get('/queue', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    return app.services.uploads.listModerationQueue();
  });

  app.post('/uploads/:id/action', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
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
        (request.params as { id: string }).id,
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

    if (!admin) {
      return reply;
    }

    const sessionId = (request.params as { id: string }).id;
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

    return reply.status(202).send({
      sessionId,
      banned: true,
    });
  });
}
