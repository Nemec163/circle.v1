import Fastify, { type FastifyServerOptions } from 'fastify';

import { loadEnv, type AppEnv } from './config/env.js';
import { createErrorEnvelope } from './lib/error-envelope.js';
import { registerRoutes } from './routes/index.js';
import {
  createAppServices,
  type AppServices,
} from './services/app-services.js';

declare module 'fastify' {
  interface FastifyInstance {
    env: AppEnv;
    services: AppServices;
  }
}

export interface BuildAppOptions {
  env?: AppEnv;
  fastify?: FastifyServerOptions;
  services?: AppServices;
}

export async function buildApp(options: BuildAppOptions = {}) {
  const env = options.env ?? loadEnv();
  const services = options.services ?? createAppServices(env);
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
    ...options.fastify,
  });

  app.decorate('env', env);
  app.decorate('services', services);

  app.setErrorHandler((error, request, reply) => {
    app.log.error(error);
    const message = error instanceof Error ? error.message : 'Unknown error';

    reply.status(500).send(
      createErrorEnvelope(
        'INTERNAL_SERVER_ERROR',
        'Unexpected server error.',
        {
          message,
        },
        {
          requestId: request.id,
        },
      ),
    );
  });

  app.addHook('onClose', async () => {
    await services.feed.close();
  });

  await registerRoutes(app);

  return app;
}
