import type { FastifyInstance } from 'fastify';

export async function registerConfigRoutes(app: FastifyInstance) {
  app.get('/', async () => app.services.config);
}
