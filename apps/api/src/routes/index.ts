import type { FastifyInstance } from 'fastify';

import { registerAccountRoutes } from './account.js';
import { registerConfigRoutes } from './config.js';
import { registerFeedRoutes } from './feed.js';
import { registerLegalRoutes } from './legal.js';
import { registerModerationRoutes } from './moderation.js';
import { registerNotificationRoutes } from './notifications.js';
import { registerPushTokenRoutes } from './push-tokens.js';
import { registerReportRoutes } from './reports.js';
import { registerSessionRoutes } from './session.js';
import { registerUploadRoutes } from './uploads.js';
import { registerWebhookRoutes } from './webhooks.js';

export async function registerRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({
    ok: true,
    service: 'circle-api',
    uptimeSeconds: process.uptime(),
  }));

  await registerLegalRoutes(app);

  await app.register(registerAccountRoutes, { prefix: '/v1/account' });
  await app.register(registerSessionRoutes, { prefix: '/v1/session' });
  await app.register(registerConfigRoutes, { prefix: '/v1/config' });
  await app.register(registerFeedRoutes, { prefix: '/v1/feed' });
  await app.register(registerUploadRoutes, { prefix: '/v1/uploads' });
  await app.register(registerNotificationRoutes, {
    prefix: '/v1/notifications',
  });
  await app.register(registerPushTokenRoutes, { prefix: '/v1/push-tokens' });
  await app.register(registerReportRoutes, { prefix: '/v1/reports' });
  await app.register(registerWebhookRoutes, { prefix: '/v1/webhooks' });
  await app.register(registerModerationRoutes, { prefix: '/v1/moderation' });
}
