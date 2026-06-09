import Fastify, { type FastifyServerOptions } from 'fastify';
import { Redis } from 'ioredis';
import { resolveRedisRateLimitUrl } from '@circle/config';

import { loadEnv, type AppEnv } from './config/env.js';
import { createErrorEnvelope } from './lib/error-envelope.js';
import { isSafeAdminSessionSecret } from './lib/auth.js';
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

  if (
    env.NODE_ENV === 'production' &&
    !isSafeAdminSessionSecret(env.ADMIN_SESSION_SECRET)
  ) {
    throw new Error(
      'ADMIN_SESSION_SECRET must be configured with a non-default value in production.',
    );
  }

  const services = options.services ?? createAppServices(env);
  const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGINS);
  const rateLimiter = createRateLimiter(env);
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
    ...options.fastify,
  });

  app.decorate('env', env);
  app.decorate('services', services);

  app.addHook('onRequest', async (request, reply) => {
    applySecurityHeaders(env, request, reply);

    const origin = request.headers.origin;
    const allowedOrigin = origin && allowedOrigins.has(origin) ? origin : null;

    if (allowedOrigin) {
      reply.header('Access-Control-Allow-Origin', allowedOrigin);
      reply.header('Vary', 'Origin');
      reply.header('Access-Control-Max-Age', '600');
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

    const rateLimitResult = await rateLimiter.consume({
      ip: getClientIpAddress(request),
      method: request.method,
      path: request.url.split('?')[0] ?? request.url,
    });

    reply.header('X-RateLimit-Limit', String(rateLimitResult.limit));
    reply.header(
      'X-RateLimit-Remaining',
      String(Math.max(rateLimitResult.remaining, 0)),
    );
    reply.header(
      'X-RateLimit-Reset',
      String(Math.ceil(rateLimitResult.resetAt / 1_000)),
    );

    if (!rateLimitResult.allowed) {
      reply.header(
        'Retry-After',
        String(
          Math.max(
            Math.ceil((rateLimitResult.resetAt - Date.now()) / 1_000),
            1,
          ),
        ),
      );
      return reply.status(429).send(
        createErrorEnvelope(
          'RATE_LIMITED',
          'Too many requests. Please retry later.',
          undefined,
          {
            requestId: request.id,
            retryable: true,
          },
        ),
      );
    }
  });

  app.setErrorHandler((error, request, reply) => {
    app.log.error(error);
    captureServerException(error, {
      method: request.method,
      path: request.url,
      requestId: request.id,
    });
    reply.status(500).send(
      createErrorEnvelope(
        'INTERNAL_SERVER_ERROR',
        'Unexpected server error.',
        undefined,
        {
          requestId: request.id,
        },
      ),
    );
  });

  app.addHook('onClose', async () => {
    await services.feed.close();
    await Promise.all([rateLimiter.close(), services.close(), flushSentry()]);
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

type RateLimitRule = {
  limit: number;
  methods?: string[];
  name: string;
  path: RegExp;
  windowMs: number;
};

type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

type RateLimitState = {
  count: number;
  resetAt: number;
};

type RateLimiter = {
  close(): Promise<void>;
  consume(params: {
    ip: string;
    method: string;
    path: string;
  }): Promise<RateLimitResult>;
};

function applySecurityHeaders(
  env: AppEnv,
  request: { headers: Record<string, unknown>; protocol: string },
  reply: { header(name: string, value: string): void },
) {
  reply.header(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  reply.header('Referrer-Policy', 'no-referrer');
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');

  const forwardedProtoHeader = request.headers['x-forwarded-proto'];
  const forwardedProto =
    typeof forwardedProtoHeader === 'string'
      ? forwardedProtoHeader.split(',')[0]?.trim().toLowerCase()
      : null;
  const isSecure = forwardedProto === 'https' || request.protocol === 'https';

  if (env.NODE_ENV === 'production' || isSecure) {
    reply.header(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
}

function createRateLimiter(env: AppEnv): RateLimiter {
  const rules: RateLimitRule[] = [
    {
      name: 'session-create',
      methods: ['POST'],
      path: /^\/v1\/session$/,
      limit: 30,
      windowMs: 3_600_000,
    },
    {
      name: 'session-claim',
      methods: ['POST'],
      path: /^\/v1\/session\/claim$/,
      limit: 20,
      windowMs: 60_000,
    },
    {
      name: 'session-email-register',
      methods: ['POST'],
      path: /^\/v1\/session\/email\/register$/,
      limit: 10,
      windowMs: 60_000,
    },
    {
      name: 'session-email-login',
      methods: ['POST'],
      path: /^\/v1\/session\/email\/login$/,
      limit: 12,
      windowMs: 60_000,
    },
    {
      name: 'report-submit',
      methods: ['POST'],
      path: /^\/v1\/reports$/,
      limit: 10,
      windowMs: 60_000,
    },
    {
      name: 'admin-write',
      methods: ['DELETE', 'PATCH', 'POST', 'PUT'],
      path: /^\/v1\/(?:config|moderation|notifications\/broadcast)(?:\/|$)/,
      limit: 30,
      windowMs: 60_000,
    },
    {
      name: 'default',
      path: /^\//,
      limit: 240,
      windowMs: 60_000,
    },
  ];
  const rateLimitUrl = resolveRedisRateLimitUrl(env).trim();

  if (env.NODE_ENV !== 'test' && rateLimitUrl.length > 0) {
    return createRedisRateLimiter(rules, rateLimitUrl);
  }

  return createInMemoryRateLimiter(rules);
}

function createInMemoryRateLimiter(rules: RateLimitRule[]): RateLimiter {
  const state = new Map<string, RateLimitState>();

  return {
    async close() {},
    async consume(params) {
      const rule = selectRateLimitRule(rules, params);
      const now = Date.now();

      pruneExpiredEntries(state, now);

      if (!rule) {
        return {
          allowed: true,
          limit: Number.MAX_SAFE_INTEGER,
          remaining: Number.MAX_SAFE_INTEGER,
          resetAt: now,
        };
      }

      const key = `${rule.name}:${params.ip}`;
      const current = state.get(key);

      if (!current || current.resetAt <= now) {
        const resetAt = now + rule.windowMs;
        state.set(key, {
          count: 1,
          resetAt,
        });

        return {
          allowed: true,
          limit: rule.limit,
          remaining: rule.limit - 1,
          resetAt,
        };
      }

      current.count += 1;

      return {
        allowed: current.count <= rule.limit,
        limit: rule.limit,
        remaining: rule.limit - current.count,
        resetAt: current.resetAt,
      };
    },
  };
}

function createRedisRateLimiter(
  rules: RateLimitRule[],
  redisUrl: string,
): RateLimiter {
  const redis = new Redis(redisUrl, {
    enableOfflineQueue: false,
    lazyConnect: false,
    maxRetriesPerRequest: 1,
  });
  const fallbackLimiter = createInMemoryRateLimiter(rules);

  return {
    async close() {
      redis.disconnect();
    },
    async consume(params) {
      const rule = selectRateLimitRule(rules, params);
      const now = Date.now();

      if (!rule) {
        return {
          allowed: true,
          limit: Number.MAX_SAFE_INTEGER,
          remaining: Number.MAX_SAFE_INTEGER,
          resetAt: now,
        };
      }

      try {
        const key = `circle:ratelimit:${rule.name}:${params.ip}`;
        const count = await redis.incr(key);
        let ttl = await redis.pttl(key);

        if (ttl < 0) {
          await redis.pexpire(key, rule.windowMs);
          ttl = rule.windowMs;
        }

        return {
          allowed: count <= rule.limit,
          limit: rule.limit,
          remaining: Math.max(rule.limit - count, 0),
          resetAt: now + ttl,
        };
      } catch (error) {
        console.warn(
          'Redis rate limiter unavailable; falling back to in-memory limits.',
          error,
        );
        return fallbackLimiter.consume(params);
      }
    },
  };
}

function selectRateLimitRule(
  rules: RateLimitRule[],
  params: { method: string; path: string },
) {
  if (params.method === 'OPTIONS') {
    return null;
  }

  const defaultRule = rules.find((rule) => rule.name === 'default') ?? null;

  for (const rule of rules) {
    if (rule.name === 'default') {
      continue;
    }

    if (rule.methods && !rule.methods.includes(params.method)) {
      continue;
    }

    if (rule.path.test(params.path)) {
      return rule;
    }
  }

  return defaultRule;
}

function getClientIpAddress(request: { ip: string }) {
  return request.ip || 'unknown';
}

function pruneExpiredEntries(state: Map<string, RateLimitState>, now: number) {
  for (const [key, value] of state) {
    if (value.resetAt <= now) {
      state.delete(key);
    }
  }
}
