import type { FastifyInstance } from 'fastify';

import { sendNotImplemented } from '../lib/error-envelope.js';

export async function registerAnalyticsRoutes(app: FastifyInstance) {
  app.post('/events', async (_request, reply) =>
    sendNotImplemented(
      reply,
      'ANALYTICS_EVENTS_NOT_IMPLEMENTED',
      '/v1/analytics/events',
    ),
  );
}
