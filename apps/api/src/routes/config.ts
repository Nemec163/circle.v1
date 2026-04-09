import type { FastifyInstance } from 'fastify';

import { RuntimeConfigPatchSchema } from '@circle/contracts';

import { requireAdmin } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';

export async function registerConfigRoutes(app: FastifyInstance) {
  app.get('/', async () => app.services.runtimeConfig.getConfig());

  app.patch('/', async (request, reply) => {
    const admin = requireAdmin(app.services, request, reply);

    if (!admin) {
      return reply;
    }

    const parsedBody = RuntimeConfigPatchSchema.safeParse(request.body ?? {});

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'RUNTIME_CONFIG_INVALID',
          'Runtime config patch is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    const updated = await app.services.runtimeConfig.updateConfig(
      parsedBody.data,
    );

    return reply.status(200).send(updated);
  });
}
