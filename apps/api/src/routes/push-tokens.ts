import type { FastifyInstance } from 'fastify';

import {
  PushTokenRegistrationRequestSchema,
  PushTokenRegistrationResponseSchema,
} from '@circle/contracts';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';

export async function registerPushTokenRoutes(app: FastifyInstance) {
  app.post('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const parsedBody = PushTokenRegistrationRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'PUSH_TOKEN_INVALID',
          'Push token payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    await app.services.pushTokens.register(session.id, parsedBody.data);

    return reply
      .status(201)
      .send(PushTokenRegistrationResponseSchema.parse({ registered: true }));
  });
}
