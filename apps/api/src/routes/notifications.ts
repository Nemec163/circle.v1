import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  BroadcastNotificationRequestSchema,
  BroadcastNotificationResponseSchema,
} from '@circle/contracts';

import { requireAdmin, requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { toSessionViewer } from '../services/session-store.js';
import {
  readPositiveIntegerQuery,
  readUuidParam,
} from '../lib/request-validation.js';

const BROADCAST_SESSION_BATCH_SIZE = 500;

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.get('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);
    const limit = readPositiveIntegerQuery(request, reply, 'limit', {
      errorCode: 'NOTIFICATION_LIMIT_INVALID',
      max: 100,
      message: 'Notification limit must be an integer between 1 and 100.',
    });

    if (!session || limit === null) {
      return reply;
    }

    return app.services.notifications.listForViewer(
      toSessionViewer(session),
      limit,
    );
  });

  app.post('/:id/read', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);
    const notificationId = readUuidParam(
      request,
      reply,
      'id',
      'NOTIFICATION_ID_INVALID',
      'Notification id must be a valid UUID.',
    );

    if (!session || !notificationId) {
      return reply;
    }

    const notification = await app.services.notifications.markRead(
      toSessionViewer(session),
      notificationId,
    );

    if (!notification) {
      return sendNotificationNotFound(request, reply);
    }

    return notification;
  });

  app.post('/broadcast', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const parsedBody = BroadcastNotificationRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'BROADCAST_INVALID',
          'Broadcast notification payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    let deliveredCount = 0;
    let afterId: string | undefined;

    while (true) {
      const sessionIds = await app.services.sessions.listActiveSessionIds({
        afterId,
        limit: BROADCAST_SESSION_BATCH_SIZE,
      });

      if (sessionIds.length === 0) {
        break;
      }

      for (const sessionId of sessionIds) {
        await app.services.notifications.createForSession({
          sessionId,
          type: 'product_broadcast',
          title: parsedBody.data.title,
          body: parsedBody.data.body,
          deepLink: parsedBody.data.deepLink ?? 'circle://notifications',
          dedupeKey: null,
        });
        deliveredCount += 1;
      }

      if (sessionIds.length < BROADCAST_SESSION_BATCH_SIZE) {
        break;
      }

      afterId = sessionIds.at(-1);
    }

    return reply.status(202).send(
      BroadcastNotificationResponseSchema.parse({
        deliveredCount,
        example:
          deliveredCount > 0
            ? {
                id: randomUUID(),
                type: 'product_broadcast',
                title: parsedBody.data.title,
                body: parsedBody.data.body,
                deepLink: parsedBody.data.deepLink ?? 'circle://notifications',
                createdAt: new Date().toISOString(),
                readAt: null,
              }
            : null,
      }),
    );
  });
}

function sendNotificationNotFound(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  return reply
    .status(404)
    .send(
      createErrorEnvelope(
        'NOTIFICATION_NOT_FOUND',
        'Notification was not found for this session.',
        undefined,
        { requestId: getRequestId(request) },
      ),
    );
}
