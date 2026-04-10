import type { FastifyInstance } from 'fastify';

import { requireSession } from '../lib/auth.js';

export async function registerFeedRoutes(app: FastifyInstance) {
  app.get('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.feed.getList(session.id);
  });

  app.get('/next', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.feed.getNext(session.id);
  });
}
