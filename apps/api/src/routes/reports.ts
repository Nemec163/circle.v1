import type { FastifyInstance } from 'fastify';

import { sendNotImplemented } from '../lib/error-envelope.js';

export async function registerReportRoutes(app: FastifyInstance) {
  app.post('/', async (_request, reply) =>
    sendNotImplemented(reply, 'REPORT_CREATE_NOT_IMPLEMENTED', '/v1/reports'),
  );
}
