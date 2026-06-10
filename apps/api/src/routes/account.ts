import type { FastifyInstance } from 'fastify';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { SessionStoreError } from '../services/session-store.js';

export async function registerAccountRoutes(app: FastifyInstance) {
  app.delete('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    if (!session.userProfileId) {
      return reply.status(409).send(
        createErrorEnvelope(
          'ACCOUNT_DELETE_REQUIRES_ACCOUNT',
          'Sign in before deleting a Circle account.',
          undefined,
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const { cleanupUploadIds, ...response } =
        await app.services.sessions.deleteAccount({
          requestedBySessionId: session.id,
          userProfileId: session.userProfileId,
        });

      await Promise.all(
        cleanupUploadIds.map((uploadId) =>
          app.services.uploadJobs.scheduleDeletedUploadCleanup(uploadId),
        ),
      );

      return reply.status(200).send(response);
    } catch (error) {
      if (error instanceof SessionStoreError) {
        return reply.status(error.statusCode).send(
          createErrorEnvelope(error.code, error.message, undefined, {
            requestId: getRequestId(request),
            retryable: error.retryable,
          }),
        );
      }

      throw error;
    }
  });
}
