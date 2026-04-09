import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  BroadcastNotificationRequestSchema,
  BroadcastNotificationResponseSchema,
} from '@circle/contracts';

import { requireAdmin, requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.get('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.notifications.listForSession(session.id);
  });

  app.post('/:id/read', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const notification = await app.services.notifications.markRead(
      session.id,
      (request.params as { id: string }).id,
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

    const sessionIds = await app.services.sessions.listActiveSessionIds();
    let deliveredCount = 0;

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
