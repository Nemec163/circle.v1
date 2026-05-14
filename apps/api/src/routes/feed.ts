import type { FastifyInstance } from 'fastify';

import { requireSession } from '../lib/auth.js';
import { readUuidQuery } from '../lib/request-validation.js';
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
}
