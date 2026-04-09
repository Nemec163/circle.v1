import type { FastifyInstance } from 'fastify';

import { sendNotImplemented } from '../lib/error-envelope.js';

export async function registerNotificationRoutes(app: FastifyInstance) {
  app.get('/', async (_request, reply) =>
    sendNotImplemented(
      reply,
      'NOTIFICATIONS_NOT_IMPLEMENTED',
      '/v1/notifications',
    ),
  );

  app.post('/:id/read', async (_request, reply) =>
    sendNotImplemented(
      reply,
      'NOTIFICATION_READ_NOT_IMPLEMENTED',
      '/v1/notifications/:id/read',
    ),
  );
}
