import type { FastifyInstance } from 'fastify';
import { HideFeedCreatorResponseSchema } from '@circle/contracts';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { readUuidParam, readUuidQuery } from '../lib/request-validation.js';
import { toSessionViewer } from '../services/session-store.js';

export async function registerFeedRoutes(app: FastifyInstance) {
  app.get('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const focusUploadId = readUuidQuery(
      request,
      reply,
      'focusUploadId',
      'FOCUS_UPLOAD_ID_INVALID',
      'Focused upload id must be a valid UUID.',
    );

    if (focusUploadId === null) {
      return reply;
    }

    return app.services.feed.getList(session.id, {
      focusUploadId,
      viewer: toSessionViewer(session),
    });
  });

  app.get('/next', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.feed.getNext(session.id);
  });

  app.post('/creators/:creatorId/hide', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const config = await app.services.runtimeConfig.getConfig();

    if (!config.features.reportingEnabled) {
      return reply.status(403).send(
        createErrorEnvelope(
          'FEATURE_DISABLED',
          'Creator hiding is currently disabled.',
          undefined,
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    const creatorId = readUuidParam(
      request,
      reply,
      'creatorId',
      'CREATOR_ID_INVALID',
      'Creator id must be a valid UUID.',
    );

    if (creatorId === null) {
      return reply;
    }

    await app.services.feed.hideCreator(session.id, creatorId);

    return reply.send(
      HideFeedCreatorResponseSchema.parse({
        creatorId,
        hidden: true,
      }),
    );
  });
}
