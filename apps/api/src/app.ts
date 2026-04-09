import Fastify, { type FastifyServerOptions } from 'fastify';

import { loadEnv, type AppEnv } from './config/env.js';
import { createErrorEnvelope } from './lib/error-envelope.js';
import { captureServerException, flushSentry } from './lib/sentry.js';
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
  const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGINS);
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
    ...options.fastify,
  });

  app.decorate('env', env);
  app.decorate('services', services);

  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : null;

    if (allowedOrigin) {
      reply.header('Access-Control-Allow-Origin', allowedOrigin);
      reply.header('Vary', 'Origin');
      reply.header(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type',
      );
      reply.header(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      );
    }

    if (request.method === 'OPTIONS') {
      return reply.status(204).send();
    }
  });

  app.setErrorHandler((error, request, reply) => {
    app.log.error(error);
    captureServerException(error, {
      method: request.method,
      path: request.url,
      requestId: request.id,
    });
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
    await Promise.all([services.close(), flushSentry()]);
  });

  await registerRoutes(app);

  return app;
}

function parseAllowedOrigins(value: string) {
  return new Set(
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}
