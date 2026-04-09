import type { FastifyInstance } from 'fastify';

export async function registerSessionRoutes(app: FastifyInstance) {
  app.post('/anonymous', async (_request, reply) => {
    const response = app.services.sessions.createAnonymousSession();

    return reply.status(201).send(response);
  });
}
